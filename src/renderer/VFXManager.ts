// [LỚP 3A: RENDER] - Hệ thống VFX dùng Object Pooling & giới hạn hạt cứng (60FPS).
// Bao gồm: InstancedMesh hạt lửa/khói/nước, Shockwave ring, Water wake, Tia sét Tesla, Chữ nổi.
import * as THREE from 'three'
import type { BiomeId, Vec3 } from '../data/types'

const MAX_PARTICLES = 320
const MAX_RINGS = 28
const MAX_WAKES = 64
const MAX_BOLTS = 16
const MAX_BEAMS = 12
const BOLT_SEGMENTS = 8
const MAX_FLOATING_TEXTS = 24

interface ParticleSlot {
  active: boolean
  age: number
  life: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  gravity: number
  sizeStart: number
  sizeEnd: number
  r: number
  g: number
  b: number
}

interface RingSlot {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  active: boolean
  age: number
  duration: number
  maxRadius: number
}

interface WakeSlot {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  active: boolean
  age: number
  duration: number
  startScale: number
  endScale: number
}

interface BoltSlot {
  line: THREE.Line
  positions: Float32Array
  active: boolean
  age: number
  duration: number
  start: THREE.Vector3
  end: THREE.Vector3
}

interface BeamSlot {
  mesh: THREE.Mesh
  mat: THREE.MeshBasicMaterial
  active: boolean
  age: number
  duration: number
  radius: number
  length: number
}

interface FloatingTextSlot {
  sprite: THREE.Sprite
  mat: THREE.SpriteMaterial
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  texture: THREE.CanvasTexture
  active: boolean
  age: number
  duration: number
  baseScaleX: number
  baseScaleY: number
}

const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0)

export class VFXManager {
  readonly root = new THREE.Group()

  private readonly particles: ParticleSlot[] = []
  private readonly particleMesh: THREE.InstancedMesh
  private readonly dummy = new THREE.Object3D()
  private readonly tmpColor = new THREE.Color()
  private nextParticleCursor = 0

  private readonly rings: RingSlot[] = []
  private readonly wakes: WakeSlot[] = []
  private readonly bolts: BoltSlot[] = []
  private readonly beams: BeamSlot[] = []
  private readonly texts: FloatingTextSlot[] = []
  private readonly tmpA = new THREE.Vector3()
  private readonly tmpB = new THREE.Vector3()
  private readonly tmpDir = new THREE.Vector3()
  private readonly upAxis = new THREE.Vector3(0, 1, 0)

  private readonly sharedGeometries: THREE.BufferGeometry[] = []
  private readonly sharedMaterials: THREE.Material[] = []

  constructor() {
    this.root.name = 'vfx'

    // 1. InstancedMesh hạt dùng chung (lửa, khói, tia nước, chớp nòng) -> 1 draw call duy nhất!
    const pGeo = new THREE.IcosahedronGeometry(0.5, 0)
    const pMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
    this.sharedGeometries.push(pGeo)
    this.sharedMaterials.push(pMat)

    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES)
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.particleMesh.frustumCulled = false
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        age: 0,
        life: 1,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 0,
        sizeStart: 0,
        sizeEnd: 0,
        r: 1,
        g: 1,
        b: 1,
      })
      this.particleMesh.setMatrixAt(i, ZERO_MATRIX)
      this.particleMesh.setColorAt(i, this.tmpColor.setHex(0xffffff))
    }
    this.particleMesh.instanceMatrix.needsUpdate = true
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true
    this.root.add(this.particleMesh)

    // 2. Pool vòng sóng nổ (shockwave ring)
    const ringGeo = new THREE.RingGeometry(0.72, 1.0, 28).rotateX(-Math.PI / 2)
    this.sharedGeometries.push(ringGeo)
    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#fb923c',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(ringGeo, mat)
      mesh.visible = false
      this.root.add(mesh)
      this.rings.push({ mesh, mat, active: false, age: 0, duration: 0.4, maxRadius: 2 })
    }

    // 3. Pool vệt bọt nước sau đuôi thuyền (water wake)
    const wakeGeo = new THREE.RingGeometry(0.45, 0.95, 16).rotateX(-Math.PI / 2)
    this.sharedGeometries.push(wakeGeo)
    for (let i = 0; i < MAX_WAKES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#e0f7ff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(wakeGeo, mat)
      mesh.visible = false
      this.root.add(mesh)
      this.wakes.push({ mesh, mat, active: false, age: 0, duration: 0.7, startScale: 0.4, endScale: 1.4 })
    }

    // 4. Pool tia sét ziczac cho Ụ Lôi Điện (0.15s biến thiên đỉnh)
    const boltMat = new THREE.LineBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.95 })
    this.sharedMaterials.push(boltMat)
    for (let i = 0; i < MAX_BOLTS; i++) {
      const positions = new Float32Array(BOLT_SEGMENTS * 3)
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      this.sharedGeometries.push(geo)
      const line = new THREE.Line(geo, boltMat)
      line.visible = false
      line.frustumCulled = false
      this.root.add(line)
      this.bolts.push({
        line,
        positions,
        active: false,
        age: 0,
        duration: 0.15,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
      })
    }

    // 4b. Pool tia năng lượng / dây lao / vệt ngư lôi (Railgun beam, Harpoon tether, Torpedo streak)
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true)
    this.sharedGeometries.push(beamGeo)
    for (let i = 0; i < MAX_BEAMS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: '#fb923c',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(beamGeo, mat)
      mesh.visible = false
      mesh.frustumCulled = false
      this.root.add(mesh)
      this.beams.push({ mesh, mat, active: false, age: 0, duration: 0.25, radius: 0.14, length: 1 })
    }

    // 5. Pool chữ nổi (Floating Combat Text: +X Vàng, -X chí mạng/đánh Thành)
    for (let i = 0; i < MAX_FLOATING_TEXTS; i++) {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 64
      const ctx = canvas.getContext('2d')!
      const texture = new THREE.CanvasTexture(canvas)
      texture.minFilter = THREE.LinearFilter
      const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false })
      const sprite = new THREE.Sprite(mat)
      sprite.visible = false
      sprite.renderOrder = 20
      this.root.add(sprite)
      this.texts.push({
        sprite,
        mat,
        canvas,
        ctx,
        texture,
        active: false,
        age: 0,
        duration: 0.95,
        baseScaleX: 4.0,
        baseScaleY: 1.0,
      })
    }
  }

  // --- API phát hiệu ứng ----------------------------------------------------

  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    sizeStart: number,
    sizeEnd: number,
    colorHex: number,
    gravity = 0,
  ): void {
    // Round-robin pool: luôn giữ ổn định <= MAX_PARTICLES
    const slot = this.particles[this.nextParticleCursor]
    this.nextParticleCursor = (this.nextParticleCursor + 1) % MAX_PARTICLES
    this.tmpColor.setHex(colorHex)
    slot.active = true
    slot.age = 0
    slot.life = life
    slot.x = x
    slot.y = y
    slot.z = z
    slot.vx = vx
    slot.vy = vy
    slot.vz = vz
    slot.gravity = gravity
    slot.sizeStart = sizeStart
    slot.sizeEnd = sizeEnd
    slot.r = this.tmpColor.r
    slot.g = this.tmpColor.g
    slot.b = this.tmpColor.b
  }

  /** Chớp lửa đầu nòng khi ụ súng khai hỏa. */
  spawnMuzzleFlash(pos: Vec3, yaw: number, colorHex = 0xfef08a): void {
    const fx = Math.sin(yaw)
    const fz = Math.cos(yaw)
    this.spawnParticle(pos[0], pos[1], pos[2], fx * 2.5, 0.5, fz * 2.5, 0.12, 0.52, 0.08, colorHex, 0)
    for (let i = 0; i < 4; i++) {
      const spread = (Math.random() - 0.5) * 2.6
      this.spawnParticle(
        pos[0],
        pos[1],
        pos[2],
        fx * (3 + Math.random() * 3) + spread,
        0.8 + Math.random() * 1.8,
        fz * (3 + Math.random() * 3) + (Math.random() - 0.5) * 2.6,
        0.18 + Math.random() * 0.12,
        0.24,
        0.04,
        0xf97316,
        -6,
      )
    }
  }

  /** Vệt khói nhẹ (ống khói tàu/Thành A hoặc đuôi tên lửa/đạn cối). */
  spawnSmokePuff(pos: Vec3, size = 0.35, colorHex = 0x94a3b8): void {
    this.spawnParticle(
      pos[0] + (Math.random() - 0.5) * 0.25,
      pos[1],
      pos[2] + (Math.random() - 0.5) * 0.25,
      (Math.random() - 0.5) * 0.7,
      1.1 + Math.random() * 0.9,
      (Math.random() - 0.5) * 0.7,
      0.55 + Math.random() * 0.35,
      size * 0.6,
      size * 1.8,
      colorHex,
      0.4,
    )
  }

  /** Nổ lửa + vòng sóng shockwave (+ cột nước bắn lên nếu trên mặt sông). */
  spawnExplosion(pos: Vec3, radius: number, color = '#f97316', withWaterSplash = false): void {
    const fireCount = Math.min(18, Math.max(8, Math.round(radius * 4)))
    for (let i = 0; i < fireCount; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = (0.4 + Math.random() * 0.9) * radius * 1.4
      const fireColor = i % 3 === 0 ? 0xfef08a : i % 2 === 0 ? 0xf97316 : 0xef4444
      this.spawnParticle(
        pos[0],
        pos[1] + 0.3,
        pos[2],
        Math.cos(a) * sp,
        2.5 + Math.random() * 4.5,
        Math.sin(a) * sp,
        0.35 + Math.random() * 0.32,
        0.35 + radius * 0.08,
        0.05,
        fireColor,
        -11,
      )
    }

    // Khói bốc lên sau vụ nổ
    for (let i = 0; i < 4; i++) {
      this.spawnSmokePuff([pos[0], pos[1] + 0.6, pos[2]], 0.55 + radius * 0.08, 0x475569)
    }

    // Cột nước bắn lên khi tàu chìm / mìn nổ dưới sông
    if (withWaterSplash) {
      const splashCount = Math.min(14, Math.max(6, Math.round(radius * 3)))
      for (let i = 0; i < splashCount; i++) {
        const a = Math.random() * Math.PI * 2
        const sp = (0.3 + Math.random() * 0.7) * radius
        this.spawnParticle(
          pos[0],
          0.15,
          pos[2],
          Math.cos(a) * sp,
          4.2 + Math.random() * 4.2,
          Math.sin(a) * sp,
          0.45 + Math.random() * 0.25,
          0.28,
          0.08,
          i % 2 === 0 ? 0xe0f7ff : 0x38bdf8,
          -14,
        )
      }
    }

    // Vòng sóng nổ shockwave
    this.spawnShockwave(pos, radius, color)
  }

  spawnShockwave(pos: Vec3, maxRadius: number, color = '#fb923c', duration = 0.42): void {
    let slot = this.rings.find((r) => !r.active)
    if (!slot) slot = this.rings[0]
    slot.active = true
    slot.age = 0
    slot.duration = duration
    slot.maxRadius = Math.max(1.2, maxRadius)
    slot.mat.color.set(color)
    slot.mat.opacity = 0.85
    slot.mesh.position.set(pos[0], Math.max(0.12, pos[1] + 0.1), pos[2])
    slot.mesh.scale.setScalar(0.25)
    slot.mesh.visible = true
  }

  /** Vệt bọt nước giãn rộng sau đuôi thuyền. */
  spawnWaterWake(x: number, z: number, yaw: number, width: number): void {
    let slot = this.wakes.find((w) => !w.active)
    if (!slot) slot = this.wakes[0]
    slot.active = true
    slot.age = 0
    slot.duration = 0.72
    slot.startScale = Math.max(0.35, width * 0.35)
    slot.endScale = Math.max(1.1, width * 1.15)
    slot.mat.opacity = 0.45
    slot.mesh.position.set(x, 0.06, z)
    slot.mesh.rotation.y = yaw
    slot.mesh.scale.set(slot.startScale, 1, slot.startScale * 1.25)
    slot.mesh.visible = true
  }

  /** Tia sét ziczac 2 lớp (trắng + xanh cyan) từ Ụ Lôi Điện đến mục tiêu. */
  spawnLightning(from: Vec3, to: Vec3, chainTargets?: Vec3[]): void {
    this.spawnSingleBolt(from, to)
    this.spawnBeam(from, to, '#e0f2fe', 0.055, 0.13)
    if (chainTargets && chainTargets.length > 0) {
      let prev = to
      for (const next of chainTargets) {
        this.spawnSingleBolt(prev, next)
        this.spawnBeam(prev, next, '#7dd3fc', 0.045, 0.12)
        prev = next
      }
    }
  }

  /** Tia năng lượng Railgun lưu ảnh 0.24s + lõi trắng chói. */
  spawnRailgunBeam(from: Vec3, to: Vec3): void {
    this.spawnBeam(from, to, '#fb923c', 0.18, 0.24)
    this.spawnBeam(from, to, '#fef9c3', 0.075, 0.18)
    this.spawnShockwave(to, 2.2, '#fb923c', 0.28)
  }

  /** Dây lao Harpoon hoặc vệt Ngư lôi nối từ trạm tới mục tiêu. */
  spawnTether(from: Vec3, to: Vec3, color: string, duration = 0.28, radius = 0.065): void {
    this.spawnBeam(from, to, color, radius, duration)
  }

  private spawnBeam(from: Vec3, to: Vec3, color: string, radius: number, duration: number): void {
    let slot = this.beams.find((b) => !b.active)
    if (!slot) slot = this.beams[0]
    this.tmpA.set(from[0], from[1], from[2])
    this.tmpB.set(to[0], to[1], to[2])
    this.tmpDir.subVectors(this.tmpB, this.tmpA)
    const len = Math.max(0.05, this.tmpDir.length())

    slot.active = true
    slot.age = 0
    slot.duration = duration
    slot.radius = radius
    slot.length = len
    slot.mat.color.set(color)
    slot.mat.opacity = 0.92
    slot.mesh.position.copy(this.tmpA).add(this.tmpB).multiplyScalar(0.5)
    slot.mesh.quaternion.setFromUnitVectors(this.upAxis, this.tmpDir.normalize())
    slot.mesh.scale.set(radius, len, radius)
    slot.mesh.visible = true
  }

  /** Khói đen & tia lửa cho tàu / pháo đài hư hại nặng. */
  spawnDamageFire(pos: Vec3, heavy = false): void {
    this.spawnSmokePuff(pos, heavy ? 0.55 : 0.34, heavy ? 0x1e293b : 0x475569)
    if (heavy) {
      this.spawnParticle(
        pos[0] + (Math.random() - 0.5) * 0.45,
        pos[1] + 0.1,
        pos[2] + (Math.random() - 0.5) * 0.45,
        (Math.random() - 0.5) * 1.1,
        1.8 + Math.random() * 1.6,
        (Math.random() - 0.5) * 1.1,
        0.35 + Math.random() * 0.2,
        0.24,
        0.04,
        Math.random() < 0.45 ? 0xfef08a : 0xf97316,
        -2,
      )
    }
  }

  /** Hạt môi trường đặc trưng cho từng Biome (lá, bụi vàng, sương biển, tàn than, tàn lửa núi lửa). */
  spawnBiomeAmbient(biome: BiomeId): void {
    const x = (Math.random() * 2 - 1) * 28
    const z = (Math.random() * 2 - 1) * 18
    switch (biome) {
      case 'plains':
        this.spawnParticle(x, 6 + Math.random() * 4, z, 0.9, -0.9, 0.4, 2.2, 0.16, 0.12, 0xa3e635, 0)
        break
      case 'canyon':
        this.spawnParticle(x, 2 + Math.random() * 5, z, 1.5, 0.25, -0.5, 1.8, 0.14, 0.05, 0xfcd34d, 0)
        break
      case 'island':
        this.spawnParticle(x, 1.2 + Math.random() * 4, z, 0.7, 0.35, 0.6, 2.0, 0.22, 0.06, 0xe0f2fe, 0)
        break
      case 'industrial':
        this.spawnParticle(x, 1.5 + Math.random() * 5, z, 0.8, 1.1, -0.4, 2.1, 0.2, 0.34, 0x64748b, 0)
        break
      case 'citadel':
        this.spawnParticle(
          x,
          0.8 + Math.random() * 3,
          z,
          (Math.random() - 0.5) * 1.4,
          1.9 + Math.random() * 1.4,
          (Math.random() - 0.5) * 1.4,
          1.6 + Math.random() * 0.8,
          0.18,
          0.04,
          Math.random() < 0.5 ? 0xf97316 : 0xef4444,
          0.3,
        )
        break
    }
  }

  private spawnSingleBolt(from: Vec3, to: Vec3): void {
    let slot = this.bolts.find((b) => !b.active)
    if (!slot) slot = this.bolts[0]
    slot.active = true
    slot.age = 0
    slot.duration = 0.15
    slot.start.set(from[0], from[1], from[2])
    slot.end.set(to[0], to[1], to[2])
    this.randomizeBolt(slot)
    slot.line.visible = true
  }

  private randomizeBolt(slot: BoltSlot): void {
    const pos = slot.positions
    for (let i = 0; i < BOLT_SEGMENTS; i++) {
      const f = i / (BOLT_SEGMENTS - 1)
      let x = slot.start.x + (slot.end.x - slot.start.x) * f
      let y = slot.start.y + (slot.end.y - slot.start.y) * f
      let z = slot.start.z + (slot.end.z - slot.start.z) * f
      if (i > 0 && i < BOLT_SEGMENTS - 1) {
        const jitter = 0.55
        x += (Math.random() - 0.5) * jitter
        y += (Math.random() - 0.5) * jitter + 0.18
        z += (Math.random() - 0.5) * jitter
      }
      pos[i * 3] = x
      pos[i * 3 + 1] = y
      pos[i * 3 + 2] = z
    }
    const attr = slot.line.geometry.attributes.position as THREE.BufferAttribute
    attr.needsUpdate = true
  }

  /** Hiệu ứng bụi/tia sáng nhẹ khi xây, nâng cấp hoặc bán ụ súng. */
  spawnBuildBurst(pos: Vec3, action: 'build' | 'upgrade' | 'sell'): void {
    const hex = action === 'upgrade' ? 0xfacc15 : action === 'sell' ? 0xfb7185 : 0x34d399
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      this.spawnParticle(
        pos[0] + Math.cos(a) * 0.7,
        pos[1] + 0.4,
        pos[2] + Math.sin(a) * 0.7,
        Math.cos(a) * 2.2,
        2.0 + Math.random() * 1.8,
        Math.sin(a) * 2.2,
        0.42,
        0.24,
        0.04,
        hex,
        -4,
      )
    }
    this.spawnShockwave(pos, 2.0, action === 'upgrade' ? '#facc15' : '#34d399', 0.35)
  }

  /** Chữ nổi bay lên và mờ dần (+X Vàng, -X chí mạng/đánh Thành). */
  spawnFloatingText(pos: Vec3, text: string, color: string, scale = 1): void {
    let slot = this.texts.find((t) => !t.active)
    if (!slot) {
      slot = this.texts.reduce((oldest, cur) => (cur.age > oldest.age ? cur : oldest), this.texts[0])
    }
    const { ctx, canvas, texture } = slot
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.font = 'bold 34px system-ui, Segoe UI, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 6
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)'
    ctx.strokeText(text, canvas.width / 2, canvas.height / 2)
    ctx.fillStyle = color
    ctx.fillText(text, canvas.width / 2, canvas.height / 2)
    texture.needsUpdate = true

    slot.active = true
    slot.age = 0
    slot.duration = 0.95
    slot.baseScaleX = 4.2 * scale
    slot.baseScaleY = 1.05 * scale
    slot.mat.opacity = 1
    slot.sprite.position.set(pos[0] + (Math.random() - 0.5) * 0.5, pos[1] + 1.8, pos[2])
    slot.sprite.scale.set(slot.baseScaleX, slot.baseScaleY, 1)
    slot.sprite.visible = true
  }

  // --- Cập nhật mỗi frame ---------------------------------------------------

  update(dt: number): void {
    // 1. Hạt InstancedMesh
    let anyParticle = false
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i]
      if (!p.active) continue
      p.age += dt
      if (p.age >= p.life) {
        p.active = false
        this.particleMesh.setMatrixAt(i, ZERO_MATRIX)
        anyParticle = true
        continue
      }
      const k = p.age / p.life
      p.vy += p.gravity * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      const s = p.sizeStart + (p.sizeEnd - p.sizeStart) * k
      this.dummy.position.set(p.x, p.y, p.z)
      this.dummy.scale.set(s, s, s)
      this.dummy.rotation.set(p.age * 3, p.age * 2, 0)
      this.dummy.updateMatrix()
      this.particleMesh.setMatrixAt(i, this.dummy.matrix)
      this.tmpColor.setRGB(p.r, p.g, p.b)
      this.particleMesh.setColorAt(i, this.tmpColor)
      anyParticle = true
    }
    if (anyParticle) {
      this.particleMesh.instanceMatrix.needsUpdate = true
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true
    }

    // 2. Vòng sóng nổ shockwave
    for (const r of this.rings) {
      if (!r.active) continue
      r.age += dt
      const k = r.age / r.duration
      if (k >= 1) {
        r.active = false
        r.mesh.visible = false
        continue
      }
      const ease = 1 - (1 - k) * (1 - k)
      r.mesh.scale.setScalar(0.25 + (r.maxRadius - 0.25) * ease)
      r.mat.opacity = 0.85 * (1 - k)
    }

    // 3. Vệt bọt nước sau thuyền
    for (const w of this.wakes) {
      if (!w.active) continue
      w.age += dt
      const k = w.age / w.duration
      if (k >= 1) {
        w.active = false
        w.mesh.visible = false
        continue
      }
      const s = w.startScale + (w.endScale - w.startScale) * k
      w.mesh.scale.set(s, 1, s * 1.25)
      w.mat.opacity = 0.45 * (1 - k)
    }

    // 4. Tia sét Tesla ziczac biến thiên đỉnh trong 0.15s
    for (const b of this.bolts) {
      if (!b.active) continue
      b.age += dt
      if (b.age >= b.duration) {
        b.active = false
        b.line.visible = false
        continue
      }
      this.randomizeBolt(b)
    }

    // 4b. Tia năng lượng / dây lao / ngư lôi
    for (const bm of this.beams) {
      if (!bm.active) continue
      bm.age += dt
      const k = bm.age / bm.duration
      if (k >= 1) {
        bm.active = false
        bm.mesh.visible = false
        continue
      }
      const r = bm.radius * (1 - k * 0.55)
      bm.mesh.scale.set(r, bm.length, r)
      bm.mat.opacity = 0.92 * (1 - k)
    }

    // 5. Chữ nổi
    for (const t of this.texts) {
      if (!t.active) continue
      t.age += dt
      const k = t.age / t.duration
      if (k >= 1) {
        t.active = false
        t.sprite.visible = false
        continue
      }
      t.sprite.position.y += dt * 2.4
      t.mat.opacity = k < 0.65 ? 1 : Math.max(0, 1 - (k - 0.65) / 0.35)
    }
  }

  dispose(): void {
    for (const g of this.sharedGeometries) g.dispose()
    for (const m of this.sharedMaterials) m.dispose()
    for (const r of this.rings) r.mat.dispose()
    for (const w of this.wakes) w.mat.dispose()
    for (const bm of this.beams) bm.mat.dispose()
    for (const t of this.texts) {
      t.texture.dispose()
      t.mat.dispose()
    }
    this.sharedGeometries.length = 0
    this.sharedMaterials.length = 0
    this.root.clear()
  }
}
