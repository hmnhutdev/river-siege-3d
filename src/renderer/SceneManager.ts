// [LỚP 3A: RENDER] - SceneManager: Ánh sáng 3 điểm + PCFSoftShadowMap 2048x2048 + FogExp2 + ACESFilmicToneMapping + CameraShake + Cleanup sạch bộ nhớ.
import * as THREE from 'three'
import type { GameEngine } from '../engine/GameEngine'
import { EntityRenderer } from './EntityRenderer'
import { ModelFactory } from './ModelFactory'
import { RiverRenderer } from './RiverRenderer'
import { SelectionRenderer } from './SelectionRenderer'
import { VFXManager } from './VFXManager'
import { BIOME_PALETTES } from './WaterShader'

/** Nửa kích thước vùng nhìn tối thiểu (đơn vị thế giới) để luôn thấy trọn bản đồ. */
const VIEW_HALF_H = 26
const VIEW_HALF_W = 39
/** Khoảng cách camera theo mỗi trục (góc nhìn Isometric). */
const CAMERA_DISTANCE = 60
const MIN_ZOOM = 0.78
const MAX_ZOOM = 2.15
const PAN_LIMIT_X = 18
const PAN_LIMIT_Z = 14
const KEY_PAN_SPEED = 24

export type GraphicsQuality = 'high' | 'low'

const QUALITY_STORAGE_KEY = 'river-siege-3d:quality'

export function loadGraphicsQuality(): GraphicsQuality {
  try {
    return window.localStorage.getItem(QUALITY_STORAGE_KEY) === 'low' ? 'low' : 'high'
  } catch {
    return 'high'
  }
}

export function saveGraphicsQuality(q: GraphicsQuality): void {
  try {
    window.localStorage.setItem(QUALITY_STORAGE_KEY, q)
  } catch {
    // Bỏ qua
  }
}

export interface RiverSiegeDebugBridge {
  getSlotScreenPos: (slotId: string) => { x: number; y: number } | null
  getAllSlots: () => Array<{ id: string; type: 'land' | 'water'; x: number; y: number }>
  getState: () => ReturnType<GameEngine['getState']>
  getCameraInfo: () => { zoom: number; panX: number; panZ: number }
  resetCamera: () => void
  /** Tua nhanh mô phỏng một số bước nhỏ (chỉ dùng cho kiểm thử tự động E2E) */
  stepSimulation: (seconds: number) => void
}

declare global {
  interface Window {
    __RIVER_SIEGE_DEBUG__?: RiverSiegeDebugBridge
  }
}

export class SceneManager {
  readonly scene = new THREE.Scene()
  readonly camera: THREE.OrthographicCamera
  private readonly renderer: THREE.WebGLRenderer
  private readonly factory: ModelFactory
  private readonly vfx: VFXManager
  private readonly entities: EntityRenderer
  private readonly river: RiverRenderer
  private readonly selection: SelectionRenderer
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly resizeObserver: ResizeObserver

  private readonly baseCamPos = new THREE.Vector3(CAMERA_DISTANCE, CAMERA_DISTANCE, CAMERA_DISTANCE)
  private readonly baseLookAt = new THREE.Vector3(0, 0, 0)
  private panX = 0
  private panZ = 0
  private targetPanX = 0
  private targetPanZ = 0
  private targetZoom = 1
  private isDraggingPan = false
  private dragStartClientX = 0
  private dragStartClientY = 0
  private dragStartPanX = 0
  private dragStartPanZ = 0
  private suppressNextClick = false
  private readonly pressedPanKeys = new Set<string>()
  private readonly tmpProj = new THREE.Vector3()

  private shakeIntensity = 0
  private shakeDuration = 0
  private shakeTime = 0

  private rafId = 0
  private lastTime = 0
  private elapsed = 0
  private castleSmokeTimer = 0
  private ambientTimer = 0
  private castleDamageTimer = 0
  private quality: GraphicsQuality = loadGraphicsQuality()
  private readonly sunLight: THREE.DirectionalLight
  private disposed = false

  private readonly container: HTMLElement
  private readonly engine: GameEngine

  constructor(container: HTMLElement, engine: GameEngine) {
    this.container = container
    this.engine = engine

    const palette = BIOME_PALETTES[engine.level.biome ?? 'plains']
    this.scene.background = new THREE.Color(palette.background)
    this.scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity)

    // WebGLRenderer: ACESFilmicToneMapping + PCFSoftShadowMap (tự điều chỉnh theo cấu hình High/Low)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(this.quality === 'high' ? Math.min(window.devicePixelRatio, 2) : 1)
    this.renderer.shadowMap.enabled = this.quality === 'high'
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.08
    this.renderer.domElement.style.display = 'block'
    container.appendChild(this.renderer.domElement)

    // Camera Isometric (orthographic)
    this.camera = new THREE.OrthographicCamera(-VIEW_HALF_W, VIEW_HALF_W, VIEW_HALF_H, -VIEW_HALF_H, 0.1, 400)
    this.camera.position.copy(this.baseCamPos)
    this.camera.lookAt(this.baseLookAt)

    // Hệ thống ánh sáng 3 điểm: HemisphereLight (trời ấm / đất mát) + DirectionalLight đổ bóng mềm + Rim light
    const hemi = new THREE.HemisphereLight(palette.hemiSky, palette.hemiGround, 0.95)
    this.scene.add(hemi)

    const sun = new THREE.DirectionalLight(palette.sunColor, palette.sunIntensity)
    sun.position.set(28, 48, 18)
    sun.castShadow = this.quality === 'high'
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.near = 10
    sun.shadow.camera.far = 135
    sun.shadow.camera.left = -38
    sun.shadow.camera.right = 38
    sun.shadow.camera.top = 30
    sun.shadow.camera.bottom = -30
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.04
    this.sunLight = sun
    this.scene.add(sun)

    // Đèn viền nhẹ từ phía ngược nắng giúp khối Steampunk nổi khối sắc nét
    const rim = new THREE.DirectionalLight('#93c5fd', 0.45)
    rim.position.set(-30, 22, -24)
    this.scene.add(rim)

    // Nội dung 3D
    this.factory = new ModelFactory()
    this.vfx = new VFXManager()
    const sampledPaths = engine.paths.map((p) => p.getSampledPoints())
    this.river = new RiverRenderer(this.factory, engine.level, sampledPaths, palette)
    this.entities = new EntityRenderer(this.factory, engine, this.vfx, (intensity, duration) =>
      this.triggerCameraShake(intensity, duration),
    )
    this.selection = new SelectionRenderer(
      engine.level.buildSlots,
      engine.itemDefs,
      (turret) => engine.getTurretStats(turret)?.range ?? 0,
    )
    this.scene.add(this.river.root, this.entities.root, this.selection.root, this.vfx.root)

    const dom = this.renderer.domElement
    dom.addEventListener('click', this.onClick)
    dom.addEventListener('wheel', this.onWheel, { passive: false })
    dom.addEventListener('pointerdown', this.onPointerDown)
    dom.addEventListener('contextmenu', this.onContextMenu)
    window.addEventListener('pointermove', this.onPointerMove)
    window.addEventListener('pointerup', this.onPointerUp)
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.resize()

    window.__RIVER_SIEGE_DEBUG__ = {
      getSlotScreenPos: (slotId: string) => this.projectSlotToClient(slotId),
      getAllSlots: () =>
        this.engine.level.buildSlots
          .map((s) => {
            const pt = this.projectSlotToClient(s.id)
            return pt ? { id: s.id, type: s.type, x: pt.x, y: pt.y } : null
          })
          .filter((item): item is { id: string; type: 'land' | 'water'; x: number; y: number } => item !== null),
      getState: () => this.engine.getState(),
      getCameraInfo: () => ({ zoom: this.camera.zoom, panX: this.panX, panZ: this.panZ }),
      resetCamera: () => this.resetCamera(),
      stepSimulation: (seconds: number) => {
        const steps = Math.max(1, Math.ceil(seconds / 0.05))
        const dt = seconds / steps
        for (let i = 0; i < steps; i++) this.engine.update(dt)
      },
    }

    this.rafId = requestAnimationFrame(this.loop)
  }

  /** Đưa camera về góc nhìn Isometric mặc định. */
  resetCamera(): void {
    this.targetPanX = 0
    this.targetPanZ = 0
    this.targetZoom = 1
  }

  /** Chuyển đổi cấu hình đồ họa Cao / Tiết kiệm (shadow + pixelRatio + mật độ hạt môi trường). */
  setQuality(q: GraphicsQuality): void {
    this.quality = q
    saveGraphicsQuality(q)
    this.renderer.setPixelRatio(q === 'high' ? Math.min(window.devicePixelRatio, 2) : 1)
    this.renderer.shadowMap.enabled = q === 'high'
    this.sunLight.castShadow = q === 'high'
    this.renderer.shadowMap.needsUpdate = true
  }

  /** Chiếu tọa độ thế giới của một ô xây dựng sang tọa độ pixel màn hình (clientX, clientY). */
  projectSlotToClient(slotId: string): { x: number; y: number } | null {
    const slot = this.engine.getSlotDef(slotId)
    if (!slot) return null
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.tmpProj.set(slot.position[0], slot.position[1] + 0.15, slot.position[2])
    this.tmpProj.project(this.camera)
    return {
      x: rect.left + ((this.tmpProj.x + 1) / 2) * rect.width,
      y: rect.top + ((-this.tmpProj.y + 1) / 2) * rect.height,
    }
  }

  /** Rung màn hình có giảm chấn mượt (damped camera shake). */
  triggerCameraShake(intensity: number, duration: number): void {
    if (intensity >= this.shakeIntensity || this.shakeTime >= this.shakeDuration) {
      this.shakeIntensity = intensity
      this.shakeDuration = Math.max(0.05, duration)
      this.shakeTime = 0
    }
  }

  private updateCameraTransform(dt: number): void {
    // Di chuyển camera bằng phím mũi tên
    if (this.pressedPanKeys.size > 0) {
      let screenRight = 0
      let screenUp = 0
      if (this.pressedPanKeys.has('ArrowRight')) screenRight += 1
      if (this.pressedPanKeys.has('ArrowLeft')) screenRight -= 1
      if (this.pressedPanKeys.has('ArrowUp')) screenUp += 1
      if (this.pressedPanKeys.has('ArrowDown')) screenUp -= 1
      if (screenRight !== 0 || screenUp !== 0) {
        const step = (KEY_PAN_SPEED * dt) / Math.max(0.75, this.camera.zoom)
        // Chiếu theo góc nhìn Isometric (camera ở +X, +Y, +Z nhìn về gốc):
        // phải màn hình = (+X, -Z), lên màn hình = (-X, -Z)
        const dx = (screenRight * 0.7071 - screenUp * 0.7071) * step
        const dz = (-screenRight * 0.7071 - screenUp * 0.7071) * step
        this.targetPanX = Math.max(-PAN_LIMIT_X, Math.min(PAN_LIMIT_X, this.targetPanX + dx))
        this.targetPanZ = Math.max(-PAN_LIMIT_Z, Math.min(PAN_LIMIT_Z, this.targetPanZ + dz))
      }
    }

    const lerpFactor = Math.min(1, dt * 12)
    this.panX += (this.targetPanX - this.panX) * lerpFactor
    this.panZ += (this.targetPanZ - this.panZ) * lerpFactor

    const nextZoom = this.camera.zoom + (this.targetZoom - this.camera.zoom) * lerpFactor
    if (Math.abs(nextZoom - this.camera.zoom) > 0.0005) {
      this.camera.zoom = nextZoom
      this.camera.updateProjectionMatrix()
    }

    let ox = 0
    let oy = 0
    let oz = 0
    if (this.shakeTime < this.shakeDuration && this.shakeIntensity > 0) {
      this.shakeTime += dt
      const progress = Math.min(1, this.shakeTime / this.shakeDuration)
      const damping = (1 - progress) * (1 - progress)
      const mag = this.shakeIntensity * damping
      ox = (Math.random() * 2 - 1) * mag
      oy = (Math.random() * 2 - 1) * mag * 0.65
      oz = (Math.random() * 2 - 1) * mag
    } else if (this.shakeIntensity > 0) {
      this.shakeIntensity = 0
    }

    this.camera.position.set(
      this.baseCamPos.x + this.panX + ox,
      this.baseCamPos.y + oy,
      this.baseCamPos.z + this.panZ + oz,
    )
    this.camera.lookAt(
      this.baseLookAt.x + this.panX + ox * 0.35,
      this.baseLookAt.y,
      this.baseLookAt.z + this.panZ + oz * 0.35,
    )
  }

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault()
  }

  private readonly onWheel = (e: WheelEvent): void => {
    if (this.disposed) return
    e.preventDefault()
    const factor = e.deltaY < 0 ? 1.12 : 0.89
    this.targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.targetZoom * factor))
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.disposed) return
    // Kéo bằng chuột phải, chuột giữa, hoặc Shift + chuột trái để lia camera
    if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
      this.isDraggingPan = true
      this.dragStartClientX = e.clientX
      this.dragStartClientY = e.clientY
      this.dragStartPanX = this.targetPanX
      this.dragStartPanZ = this.targetPanZ
      this.renderer.domElement.style.cursor = 'grabbing'
    }
  }

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.isDraggingPan || this.disposed) return
    const dxPx = e.clientX - this.dragStartClientX
    const dyPx = e.clientY - this.dragStartClientY
    if (Math.hypot(dxPx, dyPx) > 4) this.suppressNextClick = true

    const rect = this.renderer.domElement.getBoundingClientRect()
    const worldPerPxX = (this.camera.right - this.camera.left) / Math.max(1, rect.width) / this.camera.zoom
    const worldPerPxY = (this.camera.top - this.camera.bottom) / Math.max(1, rect.height) / this.camera.zoom

    const screenRightWorld = -dxPx * worldPerPxX
    const screenUpWorld = dyPx * worldPerPxY
    const panDx = screenRightWorld * 0.7071 - screenUpWorld * 0.7071
    const panDz = -screenRightWorld * 0.7071 - screenUpWorld * 0.7071

    this.targetPanX = Math.max(-PAN_LIMIT_X, Math.min(PAN_LIMIT_X, this.dragStartPanX + panDx))
    this.targetPanZ = Math.max(-PAN_LIMIT_Z, Math.min(PAN_LIMIT_Z, this.dragStartPanZ + panDz))
  }

  private readonly onPointerUp = (): void => {
    if (!this.isDraggingPan) return
    this.isDraggingPan = false
    this.renderer.domElement.style.cursor = ''
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      this.pressedPanKeys.add(e.key)
    }
  }

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.pressedPanKeys.delete(e.key)
  }

  private resize(): void {
    if (this.disposed) return
    const w = Math.max(1, this.container.clientWidth)
    const h = Math.max(1, this.container.clientHeight)
    this.renderer.setSize(w, h)

    const aspect = w / h
    const halfH = Math.max(VIEW_HALF_H, VIEW_HALF_W / aspect)
    const halfW = halfH * aspect
    this.camera.left = -halfW
    this.camera.right = halfW
    this.camera.top = halfH
    this.camera.bottom = -halfH
    this.camera.updateProjectionMatrix()
  }

  /** Click chuột: raycast vào các ô đặt súng và báo lại cho GameEngine. */
  private readonly onClick = (e: MouseEvent): void => {
    if (this.disposed) return
    if (this.suppressNextClick) {
      this.suppressNextClick = false
      return
    }
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.pointer, this.camera)

    let slotId: string | null = null
    const hits = this.raycaster.intersectObjects(this.river.slotGroups, true)
    for (const hit of hits) {
      let obj: THREE.Object3D | null = hit.object
      while (obj && obj.userData.slotId === undefined) obj = obj.parent
      if (obj) {
        slotId = obj.userData.slotId as string
        break
      }
    }
    this.engine.selectSlot(slotId)
  }

  private readonly loop = (now: number): void => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.loop)

    const rawDt = this.lastTime === 0 ? 0 : (now - this.lastTime) / 1000
    this.lastTime = now
    const visualDt = Math.min(Math.max(rawDt, 0), 0.05)

    this.engine.update(rawDt)
    const state = this.engine.getState()
    const simVisualDt = state.paused ? 0 : visualDt

    this.elapsed += simVisualDt
    this.river.update(this.elapsed)

    // Khói công nghiệp bay lên từ 2 ống khói Thành A
    this.castleSmokeTimer += simVisualDt
    if (this.castleSmokeTimer >= 0.35 && !state.paused) {
      this.castleSmokeTimer = 0
      for (const tip of this.river.castleAChimneyWorldTips) {
        this.vfx.spawnSmokePuff([tip.x, tip.y, tip.z], 0.45, 0x64748b)
      }
    }

    // Hạt môi trường đặc trưng theo Biome (tàn lửa Citadel, bụi Canyon, lá Plains...)
    this.ambientTimer += simVisualDt
    const ambientInterval = this.quality === 'high' ? 0.24 : 0.65
    if (this.ambientTimer >= ambientInterval && !state.paused) {
      this.ambientTimer = 0
      this.vfx.spawnBiomeAmbient(this.engine.level.biome ?? 'plains')
    }

    // Trạng thái hư hại trực quan của Thành A & Thành B (<70% bốc khói, <35% cháy rực lửa)
    this.castleDamageTimer += simVisualDt
    if (this.castleDamageTimer >= 0.42 && !state.paused) {
      this.castleDamageTimer = 0
      const ratioA = state.castleA.maxHp > 0 ? state.castleA.hp / state.castleA.maxHp : 1
      if (ratioA < 0.7) {
        const pA = this.engine.level.castleA.position
        this.vfx.spawnDamageFire(
          [pA[0] + (Math.random() - 0.5) * 4, 3.8 + Math.random() * 1.5, pA[2] + (Math.random() - 0.5) * 4],
          ratioA < 0.35,
        )
      }
      const ratioB = state.castleB.maxHp > 0 ? state.castleB.hp / state.castleB.maxHp : 1
      if (ratioB < 0.7) {
        const pB = this.engine.level.castleB.position
        this.vfx.spawnDamageFire(
          [pB[0] + (Math.random() - 0.5) * 4, 3.6 + Math.random() * 1.5, pB[2] + (Math.random() - 0.5) * 4],
          ratioB < 0.35,
        )
      }
    }

    this.updateCameraTransform(visualDt)
    this.entities.sync(state, simVisualDt, this.camera.quaternion)
    this.selection.sync(state)
    this.vfx.update(simVisualDt)
    this.renderer.render(this.scene, this.camera)
  }

  /** Hủy hoàn toàn vòng lặp, event listener, InstancedMesh, VFX pool và WebGLRenderer. */
  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.rafId)
    this.rafId = 0
    this.resizeObserver.disconnect()
    const dom = this.renderer.domElement
    dom.removeEventListener('click', this.onClick)
    dom.removeEventListener('wheel', this.onWheel)
    dom.removeEventListener('pointerdown', this.onPointerDown)
    dom.removeEventListener('contextmenu', this.onContextMenu)
    window.removeEventListener('pointermove', this.onPointerMove)
    window.removeEventListener('pointerup', this.onPointerUp)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    this.pressedPanKeys.clear()
    delete window.__RIVER_SIEGE_DEBUG__

    this.entities.dispose()
    this.vfx.dispose()
    this.river.dispose()

    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        geometries.add(obj.geometry)
        const mat = obj.material as THREE.Material | THREE.Material[]
        if (Array.isArray(mat)) mat.forEach((m) => materials.add(m))
        else materials.add(mat)
      }
    })
    for (const g of geometries) g.dispose()
    for (const m of materials) m.dispose()
    this.factory.dispose()

    this.scene.clear()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
