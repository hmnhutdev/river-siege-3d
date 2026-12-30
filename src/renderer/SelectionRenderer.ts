// [LỚP 3A: RENDER] - Vòng chọn ô + vòng tròn tầm bắn 3D bán trong suốt (RingGeometry).
// CHỈ đọc state và thông số từ GameEngine.
import * as THREE from 'three'
import type { BuildItemDef, BuildSlotDef, GameState, Turret } from '../data/types'

const MARKER_COLOR = '#fde047'
const BUILT_RANGE_COLOR = '#38bdf8'
const PREVIEW_RANGE_COLOR = '#ffffff'

export class SelectionRenderer {
  readonly root = new THREE.Group()

  private readonly slots = new Map<string, BuildSlotDef>()
  private readonly itemDefs: Record<string, BuildItemDef>
  private readonly getTurretRange: (turret: Turret) => number
  private readonly marker: THREE.Mesh
  private readonly rangeGroup = new THREE.Group()
  private readonly ringMaterial: THREE.MeshBasicMaterial
  private readonly discMaterial: THREE.MeshBasicMaterial

  constructor(
    slots: BuildSlotDef[],
    itemDefs: Record<string, BuildItemDef>,
    getTurretRange: (turret: Turret) => number,
  ) {
    this.itemDefs = itemDefs
    this.getTurretRange = getTurretRange
    for (const s of slots) this.slots.set(s.id, s)
    this.root.name = 'selection'

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 1.7, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: MARKER_COLOR, side: THREE.DoubleSide }),
    )

    // Vòng tròn tầm bắn 3D bán trong suốt (RingGeometry) + đĩa nền mờ, bán kính 1 rồi scale theo range
    this.ringMaterial = new THREE.MeshBasicMaterial({
      color: BUILT_RANGE_COLOR,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.955, 1, 96).rotateX(-Math.PI / 2),
      this.ringMaterial,
    )

    this.discMaterial = new THREE.MeshBasicMaterial({
      color: BUILT_RANGE_COLOR,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.955, 96).rotateX(-Math.PI / 2),
      this.discMaterial,
    )

    this.rangeGroup.add(disc, ring)
    this.root.add(this.marker, this.rangeGroup)
    this.root.visible = false
  }

  sync(state: Readonly<GameState>): void {
    const slot = state.selectedSlotId ? this.slots.get(state.selectedSlotId) : undefined
    if (!slot) {
      this.root.visible = false
      return
    }
    this.root.visible = true

    const [x, y, z] = slot.position
    this.marker.position.set(x, y + 0.06, z)

    // Ưu tiên ụ súng/bẫy đã xây (dùng tầm bắn thực tế đã nâng cấp), nếu không thì item đang xem trước
    let range = 0
    let isBuilt = false

    const turret = state.turrets.find((t) => t.slotId === slot.id)
    if (turret) {
      range = this.getTurretRange(turret)
      isBuilt = true
    } else {
      const trap = state.traps.find((t) => t.slotId === slot.id)
      if (trap) {
        range = this.itemDefs[trap.defId]?.range ?? 0
        isBuilt = true
      } else if (state.previewItemId) {
        const def = this.itemDefs[state.previewItemId]
        if (def && def.placement === slot.type) range = def.range
      }
    }

    this.rangeGroup.visible = range > 0
    if (range > 0) {
      const color = isBuilt ? BUILT_RANGE_COLOR : PREVIEW_RANGE_COLOR
      this.ringMaterial.color.set(color)
      this.discMaterial.color.set(color)
      this.rangeGroup.position.set(x, y + 0.08, z)
      this.rangeGroup.scale.set(range, 1, range)
    }
  }
}
