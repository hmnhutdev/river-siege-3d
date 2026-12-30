// [LỚP 2: SIMULATION] - Đường cong dòng sông (Catmull-Rom) hỗ trợ đơn nhánh & đa nhánh.
// Pure TypeScript: KHÔNG import three / react / DOM.
import type { LevelDef } from '../data/types'

export type PathPoint = [number, number, number]

export interface PathSample {
  x: number
  y: number
  z: number
  /**
   * Góc xoay quanh trục Y (radian), quy ước hướng "mũi" của mô hình là +Z:
   * yaw = atan2(dx, dz). Dùng trực tiếp cho `mesh.rotation.y`.
   */
  yaw: number
}

const SAMPLES_PER_SEGMENT = 48

/** Nội suy Catmull-Rom (uniform) cho một thành phần. */
function catmullRom(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const u2 = u * u
  const u3 = u2 * u
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * u +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * u3)
  )
}

export class RiverPath {
  private readonly points: PathPoint[]
  /** Các điểm đã lấy mẫu dày dọc đường cong */
  private readonly sx: number[] = []
  private readonly sy: number[] = []
  private readonly sz: number[] = []
  /** Chiều dài tích lũy tại mỗi mẫu */
  private readonly cum: number[] = []
  readonly length: number

  constructor(points: PathPoint[]) {
    if (points.length < 2) throw new Error('RiverPath cần ít nhất 2 điểm')
    this.points = points.map((p) => [p[0], p[1], p[2]] as PathPoint)

    const n = this.points.length
    const pt = (i: number): PathPoint => this.points[Math.max(0, Math.min(n - 1, i))]

    for (let seg = 0; seg < n - 1; seg++) {
      const p0 = pt(seg - 1)
      const p1 = pt(seg)
      const p2 = pt(seg + 1)
      const p3 = pt(seg + 2)
      // Đoạn cuối bao gồm cả điểm kết thúc (u = 1)
      const steps = seg === n - 2 ? SAMPLES_PER_SEGMENT : SAMPLES_PER_SEGMENT - 1
      for (let s = 0; s <= steps; s++) {
        const u = s / SAMPLES_PER_SEGMENT
        this.sx.push(catmullRom(p0[0], p1[0], p2[0], p3[0], u))
        this.sy.push(catmullRom(p0[1], p1[1], p2[1], p3[1], u))
        this.sz.push(catmullRom(p0[2], p1[2], p2[2], p3[2], u))
      }
    }

    // Chiều dài tích lũy (để t tỉ lệ theo quãng đường => tốc độ thuyền đều)
    let total = 0
    this.cum.push(0)
    for (let i = 1; i < this.sx.length; i++) {
      total += Math.hypot(
        this.sx[i] - this.sx[i - 1],
        this.sy[i] - this.sy[i - 1],
        this.sz[i] - this.sz[i - 1],
      )
      this.cum.push(total)
    }
    this.length = total
  }

  /** Lấy điểm + hướng tại t ∈ [0, 1] (tham số hóa theo chiều dài cung). */
  getPointAt(t: number): PathSample {
    const tt = Math.max(0, Math.min(1, t))
    const target = tt * this.length

    // Tìm nhị phân đoạn chứa `target`
    let lo = 0
    let hi = this.cum.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (this.cum[mid] <= target) lo = mid
      else hi = mid
    }

    const segLen = this.cum[hi] - this.cum[lo]
    const f = segLen > 1e-9 ? (target - this.cum[lo]) / segLen : 0

    const x = this.sx[lo] + (this.sx[hi] - this.sx[lo]) * f
    const y = this.sy[lo] + (this.sy[hi] - this.sy[lo]) * f
    const z = this.sz[lo] + (this.sz[hi] - this.sz[lo]) * f
    const dx = this.sx[hi] - this.sx[lo]
    const dz = this.sz[hi] - this.sz[lo]

    return { x, y, z, yaw: Math.atan2(dx, dz) }
  }

  /** Các điểm đã lấy mẫu (để renderer vẽ dải sông). */
  getSampledPoints(): PathPoint[] {
    return this.sx.map((x, i) => [x, this.sy[i], this.sz[i]] as PathPoint)
  }
}

/**
 * Tạo mảng RiverPath từ cấu hình ải.
 * Hỗ trợ `riverPaths` (đa nhánh) và tương thích ngược với `riverPath` (1 nhánh).
 */
export function createRiverPaths(level: Pick<LevelDef, 'riverPaths' | 'riverPath'>): RiverPath[] {
  const rawPaths =
    level.riverPaths && level.riverPaths.length > 0
      ? level.riverPaths
      : level.riverPath && level.riverPath.length >= 2
        ? [level.riverPath]
        : []
  if (rawPaths.length === 0) {
    throw new Error('Cấu hình ải cần ít nhất 1 nhánh sông (riverPaths hoặc riverPath)')
  }
  return rawPaths.map((pts) => new RiverPath(pts))
}
