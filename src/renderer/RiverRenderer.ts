// [LỚP 3A: RENDER] - Địa hình phân tầng cỏ/vách đá, Shader mặt nước GLSL, bến tàu gỗ, 2 Pháo đài và InstancedMesh trang trí.
import * as THREE from 'three'
import type { LevelDef } from '../data/types'
import type { PathPoint } from '../engine/RiverPath'
import { type AnimatedCastle, CastleFactory } from './CastleFactory'
import type { ModelFactory } from './ModelFactory'
import { type BiomePalette, createWaterMaterial } from './WaterShader'

const TERRAIN_W = 68
const TERRAIN_D = 48
const TERRAIN_SEG_X = 96
const TERRAIN_SEG_Z = 68
const WATER_HALF_SINGLE = 2.75
const WATER_HALF_MULTI = 2.15
const BANK_SLOPE_WIDTH = 1.65

/** Bộ sinh số giả ngẫu nhiên cố định theo seed để bố cục cây/đá ổn định theo từng ải. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashString(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export class RiverRenderer {
  readonly root = new THREE.Group()
  /** Các group của ô đặt súng (dùng cho Raycaster; `userData.slotId`). */
  readonly slotGroups: THREE.Group[] = []
  /** Vị trí miệng 2 ống khói Thành A (tọa độ thế giới) để phát khói công nghiệp. */
  readonly castleAChimneyWorldTips: THREE.Vector3[] = []

  private readonly castleFactory = new CastleFactory()
  private readonly waterMaterial: THREE.ShaderMaterial
  private readonly castles: AnimatedCastle[] = []
  private readonly ownedGeometries: THREE.BufferGeometry[] = []
  private readonly ownedMaterials: THREE.Material[] = []

  constructor(
    factory: ModelFactory,
    level: LevelDef,
    sampledPaths: PathPoint[][],
    palette: BiomePalette,
  ) {
    this.root.name = 'river-map'
    this.waterMaterial = createWaterMaterial(palette)
    this.ownedMaterials.push(this.waterMaterial)

    const isMulti = sampledPaths.length > 1
    const waterHalf = isMulti ? WATER_HALF_MULTI : WATER_HALF_SINGLE
    const bankOuter = waterHalf + BANK_SLOPE_WIDTH

    // 1. Địa hình phân tầng (đáy sông -> vách đá -> thảm cỏ trên cao, tự tạo cù lao giữa 2 nhánh)
    this.buildTerrain(level, sampledPaths, waterHalf, bankOuter, palette)

    // 2. Mặt sông GLSL Shader chuyển động cho toàn bộ các nhánh sông
    for (let i = 0; i < sampledPaths.length; i++) {
      const ribbon = this.buildWaterRibbon(sampledPaths[i], (waterHalf + 0.55) * 2, 0.02 + i * 0.002)
      this.root.add(ribbon)
    }

    // 3. Hai pháo đài Steampunk (Thành A & Thành B) + Bến tàu gỗ nhỏ gần 2 đầu sông
    this.buildCastlesAndDocks(level, sampledPaths)

    // 4. Ô đặt ụ súng / bẫy sông
    for (const slot of level.buildSlots) {
      const group = factory.createBuildSlot(slot)
      this.slotGroups.push(group)
      this.root.add(group)
    }

    // 5. Trang trí InstancedMesh (cây thông low-poly, mỏm đá, thùng gỗ) giữ mượt 60FPS
    this.buildInstancedProps(level, sampledPaths, bankOuter, palette)
  }

  /** Cập nhật shader mặt nước & hoạt ảnh nhẹ trên 2 thành (cờ bay, lửa lò rèn). */
  update(elapsedTime: number): void {
    this.waterMaterial.uniforms.uTime.value = elapsedTime
    for (const c of this.castles) {
      for (let i = 0; i < c.flags.length; i++) {
        c.flags[i].rotation.y = Math.sin(elapsedTime * 4.2 + i) * 0.22
      }
      for (const m of c.forgeMaterials) {
        m.emissiveIntensity = 1.9 + Math.sin(elapsedTime * 7.5) * 0.45
      }
    }
  }

  dispose(): void {
    this.castleFactory.dispose()
    for (const g of this.ownedGeometries) g.dispose()
    for (const m of this.ownedMaterials) m.dispose()
    this.ownedGeometries.length = 0
    this.ownedMaterials.length = 0
  }

  // --- Địa hình phân tầng cỏ & vách đá -------------------------------------

  private minDistToPaths(x: number, z: number, sampledPaths: PathPoint[][]): number {
    let bestSq = Infinity
    for (const pts of sampledPaths) {
      // Bước nhảy 2 trên mảng lấy mẫu dày giúp tính nhanh mà vẫn cực chính xác
      for (let i = 0; i < pts.length; i += 2) {
        const dx = x - pts[i][0]
        const dz = z - pts[i][2]
        const d2 = dx * dx + dz * dz
        if (d2 < bestSq) bestSq = d2
      }
    }
    return Math.sqrt(bestSq)
  }

  private buildTerrain(
    level: LevelDef,
    sampledPaths: PathPoint[][],
    waterHalf: number,
    bankOuter: number,
    palette: BiomePalette,
  ): void {
    const geo = new THREE.PlaneGeometry(TERRAIN_W, TERRAIN_D, TERRAIN_SEG_X, TERRAIN_SEG_Z)
    geo.rotateX(-Math.PI / 2)
    this.ownedGeometries.push(geo)

    const pos = geo.attributes.position as THREE.BufferAttribute
    const colors = new Float32Array(pos.count * 3)

    const colGrass = new THREE.Color(palette.grass)
    const colGrassAlt = new THREE.Color(palette.grassAlt)
    const colCliff = new THREE.Color(palette.cliff)
    const colBed = new THREE.Color(palette.riverbed)
    const tmp = new THREE.Color()

    const landSlots = level.buildSlots.filter((s) => s.type === 'land')
    const castleA = level.castleA.position
    const castleB = level.castleB.position

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const dRiver = this.minDistToPaths(x, z, sampledPaths)

      let y: number
      if (dRiver <= waterHalf) {
        // Lòng sông chìm dưới mặt nước y = 0
        y = -0.75
      } else if (dRiver < bankOuter) {
        // Vách đá dốc phân tầng từ lòng sông lên bờ đất / cù lao
        const t = (dRiver - waterHalf) / (bankOuter - waterHalf)
        const smooth = t * t * (3 - 2 * t)
        y = -0.65 + smooth * 1.65
      } else {
        // Bờ đất & cù lao cao hơn mặt nước (y ≈ 1.0), gợn đồi nhẹ ở rìa xa
        const hill =
          (Math.sin(x * 0.22) * Math.cos(z * 0.26) + Math.sin((x + z) * 0.14) * 0.6) * 0.28
        let flatMask = Math.min(1, (dRiver - bankOuter) / 3.0)

        // Làm phẳng quanh các ô đất & 2 thành để đặt công trình khít mặt đất
        const dA = Math.hypot(x - castleA[0], z - castleA[2])
        const dB = Math.hypot(x - castleB[0], z - castleB[2])
        if (dA < 6.5) flatMask *= Math.max(0, (dA - 4.2) / 2.3)
        if (dB < 6.5) flatMask *= Math.max(0, (dB - 4.2) / 2.3)
        for (const s of landSlots) {
          const ds = Math.hypot(x - s.position[0], z - s.position[2])
          if (ds < 3.4) flatMask *= Math.max(0, (ds - 1.8) / 1.6)
        }
        y = 1.0 + Math.max(-0.08, hill) * flatMask
      }

      pos.setY(i, y)

      // Tô màu đỉnh: đáy sông -> vách đá -> thảm cỏ
      if (y < -0.15) {
        tmp.copy(colBed)
      } else if (y < 0.82) {
        const k = Math.max(0, Math.min(1, (y + 0.15) / 0.97))
        tmp.copy(colBed).lerp(colCliff, k * 0.9 + 0.1)
      } else {
        const checker = (Math.sin(x * 0.45) * Math.cos(z * 0.45) + 1) * 0.5
        tmp.copy(colGrass).lerp(colGrassAlt, checker * 0.65)
      }
      colors[i * 3] = tmp.r
      colors[i * 3 + 1] = tmp.g
      colors[i * 3 + 2] = tmp.b
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geo.computeVertexNormals()

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    })
    this.ownedMaterials.push(mat)

    const terrain = new THREE.Mesh(geo, mat)
    terrain.receiveShadow = true
    terrain.castShadow = true
    terrain.name = 'terrain'
    this.root.add(terrain)
  }

  // --- Dải sông GLSL có UV dòng chảy ----------------------------------------

  private buildWaterRibbon(points: PathPoint[], width: number, y: number): THREE.Mesh {
    const n = points.length
    const positions = new Float32Array(n * 2 * 3)
    const normals = new Float32Array(n * 2 * 3)
    const uvs = new Float32Array(n * 2 * 2)
    const half = width / 2
    let accumLen = 0

    for (let i = 0; i < n; i++) {
      if (i > 0) {
        accumLen += Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][2] - points[i - 1][2],
        )
      }
      const prev = points[Math.max(0, i - 1)]
      const next = points[Math.min(n - 1, i + 1)]
      let dx = next[0] - prev[0]
      let dz = next[2] - prev[2]
      const len = Math.hypot(dx, dz) || 1
      dx /= len
      dz /= len
      const nx = -dz
      const nz = dx
      const p = points[i]
      const o = i * 6
      positions.set([p[0] + nx * half, y, p[2] + nz * half, p[0] - nx * half, y, p[2] - nz * half], o)
      normals.set([0, 1, 0, 0, 1, 0], o)

      const uo = i * 4
      uvs[uo] = 0
      uvs[uo + 1] = accumLen
      uvs[uo + 2] = 1
      uvs[uo + 3] = accumLen
    }

    const indices: number[] = []
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    geo.setIndex(indices)
    this.ownedGeometries.push(geo)

    const mesh = new THREE.Mesh(geo, this.waterMaterial)
    mesh.receiveShadow = true
    mesh.name = 'river-water'
    return mesh
  }

  // --- Pháo đài & Bến tàu gỗ -----------------------------------------------

  private buildCastlesAndDocks(level: LevelDef, sampledPaths: PathPoint[][]): void {
    const a = this.castleFactory.createCastleA()
    a.group.position.set(level.castleA.position[0], 0.55, level.castleA.position[2])
    this.root.add(a.group)
    this.castles.push(a)
    for (const tip of a.chimneyTips) {
      this.castleAChimneyWorldTips.push(
        new THREE.Vector3(
          tip.x + a.group.position.x,
          tip.y + a.group.position.y,
          tip.z + a.group.position.z,
        ),
      )
    }

    const b = this.castleFactory.createCastleB()
    b.group.position.set(level.castleB.position[0], 0.55, level.castleB.position[2])
    this.root.add(b.group)
    this.castles.push(b)

    // Bến tàu gỗ nhỏ cạnh đầu nguồn (Thành A) và hạ lưu (Thành B)
    const firstPath = sampledPaths[0]
    if (firstPath && firstPath.length >= 6) {
      const pStart = firstPath[4]
      const pStartNext = firstPath[6]
      const yawA = Math.atan2(pStartNext[0] - pStart[0], pStartNext[2] - pStart[2])
      this.root.add(this.createWoodenDock(pStart[0] + 1.8, pStart[2] - 2.6, yawA + Math.PI / 2))

      const pEnd = firstPath[firstPath.length - 5]
      const pEndPrev = firstPath[firstPath.length - 7]
      const yawB = Math.atan2(pEnd[0] - pEndPrev[0], pEnd[2] - pEndPrev[2])
      this.root.add(this.createWoodenDock(pEnd[0] - 2.2, pEnd[2] + 2.5, yawB - Math.PI / 2))
    }
  }

  private createWoodenDock(x: number, z: number, yaw: number): THREE.Group {
    const group = new THREE.Group()
    group.position.set(x, 0.25, z)
    group.rotation.y = yaw

    const plankGeo = new THREE.BoxGeometry(1.8, 0.14, 0.42)
    const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.35, 6)
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7c4a26', roughness: 0.9, flatShading: true })
    const postMat = new THREE.MeshStandardMaterial({ color: '#4d2c15', roughness: 0.95, flatShading: true })
    this.ownedGeometries.push(plankGeo, postGeo)
    this.ownedMaterials.push(woodMat, postMat)

    for (let i = 0; i < 6; i++) {
      const plank = new THREE.Mesh(plankGeo, woodMat)
      plank.position.set(0, 0.25, (i - 2.5) * 0.48)
      plank.castShadow = true
      plank.receiveShadow = true
      group.add(plank)
    }

    for (const sx of [-0.75, 0.75]) {
      for (const sz of [-1.1, 0, 1.1]) {
        const post = new THREE.Mesh(postGeo, postMat)
        post.position.set(sx, 0.0, sz)
        post.castShadow = true
        group.add(post)
      }
    }
    return group
  }

  // --- Trang trí môi trường bằng InstancedMesh (60FPS) ----------------------

  private buildInstancedProps(
    level: LevelDef,
    sampledPaths: PathPoint[][],
    bankOuter: number,
    palette: BiomePalette,
  ): void {
    const rng = mulberry32(hashString(level.id))

    const isClear = (x: number, z: number, minRiverPad: number, minSlotPad: number): boolean => {
      if (Math.abs(x) > 29.5 || Math.abs(z) > 19.5) return false
      if (this.minDistToPaths(x, z, sampledPaths) < bankOuter + minRiverPad) return false
      if (Math.hypot(x - level.castleA.position[0], z - level.castleA.position[2]) < 6.4) return false
      if (Math.hypot(x - level.castleB.position[0], z - level.castleB.position[2]) < 6.4) return false
      for (const slot of level.buildSlots) {
        if (Math.hypot(x - slot.position[0], z - slot.position[2]) < minSlotPad) return false
      }
      return true
    }

    // 1. Cây thông low-poly (thân + 2 tầng tán InstancedMesh)
    const treePositions: Array<[number, number, number, number]> = []
    for (let attempt = 0; attempt < 420 && treePositions.length < 80; attempt++) {
      const x = (rng() * 2 - 1) * 29.5
      const z = (rng() * 2 - 1) * 19.5
      if (!isClear(x, z, 1.6, 3.2)) continue
      if (treePositions.some(([tx, tz]) => Math.hypot(x - tx, z - tz) < 1.9)) continue
      treePositions.push([x, z, 0.75 + rng() * 0.65, rng() * Math.PI * 2])
    }

    if (treePositions.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.0, 5)
      const coneLowGeo = new THREE.ConeGeometry(0.95, 1.6, 6)
      const coneTopGeo = new THREE.ConeGeometry(0.68, 1.35, 6)
      const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.95, flatShading: true })
      const leafMat = new THREE.MeshStandardMaterial({ color: palette.treeFoliage, roughness: 0.88, flatShading: true })
      this.ownedGeometries.push(trunkGeo, coneLowGeo, coneTopGeo)
      this.ownedMaterials.push(trunkMat, leafMat)

      const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length)
      const leavesLow = new THREE.InstancedMesh(coneLowGeo, leafMat, treePositions.length)
      const leavesTop = new THREE.InstancedMesh(coneTopGeo, leafMat, treePositions.length)
      trunks.castShadow = true
      leavesLow.castShadow = true
      leavesTop.castShadow = true
      leavesLow.receiveShadow = true

      const dummy = new THREE.Object3D()
      treePositions.forEach(([x, z, s, rot], idx) => {
        dummy.position.set(x, 1.0 + 0.45 * s, z)
        dummy.rotation.set(0, rot, 0)
        dummy.scale.set(s, s, s)
        dummy.updateMatrix()
        trunks.setMatrixAt(idx, dummy.matrix)

        dummy.position.set(x, 1.0 + 1.45 * s, z)
        dummy.updateMatrix()
        leavesLow.setMatrixAt(idx, dummy.matrix)

        dummy.position.set(x, 1.0 + 2.35 * s, z)
        dummy.updateMatrix()
        leavesTop.setMatrixAt(idx, dummy.matrix)
      })
      trunks.instanceMatrix.needsUpdate = true
      leavesLow.instanceMatrix.needsUpdate = true
      leavesTop.instanceMatrix.needsUpdate = true
      this.root.add(trunks, leavesLow, leavesTop)
    }

    // 2. Mỏm đá low-poly (InstancedMesh)
    const rockPositions: Array<[number, number, number, number]> = []
    for (let attempt = 0; attempt < 260 && rockPositions.length < 44; attempt++) {
      const x = (rng() * 2 - 1) * 29.0
      const z = (rng() * 2 - 1) * 19.0
      if (!isClear(x, z, 0.7, 2.7)) continue
      rockPositions.push([x, z, 0.45 + rng() * 0.75, rng() * Math.PI * 2])
    }

    if (rockPositions.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(0.7, 0)
      const rockMat = new THREE.MeshStandardMaterial({ color: palette.rock, roughness: 0.92, flatShading: true })
      this.ownedGeometries.push(rockGeo)
      this.ownedMaterials.push(rockMat)

      const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockPositions.length)
      rocks.castShadow = true
      rocks.receiveShadow = true
      const dummy = new THREE.Object3D()
      rockPositions.forEach(([x, z, s, rot], idx) => {
        dummy.position.set(x, 1.0 + 0.25 * s, z)
        dummy.rotation.set(rot * 0.4, rot, rot * 0.2)
        dummy.scale.set(s * 1.2, s * 0.75, s)
        dummy.updateMatrix()
        rocks.setMatrixAt(idx, dummy.matrix)
      })
      rocks.instanceMatrix.needsUpdate = true
      this.root.add(rocks)
    }

    // 3. Thùng gỗ tiếp tế trang trí (InstancedMesh)
    const cratePositions: Array<[number, number, number]> = []
    for (let attempt = 0; attempt < 180 && cratePositions.length < 22; attempt++) {
      const x = (rng() * 2 - 1) * 27.5
      const z = (rng() * 2 - 1) * 17.5
      if (!isClear(x, z, 1.2, 2.8)) continue
      cratePositions.push([x, z, rng() * Math.PI])
    }

    if (cratePositions.length > 0) {
      const crateGeo = new THREE.BoxGeometry(0.65, 0.65, 0.65)
      const crateMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.85, flatShading: true })
      this.ownedGeometries.push(crateGeo)
      this.ownedMaterials.push(crateMat)

      const crates = new THREE.InstancedMesh(crateGeo, crateMat, cratePositions.length)
      crates.castShadow = true
      crates.receiveShadow = true
      const dummy = new THREE.Object3D()
      cratePositions.forEach(([x, z, rot], idx) => {
        dummy.position.set(x, 1.32, z)
        dummy.rotation.set(0, rot, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        crates.setMatrixAt(idx, dummy.matrix)
      })
      crates.instanceMatrix.needsUpdate = true
      this.root.add(crates)
    }
  }
}
