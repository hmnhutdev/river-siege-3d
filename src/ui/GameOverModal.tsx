// [LỚP 3B: HUD] - Màn hình Thắng/Thua Steampunk: hiển thị sao (1–3★), kỷ lục & 3 nút điều hướng.
import { ChevronRight, Map as MapIcon, RotateCcw, Save, Star } from 'lucide-react'
import type { GameEngine } from '../engine/GameEngine'
import type { SaveManager } from '../engine/SaveManager'
import { useEngineTick } from './useEngineTick'

export default function GameOverModal({
  engine,
  saveManager,
  hasNextLevel,
  onNextLevel,
  onReplay,
  onReturnToMap,
  onOpenSave,
}: {
  engine: GameEngine
  saveManager: SaveManager
  hasNextLevel: boolean
  onNextLevel: () => void
  onReplay: () => void
  onReturnToMap: () => void
  onOpenSave: () => void
}) {
  useEngineTick()
  const s = engine.getState()
  if (s.status === 'playing') return null

  const won = s.status === 'won'
  const record = saveManager.getLevelRecord(s.levelId)
  const lastRun = saveManager.getLastRun()

  return (
    <div
      data-testid="game-over-modal"
      className="pointer-events-auto absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-2xl bg-slate-900/95 p-7 text-center shadow-2xl ring-1 ring-amber-500/60 backdrop-blur-md">
        <h2 className={`text-4xl font-extrabold tracking-wide ${won ? 'text-amber-300' : 'text-rose-400'}`}>
          {won ? 'CHIẾN THẮNG!' : 'THẤT BẠI'}
        </h2>
        <p className="mt-2 text-sm text-slate-300">
          {won
            ? s.castleA.hp <= 0
              ? 'Thành A đã bị phá hủy hoàn toàn!'
              : 'Đã tiêu diệt sạch toàn bộ hạm đội địch!'
            : 'Thành B đã thất thủ.'}
        </p>

        {/* Số sao đạt được khi thắng */}
        {won && (
          <div className="mt-4 flex flex-col items-center">
            <div className="flex items-center gap-2" aria-label={`Đạt ${s.starsEarned} sao`}>
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  className={`h-9 w-9 ${
                    n <= s.starsEarned
                      ? 'fill-amber-400 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.75)]'
                      : 'text-slate-700'
                  }`}
                />
              ))}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-400">
              Máu Thành B còn {Math.round((s.castleB.hp / s.castleB.maxHp) * 100)}% (≥80%: 3★ · ≥40%: 2★ · &gt;0%: 1★)
            </div>
          </div>
        )}

        {lastRun?.isNewRecord && (
          <div className="mt-3 inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-300 ring-1 ring-amber-400/50">
            <Star className="h-3.5 w-3.5 fill-amber-400" />
            Kỷ lục điểm mới!
          </div>
        )}

        <dl className="mt-5 grid grid-cols-2 gap-2 rounded-xl bg-slate-950/65 p-3.5 text-left text-xs text-slate-300 ring-1 ring-amber-500/25">
          <dt>Điểm lượt này</dt>
          <dd className="text-right font-mono font-bold text-amber-300">{s.score}</dd>
          <dt>Điểm cao nhất</dt>
          <dd className="text-right font-mono text-white">{record?.bestScore ?? s.score}</dd>
          <dt>Thuyền đã diệt</dt>
          <dd className="text-right font-mono text-white">{s.kills}</dd>
          <dt>Thời gian</dt>
          <dd className="text-right font-mono text-white">{Math.floor(s.time)}s</dd>
          <dt>Thành A còn lại</dt>
          <dd className="text-right font-mono text-white">
            {Math.ceil(s.castleA.hp)} / {s.castleA.maxHp}
          </dd>
          <dt>Thành B còn lại</dt>
          <dd className="text-right font-mono text-white">
            {Math.ceil(s.castleB.hp)} / {s.castleB.maxHp}
          </dd>
          {record && (
            <>
              <dt>Thắng / Tổng lượt</dt>
              <dd className="text-right font-mono text-white">
                {record.wins} / {record.plays}
              </dd>
            </>
          )}
        </dl>

        {/* 3 nút điều hướng chính */}
        <div className="mt-6 flex flex-col gap-2">
          {won && hasNextLevel && (
            <button
              className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-base font-bold text-white ring-1 ring-emerald-300/60 transition hover:bg-emerald-500 active:scale-[0.98]"
              onClick={onNextLevel}
            >
              Ải tiếp theo
              <ChevronRight className="h-5 w-5" />
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-bold text-white transition active:scale-[0.98] ${
                won && hasNextLevel
                  ? 'bg-sky-600 ring-1 ring-sky-300/40 hover:bg-sky-500'
                  : 'bg-emerald-600 ring-1 ring-emerald-300/40 hover:bg-emerald-500'
              }`}
              onClick={onReplay}
            >
              <RotateCcw className="h-4 w-4" />
              Chơi lại
            </button>
            <button
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-800 py-2.5 text-sm font-bold text-amber-100 ring-1 ring-amber-500/40 transition hover:bg-slate-700 active:scale-[0.98]"
              onClick={onReturnToMap}
            >
              <MapIcon className="h-4 w-4 text-amber-400" />
              Về bản đồ
            </button>
          </div>
          <button
            className="mt-1 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-slate-800/80 py-2 text-xs font-semibold text-slate-300 ring-1 ring-white/10 transition hover:bg-slate-700"
            onClick={onOpenSave}
          >
            <Save className="h-3.5 w-3.5 text-sky-400" />
            Sao lưu / Khôi phục tiến trình (Base64)
          </button>
        </div>
      </div>
    </div>
  )
}
