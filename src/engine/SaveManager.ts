// [LỚP 2: SIMULATION] - Lưu tiến trình (highestUnlockedLevel, levelStars, điểm cao nhất) + Export/Import Base64.
// Pure TypeScript: KHÔNG import three / react và KHÔNG dùng DOM API trực tiếp.
// Kho lưu trữ (Storage của trình duyệt) được TIÊM VÀO từ bên ngoài qua `StorageLike`.
import type { GameEngine } from './GameEngine'
import { computeStars } from './GameEngine'

export { computeStars }

export const SAVE_KEY = 'river-siege-3d:save'
export const SAVE_VERSION = 2

/** Giao diện tối thiểu của Storage (trình duyệt truyền vào kho lưu trữ cục bộ). */
export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export interface LevelRecord {
  bestScore: number
  /** Thời gian thắng nhanh nhất (giây); null nếu chưa thắng */
  bestTime: number | null
  wins: number
  plays: number
}

export interface SaveData {
  version: number
  /** Ải cao nhất đã mở khóa (1-indexed, mặc định 1) */
  highestUnlockedLevel: number
  /** Số sao cao nhất (1–3) đạt được ở mỗi ải theo levelId */
  levelStars: Record<string, number>
  /** Danh sách id ải đã mở khóa (đồng bộ với highestUnlockedLevel) */
  unlockedLevels: string[]
  levels: Record<string, LevelRecord>
}

export interface RunSummary {
  levelId: string
  result: 'won' | 'lost'
  score: number
  time: number
  stars: number
  isNewRecord: boolean
  /** Ải mới vừa được mở khóa nhờ lượt thắng này (nếu có) */
  unlockedLevelId: string | null
}

export type ImportResult =
  | { ok: true }
  | { ok: false; reason: 'empty' | 'invalid_base64' | 'invalid_json' | 'invalid_format' }

// ---------------------------------------------------------------------------
// Base64 + UTF-8 thuần TypeScript
// ---------------------------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function utf8Bytes(str: string): number[] {
  const enc = encodeURIComponent(str)
  const bytes: number[] = []
  for (let i = 0; i < enc.length; i++) {
    if (enc[i] === '%') {
      bytes.push(parseInt(enc.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      bytes.push(enc.charCodeAt(i))
    }
  }
  return bytes
}

function utf8String(bytes: number[]): string {
  let s = ''
  for (const b of bytes) s += '%' + b.toString(16).padStart(2, '0')
  return decodeURIComponent(s)
}

function base64Encode(str: string): string {
  const bytes = utf8Bytes(str)
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0
    out += B64[b0 >> 2]
    out += B64[((b0 & 3) << 4) | (b1 >> 4)]
    out += i + 1 < bytes.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '='
    out += i + 2 < bytes.length ? B64[b2 & 63] : '='
  }
  return out
}

/** Ném lỗi nếu chuỗi không phải Base64 hợp lệ. */
function base64Decode(input: string): string {
  const clean = input.replace(/\s+/g, '')
  if (clean.length === 0 || clean.length % 4 !== 0) throw new Error('bad length')
  const bytes: number[] = []
  for (let i = 0; i < clean.length; i += 4) {
    const chunk = clean.slice(i, i + 4)
    const pad = chunk.endsWith('==') ? 2 : chunk.endsWith('=') ? 1 : 0
    const v = [0, 1, 2, 3].map((k) => {
      const c = chunk[k]
      if (c === '=') return 0
      const idx = B64.indexOf(c)
      if (idx < 0) throw new Error('bad char')
      return idx
    })
    bytes.push((v[0] << 2) | (v[1] >> 4))
    if (pad < 2) bytes.push(((v[1] & 15) << 4) | (v[2] >> 2))
    if (pad < 1) bytes.push(((v[2] & 3) << 6) | v[3])
  }
  return utf8String(bytes)
}

// ---------------------------------------------------------------------------
// SaveManager
// ---------------------------------------------------------------------------

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

export class SaveManager {
  private readonly storage: StorageLike | null
  private readonly levelOrder: string[]
  private data: SaveData
  private lastRun: RunSummary | null = null

  /**
   * @param storage    Kho lưu trữ (truyền Storage của trình duyệt), null = chỉ lưu trong bộ nhớ.
   * @param levelOrder Danh sách id ải theo thứ tự mở khóa; ải đầu (cấp 1) luôn được mở.
   */
  constructor(storage: StorageLike | null, levelOrder: string[]) {
    this.storage = storage
    this.levelOrder = levelOrder
    this.data = this.load()
  }

  // --- Truy vấn -------------------------------------------------------------

  getData(): Readonly<SaveData> {
    return this.data
  }

  getHighestUnlockedLevel(): number {
    return this.data.highestUnlockedLevel
  }

  getLevelStars(levelId: string): number {
    return this.data.levelStars[levelId] ?? 0
  }

  getTotalStars(): number {
    let sum = 0
    for (const id of this.levelOrder) sum += this.data.levelStars[id] ?? 0
    return sum
  }

  isUnlocked(levelId: string): boolean {
    const idx = this.levelOrder.indexOf(levelId)
    if (idx >= 0) return idx + 1 <= this.data.highestUnlockedLevel
    return this.data.unlockedLevels.includes(levelId)
  }

  getLevelRecord(levelId: string): Readonly<LevelRecord> | null {
    return this.data.levels[levelId] ?? null
  }

  /** Kết quả lượt chơi vừa kết thúc gần nhất (để UI hiển thị). */
  getLastRun(): Readonly<RunSummary> | null {
    return this.lastRun
  }

  // --- Ghi nhận kết quả -----------------------------------------------------

  /** Tự động lưu mỗi khi một trận kết thúc. Trả về `unsubscribe`. */
  attach(engine: GameEngine): () => void {
    return engine.events.on('GAME_OVER', (e) => {
      this.recordResult(engine.level.id, e.result, e.score, e.time, e.stars)
    })
  }

  recordResult(
    levelId: string,
    result: 'won' | 'lost',
    score: number,
    time: number,
    stars = 0,
  ): RunSummary {
    const rec = this.data.levels[levelId] ?? { bestScore: 0, bestTime: null, wins: 0, plays: 0 }
    rec.plays++

    let isNewRecord = false
    let unlockedLevelId: string | null = null
    const clampedStars = result === 'won' ? Math.max(1, Math.min(3, Math.floor(stars || 1))) : 0

    if (score > rec.bestScore) {
      rec.bestScore = score
      isNewRecord = true
    }

    if (result === 'won') {
      rec.wins++
      if (rec.bestTime === null || time < rec.bestTime) rec.bestTime = time

      const prevStars = this.data.levelStars[levelId] ?? 0
      if (clampedStars > prevStars) this.data.levelStars[levelId] = clampedStars

      const idx = this.levelOrder.indexOf(levelId)
      if (idx >= 0) {
        const nextLevelNumber = Math.min(this.levelOrder.length, idx + 2)
        if (nextLevelNumber > this.data.highestUnlockedLevel) {
          this.data.highestUnlockedLevel = nextLevelNumber
          unlockedLevelId = this.levelOrder[idx + 1] ?? null
        }
        this.data.unlockedLevels = this.levelOrder.slice(0, this.data.highestUnlockedLevel)
      }
    }

    this.data.levels[levelId] = rec
    this.persist()

    this.lastRun = {
      levelId,
      result,
      score,
      time,
      stars: clampedStars,
      isNewRecord,
      unlockedLevelId,
    }
    return this.lastRun
  }

  // --- Export / Import ------------------------------------------------------

  /** Trả về chuỗi Base64 chứa toàn bộ tiến trình để người chơi sao lưu. */
  exportSave(): string {
    return base64Encode(JSON.stringify(this.data))
  }

  /** Nhập tiến trình từ chuỗi Base64. Chỉ ghi đè khi dữ liệu hợp lệ. */
  importSave(code: string): ImportResult {
    if (code.trim().length === 0) return { ok: false, reason: 'empty' }

    let json: string
    try {
      json = base64Decode(code)
    } catch {
      return { ok: false, reason: 'invalid_base64' }
    }

    let raw: unknown
    try {
      raw = JSON.parse(json)
    } catch {
      return { ok: false, reason: 'invalid_json' }
    }

    const data = this.sanitize(raw)
    if (!data) return { ok: false, reason: 'invalid_format' }

    this.data = data
    this.persist()
    return { ok: true }
  }

  // --- Nội bộ ---------------------------------------------------------------

  private defaults(): SaveData {
    return {
      version: SAVE_VERSION,
      highestUnlockedLevel: 1,
      levelStars: {},
      unlockedLevels: this.levelOrder.slice(0, 1),
      levels: {},
    }
  }

  private load(): SaveData {
    if (!this.storage) return this.defaults()
    try {
      const text = this.storage.getItem(SAVE_KEY)
      if (!text) return this.defaults()
      return this.sanitize(JSON.parse(text)) ?? this.defaults()
    } catch {
      return this.defaults()
    }
  }

  private persist(): void {
    if (!this.storage) return
    try {
      this.storage.setItem(SAVE_KEY, JSON.stringify(this.data))
    } catch {
      // Hết dung lượng / bị chặn: bỏ qua, tiến trình vẫn còn trong bộ nhớ
    }
  }

  /** Kiểm tra & làm sạch dữ liệu (hỗ trợ cả save v1 cũ và v2 mới). */
  private sanitize(raw: unknown): SaveData | null {
    if (typeof raw !== 'object' || raw === null) return null
    const r = raw as Record<string, unknown>
    if (r.version !== 1 && r.version !== SAVE_VERSION) return null
    if (typeof r.levels !== 'object' || r.levels === null) return null

    const maxLevel = Math.max(1, this.levelOrder.length)
    let highest = 1
    if (isFiniteNumber(r.highestUnlockedLevel)) {
      highest = Math.max(1, Math.min(maxLevel, Math.floor(r.highestUnlockedLevel)))
    }
    if (Array.isArray(r.unlockedLevels)) {
      for (const id of r.unlockedLevels) {
        if (typeof id === 'string') {
          const idx = this.levelOrder.indexOf(id)
          if (idx >= 0) highest = Math.max(highest, Math.min(maxLevel, idx + 1))
        }
      }
    }

    const levelStars: Record<string, number> = {}
    if (typeof r.levelStars === 'object' && r.levelStars !== null) {
      for (const [id, v] of Object.entries(r.levelStars as Record<string, unknown>)) {
        if (isFiniteNumber(v)) {
          const s = Math.max(0, Math.min(3, Math.floor(v)))
          if (s > 0) levelStars[id] = s
        }
      }
    }

    const levels: Record<string, LevelRecord> = {}
    for (const [id, v] of Object.entries(r.levels as Record<string, unknown>)) {
      if (typeof v !== 'object' || v === null) return null
      const rec = v as Record<string, unknown>
      if (!isFiniteNumber(rec.bestScore) || !isFiniteNumber(rec.wins) || !isFiniteNumber(rec.plays)) return null
      if (rec.bestTime !== null && !isFiniteNumber(rec.bestTime)) return null
      levels[id] = {
        bestScore: Math.max(0, rec.bestScore),
        bestTime: rec.bestTime as number | null,
        wins: Math.max(0, Math.floor(rec.wins)),
        plays: Math.max(0, Math.floor(rec.plays)),
      }
    }

    return {
      version: SAVE_VERSION,
      highestUnlockedLevel: highest,
      levelStars,
      unlockedLevels: this.levelOrder.slice(0, highest),
      levels,
    }
  }
}
