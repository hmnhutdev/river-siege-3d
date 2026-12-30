// [LỚP 2: SIMULATION] - Vòng lặp chính & quản lý trạng thái trận đấu.
// Pure TypeScript: KHÔNG import three / react / DOM.
import type {
  ArtilleryKind,
  ArtilleryShell,
  BuildItemDef,
  BuildSlotDef,
  FireShip,
  GameState,
  LevelDef,
  NextWavePreview,
  Ship,
  ShipDef,
  SkillId,
  SkillRuntimeState,
  TargetPriority,
  Trap,
  TrapStats,
  Turret,
  TurretStats,
} from '../data/types'
import {
  CombatSystem,
  computeTrapStats,
  computeTurretStats,
  TURRET_COOLDOWN_STEP,
  TURRET_DAMAGE_STEP,
  TURRET_MAX_LEVEL,
  TURRET_RANGE_STEP,
  TURRET_SELL_REFUND_RATE,
  TURRET_UPGRADE_COST_RATE,
} from './CombatSystem'
import { EventBus, type GameEventHooks } from './EventBus'
import { createRiverPaths, RiverPath } from './RiverPath'
import { EARLY_CALL_GOLD_PER_SEC, WaveManager } from './WaveManager'

export {
  computeTrapStats,
  computeTurretStats,
  EARLY_CALL_GOLD_PER_SEC,
  TURRET_COOLDOWN_STEP,
  TURRET_DAMAGE_STEP,
  TURRET_MAX_LEVEL,
  TURRET_RANGE_STEP,
  TURRET_SELL_REFUND_RATE,
  TURRET_UPGRADE_COST_RATE,
}

export const TARGET_PRIORITIES: readonly TargetPriority[] = ['first', 'strongest', 'weakest', 'closest']

/** Giới hạn delta time tối đa cho mỗi bước mô phỏng (xem ARCHITECTURE.md). */
export const MAX_DT = 0.05

/** Phản công Thành A mỗi khi phá hủy 1 thuyền địch. */
export const COUNTER_DAMAGE_MULTIPLIER = 4

/** Pháo kích tự động khi dọn sạch 1 đợt thuyền = 15% máu tối đa Thành A. */
export const WAVE_CLEAR_BARRAGE_RATIO = 0.15

/** Thông số Kỹ năng 1 — Tàu Cảm Tử (Fire Ship). */
export const FIRE_SHIP_COST = 120
export const FIRE_SHIP_COOLDOWN = 15
export const FIRE_SHIP_SPEED = 6.5
export const FIRE_SHIP_COLLISION_RADIUS = 2.2
export const FIRE_SHIP_AOE_RADIUS = 5.0
export const FIRE_SHIP_SHIP_DAMAGE = 450
export const FIRE_SHIP_CASTLE_DAMAGE = 1200

/** Thông số Kỹ năng 2 — Pháo Kích Thượng Nguồn. */
export const UPSTREAM_BARRAGE_COST = 200
export const UPSTREAM_BARRAGE_COOLDOWN = 25
export const UPSTREAM_BARRAGE_DAMAGE = 1500

export type BuildFailReason =
  | 'game_over'
  | 'no_slot_selected'
  | 'unknown_slot'
  | 'unknown_item'
  | 'wrong_placement'
  | 'occupied'
  | 'not_enough_gold'

export type BuildResult = { ok: true } | { ok: false; reason: BuildFailReason }

export type UpgradeFailReason = 'game_over' | 'no_slot_selected' | 'no_turret' | 'max_level' | 'not_enough_gold'
export type UpgradeResult = { ok: true; newLevel: number; cost: number } | { ok: false; reason: UpgradeFailReason }

export type SellFailReason = 'game_over' | 'no_slot_selected' | 'no_turret' | 'no_trap'
export type SellResult = { ok: true; refund: number } | { ok: false; reason: SellFailReason }

export type SkillFailReason = 'game_over' | 'cooldown' | 'not_enough_gold'
export type SkillUseResult = { ok: true } | { ok: false; reason: SkillFailReason }

/** Quy tắc chấm sao khi thắng: >= 80% HP -> 3 sao, >= 40% -> 2 sao, > 0% -> 1 sao. */
export function computeStars(castleBHp: number, castleBMaxHp: number): number {
  if (castleBHp <= 0 || castleBMaxHp <= 0) return 0
  const ratio = castleBHp / castleBMaxHp
  if (ratio >= 0.8) return 3
  if (ratio >= 0.4) return 2
  return 1
}

export class GameEngine {
  readonly events = new EventBus()
  readonly paths: RiverPath[]
  /** Tương thích ngược: nhánh sông đầu tiên. */
  readonly path: RiverPath
  readonly level: LevelDef
  readonly shipDefs: Record<string, ShipDef>
  readonly itemDefs: Record<string, BuildItemDef>

  private state!: GameState
  private waveManager!: WaveManager
  private combat!: CombatSystem
  private nextUid = 1
  private disposed = false

  /** Các đợt đã hoàn tất spawn hết thuyền */
  private spawnedWavesFinished = new Set<number>()
  /** Các đợt đã được pháo kích tự động (tránh kích hoạt lặp) */
  private clearedWaves = new Set<number>()
  /** Số thuyền bị tiêu diệt theo từng đợt */
  private killsByWave = new Map<number, number>()

  constructor(level: LevelDef, shipDefs: Record<string, ShipDef>, itemDefs: Record<string, BuildItemDef>) {
    this.level = level
    this.shipDefs = shipDefs
    this.itemDefs = itemDefs
    this.paths = createRiverPaths(level)
    this.path = this.paths[0]
    this.reset()
  }

  /** Lấy nhánh sông theo chỉ số (fallback về nhánh 0 nếu vượt phạm vi). */
  getPath(pathIndex: number): RiverPath {
    return this.paths[pathIndex] ?? this.paths[0]
  }

  /** Trạng thái hiện tại (renderer / UI chỉ ĐỌC, không sửa trực tiếp). */
  getState(): Readonly<GameState> {
    return this.state
  }

  /** Dừng hoàn toàn engine và xóa toàn bộ listener khi rời màn chơi / chuyển ải. */
  dispose(): void {
    this.disposed = true
    this.events.clear()
  }

  /** Đăng ký bộ callback sự kiện thuần TypeScript (VFX/SFX). Trả về hàm hủy đăng ký. */
  registerHooks(hooks: GameEventHooks): () => void {
    const offs: Array<() => void> = []
    if (hooks.onTurretFire) {
      const fn = hooks.onTurretFire
      offs.push(this.events.on('TURRET_FIRE', (e) => fn(e.turret, e.targetPos, e.chainTargets)))
    }
    if (hooks.onShipHit) {
      const fn = hooks.onShipHit
      offs.push(this.events.on('SHIP_HIT', (e) => fn(e.ship, e.damage, e.isCrit)))
    }
    if (hooks.onShipDestroyed) {
      const fn = hooks.onShipDestroyed
      offs.push(this.events.on('SHIP_DESTROYED', (e) => fn(e.ship, e.rewardGold)))
    }
    if (hooks.onCastleHit) {
      const fn = hooks.onCastleHit
      offs.push(this.events.on('CASTLE_DAMAGED', (e) => fn(e.castle, e.damage, e.position)))
    }
    if (hooks.onTrapTriggered) {
      const fn = hooks.onTrapTriggered
      offs.push(this.events.on('TRAP_TRIGGERED', (e) => fn(e.trap, e.position)))
    }
    if (hooks.onWaveStart) {
      const fn = hooks.onWaveStart
      offs.push(this.events.on('WAVE_STARTED', (e) => fn(e.waveNumber)))
    }
    if (hooks.onTurretChanged) {
      const fn = hooks.onTurretChanged
      offs.push(this.events.on('TURRET_CHANGED', (e) => fn(e.action, e.position)))
    }
    if (hooks.onGameOver) {
      const fn = hooks.onGameOver
      offs.push(this.events.on('GAME_OVER', (e) => fn(e.result === 'won' ? 'win' : 'lose')))
    }
    return () => {
      for (const off of offs) off()
    }
  }

  /** Bắt đầu lại trận từ đầu (giữ nguyên listener của EventBus). */
  reset(): void {
    const { level } = this
    this.nextUid = 1
    this.spawnedWavesFinished.clear()
    this.clearedWaves.clear()
    this.killsByWave.clear()

    const skills: Record<SkillId, SkillRuntimeState> = {
      fire_ship: {
        id: 'fire_ship',
        name: 'Tàu Cảm Tử',
        cost: FIRE_SHIP_COST,
        cooldownDuration: FIRE_SHIP_COOLDOWN,
        cooldownRemaining: 0,
      },
      upstream_barrage: {
        id: 'upstream_barrage',
        name: 'Pháo Kích Thượng Nguồn',
        cost: UPSTREAM_BARRAGE_COST,
        cooldownDuration: UPSTREAM_BARRAGE_COOLDOWN,
        cooldownRemaining: 0,
      },
    }

    this.state = {
      levelId: level.id,
      levelName: level.name,
      status: 'playing',
      paused: false,
      speedMultiplier: 1,
      time: 0,
      gold: level.startingGold,
      passiveGoldPerSec: level.passiveGoldPerSec,
      castleA: { hp: level.castleA.maxHp, maxHp: level.castleA.maxHp },
      castleB: { hp: level.castleB.maxHp, maxHp: level.castleB.maxHp },
      currentWave: 0,
      totalWaves: level.waves.length,
      allWavesSpawned: level.waves.length === 0,
      timeToNextWave: level.waves.length > 0 ? level.waves[0].delayBeforeStart : 0,
      canCallNextWaveEarly: level.waves.length > 0 && level.waves[0].delayBeforeStart > 0.05,
      earlyCallReward:
        level.waves.length > 0 ? Math.round(EARLY_CALL_GOLD_PER_SEC * level.waves[0].delayBeforeStart) : 0,
      nextWavePreview: null,
      kills: 0,
      score: 0,
      starsEarned: 0,
      selectedSlotId: null,
      previewItemId: null,
      skills,
      ships: [],
      turrets: [],
      traps: [],
      projectiles: [],
      fireShips: [],
      artilleryShells: [],
    }
    this.waveManager = new WaveManager(level.waves, {
      onWaveStarted: (waveNumber, totalWaves) =>
        this.events.emit('WAVE_STARTED', { waveNumber, totalWaves }),
      onSpawn: (shipType, pathIndex, waveNumber) => this.spawnShip(shipType, pathIndex, waveNumber),
      onWaveSpawnsFinished: (waveNumber) => {
        this.spawnedWavesFinished.add(waveNumber)
      },
    })
    this.combat = new CombatSystem(this.state, this.itemDefs, this.events, {
      nextUid: () => this.nextUid++,
      onShipDestroyed: (ship) => this.handleShipDestroyed(ship),
    })
    this.syncWaveTimingState()
  }

  // --- Điều khiển từ UI / Renderer -------------------------------------------

  setSpeed(multiplier: 1 | 2): void {
    this.state.speedMultiplier = multiplier
  }

  setPaused(paused: boolean): void {
    this.state.paused = paused
  }

  togglePause(): void {
    this.state.paused = !this.state.paused
  }

  /** Chọn một ô trên bản đồ (null = bỏ chọn). Renderer gọi khi raycast trúng ô. */
  selectSlot(slotId: string | null): void {
    this.state.selectedSlotId = slotId !== null && this.getSlotDef(slotId) ? slotId : null
  }

  /** UI gọi khi hover một vật phẩm trong menu để hiện vòng tầm bắn xem trước. */
  setPreviewItem(itemId: string | null): void {
    this.state.previewItemId = itemId !== null && this.itemDefs[itemId] ? itemId : null
  }

  /** Gọi đợt thuyền tiếp theo sớm để nhận vàng thưởng = round(15 * giây gọi sớm). */
  callNextWaveEarly(): { ok: true; bonusGold: number } | { ok: false } {
    if (this.disposed || this.state.status !== 'playing') return { ok: false }
    const bonusGold = this.waveManager.callNextWaveEarly()
    if (bonusGold <= 0) return { ok: false }
    this.state.gold += bonusGold
    this.syncWaveTimingState()
    return { ok: true, bonusGold }
  }

  // --- Kỹ năng Chủ động -----------------------------------------------------

  checkUseSkill(skillId: SkillId): SkillUseResult {
    const s = this.state
    if (this.disposed || s.status !== 'playing') return { ok: false, reason: 'game_over' }
    const skill = s.skills[skillId]
    if (skill.cooldownRemaining > 0) return { ok: false, reason: 'cooldown' }
    if (s.gold < skill.cost) return { ok: false, reason: 'not_enough_gold' }
    return { ok: true }
  }

  useSkill(skillId: SkillId): SkillUseResult {
    const check = this.checkUseSkill(skillId)
    if (!check.ok) return check

    const s = this.state
    const skill = s.skills[skillId]
    s.gold -= skill.cost
    skill.cooldownRemaining = skill.cooldownDuration

    if (skillId === 'fire_ship') {
      this.spawnFireShip()
    } else {
      this.launchArtillerySalvo('upstream_strike', UPSTREAM_BARRAGE_DAMAGE, 3)
    }
    return { ok: true }
  }

  // --- Xây dựng / Nâng cấp / Bán --------------------------------------------

  getSlotDef(slotId: string): BuildSlotDef | undefined {
    return this.level.buildSlots.find((s) => s.id === slotId)
  }

  /** Ụ súng đang đặt tại ô (null nếu không có). */
  getTurretAtSlot(slotId: string): Turret | null {
    return this.state.turrets.find((t) => t.slotId === slotId) ?? null
  }

  /** Bẫy sông đang đặt tại ô (null nếu không có). */
  getTrapAtSlot(slotId: string): Trap | null {
    return this.state.traps.find((t) => t.slotId === slotId) ?? null
  }

  /** Thông số hiển thị & bán của bẫy sông. */
  getTrapStats(trap: Trap): TrapStats | null {
    const def = this.itemDefs[trap.defId]
    if (!def || def.placement !== 'water') return null
    return computeTrapStats(def, trap.totalInvestedGold)
  }

  /** Đổi chế độ ưu tiên chọn mục tiêu cho ụ súng tại `slotId`. */
  setTurretPriority(slotId: string, priority: TargetPriority): boolean {
    if (this.state.status !== 'playing') return false
    const turret = this.getTurretAtSlot(slotId)
    if (!turret) return false
    turret.targetPriority = priority
    return true
  }

  /** Xoay vòng chế độ ưu tiên mục tiêu của ụ súng tại `slotId`. */
  cycleTurretPriority(slotId: string): TargetPriority | null {
    if (this.state.status !== 'playing') return null
    const turret = this.getTurretAtSlot(slotId)
    if (!turret) return null
    const idx = TARGET_PRIORITIES.indexOf(turret.targetPriority)
    const next = TARGET_PRIORITIES[(idx + 1) % TARGET_PRIORITIES.length]
    turret.targetPriority = next
    return next
  }

  /** Kiểm tra (KHÔNG đổi state) xem có thể bán bẫy sông tại `slotId` không. */
  checkSellTrap(slotId: string | null): SellResult {
    if (this.state.status !== 'playing') return { ok: false, reason: 'game_over' }
    if (slotId === null) return { ok: false, reason: 'no_slot_selected' }
    const trap = this.getTrapAtSlot(slotId)
    if (!trap) return { ok: false, reason: 'no_trap' }
    const stats = this.getTrapStats(trap)
    if (!stats) return { ok: false, reason: 'no_trap' }
    return { ok: true, refund: stats.sellRefund }
  }

  /** Bán bẫy sông tại `slotId`: hoàn lại 70% giá mua và giải phóng ô nước. */
  sellTrap(slotId: string): SellResult {
    const check = this.checkSellTrap(slotId)
    if (!check.ok) return check

    const idx = this.state.traps.findIndex((t) => t.slotId === slotId)
    if (idx < 0) return { ok: false, reason: 'no_trap' }

    const [removed] = this.state.traps.splice(idx, 1)
    this.state.gold += check.refund
    this.events.emit('TURRET_CHANGED', {
      action: 'sell',
      position: [removed.position[0], removed.position[1], removed.position[2]],
      slotId,
      itemId: removed.defId,
    })
    return check
  }

  /** Thông số hiện tại của ụ súng (để CombatSystem, Renderer, UI dùng chung). */
  getTurretStats(turret: Turret): TurretStats | null {
    const def = this.itemDefs[turret.defId]
    if (!def || def.placement !== 'land') return null
    return computeTurretStats(def, turret.level, turret.totalInvestedGold)
  }

  /** Thông số dự kiến ở cấp tiếp theo (null nếu đã max cấp). */
  getNextLevelTurretStats(turret: Turret): TurretStats | null {
    if (turret.level >= TURRET_MAX_LEVEL) return null
    const def = this.itemDefs[turret.defId]
    if (!def || def.placement !== 'land') return null
    const current = computeTurretStats(def, turret.level, turret.totalInvestedGold)
    const nextInvested = turret.totalInvestedGold + (current.upgradeCost ?? 0)
    return computeTurretStats(def, turret.level + 1, nextInvested)
  }

  /** Kiểm tra (KHÔNG đổi state) xem có thể nâng cấp ụ tại `slotId` không. */
  checkUpgradeTurret(slotId: string | null): UpgradeResult {
    if (this.state.status !== 'playing') return { ok: false, reason: 'game_over' }
    if (slotId === null) return { ok: false, reason: 'no_slot_selected' }
    const turret = this.getTurretAtSlot(slotId)
    if (!turret) return { ok: false, reason: 'no_turret' }
    const stats = this.getTurretStats(turret)
    if (!stats || stats.upgradeCost === null) return { ok: false, reason: 'max_level' }
    if (this.state.gold < stats.upgradeCost) return { ok: false, reason: 'not_enough_gold' }
    return { ok: true, newLevel: turret.level + 1, cost: stats.upgradeCost }
  }

  /** Nâng cấp ụ súng tại `slotId` lên 1 cấp (+35% dmg, +10% range, -10% cooldown). */
  upgradeTurret(slotId: string): UpgradeResult {
    const check = this.checkUpgradeTurret(slotId)
    if (!check.ok) return check

    const turret = this.getTurretAtSlot(slotId)!
    this.state.gold -= check.cost
    turret.level = check.newLevel
    turret.totalInvestedGold += check.cost

    const nextStats = this.getTurretStats(turret)
    if (nextStats && turret.cooldown > nextStats.cooldown) {
      turret.cooldown = nextStats.cooldown
    }
    this.events.emit('TURRET_CHANGED', {
      action: 'upgrade',
      position: [turret.position[0], turret.position[1], turret.position[2]],
      slotId,
      itemId: turret.defId,
    })
    return check
  }

  /** Kiểm tra (KHÔNG đổi state) xem có thể bán ụ tại `slotId` không. */
  checkSellTurret(slotId: string | null): SellResult {
    if (this.state.status !== 'playing') return { ok: false, reason: 'game_over' }
    if (slotId === null) return { ok: false, reason: 'no_slot_selected' }
    const turret = this.getTurretAtSlot(slotId)
    if (!turret) return { ok: false, reason: 'no_turret' }
    const stats = this.getTurretStats(turret)
    if (!stats) return { ok: false, reason: 'no_turret' }
    return { ok: true, refund: stats.sellRefund }
  }

  /** Bán ụ súng tại `slotId`: hoàn lại 70% totalInvestedGold và giải phóng ô. */
  sellTurret(slotId: string): SellResult {
    const check = this.checkSellTurret(slotId)
    if (!check.ok) return check

    const idx = this.state.turrets.findIndex((t) => t.slotId === slotId)
    if (idx < 0) return { ok: false, reason: 'no_turret' }

    const [removed] = this.state.turrets.splice(idx, 1)
    this.state.gold += check.refund
    this.events.emit('TURRET_CHANGED', {
      action: 'sell',
      position: [removed.position[0], removed.position[1], removed.position[2]],
      slotId,
      itemId: removed.defId,
    })
    return check
  }

  /** Vật đã xây tại ô (nếu có). */
  getBuildingAtSlot(slotId: string): { kind: 'turret' | 'trap'; defId: string } | null {
    const turret = this.state.turrets.find((t) => t.slotId === slotId)
    if (turret) return { kind: 'turret', defId: turret.defId }
    const trap = this.state.traps.find((t) => t.slotId === slotId)
    if (trap) return { kind: 'trap', defId: trap.defId }
    return null
  }

  /**
   * Kiểm tra (KHÔNG thay đổi state) xem có thể xây `itemId` tại `slotId` hay không.
   * UI dùng hàm này để bật/tắt nút — mọi luật chơi nằm trong engine.
   */
  checkBuild(slotId: string | null, itemId: string): BuildResult {
    if (this.state.status !== 'playing') return { ok: false, reason: 'game_over' }
    if (slotId === null) return { ok: false, reason: 'no_slot_selected' }
    const slot = this.getSlotDef(slotId)
    if (!slot) return { ok: false, reason: 'unknown_slot' }
    const def = this.itemDefs[itemId]
    if (!def) return { ok: false, reason: 'unknown_item' }
    if (def.placement !== slot.type) return { ok: false, reason: 'wrong_placement' }
    if (this.getBuildingAtSlot(slotId)) return { ok: false, reason: 'occupied' }
    if (this.state.gold < def.cost) return { ok: false, reason: 'not_enough_gold' }
    return { ok: true }
  }

  /** Xây ụ súng (ô `land`) hoặc bẫy (ô `water`): kiểm tra vàng & loại ô, trừ vàng, tạo vật thể. */
  buildItem(slotId: string, itemId: string): BuildResult {
    const check = this.checkBuild(slotId, itemId)
    if (!check.ok) return check

    const s = this.state
    const slot = this.getSlotDef(slotId)!
    const def = this.itemDefs[itemId]

    s.gold -= def.cost
    const position: [number, number, number] = [slot.position[0], slot.position[1], slot.position[2]]

    if (def.placement === 'land') {
      const turret: Turret = {
        uid: this.nextUid++,
        defId: def.id,
        slotId,
        position,
        level: 1,
        totalInvestedGold: def.cost,
        targetPriority: 'first',
        kills: 0,
        totalDamage: 0,
        cooldown: 0,
        yaw: 0,
        targetUid: null,
      }
      s.turrets.push(turret)
    } else {
      const trap: Trap = {
        uid: this.nextUid++,
        defId: def.id,
        slotId,
        position,
        totalInvestedGold: def.cost,
        tickTimer: 0,
      }
      s.traps.push(trap)
    }
    this.events.emit('TURRET_CHANGED', {
      action: 'build',
      position: [position[0], position[1], position[2]],
      slotId,
      itemId: def.id,
    })
    return { ok: true }
  }

  // --- Vòng lặp mô phỏng ----------------------------------------------------

  /** Gọi mỗi frame với dt thực (giây). Engine tự clamp và nhân tốc độ game. */
  update(rawDt: number): void {
    const s = this.state
    if (this.disposed || s.status !== 'playing' || s.paused) return

    const dt = Math.min(Math.max(rawDt, 0), MAX_DT) * s.speedMultiplier
    if (dt <= 0) return

    s.time += dt
    s.gold += s.passiveGoldPerSec * dt

    this.updateSkillCooldowns(dt)
    this.waveManager.update(dt)
    this.syncWaveTimingState()

    this.updateShips(dt)
    if (s.status !== 'playing') return

    this.updateFireShips(dt)
    if (s.status !== 'playing') return

    this.combat.update(dt)
    if (s.status !== 'playing') return

    this.updateArtilleryShells(dt)
    if (s.status !== 'playing') return

    // Dọn thuyền đã bị phá hủy trong frame này
    if (s.ships.some((sh) => sh.hp <= 0)) s.ships = s.ships.filter((sh) => sh.hp > 0)

    this.checkClearedWaves()
    this.checkVictoryByAllWavesCleared()
  }

  // --- Nội bộ ---------------------------------------------------------------

  private syncWaveTimingState(): void {
    const s = this.state
    s.currentWave = this.waveManager.currentWave
    s.allWavesSpawned = this.waveManager.finished
    s.timeToNextWave = this.waveManager.timeToNextWave
    s.canCallNextWaveEarly = this.waveManager.canCallEarly
    s.earlyCallReward = this.waveManager.earlyCallReward
    s.nextWavePreview = this.buildNextWavePreview()
  }

  private buildNextWavePreview(): NextWavePreview | null {
    const idx = this.waveManager.upcomingWaveIndex
    if (idx === null) return null
    const wave = this.level.waves[idx]
    if (!wave) return null

    const counts = new Map<string, number>()
    for (const sp of wave.spawns) {
      counts.set(sp.shipType, (counts.get(sp.shipType) ?? 0) + sp.count)
    }
    const groups = [...counts.entries()].map(([shipType, count]) => {
      const def = this.shipDefs[shipType]
      return {
        shipType,
        name: def?.name ?? shipType,
        count,
        color: def?.color ?? '#94a3b8',
      }
    })
    return { waveNumber: wave.waveNumber, groups }
  }

  private updateSkillCooldowns(dt: number): void {
    const skills = this.state.skills
    skills.fire_ship.cooldownRemaining = Math.max(0, skills.fire_ship.cooldownRemaining - dt)
    skills.upstream_barrage.cooldownRemaining = Math.max(0, skills.upstream_barrage.cooldownRemaining - dt)
  }

  private spawnShip(shipType: string, pathIndex: number, waveNumber: number): void {
    const def = this.shipDefs[shipType]
    if (!def) {
      console.warn(`[GameEngine] Không tìm thấy loại thuyền: ${shipType}`)
      return
    }
    const safePathIndex = pathIndex >= 0 && pathIndex < this.paths.length ? pathIndex : 0
    const p = this.getPath(safePathIndex).getPointAt(0)
    const ship: Ship = {
      uid: this.nextUid++,
      typeId: def.id,
      pathIndex: safePathIndex,
      waveNumber,
      hp: def.maxHp,
      maxHp: def.maxHp,
      t: 0,
      baseSpeed: def.speed,
      armor: def.armor,
      slowFactor: 0,
      slowTimer: 0,
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
    }
    this.state.ships.push(ship)
    if (def.id === 'super_dreadnought') {
      this.events.emit('BOSS_SPAWNED', { shipUid: ship.uid, name: def.name, maxHp: def.maxHp })
    }
  }

  private updateShips(dt: number): void {
    const s = this.state
    const ships = s.ships
    const arrived: Ship[] = []

    for (const ship of ships) {
      // Hết hiệu ứng làm chậm
      if (ship.slowTimer > 0) {
        ship.slowTimer -= dt
        if (ship.slowTimer <= 0) {
          ship.slowTimer = 0
          ship.slowFactor = 0
        }
      }

      const river = this.getPath(ship.pathIndex)
      const speed = ship.baseSpeed * (1 - ship.slowFactor)
      ship.t += (speed * dt) / river.length

      if (ship.t >= 1) {
        ship.t = 1
        arrived.push(ship)
      }
      const p = river.getPointAt(ship.t)
      ship.x = p.x
      ship.y = p.y
      ship.z = p.z
      ship.yaw = p.yaw
    }

    if (arrived.length === 0) return

    for (const ship of arrived) {
      this.damageCastleB(this.shipDefs[ship.typeId]?.castleDamage ?? 0)
    }
    s.ships = ships.filter((sh) => !arrived.includes(sh))
  }

  // --- Tàu Cảm Tử (Kỹ năng 1) -----------------------------------------------

  private spawnFireShip(): void {
    // Chọn nhánh đang có thuyền địch tiến gần Thành B nhất (t lớn nhất), mặc định nhánh 0
    let pathIndex = 0
    let bestT = -1
    for (const ship of this.state.ships) {
      if (ship.hp > 0 && ship.t > bestT) {
        bestT = ship.t
        pathIndex = ship.pathIndex
      }
    }

    const river = this.getPath(pathIndex)
    const start = river.getPointAt(1)
    const fireShip: FireShip = {
      uid: this.nextUid++,
      pathIndex,
      t: 1,
      speed: FIRE_SHIP_SPEED,
      x: start.x,
      y: start.y,
      z: start.z,
      yaw: start.yaw + Math.PI,
    }
    this.state.fireShips.push(fireShip)
  }

  private updateFireShips(dt: number): void {
    const list = this.state.fireShips
    if (list.length === 0) return

    const remaining: FireShip[] = []
    for (const fs of list) {
      const river = this.getPath(fs.pathIndex)
      fs.t -= (fs.speed * dt) / river.length
      if (fs.t < 0) fs.t = 0

      const p = river.getPointAt(fs.t)
      fs.x = p.x
      fs.y = p.y
      fs.z = p.z
      fs.yaw = p.yaw + Math.PI

      // Kiểm tra va chạm với thuyền địch trên sông
      let hitEnemy = false
      for (const ship of this.state.ships) {
        if (ship.hp <= 0) continue
        const d = Math.hypot(ship.x - fs.x, ship.z - fs.z)
        if (d <= FIRE_SHIP_COLLISION_RADIUS) {
          hitEnemy = true
          break
        }
      }

      if (hitEnemy) {
        this.combat.damageShipsInRadius(fs.x, fs.z, FIRE_SHIP_AOE_RADIUS, FIRE_SHIP_SHIP_DAMAGE, true)
        this.events.emit('FIRE_SHIP_EXPLODED', {
          position: [fs.x, fs.y, fs.z],
          hitCastleA: false,
          radius: FIRE_SHIP_AOE_RADIUS,
        })
        continue
      }

      // Chạy tới Thành A (t <= 0) -> lao vào nổ gây 1,200 sát thương
      if (fs.t <= 0) {
        const pos = this.level.castleA.position
        this.damageCastleA(FIRE_SHIP_CASTLE_DAMAGE)
        this.events.emit('FIRE_SHIP_EXPLODED', {
          position: [pos[0], pos[1] + 1.5, pos[2]],
          hitCastleA: true,
          radius: 4.5,
        })
        continue
      }

      remaining.push(fs)
    }

    if (remaining.length !== list.length) this.state.fireShips = remaining
  }

  // --- Pháo kích vòng cung (Parabol) từ Thành B -> Thành A ------------------

  private launchArtillerySalvo(kind: ArtilleryKind, totalDamage: number, shellCount: number): void {
    const startBase = this.level.castleB.position
    const endBase = this.level.castleA.position
    const perShell = Math.floor(totalDamage / shellCount)
    const remainder = totalDamage - perShell * shellCount

    for (let i = 0; i < shellCount; i++) {
      const shell = this.acquireArtilleryShell()
      const spreadX = (i - (shellCount - 1) / 2) * 1.1
      const spreadZ = ((i % 2 === 0 ? 1 : -1) * 0.8)
      shell.kind = kind
      shell.startPos = [startBase[0], startBase[1] + 4.5, startBase[2]]
      shell.endPos = [endBase[0] + spreadX, endBase[1] + 2.0, endBase[2] + spreadZ]
      shell.arcHeight = kind === 'upstream_strike' ? 16 : 13
      shell.progress = 0
      shell.duration = kind === 'upstream_strike' ? 1.25 : 1.15
      shell.delay = i * 0.16
      shell.damage = perShell + (i === shellCount - 1 ? remainder : 0)
      shell.position = [shell.startPos[0], shell.startPos[1], shell.startPos[2]]
      shell.active = true
    }
  }

  private acquireArtilleryShell(): ArtilleryShell {
    for (const sh of this.state.artilleryShells) if (!sh.active) return sh
    const sh: ArtilleryShell = {
      uid: this.nextUid++,
      kind: 'wave_barrage',
      startPos: [0, 0, 0],
      endPos: [0, 0, 0],
      arcHeight: 14,
      progress: 0,
      duration: 1.2,
      delay: 0,
      damage: 0,
      position: [0, 0, 0],
      active: false,
    }
    this.state.artilleryShells.push(sh)
    return sh
  }

  private updateArtilleryShells(dt: number): void {
    for (const sh of this.state.artilleryShells) {
      if (!sh.active) continue
      if (sh.delay > 0) {
        sh.delay = Math.max(0, sh.delay - dt)
        continue
      }

      sh.progress += dt / sh.duration
      if (sh.progress >= 1) {
        sh.progress = 1
        sh.position[0] = sh.endPos[0]
        sh.position[1] = sh.endPos[1]
        sh.position[2] = sh.endPos[2]
        sh.active = false

        this.damageCastleA(sh.damage)
        this.events.emit('ARTILLERY_IMPACT', {
          position: [sh.endPos[0], sh.endPos[1], sh.endPos[2]],
          kind: sh.kind,
          damage: sh.damage,
        })
        continue
      }

      const p = sh.progress
      const baseY = sh.startPos[1] + (sh.endPos[1] - sh.startPos[1]) * p
      sh.position[0] = sh.startPos[0] + (sh.endPos[0] - sh.startPos[0]) * p
      sh.position[1] = baseY + 4 * sh.arcHeight * p * (1 - p)
      sh.position[2] = sh.startPos[2] + (sh.endPos[2] - sh.startPos[2]) * p
    }
  }

  // --- Sự kiện tiêu diệt thuyền / dọn đợt / Thắng-Thua ---------------------

  /** Thuyền bị phá hủy: thưởng vàng + phản công trừ máu Thành A. */
  private handleShipDestroyed(ship: Ship): void {
    const def = this.shipDefs[ship.typeId]
    const reward = def?.rewardGold ?? 0
    this.state.gold += reward
    this.state.kills++
    this.killsByWave.set(ship.waveNumber, (this.killsByWave.get(ship.waveNumber) ?? 0) + 1)

    this.events.emit('SHIP_DESTROYED', {
      shipUid: ship.uid,
      ship,
      shipType: ship.typeId,
      position: [ship.x, ship.y, ship.z],
      rewardGold: reward,
    })
    this.damageCastleA(reward * COUNTER_DAMAGE_MULTIPLIER)
  }

  /** Mỗi khi dọn sạch 1 đợt thuyền -> Thành B tự động pháo kích 15% máu tối đa Thành A. */
  private checkClearedWaves(): void {
    if (this.state.status !== 'playing') return
    for (const waveNum of this.spawnedWavesFinished) {
      if (this.clearedWaves.has(waveNum)) continue
      const stillAlive = this.state.ships.some((sh) => sh.waveNumber === waveNum && sh.hp > 0)
      if (stillAlive) continue

      this.clearedWaves.add(waveNum)
      if ((this.killsByWave.get(waveNum) ?? 0) <= 0) continue

      const barrageDamage = Math.round(this.state.castleA.maxHp * WAVE_CLEAR_BARRAGE_RATIO)
      this.launchArtillerySalvo('wave_barrage', barrageDamage, 3)
      this.events.emit('WAVE_CLEARED', { waveNumber: waveNum, barrageDamage })
    }
  }

  private damageCastleA(damage: number): void {
    const s = this.state
    if (damage <= 0 || s.status !== 'playing') return
    s.castleA.hp = Math.max(0, s.castleA.hp - damage)
    const pos = this.level.castleA.position
    this.events.emit('CASTLE_DAMAGED', {
      castle: 'A',
      damage,
      hp: s.castleA.hp,
      maxHp: s.castleA.maxHp,
      position: [pos[0], pos[1] + 2.5, pos[2]],
    })
    if (s.castleA.hp <= 0) {
      this.finish('won')
    }
  }

  private damageCastleB(damage: number): void {
    const s = this.state
    if (damage <= 0 || s.status !== 'playing') return
    s.castleB.hp = Math.max(0, s.castleB.hp - damage)
    const pos = this.level.castleB.position
    this.events.emit('CASTLE_DAMAGED', {
      castle: 'B',
      damage,
      hp: s.castleB.hp,
      maxHp: s.castleB.maxHp,
      position: [pos[0], pos[1] + 2.5, pos[2]],
    })
    if (s.castleB.hp <= 0) {
      this.finish('lost')
    }
  }

  /** Kết thúc trận: chốt trạng thái, tính điểm & sao và phát GAME_OVER (gọi đúng 1 lần). */
  private finish(result: 'won' | 'lost'): void {
    const s = this.state
    if (s.status !== 'playing') return
    s.status = result
    s.score = this.computeScore(result)
    s.starsEarned = result === 'won' ? computeStars(s.castleB.hp, s.castleB.maxHp) : 0
    this.events.emit('GAME_OVER', {
      result,
      score: s.score,
      time: s.time,
      stars: s.starsEarned,
    })
  }

  /** Điểm: 100/thuyền bị phá; thắng có thêm máu Thành B còn lại /10 và vàng dư /10. */
  private computeScore(result: 'won' | 'lost'): number {
    const s = this.state
    let score = s.kills * 100
    if (result === 'won') score += Math.floor(s.castleB.hp / 10) + Math.floor(s.gold / 10)
    return score
  }

  /**
   * Điều kiện thắng: hoàn thành tiêu diệt toàn bộ các đợt thuyền (Thành B còn máu)
   * và chờ loạt đạn pháo kích ăn mừng đợt cuối bay tới đích (không cắt ngang hiệu ứng).
   */
  private checkVictoryByAllWavesCleared(): void {
    const s = this.state
    const hasActiveArtillery = s.artilleryShells.some((sh) => sh.active)
    if (
      s.status === 'playing' &&
      s.allWavesSpawned &&
      s.ships.length === 0 &&
      !hasActiveArtillery &&
      s.castleB.hp > 0
    ) {
      this.finish('won')
    }
  }
}
