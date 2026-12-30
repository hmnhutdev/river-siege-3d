// [LỚP 2: SIMULATION] - Pub/sub nhẹ & bộ Event Hooks thuần TypeScript (gắn VFX/SFX/Animation).
// Pure TypeScript: KHÔNG import three / react / DOM.
import type { ArtilleryKind, Ship, Trap, Turret, Vec3 } from '../data/types'

export type TurretChangeAction = 'build' | 'upgrade' | 'sell'

export interface GameEventMap {
  TURRET_FIRE: {
    turretUid: number
    turretDefId: string
    turret: Readonly<Turret>
    targetUid: number
    targetPos: Vec3
    chainTargets?: Vec3[]
  }
  SHIP_HIT: {
    shipUid: number
    ship: Readonly<Ship>
    damage: number
    hp: number
    isCrit: boolean
  }
  SHIP_DESTROYED: {
    shipUid: number
    ship: Readonly<Ship>
    shipType: string
    position: Vec3
    rewardGold: number
  }
  TRAP_TRIGGERED: {
    trapUid: number
    trap: Readonly<Trap>
    trapDefId: string
    position: Vec3
    targetPos?: Vec3
  }
  CASTLE_DAMAGED: {
    castle: 'A' | 'B'
    damage: number
    hp: number
    maxHp: number
    position: Vec3
  }
  TURRET_CHANGED: {
    action: TurretChangeAction
    position: Vec3
    slotId: string
    itemId: string
  }
  WAVE_STARTED: { waveNumber: number; totalWaves: number }
  WAVE_CLEARED: { waveNumber: number; barrageDamage: number }
  BOSS_SPAWNED: { shipUid: number; name: string; maxHp: number }
  FIRE_SHIP_EXPLODED: { position: Vec3; hitCastleA: boolean; radius: number }
  ARTILLERY_IMPACT: { position: Vec3; kind: ArtilleryKind; damage: number }
  GAME_OVER: { result: 'won' | 'lost'; score: number; time: number; stars: number }
}

/** Bộ callback sự kiện thuần TypeScript mà Renderer/Audio có thể đăng ký trực tiếp lên GameEngine. */
export interface GameEventHooks {
  onTurretFire?: (turret: Readonly<Turret>, targetPos: Vec3, chainTargets?: Vec3[]) => void
  onShipHit?: (ship: Readonly<Ship>, damage: number, isCrit?: boolean) => void
  onShipDestroyed?: (ship: Readonly<Ship>, rewardGold: number) => void
  onCastleHit?: (castle: 'A' | 'B', damage: number, pos: Vec3) => void
  onTrapTriggered?: (trap: Readonly<Trap>, pos: Vec3) => void
  onWaveStart?: (waveNumber: number) => void
  onTurretChanged?: (action: TurretChangeAction, pos: Vec3) => void
  onGameOver?: (result: 'win' | 'lose') => void
}

export type GameEventName = keyof GameEventMap
export type Listener<K extends GameEventName> = (payload: GameEventMap[K]) => void

export class EventBus {
  private listeners: { [K in GameEventName]?: Set<Listener<K>> } = {}

  /** Đăng ký lắng nghe. Trả về hàm hủy đăng ký. */
  on<K extends GameEventName>(event: K, listener: Listener<K>): () => void {
    let set = this.listeners[event] as Set<Listener<K>> | undefined
    if (!set) {
      set = new Set()
      ;(this.listeners as Record<string, unknown>)[event] = set
    }
    set.add(listener)
    return () => this.off(event, listener)
  }

  off<K extends GameEventName>(event: K, listener: Listener<K>): void {
    const set = this.listeners[event] as Set<Listener<K>> | undefined
    set?.delete(listener)
  }

  emit<K extends GameEventName>(event: K, payload: GameEventMap[K]): void {
    const set = this.listeners[event] as Set<Listener<K>> | undefined
    if (!set) return
    // Copy để an toàn nếu listener tự hủy đăng ký trong lúc phát
    for (const listener of [...set]) listener(payload)
  }

  clear(): void {
    this.listeners = {}
  }
}
