// [LỚP 2: SIMULATION] - Toàn bộ logic chiến đấu: ụ súng tìm mục tiêu & bắn,
// đạn bay & gây sát thương, bẫy sông. Pure TypeScript: KHÔNG import three / react / DOM.
import type {
  BuildItemDef,
  GameState,
  Projectile,
  Ship,
  Trap,
  TrapDef,
  TrapStats,
  Turret,
  TurretDef,
  TurretStats,
  Vec3,
} from '../data/types'
import type { EventBus } from './EventBus'

export const TURRET_MAX_LEVEL = 3
export const TURRET_DAMAGE_STEP = 1.35
export const TURRET_RANGE_STEP = 1.1
export const TURRET_COOLDOWN_STEP = 0.9
export const TURRET_UPGRADE_COST_RATE = 0.8
export const TURRET_SELL_REFUND_RATE = 0.7

/** Tính thông số thực tế của ụ súng ở một cấp độ cụ thể (nguồn sự thật duy nhất). */
export function computeTurretStats(def: TurretDef, level: number, totalInvestedGold: number): TurretStats {
  const steps = Math.max(0, level - 1)
  const damage = Math.round(def.damage * Math.pow(TURRET_DAMAGE_STEP, steps))
  const range = Math.round(def.range * Math.pow(TURRET_RANGE_STEP, steps) * 100) / 100
  const cooldown = (1 / def.fireRate) * Math.pow(TURRET_COOLDOWN_STEP, steps)
  const fireRate = 1 / cooldown
  const upgradeCost =
    level < TURRET_MAX_LEVEL ? Math.round(def.cost * TURRET_UPGRADE_COST_RATE * level) : null
  const sellRefund = Math.round(totalInvestedGold * TURRET_SELL_REFUND_RATE)
  return {
    level,
    maxLevel: TURRET_MAX_LEVEL,
    damage,
    range,
    fireRate,
    cooldown,
    upgradeCost,
    sellRefund,
  }
}

/** Tính thông số hiển thị & hoàn tiền bán cho bẫy sông (70% giá mua). */
export function computeTrapStats(def: TrapDef, totalInvestedGold: number): TrapStats {
  return {
    damage: def.damage,
    range: def.range,
    aoeRadius: def.aoeRadius ?? 0,
    slowFactor: def.slowFactor ?? 0,
    consumable: def.consumable,
    sellRefund: Math.round(totalInvestedGold * TURRET_SELL_REFUND_RATE),
  }
}

/** Sát thương tối thiểu (tỉ lệ so với sát thương gốc) khi bị giáp giảm. */
export const MIN_DAMAGE_RATIO = 0.2
/** Thời gian hiệu ứng làm chậm do đạn (giây). */
export const PROJECTILE_SLOW_DURATION = 1.5
/** Thời gian hiệu ứng làm chậm của bẫy được làm mới mỗi frame (giây). */
const TRAP_SLOW_REFRESH = 0.3
/** Chu kỳ gây sát thương của bẫy không tiêu hao (giây). `damage` trong JSON = sát thương mỗi GIÂY. */
export const TRAP_TICK_INTERVAL = 0.5

const HIT_RADIUS = 0.35
const MUZZLE_HEIGHT = 1.4
const TARGET_HEIGHT = 0.5

export interface CombatCallbacks {
  nextUid: () => number
  /** Gọi đúng 1 lần khi thuyền bị phá hủy (hp <= 0). */
  onShipDestroyed: (ship: Ship) => void
}

export class CombatSystem {
  private readonly state: GameState
  private readonly itemDefs: Record<string, BuildItemDef>
  private readonly events: EventBus
  private readonly callbacks: CombatCallbacks

  constructor(
    state: GameState,
    itemDefs: Record<string, BuildItemDef>,
    events: EventBus,
    callbacks: CombatCallbacks,
  ) {
    this.state = state
    this.itemDefs = itemDefs
    this.events = events
    this.callbacks = callbacks
  }

  update(dt: number): void {
    this.updateTurrets(dt)
    this.updateProjectiles(dt)
    this.updateTraps(dt)
  }

  // --- Ụ súng ---------------------------------------------------------------

  private updateTurrets(dt: number): void {
    for (const turret of this.state.turrets) {
      const def = this.itemDefs[turret.defId]
      if (!def || def.placement !== 'land') continue

      const stats = computeTurretStats(def, turret.level, turret.totalInvestedGold)
      turret.cooldown = Math.max(0, turret.cooldown - dt)

      const target = this.findTarget(turret, stats.range)
      turret.targetUid = target ? target.uid : null
      if (!target) continue

      turret.yaw = Math.atan2(target.x - turret.position[0], target.z - turret.position[2])

      if (turret.cooldown <= 0) {
        this.fire(turret, def, stats.damage, target)
        turret.cooldown = stats.cooldown
      }
    }
  }

  /** Chọn mục tiêu trong tầm bắn theo chế độ ưu tiên (`first` | `strongest` | `weakest` | `closest`). */
  private findTarget(turret: Turret, range: number): Ship | null {
    let best: Ship | null = null
    let bestDist = Infinity
    const priority = turret.targetPriority ?? 'first'

    for (const ship of this.state.ships) {
      if (ship.hp <= 0) continue
      const d = Math.hypot(ship.x - turret.position[0], ship.z - turret.position[2])
      if (d > range) continue
      if (!best) {
        best = ship
        bestDist = d
        continue
      }

      let isBetter: boolean
      switch (priority) {
        case 'strongest':
          isBetter = ship.hp > best.hp || (ship.hp === best.hp && ship.t > best.t)
          break
        case 'weakest':
          isBetter = ship.hp < best.hp || (ship.hp === best.hp && ship.t > best.t)
          break
        case 'closest':
          isBetter = d < bestDist || (d === bestDist && ship.t > best.t)
          break
        case 'first':
        default:
          isBetter = ship.t > best.t
          break
      }

      if (isBetter) {
        best = ship
        bestDist = d
      }
    }
    return best
  }

  private fire(turret: Turret, def: TurretDef, damage: number, target: Ship): void {
    const targetPos: Vec3 = [target.x, target.y + TARGET_HEIGHT, target.z]
    let chainTargets: Vec3[] | undefined

    // Ụ Lôi Điện: giật sét lan sang tối đa 2 thuyền địch gần mục tiêu chính
    if (def.id === 'tesla_tower') {
      const chainShips: Ship[] = []
      for (const other of this.state.ships) {
        if (other.uid === target.uid || other.hp <= 0) continue
        const d = Math.hypot(other.x - target.x, other.z - target.z)
        if (d <= 5.5) chainShips.push(other)
        if (chainShips.length >= 2) break
      }
      if (chainShips.length > 0) {
        chainTargets = chainShips.map((sh) => [sh.x, sh.y + TARGET_HEIGHT, sh.z] as Vec3)
        for (const sh of chainShips) {
          this.damageShip(sh, Math.round(damage * 0.45), false, false, turret.uid)
          if (def.slowFactor > 0 && sh.hp > 0) this.applySlow(sh, def.slowFactor, PROJECTILE_SLOW_DURATION)
        }
      }
    }

    const p = this.acquireProjectile()
    const sx = turret.position[0]
    const sy = turret.position[1] + MUZZLE_HEIGHT
    const sz = turret.position[2]
    p.turretUid = turret.uid
    p.turretDefId = def.id
    p.startPos[0] = sx
    p.startPos[1] = sy
    p.startPos[2] = sz
    p.position[0] = sx
    p.position[1] = sy
    p.position[2] = sz
    p.targetUid = target.uid
    p.targetPos[0] = targetPos[0]
    p.targetPos[1] = targetPos[1]
    p.targetPos[2] = targetPos[2]
    p.speed = def.projectileSpeed
    p.arcHeight = def.id === 'mortar' ? 6.2 : 0
    p.progress = 0
    p.totalDistance = Math.max(0.5, Math.hypot(targetPos[0] - sx, targetPos[2] - sz))
    p.damage = damage
    p.aoeRadius = def.aoeRadius
    p.armorPierce = def.armorPierce ?? false
    p.slowFactor = def.slowFactor
    p.active = true

    this.events.emit('TURRET_FIRE', {
      turretUid: turret.uid,
      turretDefId: def.id,
      turret,
      targetUid: target.uid,
      targetPos,
      chainTargets,
    })
  }

  /** Object pooling: tái sử dụng đạn đã hết hiệu lực. */
  private acquireProjectile(): Projectile {
    for (const p of this.state.projectiles) if (!p.active) return p
    const p: Projectile = {
      uid: this.callbacks.nextUid(),
      turretUid: 0,
      turretDefId: '',
      startPos: [0, 0, 0],
      position: [0, 0, 0],
      targetUid: 0,
      targetPos: [0, 0, 0],
      speed: 0,
      arcHeight: 0,
      progress: 0,
      totalDistance: 1,
      damage: 0,
      aoeRadius: 0,
      armorPierce: false,
      slowFactor: 0,
      active: false,
    }
    this.state.projectiles.push(p)
    return p
  }

  // --- Đạn ------------------------------------------------------------------

  private updateProjectiles(dt: number): void {
    const ships = this.state.ships
    for (const p of this.state.projectiles) {
      if (!p.active) continue

      // Đạn tự dẫn: bám theo mục tiêu còn sống
      let target: Ship | null = null
      for (const s of ships) {
        if (s.uid === p.targetUid && s.hp > 0) {
          target = s
          break
        }
      }
      if (target) {
        p.targetPos[0] = target.x
        p.targetPos[1] = target.y + TARGET_HEIGHT
        p.targetPos[2] = target.z
      }

      // Pháo cối bay theo quỹ đạo vòng cung parabol
      if (p.arcHeight > 0) {
        p.progress += (p.speed * dt) / Math.max(1, p.totalDistance)
        if (p.progress >= 1) {
          p.position[0] = p.targetPos[0]
          p.position[1] = p.targetPos[1]
          p.position[2] = p.targetPos[2]
          this.impact(p, target)
          p.active = false
        } else {
          const u = p.progress
          const baseY = p.startPos[1] + (p.targetPos[1] - p.startPos[1]) * u
          p.position[0] = p.startPos[0] + (p.targetPos[0] - p.startPos[0]) * u
          p.position[1] = baseY + 4 * p.arcHeight * u * (1 - u)
          p.position[2] = p.startPos[2] + (p.targetPos[2] - p.startPos[2]) * u
        }
        continue
      }

      const dx = p.targetPos[0] - p.position[0]
      const dy = p.targetPos[1] - p.position[1]
      const dz = p.targetPos[2] - p.position[2]
      const dist = Math.hypot(dx, dy, dz)
      const step = p.speed * dt

      if (dist <= step + HIT_RADIUS) {
        this.impact(p, target)
        p.active = false
      } else {
        const k = step / dist
        p.position[0] += dx * k
        p.position[1] += dy * k
        p.position[2] += dz * k
      }
    }
  }

  private impact(p: Projectile, target: Ship | null): void {
    if (p.aoeRadius > 0) {
      for (const ship of this.state.ships) {
        if (ship.hp <= 0) continue
        const d = Math.hypot(ship.x - p.targetPos[0], ship.z - p.targetPos[2])
        if (d <= p.aoeRadius) this.hitShip(ship, p)
      }
    } else if (target) {
      this.hitShip(target, p)
    }
  }

  private hitShip(ship: Ship, p: Projectile): void {
    const isCrit = p.armorPierce || p.damage >= 200
    this.damageShip(ship, p.damage, p.armorPierce, isCrit, p.turretUid)
    if (p.slowFactor > 0 && ship.hp > 0) this.applySlow(ship, p.slowFactor, PROJECTILE_SLOW_DURATION)
  }

  // --- Bẫy sông -------------------------------------------------------------

  private updateTraps(dt: number): void {
    const traps = this.state.traps
    if (traps.length === 0) return

    const remaining: Trap[] = []
    for (const trap of traps) {
      const def = this.itemDefs[trap.defId]
      if (!def || def.placement !== 'water') {
        remaining.push(trap)
        continue
      }

      const inRange = this.shipsWithin(trap.position[0], trap.position[2], def.range)

      if (def.consumable) {
        if (inRange.length === 0) {
          remaining.push(trap)
          continue
        }
        this.explodeMine(trap, def)
        continue // mìn nổ 1 lần rồi biến mất
      }

      // Bẫy không tiêu hao: làm chậm liên tục + gây sát thương theo chu kỳ
      const slow = def.slowFactor ?? 0
      if (slow > 0) for (const ship of inRange) this.applySlow(ship, slow, TRAP_SLOW_REFRESH)

      trap.tickTimer -= dt
      if (trap.tickTimer <= 0 && inRange.length > 0) {
        const perTick = def.damage * TRAP_TICK_INTERVAL
        const hitRadius = Math.max(def.aoeRadius ?? 0, def.range)
        const targets = def.aoeRadius ? this.shipsWithin(trap.position[0], trap.position[2], hitRadius) : inRange
        // Chọn thuyền dẫn đầu để tạo hiệu ứng hướng bắn cho Harpoon / Ngư lôi
        let leadTarget: Ship | null = null
        for (const sh of targets) {
          if (!leadTarget || sh.t > leadTarget.t) leadTarget = sh
        }
        for (const ship of targets) this.damageShip(ship, perTick, true, false)
        trap.tickTimer = TRAP_TICK_INTERVAL
        this.events.emit('TRAP_TRIGGERED', {
          trapUid: trap.uid,
          trap,
          trapDefId: def.id,
          position: [trap.position[0], trap.position[1], trap.position[2]],
          targetPos: leadTarget ? [leadTarget.x, leadTarget.y + 0.35, leadTarget.z] : undefined,
        })
      }
      remaining.push(trap)
    }

    if (remaining.length !== traps.length) this.state.traps = remaining
  }

  private explodeMine(trap: Trap, def: TrapDef): void {
    const radius = Math.max(def.aoeRadius ?? 0, def.range)
    // Sát thương của bẫy là sát thương thật (bỏ qua giáp)
    for (const ship of this.shipsWithin(trap.position[0], trap.position[2], radius)) {
      this.damageShip(ship, def.damage, true, true)
    }
    this.events.emit('TRAP_TRIGGERED', {
      trapUid: trap.uid,
      trap,
      trapDefId: def.id,
      position: [trap.position[0], trap.position[1], trap.position[2]],
    })
  }

  // --- Tiện ích sát thương --------------------------------------------------

  private shipsWithin(x: number, z: number, radius: number): Ship[] {
    const result: Ship[] = []
    for (const ship of this.state.ships) {
      if (ship.hp <= 0) continue
      if (Math.hypot(ship.x - x, ship.z - z) <= radius) result.push(ship)
    }
    return result
  }

  /**
   * Gây sát thương lên thuyền. Giáp trừ thẳng vào sát thương nhưng không thấp hơn
   * MIN_DAMAGE_RATIO * sát thương gốc; `ignoreArmor` (xuyên giáp / bẫy / tàu cảm tử) bỏ qua giáp.
   */
  damageShip(
    ship: Ship,
    amount: number,
    ignoreArmor: boolean,
    isCrit = false,
    sourceTurretUid?: number,
  ): void {
    if (ship.hp <= 0) return
    const dealt = ignoreArmor ? amount : Math.max(amount * MIN_DAMAGE_RATIO, amount - ship.armor)
    const effectiveDealt = Math.min(ship.hp, dealt)
    ship.hp -= dealt

    let sourceTurret: Turret | undefined
    if (sourceTurretUid) {
      sourceTurret = this.state.turrets.find((t) => t.uid === sourceTurretUid)
      if (sourceTurret) sourceTurret.totalDamage += effectiveDealt
    }

    this.events.emit('SHIP_HIT', { shipUid: ship.uid, ship, damage: dealt, hp: Math.max(0, ship.hp), isCrit })
    if (ship.hp <= 0) {
      ship.hp = 0
      if (sourceTurret) sourceTurret.kills++
      this.callbacks.onShipDestroyed(ship)
    }
  }

  /** Gây sát thương diện rộng (AOE) lên mọi thuyền địch trong bán kính quanh (x, z). */
  damageShipsInRadius(x: number, z: number, radius: number, amount: number, ignoreArmor: boolean): void {
    for (const ship of this.shipsWithin(x, z, radius)) {
      this.damageShip(ship, amount, ignoreArmor, amount >= 250)
    }
  }

  private applySlow(ship: Ship, factor: number, duration: number): void {
    ship.slowFactor = Math.max(ship.slowFactor, factor)
    ship.slowTimer = Math.max(ship.slowTimer, duration)
  }
}
