// [LỚP 1: DATA] - Định nghĩa kiểu dữ liệu dùng chung cho toàn bộ dự án.
// File này KHÔNG import three / react / DOM.

/** Tọa độ thế giới [x, y, z]. Y = 0 là mặt nước. */
export type Vec3 = [number, number, number]

export type Placement = 'land' | 'water'

export type BiomeId = 'plains' | 'canyon' | 'island' | 'industrial' | 'citadel'

/** Chế độ ưu tiên chọn mục tiêu của ụ súng. */
export type TargetPriority = 'first' | 'strongest' | 'weakest' | 'closest'

// ---------------------------------------------------------------------------
// Định nghĩa tĩnh (đọc từ JSON)
// ---------------------------------------------------------------------------

export interface ShipDef {
  id: string
  name: string
  maxHp: number
  /** Tốc độ (đơn vị thế giới / giây) */
  speed: number
  armor: number
  rewardGold: number
  /** Sát thương gây ra cho Thành B khi thuyền chạm đích */
  castleDamage: number
  color: string
  /** [rộng, cao, dài] */
  scale: Vec3
}

/** Ụ súng đặt trên đất liền */
export interface TurretDef {
  id: string
  name: string
  placement: 'land'
  cost: number
  damage: number
  range: number
  fireRate: number
  projectileSpeed: number
  aoeRadius: number
  slowFactor: number
  armorPierce?: boolean
  color: string
}

/** Bẫy đặt dưới sông */
export interface TrapDef {
  id: string
  name: string
  placement: 'water'
  cost: number
  damage: number
  range: number
  aoeRadius?: number
  slowFactor?: number
  /** true = nổ 1 lần rồi biến mất (mìn) */
  consumable: boolean
  color: string
}

export type BuildItemDef = TurretDef | TrapDef

export interface BuildSlotDef {
  id: string
  type: Placement
  position: Vec3
}

export interface CastleDef {
  maxHp: number
  position: Vec3
}

export interface SpawnGroupDef {
  shipType: string
  count: number
  /** Giây giữa 2 thuyền liên tiếp trong nhóm */
  interval: number
  /** Chỉ số nhánh sông trong `riverPaths` (mặc định 0) */
  pathIndex?: number
}

export interface WaveDef {
  waveNumber: number
  /** Giây chờ trước khi đợt này bắt đầu (tính từ lúc đợt trước spawn xong) */
  delayBeforeStart: number
  spawns: SpawnGroupDef[]
}

export interface LevelDef {
  id: string
  name: string
  /** Mô tả ngắn hiển thị trên Bản đồ Chiến dịch */
  description?: string
  /** Bảng màu môi trường 3D (đất, cây, đá, sương mù) */
  biome?: BiomeId
  startingGold: number
  passiveGoldPerSec: number
  castleA: CastleDef
  castleB: CastleDef
  /** Schema mới: mảng nhiều nhánh sông (ví dụ 2 nhánh vòng qua cù lao) */
  riverPaths?: Vec3[][]
  /** Tương thích ngược cho map chỉ khai báo 1 nhánh sông */
  riverPath?: Vec3[]
  buildSlots: BuildSlotDef[]
  waves: WaveDef[]
}

// ---------------------------------------------------------------------------
// Thực thể runtime (trạng thái trận đấu)
// ---------------------------------------------------------------------------

export interface Ship {
  uid: number
  typeId: string
  /** Chỉ số nhánh sông mà thuyền đang di chuyển */
  pathIndex: number
  /** Số thứ tự đợt đã sinh ra thuyền này */
  waveNumber: number
  hp: number
  maxHp: number
  /** Tiến độ dọc sông, 0 (Thành A) → 1 (Thành B) */
  t: number
  /** Tốc độ cơ bản (đơn vị / giây) */
  baseSpeed: number
  armor: number
  /** Hệ số làm chậm hiện tại (0 = không chậm, 0.5 = chậm 50%) */
  slowFactor: number
  /** Thời gian còn lại của hiệu ứng làm chậm (giây) */
  slowTimer: number
  // Vị trí/góc xoay đã tính sẵn để renderer chỉ cần đọc
  x: number
  y: number
  z: number
  yaw: number
}

export interface Turret {
  uid: number
  defId: string
  slotId: string
  position: Vec3
  /** Cấp độ hiện tại (1..3) */
  level: number
  /** Tổng vàng đã đầu tư (xây ban đầu + các lần nâng cấp) */
  totalInvestedGold: number
  /** Chế độ ưu tiên chọn mục tiêu */
  targetPriority: TargetPriority
  /** Chiến tích của ụ súng trong trận */
  kills: number
  totalDamage: number
  cooldown: number
  /** Góc xoay nòng (radian quanh trục Y) */
  yaw: number
  targetUid: number | null
}

/** Thông số thực tế của ụ súng theo cấp độ (tính bởi engine). */
export interface TurretStats {
  level: number
  maxLevel: number
  damage: number
  range: number
  fireRate: number
  /** Thời gian hồi chiêu giữa 2 phát bắn (giây) */
  cooldown: number
  /** Giá nâng cấp lên cấp kế tiếp (null nếu đã cấp tối đa) */
  upgradeCost: number | null
  /** Vàng hoàn lại khi bán (70% tổng vàng đã đầu tư) */
  sellRefund: number
}

export interface Trap {
  uid: number
  defId: string
  slotId: string
  position: Vec3
  /** Tổng vàng đã đầu tư để tính hoàn tiền khi bán */
  totalInvestedGold: number
  /** Dùng cho bẫy gây sát thương theo thời gian */
  tickTimer: number
}

/** Thông số hiển thị & bán của bẫy sông (tính bởi engine). */
export interface TrapStats {
  damage: number
  range: number
  aoeRadius: number
  slowFactor: number
  consumable: boolean
  /** Vàng hoàn lại khi bán (70% giá mua) */
  sellRefund: number
}

/** Tóm tắt thành phần đội tàu của đợt sắp tới để hiển thị trên HUD. */
export interface NextWavePreview {
  waveNumber: number
  groups: Array<{
    shipType: string
    name: string
    count: number
    color: string
  }>
}

export interface Projectile {
  uid: number
  turretUid: number
  turretDefId: string
  startPos: Vec3
  position: Vec3
  targetUid: number
  /** Vị trí mục tiêu cuối cùng đã biết (đạn nổ tại đây nếu mục tiêu biến mất) */
  targetPos: Vec3
  speed: number
  /** Độ cao đỉnh vòng cung parabol (0 = bay thẳng, >0 = pháo cối) */
  arcHeight: number
  /** Tiến độ bay 0..1 dùng cho quỹ đạo parabol */
  progress: number
  totalDistance: number
  damage: number
  aoeRadius: number
  armorPierce: boolean
  slowFactor: number
  active: boolean
}

/** Tàu Cảm Tử phe người chơi chạy ngược dòng từ Thành B (t=1) về Thành A (t=0). */
export interface FireShip {
  uid: number
  pathIndex: number
  t: number
  speed: number
  x: number
  y: number
  z: number
  yaw: number
}

export type ArtilleryKind = 'wave_barrage' | 'upstream_strike'

/** Đạn đại bác tầm xa bay theo quỹ đạo vòng cung (parabol) từ Thành B sang Thành A. */
export interface ArtilleryShell {
  uid: number
  kind: ArtilleryKind
  startPos: Vec3
  endPos: Vec3
  arcHeight: number
  /** Tiến độ bay 0..1 */
  progress: number
  /** Tổng thời gian bay (giây) */
  duration: number
  /** Thời gian trễ trước khi bắn (tạo hiệu ứng loạt đạn) */
  delay: number
  damage: number
  position: Vec3
  active: boolean
}

export type SkillId = 'fire_ship' | 'upstream_barrage'

export interface SkillRuntimeState {
  id: SkillId
  name: string
  cost: number
  cooldownDuration: number
  cooldownRemaining: number
}

export type GameStatus = 'playing' | 'won' | 'lost'

export interface CastleState {
  hp: number
  maxHp: number
}

export interface GameState {
  levelId: string
  levelName: string
  status: GameStatus
  paused: boolean
  /** 1 hoặc 2 */
  speedMultiplier: number
  /** Thời gian mô phỏng đã trôi qua (giây) */
  time: number
  gold: number
  passiveGoldPerSec: number
  castleA: CastleState
  castleB: CastleState
  /** Số thứ tự đợt hiện tại (0 = chưa bắt đầu) */
  currentWave: number
  totalWaves: number
  /** Đã spawn hết thuyền của toàn bộ các đợt */
  allWavesSpawned: boolean
  /** Số giây chờ trước khi đợt tiếp theo bắt đầu (0 nếu đang trong đợt hoặc đã hết) */
  timeToNextWave: number
  /** Đang trong thời gian chờ và có thể gọi đợt sớm */
  canCallNextWaveEarly: boolean
  /** Vàng thưởng nếu gọi đợt sớm ngay lúc này (= round(15 * timeToNextWave)) */
  earlyCallReward: number
  /** Xem trước thành phần đợt thuyền tiếp theo (null nếu đã qua hết các đợt) */
  nextWavePreview: NextWavePreview | null
  /** Số thuyền đã phá hủy */
  kills: number
  /** Điểm của lượt chơi; chỉ có ý nghĩa khi status != 'playing' */
  score: number
  /** Số sao đạt được khi thắng (1–3; 0 khi đang chơi hoặc thua) */
  starsEarned: number
  /** Ô đang được chọn trên bản đồ (null = không chọn) */
  selectedSlotId: string | null
  /** Vật phẩm đang xem trước (hover trong menu) để hiển thị vòng tầm bắn */
  previewItemId: string | null
  skills: Record<SkillId, SkillRuntimeState>
  ships: Ship[]
  turrets: Turret[]
  traps: Trap[]
  projectiles: Projectile[]
  fireShips: FireShip[]
  artilleryShells: ArtilleryShell[]
}
