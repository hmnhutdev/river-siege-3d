// [LỚP 2: SIMULATION] - Điều phối các đợt thuyền xuất phát từ Thành A (hỗ trợ sông đa nhánh & gọi đợt sớm).
// Pure TypeScript: KHÔNG import three / react / DOM.
import type { WaveDef } from '../data/types'

/** Hệ số vàng thưởng mỗi giây gọi đợt thuyền sớm. */
export const EARLY_CALL_GOLD_PER_SEC = 15

interface ScheduledSpawn {
  /** Thời điểm (giây, tính từ lúc đợt bắt đầu) */
  time: number
  shipType: string
  pathIndex: number
  waveNumber: number
}

export interface WaveManagerCallbacks {
  onWaveStarted: (waveNumber: number, totalWaves: number) => void
  onSpawn: (shipType: string, pathIndex: number, waveNumber: number) => void
  onWaveSpawnsFinished?: (waveNumber: number) => void
}

export class WaveManager {
  private readonly waves: WaveDef[]
  private readonly callbacks: WaveManagerCallbacks

  /** Index đợt đang xử lý (waves.length = đã xong toàn bộ) */
  private waveIndex = 0
  private waveStarted = false
  private countdown: number
  private waveTime = 0
  private schedule: ScheduledSpawn[] = []
  private nextSpawn = 0

  constructor(waves: WaveDef[], callbacks: WaveManagerCallbacks) {
    this.waves = waves
    this.callbacks = callbacks
    this.countdown = waves.length > 0 ? waves[0].delayBeforeStart : 0
  }

  /** Số thứ tự đợt hiện tại (0 = chưa bắt đầu). */
  get currentWave(): number {
    if (!this.waveStarted && this.waveIndex === 0) return 0
    return Math.min(this.waveIndex + (this.waveStarted ? 1 : 0), this.waves.length)
  }

  get totalWaves(): number {
    return this.waves.length
  }

  /** Đã spawn hết thuyền của mọi đợt. */
  get finished(): boolean {
    return this.waveIndex >= this.waves.length
  }

  /** Chỉ số đợt sắp tới (null nếu không còn đợt chưa bắt đầu). */
  get upcomingWaveIndex(): number | null {
    const idx = this.waveStarted ? this.waveIndex + 1 : this.waveIndex
    return idx < this.waves.length ? idx : null
  }

  /** Giây còn lại trước khi đợt kế tiếp bắt đầu (0 nếu đang trong đợt hoặc đã hết). */
  get timeToNextWave(): number {
    return this.waveStarted || this.finished ? 0 : Math.max(0, this.countdown)
  }

  /** Có đang ở thời gian chờ giữa các đợt và cho phép gọi đợt sớm hay không. */
  get canCallEarly(): boolean {
    return !this.waveStarted && !this.finished && this.countdown > 0.05
  }

  /** Số vàng thưởng nếu gọi đợt tiếp theo sớm ngay lúc này. */
  get earlyCallReward(): number {
    return this.canCallEarly ? Math.round(EARLY_CALL_GOLD_PER_SEC * this.countdown) : 0
  }

  /**
   * Gọi đợt tiếp theo ngay lập tức khi đang trong thời gian chờ.
   * Trả về số vàng thưởng (`Math.round(15 * số giây gọi sớm)`), hoặc 0 nếu không gọi được.
   */
  callNextWaveEarly(): number {
    if (!this.canCallEarly) return 0
    const bonus = Math.round(EARLY_CALL_GOLD_PER_SEC * this.countdown)
    this.countdown = 0
    this.startWave()
    this.advanceSpawns(0)
    return bonus
  }

  update(dt: number): void {
    if (this.finished) return

    if (!this.waveStarted) {
      this.countdown -= dt
      if (this.countdown > 0) return
      // Phần dư của dt được chuyển sang đợt mới để không mất thời gian
      const carry = -this.countdown
      this.startWave()
      this.advanceSpawns(carry)
      return
    }

    this.advanceSpawns(dt)
  }

  private startWave(): void {
    const wave = this.waves[this.waveIndex]
    this.waveStarted = true
    this.waveTime = 0
    this.nextSpawn = 0
    this.schedule = WaveManager.buildSchedule(wave)
    this.callbacks.onWaveStarted(wave.waveNumber, this.waves.length)
  }

  private advanceSpawns(dt: number): void {
    this.waveTime += dt
    while (this.nextSpawn < this.schedule.length && this.schedule[this.nextSpawn].time <= this.waveTime) {
      const entry = this.schedule[this.nextSpawn]
      this.callbacks.onSpawn(entry.shipType, entry.pathIndex, entry.waveNumber)
      this.nextSpawn++
    }

    if (this.nextSpawn >= this.schedule.length) {
      // Đợt này spawn xong -> báo hoàn tất spawn và chuẩn bị đợt kế tiếp
      const finishedWaveNumber = this.waves[this.waveIndex].waveNumber
      const lastTime = this.schedule.length > 0 ? this.schedule[this.schedule.length - 1].time : 0
      const leftover = Math.max(0, this.waveTime - lastTime)
      this.waveIndex++
      this.waveStarted = false
      this.callbacks.onWaveSpawnsFinished?.(finishedWaveNumber)
      if (this.waveIndex < this.waves.length) {
        this.countdown = Math.max(0, this.waves[this.waveIndex].delayBeforeStart - leftover)
      }
    }
  }

  /**
   * Các nhóm cùng `pathIndex` chạy tuần tự; các nhóm khác `pathIndex` chạy song song
   * để bản đồ sông 2 nhánh có thuyền tiến công đồng thời từ cả 2 ngả.
   */
  private static buildSchedule(wave: WaveDef): ScheduledSpawn[] {
    const list: ScheduledSpawn[] = []
    const cursors = new Map<number, number>()
    for (const group of wave.spawns) {
      const pathIndex = group.pathIndex ?? 0
      let cursor = cursors.get(pathIndex) ?? 0
      for (let i = 0; i < group.count; i++) {
        list.push({ time: cursor, shipType: group.shipType, pathIndex, waveNumber: wave.waveNumber })
        if (i < group.count - 1) cursor += group.interval
      }
      cursors.set(pathIndex, cursor + group.interval)
    }
    list.sort((a, b) => a.time - b.time)
    return list
  }
}
