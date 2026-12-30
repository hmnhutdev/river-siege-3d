// [LỚP 3A: RENDER] - Dựng 2 Pháo đài Steampunk Low-Poly: Thành A (Đế chế phương Bắc) & Thành B (Liên minh phương Nam).
import * as THREE from 'three'

export interface AnimatedCastle {
  group: THREE.Group
  flags: THREE.Object3D[]
  forgeMaterials: THREE.MeshStandardMaterial[]
  chimneyTips: THREE.Vector3[]
}

export class CastleFactory {
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly materials: THREE.Material[] = []

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g)
    return g
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m)
    return m
  }

  private std(color: string, roughness = 0.85, metalness = 0.1, emissive?: string, emissiveIntensity = 0): THREE.MeshStandardMaterial {
    return this.trackMat(
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        flatShading: true,
        emissive: emissive ? new THREE.Color(emissive) : undefined,
        emissiveIntensity,
      }),
    )
  }

  private addMesh(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    scale: [number, number, number] = [1, 1, 1],
    rot: [number, number, number] = [0, 0, 0],
    cast = true,
    receive = true,
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(...pos)
    m.scale.set(...scale)
    m.rotation.set(...rot)
    m.castShadow = cast
    m.receiveShadow = receive
    parent.add(m)
    return m
  }

  /**
   * Thành A (Đế chế phương Bắc): Tường đá xám đen, tháp canh, cờ đỏ,
   * 2 ống khói công nghiệp và ánh lửa lò rèn phát sáng ấm.
   */
  createCastleA(): AnimatedCastle {
    const group = new THREE.Group()
    group.name = 'castle-A'
    const flags: THREE.Object3D[] = []
    const forgeMaterials: THREE.MeshStandardMaterial[] = []
    const chimneyTips: THREE.Vector3[] = []

    const box = this.trackGeo(new THREE.BoxGeometry(1, 1, 1))
    const cyl = this.trackGeo(new THREE.CylinderGeometry(1, 1, 1, 8))
    const cone = this.trackGeo(new THREE.ConeGeometry(1, 1, 6))

    const darkStone = this.std('#2d333b', 0.92, 0.08)
    const wallTrim = this.std('#444c56', 0.85, 0.15)
    const ironRoof = this.std('#1c2128', 0.55, 0.55)
    const brassMat = this.std('#b45309', 0.4, 0.7)
    const redFlag = this.std('#dc2626', 0.7, 0.05)
    const forgeGlow = this.std('#ff6b00', 0.4, 0.1, '#ff5500', 2.2)
    forgeMaterials.push(forgeGlow)

    // Bệ nền đá vững chắc
    this.addMesh(group, box, wallTrim, [0, 0.5, 0], [7.4, 1.0, 7.4])
    // Khối thành chính
    this.addMesh(group, box, darkStone, [0, 2.3, 0], [6.4, 2.8, 6.4])
    // Tường răng cưa bao quanh
    for (let i = -2.4; i <= 2.4; i += 1.2) {
      this.addMesh(group, box, wallTrim, [i, 4.0, 3.0], [0.55, 0.6, 0.45])
      this.addMesh(group, box, wallTrim, [i, 4.0, -3.0], [0.55, 0.6, 0.45])
      this.addMesh(group, box, wallTrim, [3.0, 4.0, i], [0.45, 0.6, 0.55])
      this.addMesh(group, box, wallTrim, [-3.0, 4.0, i], [0.45, 0.6, 0.55])
    }

    // 4 tháp canh góc có mái sắt nhọn
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addMesh(group, cyl, darkStone, [sx * 3.1, 3.0, sz * 3.1], [1.05, 5.4, 1.05])
        this.addMesh(group, cyl, brassMat, [sx * 3.1, 5.4, sz * 3.1], [1.14, 0.25, 1.14])
        this.addMesh(group, cone, ironRoof, [sx * 3.1, 6.6, sz * 3.1], [1.3, 2.0, 1.3])
      }
    }

    // Pháo đài trung tâm + cột cờ đỏ
    this.addMesh(group, box, wallTrim, [0, 4.8, 0], [3.2, 2.6, 3.2])
    this.addMesh(group, cyl, ironRoof, [0, 7.2, 0], [0.1, 2.6, 0.1])
    const flag = this.addMesh(group, box, redFlag, [0.75, 8.0, 0], [1.4, 0.75, 0.08], [0, 0, 0], true, false)
    flags.push(flag)

    // 2 ống khói công nghiệp cao
    const chimneys: Array<[number, number]> = [
      [-1.3, -1.6],
      [1.3, -1.6],
    ]
    for (const [cx, cz] of chimneys) {
      this.addMesh(group, cyl, ironRoof, [cx, 5.2, cz], [0.52, 5.6, 0.52])
      this.addMesh(group, cyl, brassMat, [cx, 6.6, cz], [0.62, 0.25, 0.62])
      this.addMesh(group, cyl, wallTrim, [cx, 8.05, cz], [0.64, 0.35, 0.64])
      chimneyTips.push(new THREE.Vector3(cx, 8.3, cz))
    }

    // Cửa lò rèn phát sáng cam hướng về phía sông (+X/+Z)
    this.addMesh(group, box, ironRoof, [2.1, 1.9, 3.18], [1.9, 1.7, 0.22])
    this.addMesh(group, box, forgeGlow, [2.1, 1.85, 3.26], [1.35, 1.15, 0.14], [0, 0, 0], false, false)
    this.addMesh(group, box, ironRoof, [3.18, 1.9, 1.8], [0.22, 1.7, 1.9])
    this.addMesh(group, box, forgeGlow, [3.26, 1.85, 1.8], [0.14, 1.15, 1.35], [0, 0, 0], false, false)

    // Ánh lửa lò rèn ấm tỏa nhẹ xung quanh Thành A
    const forgeLight = new THREE.PointLight('#ff6a1a', 14, 15, 1.8)
    forgeLight.position.set(2.8, 2.4, 2.8)
    group.add(forgeLight)

    return { group, flags, forgeMaterials, chimneyTips }
  }

  /**
   * Thành B (Liên minh phương Nam): Tường đá sáng, mái ngói xanh dương,
   * tháp pháo phòng thủ có viền đồng và cổng cảng gỗ hướng ra sông.
   */
  createCastleB(): AnimatedCastle {
    const group = new THREE.Group()
    group.name = 'castle-B'
    const flags: THREE.Object3D[] = []

    const box = this.trackGeo(new THREE.BoxGeometry(1, 1, 1))
    const cyl = this.trackGeo(new THREE.CylinderGeometry(1, 1, 1, 8))
    const cone = this.trackGeo(new THREE.ConeGeometry(1, 1, 6))

    const lightStone = this.std('#d6d3d1', 0.85, 0.05)
    const trimStone = this.std('#a8a29e', 0.88, 0.06)
    const blueRoof = this.std('#2563eb', 0.65, 0.12)
    const woodMat = this.std('#78350f', 0.9, 0.04)
    const brassMat = this.std('#d97706', 0.35, 0.72)
    const ironMat = this.std('#334155', 0.5, 0.6)
    const blueFlag = this.std('#38bdf8', 0.6, 0.08)

    // Bệ đá nền sáng
    this.addMesh(group, box, trimStone, [0, 0.5, 0], [7.4, 1.0, 7.4])
    // Thân thành đá sáng
    this.addMesh(group, box, lightStone, [0, 2.2, 0], [6.4, 2.6, 6.4])
    // Tường răng cưa
    for (let i = -2.4; i <= 2.4; i += 1.2) {
      this.addMesh(group, box, lightStone, [i, 3.8, 3.0], [0.55, 0.55, 0.45])
      this.addMesh(group, box, lightStone, [i, 3.8, -3.0], [0.55, 0.55, 0.45])
      this.addMesh(group, box, lightStone, [3.0, 3.8, i], [0.45, 0.55, 0.55])
      this.addMesh(group, box, lightStone, [-3.0, 3.8, i], [0.45, 0.55, 0.55])
    }

    // 4 tháp tròn đá sáng + mái ngói xanh dương + viền đồng
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.addMesh(group, cyl, lightStone, [sx * 3.1, 2.9, sz * 3.1], [1.05, 5.0, 1.05])
        this.addMesh(group, cyl, brassMat, [sx * 3.1, 5.2, sz * 3.1], [1.14, 0.22, 1.14])
        this.addMesh(group, cone, blueRoof, [sx * 3.1, 6.4, sz * 3.1], [1.35, 2.1, 1.35])
      }
    }

    // Tháp pháo phòng thủ trung tâm + 2 nòng đại bác lớn chĩa về thượng nguồn (-X/-Z)
    this.addMesh(group, box, lightStone, [0, 4.6, 0], [3.4, 2.4, 3.4])
    this.addMesh(group, cone, blueRoof, [0, 6.7, 0], [2.5, 2.1, 2.5], [0, Math.PI / 4, 0])

    // Cặp đại bác tầm xa trên nóc Thành B
    this.addMesh(group, cyl, ironMat, [-1.2, 4.3, -1.6], [0.24, 2.2, 0.24], [Math.PI / 3, 0, Math.PI / 4])
    this.addMesh(group, cyl, ironMat, [-1.8, 4.3, -1.0], [0.24, 2.2, 0.24], [Math.PI / 3, 0, Math.PI / 4])

    // Cờ hiệu xanh dương trên đỉnh tháp
    this.addMesh(group, cyl, brassMat, [0, 8.2, 0], [0.09, 1.8, 0.09])
    const flag = this.addMesh(group, box, blueFlag, [0.7, 8.75, 0], [1.35, 0.7, 0.08], [0, 0, 0], true, false)
    flags.push(flag)

    // Cổng cảng gỗ lớn hướng ra dòng sông (-X/-Z)
    this.addMesh(group, box, trimStone, [-3.22, 2.0, -1.2], [0.35, 2.4, 2.5])
    this.addMesh(group, box, woodMat, [-3.32, 1.85, -1.2], [0.2, 2.0, 1.8])
    this.addMesh(group, box, brassMat, [-3.4, 1.85, -1.2], [0.08, 0.16, 1.8])
    this.addMesh(group, box, woodMat, [-1.2, 1.85, -3.32], [1.8, 2.0, 0.2])

    return { group, flags, forgeMaterials: [], chimneyTips: [] }
  }

  dispose(): void {
    for (const g of this.geometries) g.dispose()
    for (const m of this.materials) m.dispose()
    this.geometries.length = 0
    this.materials.length = 0
  }
}
