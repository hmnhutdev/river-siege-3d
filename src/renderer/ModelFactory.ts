// [LỚP 3A: RENDER] - Nhà máy mô hình 3D Low-Poly Steampunk thay thế GreyboxFactory.
// Tái sử dụng toàn bộ geometry/material, hỗ trợ castShadow/receiveShadow và các nhánh animation.
import * as THREE from 'three'
import type { ArtilleryKind, BuildSlotDef, ShipDef, TrapDef, TurretDef } from '../data/types'

const SLOT_LAND_COLOR = '#22c55e'
const SLOT_WATER_COLOR = '#38bdf8'

export class ModelFactory {
  private readonly geometries = new Map<string, THREE.BufferGeometry>()
  private readonly materials = new Map<string, THREE.Material>()

  // --- Cache helpers --------------------------------------------------------

  private geo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.geometries.get(key)
    if (!g) {
      g = create()
      this.geometries.set(key, g)
    }
    return g
  }

  private std(
    color: string,
    roughness = 0.82,
    metalness = 0.12,
    emissive?: string,
    emissiveIntensity = 0,
  ): THREE.MeshStandardMaterial {
    const key = `std:${color}:${roughness}:${metalness}:${emissive ?? ''}:${emissiveIntensity}`
    let m = this.materials.get(key) as THREE.MeshStandardMaterial | undefined
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        flatShading: true,
        emissive: emissive ? new THREE.Color(emissive) : undefined,
        emissiveIntensity,
      })
      this.materials.set(key, m)
    }
    return m
  }

  private basic(color: string, opacity = 1): THREE.MeshBasicMaterial {
    const key = `basic:${color}:${opacity}`
    let m = this.materials.get(key) as THREE.MeshBasicMaterial | undefined
    if (!m) {
      m = new THREE.MeshBasicMaterial({
        color,
        transparent: opacity < 1,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: opacity >= 1,
      })
      this.materials.set(key, m)
    }
    return m
  }

  /** Vật liệu trắng phát sáng dùng cho chớp trúng đạn 80ms. */
  getFlashMaterial(): THREE.MeshStandardMaterial {
    return this.std('#ffffff', 0.2, 0.0, '#ffffff', 2.4)
  }

  private unitBox(): THREE.BufferGeometry {
    return this.geo('unit-box', () => new THREE.BoxGeometry(1, 1, 1))
  }

  private unitCyl(seg = 8): THREE.BufferGeometry {
    return this.geo(`unit-cyl-${seg}`, () => new THREE.CylinderGeometry(1, 1, 1, seg))
  }

  private unitCone(seg = 4): THREE.BufferGeometry {
    return this.geo(`unit-cone-${seg}`, () => new THREE.ConeGeometry(1, 1, seg))
  }

  private unitSphere(seg = 10): THREE.BufferGeometry {
    return this.geo(`unit-sphere-${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(6, seg - 2)))
  }

  private mesh(
    parent: THREE.Object3D,
    g: THREE.BufferGeometry,
    m: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
    rot: [number, number, number] = [0, 0, 0],
    castShadow = true,
    receiveShadow = true,
  ): THREE.Mesh {
    const out = new THREE.Mesh(g, m)
    out.position.set(...pos)
    out.scale.set(...scale)
    out.rotation.set(...rot)
    out.castShadow = castShadow
    out.receiveShadow = receiveShadow
    parent.add(out)
    return out
  }

  private addRedFlag(parent: THREE.Object3D, x: number, y: number, z: number, size = 1): void {
    const poleMat = this.std('#1f2937', 0.6, 0.5)
    const flagMat = this.std('#dc2626', 0.7, 0.05)
    this.mesh(parent, this.unitCyl(6), poleMat, [x, y + 0.45 * size, z], [0.035 * size, 0.9 * size, 0.035 * size])
    this.mesh(
      parent,
      this.unitBox(),
      flagMat,
      [x, y + 0.74 * size, z - 0.22 * size],
      [0.05 * size, 0.28 * size, 0.45 * size],
      [0, 0, 0],
      true,
      false,
    )
  }

  // =========================================================================
  // 1. 5 MẪU THUYỀN ĐỊCH (CỜ ĐỎ) + TÀU CẢM TỬ
  // =========================================================================

  createShip(def: ShipDef): THREE.Group {
    const group = new THREE.Group()
    group.name = `ship:${def.id}`
    const box = this.unitBox()
    const cyl = this.unitCyl(8)
    const cone = this.unitCone(4)

    const wood = this.std('#9a6539', 0.88, 0.05)
    const darkWood = this.std('#6b3f1f', 0.92, 0.04)
    const steel = this.std('#525c6b', 0.5, 0.62)
    const darkSteel = this.std('#2a313c', 0.48, 0.68)
    const brass = this.std('#ca8a04', 0.35, 0.75)
    const crimson = this.std('#991b1b', 0.65, 0.2)

    const paddles: THREE.Object3D[] = []
    const oars: THREE.Object3D[] = []
    const smokeLocalPositions: Array<[number, number, number]> = []

    switch (def.id) {
      case 'scout_skiff': {
        // Xuồng gỗ mũi nhọn + 2 mái chèo + cờ đỏ
        this.mesh(group, box, wood, [0, 0.22, -0.05], [0.92, 0.36, 1.5])
        this.mesh(group, box, darkWood, [0, 0.36, -0.05], [0.72, 0.14, 1.2])
        this.mesh(group, cone, wood, [0, 0.22, 1.02], [0.64, 0.66, 0.64], [Math.PI / 2, Math.PI / 4, 0])
        for (const sx of [-1, 1]) {
          const oar = new THREE.Group()
          oar.position.set(sx * 0.48, 0.32, 0.05)
          this.mesh(oar, box, darkWood, [sx * 0.35, -0.04, 0], [0.75, 0.06, 0.09], [0, 0, -sx * 0.22])
          group.add(oar)
          oars.push(oar)
        }
        this.addRedFlag(group, 0, 0.4, -0.68, 0.85)
        break
      }

      case 'armored_boat': {
        // Thuyền gỗ ốp tấm thép xám, cabin nhỏ, pháo mũi, cờ đỏ
        this.mesh(group, box, darkWood, [0, 0.3, 0], [1.22, 0.56, 2.2])
        this.mesh(group, cone, steel, [0, 0.3, 1.48], [0.88, 0.82, 0.88], [Math.PI / 2, Math.PI / 4, 0])
        // Tấm giáp thép 2 bên hông
        for (const sx of [-1, 1]) {
          this.mesh(group, box, steel, [sx * 0.64, 0.36, 0.05], [0.12, 0.46, 1.95])
        }
        // Cabin bọc thép + pháo mũi
        this.mesh(group, box, steel, [0, 0.78, -0.35], [0.85, 0.5, 0.9])
        this.mesh(group, box, brass, [0, 1.05, -0.35], [0.9, 0.08, 0.94])
        this.mesh(group, cyl, darkSteel, [0, 0.66, 0.78], [0.22, 0.28, 0.22])
        this.mesh(group, cyl, darkSteel, [0, 0.72, 1.15], [0.09, 0.75, 0.09], [Math.PI / 2, 0, 0])
        this.addRedFlag(group, 0, 1.05, -0.7, 0.95)
        break
      }

      case 'steam_gunboat': {
        // Tàu hơi nước: 2 bánh guồng hông xoay được, ống khói cao, tháp pháo trước/sau
        this.mesh(group, box, steel, [0, 0.42, 0], [1.52, 0.72, 2.85])
        this.mesh(group, cone, darkSteel, [0, 0.42, 1.9], [1.08, 1.0, 1.08], [Math.PI / 2, Math.PI / 4, 0])
        this.mesh(group, box, darkWood, [0, 0.8, 0], [1.32, 0.1, 2.5])

        // 2 bánh guồng hông có nan gỗ xoay
        for (const sx of [-1, 1]) {
          const wheel = new THREE.Group()
          wheel.position.set(sx * 0.88, 0.34, -0.1)
          this.mesh(wheel, cyl, brass, [0, 0, 0], [0.46, 0.2, 0.46], [0, 0, Math.PI / 2])
          for (let k = 0; k < 4; k++) {
            this.mesh(wheel, box, wood, [0, 0, 0], [0.26, 0.1, 1.05], [(k * Math.PI) / 4, 0, 0])
          }
          group.add(wheel)
          paddles.push(wheel)
        }

        // Ống khói cao viền đồng
        this.mesh(group, cyl, darkSteel, [0, 1.55, -0.15], [0.24, 1.45, 0.24])
        this.mesh(group, cyl, brass, [0, 2.02, -0.15], [0.29, 0.14, 0.29])
        smokeLocalPositions.push([0, 2.35, -0.15])

        // Tháp pháo trước & sau
        for (const [tz, dir] of [
          [0.95, 1],
          [-0.95, -1],
        ] as Array<[number, number]>) {
          this.mesh(group, cyl, darkSteel, [0, 1.02, tz], [0.34, 0.34, 0.34])
          this.mesh(group, cyl, brass, [0, 1.08, tz + dir * 0.45], [0.1, 0.72, 0.1], [Math.PI / 2, 0, 0])
        }
        this.addRedFlag(group, 0, 1.15, -1.3, 1.05)
        break
      }

      case 'heavy_ironclad': {
        // Thiết giáp hạm thân thép dẹt, mũi phá sóng, 2 tháp pháo đôi
        this.mesh(group, box, darkSteel, [0, 0.44, 0], [2.05, 0.76, 3.65])
        this.mesh(group, box, steel, [0, 0.86, 0], [1.7, 0.18, 3.2])
        // Mũi phá sóng thép nhọn dài
        this.mesh(group, cone, steel, [0, 0.4, 2.48], [1.45, 1.38, 1.45], [Math.PI / 2, Math.PI / 4, 0])
        this.mesh(group, box, brass, [0, 0.48, 2.55], [0.16, 0.52, 1.25])

        // Đài chỉ huy + ống khói đôi thấp
        this.mesh(group, box, steel, [0, 1.25, -0.15], [1.05, 0.65, 0.95])
        this.mesh(group, cyl, darkSteel, [0, 1.85, -0.3], [0.28, 1.0, 0.28])
        this.mesh(group, cyl, brass, [0, 2.25, -0.3], [0.33, 0.14, 0.33])
        smokeLocalPositions.push([0, 2.42, -0.3])

        // 2 tháp pháo nòng đôi (trước & sau)
        for (const [tz, dir] of [
          [1.15, 1],
          [-1.2, -1],
        ] as Array<[number, number]>) {
          this.mesh(group, box, steel, [0, 1.12, tz], [0.78, 0.38, 0.78])
          for (const bx of [-0.17, 0.17]) {
            this.mesh(group, cyl, darkSteel, [bx, 1.16, tz + dir * 0.56], [0.09, 0.95, 0.09], [Math.PI / 2, 0, 0])
          }
        }
        this.addRedFlag(group, 0, 1.55, -0.55, 1.2)
        break
      }

      case 'super_dreadnought': {
        // Boss Siêu Hạm Pháo Đài: cỡ lớn, mũi gai thép, 2 ống khói, 3 tháp pháo nòng đôi
        this.mesh(group, box, darkSteel, [0, 0.62, 0], [2.7, 1.15, 4.9])
        this.mesh(group, box, crimson, [0, 1.22, 0], [2.35, 0.22, 4.4])
        // Mũi phá sóng + 3 gai thép nhô phía trước
        this.mesh(group, cone, darkSteel, [0, 0.58, 3.25], [1.9, 1.75, 1.9], [Math.PI / 2, Math.PI / 4, 0])
        for (const sx of [-0.65, 0, 0.65]) {
          this.mesh(
            group,
            this.unitCone(6),
            brass,
            [sx, 0.55, 3.55 - Math.abs(sx) * 0.6],
            [0.2, 0.95, 0.2],
            [Math.PI / 2, 0, 0],
          )
        }
        // Đài chỉ huy pháo đài trung tâm
        this.mesh(group, box, steel, [0, 1.85, -0.15], [1.65, 1.15, 1.75])
        this.mesh(group, box, brass, [0, 2.48, -0.15], [1.75, 0.14, 1.85])
        // 2 ống khói công nghiệp khổng lồ
        for (const cx of [-0.55, 0.55]) {
          this.mesh(group, cyl, darkSteel, [cx, 2.75, -0.45], [0.3, 1.5, 0.3])
          this.mesh(group, cyl, crimson, [cx, 3.25, -0.45], [0.35, 0.22, 0.35])
          smokeLocalPositions.push([cx, 3.58, -0.45])
        }
        // 3 tháp pháo nòng đôi nổi bật
        const turrets: Array<[number, number, number]> = [
          [0, 1.52, 1.65],
          [0, 2.65, 0.25],
          [0, 1.52, -1.75],
        ]
        for (const [tx, ty, tz] of turrets) {
          const dir = tz < 0 ? -1 : 1
          this.mesh(group, box, steel, [tx, ty, tz], [1.05, 0.46, 1.05])
          this.mesh(group, box, brass, [tx, ty + 0.25, tz], [0.85, 0.08, 0.85])
          for (const bx of [-0.24, 0.24]) {
            this.mesh(group, cyl, darkSteel, [tx + bx, ty + 0.04, tz + dir * 0.72], [0.11, 1.25, 0.11], [Math.PI / 2, 0, 0])
          }
        }
        this.addRedFlag(group, 0, 2.6, -0.85, 1.55)
        break
      }

      default: {
        const [w, h, l] = def.scale
        this.mesh(group, box, this.std(def.color), [0, h / 2, 0], [w, h, l])
        this.addRedFlag(group, 0, h, -l * 0.4, 1)
      }
    }

    // Thanh máu 3D & vòng hiệu ứng làm chậm (chỉ hiện khi cần, tái sử dụng theo pool)
    const hpBarGroup = new THREE.Group()
    const barW = Math.max(1.25, def.scale[0] * 1.15)
    const barH = 0.2
    const hpBarY = Math.max(1.65, def.scale[1] + 1.1)
    hpBarGroup.position.set(0, hpBarY, 0)
    hpBarGroup.visible = false

    const hpBg = new THREE.Mesh(
      this.geo('hp-bg', () => new THREE.PlaneGeometry(1, 1)),
      this.basic('#0f172a', 0.82),
    )
    hpBg.scale.set(barW + 0.12, barH + 0.08, 1)
    hpBg.renderOrder = 15
    hpBg.userData.noFlash = true

    const hpFillMat = new THREE.MeshBasicMaterial({
      color: '#22c55e',
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    })
    const hpFill = new THREE.Mesh(
      this.geo('hp-fill', () => {
        const g = new THREE.PlaneGeometry(1, 1)
        g.translate(0.5, 0, 0) // neo mép trái để scale X thu về bên trái
        return g
      }),
      hpFillMat,
    )
    hpFill.position.set(-barW / 2, 0, 0.01)
    hpFill.scale.set(barW, barH, 1)
    hpFill.renderOrder = 16
    hpFill.userData.noFlash = true
    hpBg.material.depthTest = false

    hpBarGroup.add(hpBg, hpFill)
    group.add(hpBarGroup)

    const slowRing = new THREE.Mesh(
      this.geo('slow-ring', () => new THREE.RingGeometry(0.85, 1.05, 24).rotateX(-Math.PI / 2)),
      this.basic('#38bdf8', 0.72),
    )
    const ringRadius = Math.max(def.scale[0], def.scale[2] * 0.58)
    slowRing.position.set(0, 0.14, 0)
    slowRing.scale.setScalar(ringRadius)
    slowRing.visible = false
    slowRing.userData.noFlash = true
    group.add(slowRing)

    group.userData.paddles = paddles
    group.userData.oars = oars
    group.userData.smokeLocalPositions = smokeLocalPositions
    group.userData.hpBarGroup = hpBarGroup
    group.userData.hpFill = hpFill
    group.userData.hpFillMat = hpFillMat
    group.userData.hpBarWidth = barW
    group.userData.slowRing = slowRing
    return group
  }

  /** Tàu Cảm Tử (phe người chơi): thuyền gỗ chở thùng thuốc nổ phát sáng cam rực. */
  createFireShip(): THREE.Group {
    const group = new THREE.Group()
    group.name = 'fire-ship'
    const box = this.unitBox()
    const cyl = this.unitCyl(8)
    const cone = this.unitCone(4)

    const wood = this.std('#854d0e', 0.88, 0.05)
    const ironBand = this.std('#1f2937', 0.5, 0.65)
    const glowOrange = this.std('#f97316', 0.35, 0.05, '#ff5a00', 2.4)
    const glowYellow = this.std('#fef08a', 0.2, 0.0, '#facc15', 2.8)
    const blueFlag = this.std('#38bdf8', 0.6, 0.05)

    this.mesh(group, box, wood, [0, 0.26, -0.05], [1.15, 0.44, 1.95])
    this.mesh(group, cone, wood, [0, 0.26, 1.28], [0.82, 0.76, 0.82], [Math.PI / 2, Math.PI / 4, 0])

    // 3 thùng thuốc nổ phát sáng cam rực trên boong
    const kegs: Array<[number, number, number]> = [
      [0, 0.66, 0.28],
      [-0.3, 0.62, -0.35],
      [0.3, 0.62, -0.35],
    ]
    for (const [kx, ky, kz] of kegs) {
      this.mesh(group, cyl, glowOrange, [kx, ky, kz], [0.27, 0.56, 0.27])
      this.mesh(group, cyl, ironBand, [kx, ky, kz], [0.29, 0.1, 0.29])
    }
    const flame = this.mesh(group, this.unitSphere(8), glowYellow, [0, 1.05, 0.05], [0.34, 0.42, 0.34], [0, 0, 0], false, false)

    // Cờ xanh dương nhỏ phía sau
    this.mesh(group, cyl, ironBand, [0, 0.72, -0.88], [0.035, 0.75, 0.035])
    this.mesh(group, box, blueFlag, [0, 0.96, -1.08], [0.05, 0.24, 0.38], [0, 0, 0], true, false)

    group.userData.glowMesh = flame
    return group
  }

  // =========================================================================
  // 2. 5 MẪU Ụ SÚNG (TÁCH RÕ: base / turretHead / barrel + TIER 2 & 3)
  // =========================================================================

  createTurret(def: TurretDef): THREE.Group {
    const group = new THREE.Group()
    group.name = `turret:${def.id}`
    const box = this.unitBox()
    const cyl = this.unitCyl(8)

    const wood = this.std('#78350f', 0.9, 0.05)
    const stone = this.std('#57534e', 0.92, 0.05)
    const iron = this.std('#334155', 0.48, 0.65)
    const darkIron = this.std('#1e293b', 0.45, 0.72)
    const copper = this.std('#b45309', 0.36, 0.72)
    const gold = this.std('#facc15', 0.28, 0.85)
    const accent = this.std(def.color, 0.6, 0.3)

    const base = new THREE.Group()
    base.name = 'base'
    const turretHead = new THREE.Group()
    turretHead.name = 'turretHead'
    turretHead.position.y = 0.56
    const barrel = new THREE.Group()
    barrel.name = 'barrel'

    let orb: THREE.Object3D | undefined
    let radar: THREE.Object3D | undefined
    let muzzleZ = 1.35
    let muzzleY = 0.55

    switch (def.id) {
      case 'basic_cannon': {
        // Bệ gỗ chắc chắn viền đồng + nòng gang
        this.mesh(base, cyl, wood, [0, 0.26, 0], [0.95, 0.52, 0.95])
        this.mesh(base, cyl, copper, [0, 0.48, 0], [0.98, 0.1, 0.98])
        this.mesh(turretHead, box, wood, [0, 0.28, -0.05], [0.92, 0.5, 0.96])
        this.mesh(turretHead, box, iron, [0, 0.56, -0.05], [0.68, 0.22, 0.72])
        // Nòng gang + vòng đồng đầu nòng
        this.mesh(barrel, cyl, darkIron, [0, 0.42, 0.65], [0.19, 1.35, 0.19], [Math.PI / 2, 0, 0])
        this.mesh(barrel, cyl, copper, [0, 0.42, 1.28], [0.24, 0.14, 0.24], [Math.PI / 2, 0, 0])
        muzzleZ = 1.4
        muzzleY = 0.42
        break
      }

      case 'rocket_turret': {
        // Bệ thép + giàn phóng 4 ống đầu đỏ + radar mini xoay
        this.mesh(base, cyl, iron, [0, 0.26, 0], [0.96, 0.52, 0.96])
        this.mesh(turretHead, box, darkIron, [0, 0.3, -0.05], [0.95, 0.56, 0.92])
        const redTip = this.std('#ef4444', 0.5, 0.2, '#b91c1c', 0.35)
        const offsets: Array<[number, number]> = [
          [-0.22, 0.25],
          [0.22, 0.25],
          [-0.22, 0.6],
          [0.22, 0.6],
        ]
        for (const [ox, oy] of offsets) {
          this.mesh(barrel, cyl, accent, [ox, oy, 0.48], [0.14, 1.05, 0.14], [Math.PI / 2, 0, 0])
          this.mesh(barrel, this.unitCone(6), redTip, [ox, oy, 1.08], [0.15, 0.28, 0.15], [Math.PI / 2, 0, 0])
        }
        // Radar mini trên nóc
        radar = new THREE.Group()
        radar.position.set(0, 0.78, -0.25)
        this.mesh(radar, cyl, copper, [0, 0.12, 0], [0.07, 0.26, 0.07])
        this.mesh(radar, box, gold, [0, 0.28, 0.06], [0.55, 0.26, 0.08], [-0.35, 0, 0])
        turretHead.add(radar)
        muzzleZ = 1.22
        muzzleY = 0.45
        break
      }

      case 'mortar': {
        // Bệ đá/thép chắc chắn + nòng cối to chếch lên trời
        this.mesh(base, cyl, stone, [0, 0.28, 0], [1.08, 0.56, 1.08])
        this.mesh(base, cyl, iron, [0, 0.52, 0], [0.92, 0.12, 0.92])
        this.mesh(turretHead, box, iron, [0, 0.28, 0], [1.0, 0.46, 0.92])
        // Nòng cối dày chếch lên 42 độ
        barrel.position.set(0, 0.45, 0.05)
        this.mesh(barrel, cyl, darkIron, [0, 0.38, 0.34], [0.36, 1.15, 0.36], [Math.PI / 4, 0, 0])
        this.mesh(barrel, cyl, copper, [0, 0.76, 0.72], [0.42, 0.16, 0.42], [Math.PI / 4, 0, 0])
        muzzleZ = 0.85
        muzzleY = 1.25
        break
      }

      case 'tesla_tower': {
        // Bệ cách điện + cuộn dây đồng xoắn ốc + quả cầu năng lượng xanh phát sáng
        this.mesh(base, cyl, darkIron, [0, 0.28, 0], [0.95, 0.56, 0.95])
        this.mesh(turretHead, cyl, iron, [0, 0.52, 0], [0.22, 1.05, 0.22])
        // 3 vòng đồng cuộn Tesla
        const torusGeo = this.geo('tesla-coil', () => new THREE.TorusGeometry(0.48, 0.085, 6, 14).rotateX(Math.PI / 2))
        for (let i = 0; i < 3; i++) {
          const coil = this.mesh(turretHead, torusGeo, copper, [0, 0.25 + i * 0.28, 0], [1 - i * 0.14, 1, 1 - i * 0.14])
          coil.receiveShadow = false
        }
        // Quả cầu năng lượng phát sáng xanh dương (xoay/nhấp nháy trong idle)
        const orbMat = this.std('#38bdf8', 0.15, 0.1, '#0ea5e9', 2.4)
        orb = this.mesh(turretHead, this.geo('tesla-orb', () => new THREE.OctahedronGeometry(0.36, 1)), orbMat, [0, 1.28, 0], [1, 1, 1], [0, 0, 0], false, false)
        // Cọc phát tia ở barrel
        this.mesh(barrel, cyl, copper, [0, 1.28, 0.36], [0.06, 0.42, 0.06], [Math.PI / 2, 0, 0])
        muzzleZ = 0.55
        muzzleY = 1.28
        break
      }

      case 'railgun': {
        // Đại pháo tối tân: 2 thanh railgun dài phát sáng cam ở khe nòng
        this.mesh(base, cyl, darkIron, [0, 0.28, 0], [1.04, 0.56, 1.04])
        this.mesh(base, cyl, gold, [0, 0.52, 0], [1.08, 0.1, 1.08])
        this.mesh(turretHead, box, iron, [0, 0.34, -0.15], [1.02, 0.62, 1.1])
        this.mesh(turretHead, box, copper, [0, 0.68, -0.25], [0.76, 0.16, 0.72])
        const railGlow = this.std('#fb923c', 0.2, 0.1, '#f97316', 2.5)
        for (const sx of [-0.18, 0.18]) {
          this.mesh(barrel, box, darkIron, [sx, 0.46, 0.92], [0.13, 0.22, 1.85])
        }
        // Khe năng lượng cam rực ở giữa 2 thanh ray
        this.mesh(barrel, box, railGlow, [0, 0.46, 0.92], [0.1, 0.1, 1.75], [0, 0, 0], false, false)
        muzzleZ = 1.9
        muzzleY = 0.46
        break
      }

      default: {
        this.mesh(base, cyl, iron, [0, 0.25, 0], [0.85, 0.5, 0.85])
        this.mesh(turretHead, box, accent, [0, 0.35, 0], [0.9, 0.65, 0.9])
        this.mesh(barrel, box, darkIron, [0, 0.45, 0.65], [0.24, 0.24, 1.2])
      }
    }

    turretHead.add(barrel)

    // --- Chi tiết Nâng cấp Cấp 2 (giáp viền đồng & phụ kiện) ---
    const tier2 = new THREE.Group()
    tier2.name = 'tier-2'
    for (const sx of [-1, 1]) {
      this.mesh(tier2, box, copper, [sx * 0.58, 0.32, -0.04], [0.16, 0.48, 0.86])
    }
    this.mesh(tier2, cyl, copper, [0, 0.04, 0], [0.98, 0.14, 0.98])
    tier2.visible = false
    turretHead.add(tier2)

    // --- Chi tiết Nâng cấp Cấp 3 (viền vàng kim loại + lõi phát sáng nổi bật) ---
    const tier3 = new THREE.Group()
    tier3.name = 'tier-3'
    const tier3Glow = this.std('#fde047', 0.2, 0.2, '#f59e0b', 2.2)
    this.mesh(tier3, box, gold, [0, 0.78, -0.18], [0.56, 0.16, 0.56])
    for (const sx of [-1, 1]) {
      this.mesh(tier3, box, gold, [sx * 0.66, 0.36, -0.04], [0.1, 0.56, 0.62])
      this.mesh(tier3, box, tier3Glow, [sx * 0.72, 0.36, -0.04], [0.06, 0.22, 0.42], [0, 0, 0], false, false)
    }
    tier3.visible = false
    turretHead.add(tier3)

    group.add(base, turretHead)
    group.userData.base = base
    group.userData.turretHead = turretHead
    group.userData.head = turretHead
    group.userData.barrel = barrel
    group.userData.barrelBaseZ = barrel.position.z
    group.userData.muzzleLocalPos = new THREE.Vector3(0, muzzleY, muzzleZ)
    group.userData.tier2 = tier2
    group.userData.tier3 = tier3
    group.userData.orb = orb
    group.userData.radar = radar
    return group
  }

  // =========================================================================
  // 3. 5 MẪU BẪY SÔNG (WATER TRAPS)
  // =========================================================================

  createTrap(def: TrapDef): THREE.Group {
    const group = new THREE.Group()
    group.name = `trap:${def.id}`
    const box = this.unitBox()
    const cyl = this.unitCyl(8)
    const cone = this.unitCone(5)

    const iron = this.std('#1f2937', 0.45, 0.72)
    const steel = this.std('#475569', 0.48, 0.68)
    const wood = this.std('#78350f', 0.9, 0.05)
    const copper = this.std('#b45309', 0.38, 0.72)

    switch (def.id) {
      case 'naval_mine': {
        // Mìn nổi thủy lôi: cầu gai đen + chấm đỏ nhấp nháy
        const mineSphere = this.geo('mine-ico', () => new THREE.IcosahedronGeometry(0.58, 1))
        this.mesh(group, mineSphere, iron, [0, 0.16, 0])
        const dirs: Array<[number, number, number]> = [
          [1, 0.35, 0],
          [-1, 0.35, 0],
          [0, 0.35, 1],
          [0, 0.35, -1],
          [0.7, 0.7, 0.7],
          [-0.7, 0.7, -0.7],
        ]
        for (const [dx, dy, dz] of dirs) {
          const spike = this.mesh(group, cone, steel, [dx * 0.56, 0.16 + dy * 0.56, dz * 0.56], [0.11, 0.32, 0.11])
          spike.lookAt(dx * 2, 0.16 + dy * 2, dz * 2)
          spike.rotateX(Math.PI / 2)
        }
        const blinkMat = new THREE.MeshStandardMaterial({
          color: '#ef4444',
          emissive: new THREE.Color('#ff1e1e'),
          emissiveIntensity: 2.2,
          roughness: 0.25,
        })
        const beacon = this.mesh(group, this.unitSphere(8), blinkMat, [0, 0.82, 0], [0.16, 0.16, 0.16], [0, 0, 0], false, false)
        group.userData.blinkMesh = beacon
        break
      }

      case 'chain_barrier': {
        // Xích sắt chắn sông: 2 trụ tời 2 bên + dây xích vắt ngang
        for (const sx of [-1.45, 1.45]) {
          this.mesh(group, cyl, wood, [sx, 0.45, 0], [0.24, 1.1, 0.24])
          this.mesh(group, cyl, copper, [sx, 0.85, 0], [0.3, 0.22, 0.3])
        }
        const linkGeo = this.geo('chain-link', () => new THREE.TorusGeometry(0.18, 0.055, 5, 10))
        for (let i = -5; i <= 5; i++) {
          const x = i * 0.26
          const sag = Math.cos((i / 5) * (Math.PI / 2)) * 0.25
          this.mesh(group, linkGeo, steel, [x, 0.52 - sag, 0], [1, 1, 1], [i % 2 === 0 ? 0 : Math.PI / 2, 0, 0])
        }
        break
      }

      case 'submerged_spikes': {
        // Bẫy cọc ngầm: cụm cọc nhọn + thùng gỗ nổi
        const offsets: Array<[number, number, number]> = [
          [0, 0, 1.1],
          [0.85, 0.55, 0.95],
          [-0.82, 0.48, 1.0],
          [0.52, -0.78, 0.9],
          [-0.6, -0.75, 1.05],
          [0.1, 0.92, 0.85],
        ]
        for (const [ox, oz, h] of offsets) {
          this.mesh(group, cone, wood, [ox, h * 0.35, oz], [0.2, h, 0.2], [oz * 0.15, 0, -ox * 0.15])
          this.mesh(group, cone, steel, [ox, h * 0.72, oz], [0.1, 0.32, 0.1], [oz * 0.15, 0, -ox * 0.15])
        }
        // Thùng gỗ nổi cảnh báo
        this.mesh(group, cyl, wood, [-0.25, 0.12, 0.2], [0.28, 0.55, 0.28], [0.35, 0.5, 1.2])
        break
      }

      case 'harpoon_station': {
        // Trạm phóng Harpoon: sàn gỗ cọc + nỏ lớn
        for (const sx of [-0.95, 0.95]) {
          for (const sz of [-0.95, 0.95]) {
            this.mesh(group, cyl, wood, [sx, 0.15, sz], [0.14, 1.1, 0.14])
          }
        }
        this.mesh(group, box, wood, [0, 0.55, 0], [2.1, 0.16, 2.1])
        this.mesh(group, cyl, copper, [0, 0.82, 0], [0.25, 0.42, 0.25])
        // Cánh nỏ lớn + mũi lao thép
        this.mesh(group, box, copper, [0, 1.08, 0.1], [1.7, 0.12, 0.16])
        this.mesh(group, box, wood, [0, 1.04, 0], [0.18, 0.14, 1.2])
        this.mesh(group, cyl, steel, [0, 1.14, 0.45], [0.06, 1.35, 0.06], [Math.PI / 2, 0, 0])
        this.mesh(group, cone, steel, [0, 1.14, 1.18], [0.14, 0.32, 0.14], [Math.PI / 2, 0, 0])
        break
      }

      case 'torpedo_launcher': {
        // Trạm phóng Ngư lôi: ống phóng thép đôi nửa chìm + đầu đạn đỏ
        const redWarhead = this.std('#ef4444', 0.45, 0.2)
        this.mesh(group, box, steel, [0, 0.16, 0], [1.65, 0.46, 1.45])
        this.mesh(group, box, copper, [0, 0.45, -0.2], [0.75, 0.26, 0.6])
        for (const sx of [-0.42, 0.42]) {
          this.mesh(group, cyl, iron, [sx, 0.24, 0.25], [0.24, 1.65, 0.24], [Math.PI / 2, 0, 0])
          this.mesh(group, this.unitSphere(8), redWarhead, [sx, 0.24, 1.08], [0.19, 0.19, 0.24])
        }
        break
      }

      default: {
        this.mesh(group, cyl, this.std(def.color), [0, 0.2, 0], [0.8, 0.4, 0.8])
      }
    }

    return group
  }

  // =========================================================================
  // 4. Ô ĐẶT SÚNG / BẪY & ĐẠN
  // =========================================================================

  createBuildSlot(slot: BuildSlotDef): THREE.Group {
    const group = new THREE.Group()
    group.name = `slot:${slot.id}`
    group.userData.slotId = slot.id
    group.position.set(slot.position[0], slot.position[1], slot.position[2])

    const isLand = slot.type === 'land'
    const color = isLand ? SLOT_LAND_COLOR : SLOT_WATER_COLOR

    if (isLand) {
      // Bệ đá viền đồng chìm khít vào mặt đất cao y = 1
      this.mesh(
        group,
        this.geo('slot-pedestal', () => new THREE.CylinderGeometry(1.32, 1.52, 0.32, 12)),
        this.std('#57534e', 0.9, 0.08),
        [0, -0.08, 0],
        [1, 1, 1],
        [0, 0, 0],
        false,
        true,
      )
      this.mesh(
        group,
        this.geo('slot-brass-rim', () => new THREE.TorusGeometry(1.32, 0.06, 6, 20).rotateX(Math.PI / 2)),
        this.std('#b45309', 0.38, 0.72),
        [0, 0.08, 0],
        [1, 1, 1],
        [0, 0, 0],
        false,
        true,
      )
    }

    const ringY = isLand ? 0.09 : 0.15
    const discY = isLand ? 0.08 : 0.14

    const ring = new THREE.Mesh(
      this.geo('slot-ring', () => new THREE.RingGeometry(0.95, 1.28, 32).rotateX(-Math.PI / 2)),
      this.basic(color, 0.85),
    )
    ring.position.y = ringY
    group.add(ring)

    const disc = new THREE.Mesh(
      this.geo('slot-disc', () => new THREE.CircleGeometry(0.95, 32).rotateX(-Math.PI / 2)),
      this.basic(color, 0.2),
    )
    disc.position.y = discY
    group.add(disc)

    // Vùng click vô hình (to hơn vòng nhìn thấy) cho Raycaster
    const hit = new THREE.Mesh(
      this.geo('slot-hit', () => new THREE.CylinderGeometry(1.8, 1.8, 3.2, 12)),
      this.hitMaterial(),
    )
    hit.position.y = 0.55
    hit.name = 'slot-hit'
    group.add(hit)

    return group
  }

  private hitMaterial(): THREE.MeshBasicMaterial {
    let m = this.materials.get('hit') as THREE.MeshBasicMaterial | undefined
    if (!m) {
      m = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
      this.materials.set('hit', m)
    }
    return m
  }

  createProjectile(def: TurretDef): THREE.Group {
    const group = new THREE.Group()
    if (def.id === 'rocket_turret') {
      this.mesh(group, this.unitCyl(6), this.std('#ef4444', 0.4, 0.2, '#f97316', 1.4), [0, 0, 0], [0.14, 0.55, 0.14], [Math.PI / 2, 0, 0], false, false)
    } else if (def.id === 'railgun') {
      this.mesh(group, this.unitBox(), this.basic('#fb923c'), [0, 0, 0], [0.14, 0.14, 0.95], [0, 0, 0], false, false)
    } else if (def.id === 'tesla_tower') {
      this.mesh(group, this.unitSphere(8), this.basic('#38bdf8'), [0, 0, 0], [0.2, 0.2, 0.2], [0, 0, 0], false, false)
    } else {
      const s = 0.22 + def.aoeRadius * 0.045
      this.mesh(
        group,
        this.unitSphere(8),
        this.std(def.id === 'mortar' ? '#f97316' : '#fbbf24', 0.3, 0.3, '#f59e0b', 1.2),
        [0, 0, 0],
        [s, s, s],
        [0, 0, 0],
        false,
        false,
      )
    }
    return group
  }

  createArtilleryShell(kind: ArtilleryKind): THREE.Group {
    const group = new THREE.Group()
    group.name = `artillery:${kind}`
    const coreColor = kind === 'upstream_strike' ? '#fef08a' : '#fb923c'
    const haloColor = kind === 'upstream_strike' ? '#f97316' : '#ef4444'

    this.mesh(group, this.unitSphere(10), this.basic(coreColor), [0, 0, 0], [0.42, 0.42, 0.42], [0, 0, 0], false, false)
    this.mesh(group, this.unitSphere(10), this.basic(haloColor, 0.38), [0, 0, 0], [0.78, 0.78, 0.78], [0, 0, 0], false, false)
    return group
  }

  dispose(): void {
    for (const g of this.geometries.values()) g.dispose()
    for (const m of this.materials.values()) m.dispose()
    this.geometries.clear()
    this.materials.clear()
  }
}
