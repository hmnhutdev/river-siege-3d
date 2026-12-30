// [LỚP 3B: UI] - Bản đồ Chiến dịch 2.0 (Hải đồ Steampunk Đại Trường Hà + Nút Bách khoa Codex).
import {
  Anchor,
  BookOpen,
  Coins,
  Compass,
  Lock,
  Play,
  Save,
  Shield,
  Skull,
  Star,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react'
import { useEffect, useReducer } from 'react'
import type { SoundManager } from '../audio/SoundManager'
import { CAMPAIGN_LEVELS } from '../data'
import type { BiomeId } from '../data/types'
import type { SaveManager } from '../engine/SaveManager'

const BIOME_BADGE: Record<BiomeId, { label: string; badgeClass: string }> = {
  plains: { label: 'Đồng bằng', badgeClass: 'bg-emerald-500/20 text-emerald-300 ring-emerald-400/40' },
  canyon: { label: 'Hẻm đá', badgeClass: 'bg-orange-500/20 text-orange-300 ring-orange-400/40' },
  island: { label: 'Cù lao', badgeClass: 'bg-cyan-500/20 text-cyan-300 ring-cyan-400/40' },
  industrial: { label: 'Công nghiệp', badgeClass: 'bg-slate-500/25 text-slate-200 ring-slate-400/40' },
  citadel: { label: 'Pháo đài lửa', badgeClass: 'bg-rose-500/20 text-rose-300 ring-rose-400/40' },
}

function Stars({ count }: { count: number }) {
  return (
    <div className="flex items-center gap-0.5" aria-label={`${count} trên 3 sao`}>
      {[1, 2, 3].map((n) => (
        <Star
          key={n}
          className={`h-4 w-4 ${
            n <= count
              ? 'fill-amber-400 text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.7)]'
              : 'text-slate-700'
          }`}
        />
      ))}
    </div>
  )
}

export default function CampaignMap({
  saveManager,
  soundManager,
  onSelectLevel,
  onOpenSave,
  onOpenCodex,
}: {
  saveManager: SaveManager
  soundManager: SoundManager
  onSelectLevel: (levelId: string) => void
  onOpenSave: () => void
  onOpenCodex: () => void
}) {
  const [, syncAudio] = useReducer((n: number) => n + 1, 0)
  useEffect(() => soundManager.subscribe(syncAudio), [soundManager])

  const totalStars = saveManager.getTotalStars()
  const maxStars = CAMPAIGN_LEVELS.length * 3
  const highestUnlocked = saveManager.getHighestUnlockedLevel()
  const muted = soundManager.isMuted()
  const volume = soundManager.getVolume()

  return (
    <div
      className="relative flex h-screen w-screen flex-col overflow-y-auto text-slate-100"
      style={{
        backgroundColor: '#0b1422',
        backgroundImage:
          'radial-gradient(circle at 20% 20%, rgba(14, 116, 144, 0.24), transparent 45%), radial-gradient(circle at 82% 85%, rgba(180, 83, 9, 0.16), transparent 45%), linear-gradient(rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.06) 1px, transparent 1px)',
        backgroundSize: '100% 100%, 100% 100%, 40px 40px, 40px 40px',
      }}
    >
      {/* Hoa gió la bàn hải đồ chìm ở góc dưới trái */}
      <Compass className="pointer-events-none fixed bottom-6 left-6 hidden h-40 w-40 text-amber-500/8 lg:block" />

      {/* Đầu trang Steampunk */}
      <header className="sticky top-0 z-10 border-b border-amber-500/50 bg-slate-950/92 px-6 py-4 shadow-xl backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 shadow-inner ring-1 ring-amber-400/70">
              <Anchor className="h-6 w-6 text-amber-400" />
            </div>
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-amber-400">
                Hải đồ Chiến dịch Đại Trường Hà
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-white">RIVER SIEGE 3D</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-xl bg-slate-900/90 px-3.5 py-2 text-xs ring-1 ring-amber-500/50 backdrop-blur-md">
              <div className="text-slate-400">Tổng sao</div>
              <div className="flex items-center gap-1 font-mono text-base font-bold text-amber-300">
                <Star className="h-4 w-4 fill-amber-400 text-amber-300" />
                {totalStars} / {maxStars}
              </div>
            </div>

            <div className="rounded-xl bg-slate-900/90 px-3.5 py-2 text-xs ring-1 ring-amber-500/50 backdrop-blur-md">
              <div className="text-slate-400">Đã mở khóa</div>
              <div className="font-mono text-base font-bold text-emerald-300">
                Ải {highestUnlocked} / {CAMPAIGN_LEVELS.length}
              </div>
            </div>

            <button
              data-testid="open-codex-btn"
              onClick={onOpenCodex}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-amber-100 ring-1 ring-amber-500/60 transition hover:bg-slate-800"
            >
              <BookOpen className="h-4 w-4 text-amber-400" />
              Bách khoa
            </button>

            <button
              onClick={() => soundManager.toggleMute()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900/90 px-3 py-2.5 text-xs font-bold text-amber-200 ring-1 ring-amber-500/50 transition hover:bg-slate-800"
              title={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            >
              {muted || volume <= 0 ? (
                <VolumeX className="h-4 w-4 text-slate-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-amber-400" />
              )}
            </button>

            <button
              onClick={onOpenSave}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-amber-100 ring-1 ring-amber-500/60 transition hover:bg-slate-800"
            >
              <Save className="h-4 w-4 text-sky-400" />
              Sao lưu / Khôi phục
            </button>
          </div>
        </div>
      </header>

      {/* Lộ trình 5 ải dọc dòng sông uốn lượn SVG */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">
        <div className="relative">
          {/* Dòng sông SVG uốn lượn nối 5 mốc pháo đài */}
          <svg
            aria-hidden="true"
            viewBox="0 0 64 600"
            preserveAspectRatio="none"
            className="pointer-events-none absolute top-4 bottom-4 left-0 hidden h-[calc(100%-2rem)] w-16 sm:block"
          >
            <defs>
              <linearGradient id="riverChartGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="50%" stopColor="#f59e0b" />
                <stop offset="100%" stopColor="#f43f5e" />
              </linearGradient>
            </defs>
            <path
              d="M32 10 C 54 95, 10 180, 32 290 C 54 400, 12 490, 32 590"
              fill="none"
              stroke="rgba(56, 189, 248, 0.22)"
              strokeWidth="16"
              strokeLinecap="round"
            />
            <path
              d="M32 10 C 54 95, 10 180, 32 290 C 54 400, 12 490, 32 590"
              fill="none"
              stroke="url(#riverChartGrad)"
              strokeWidth="4"
              strokeDasharray="6 7"
              strokeLinecap="round"
            />
          </svg>

          <div className="space-y-4">
            {CAMPAIGN_LEVELS.map((level, index) => {
              const stageNum = index + 1
              const unlocked = saveManager.isUnlocked(level.id)
              const stars = saveManager.getLevelStars(level.id)
              const rec = saveManager.getLevelRecord(level.id)
              const branchCount = level.riverPaths?.length ?? (level.riverPath ? 1 : 0)
              const hasBoss = level.waves.some((w) =>
                w.spawns.some((sp) => sp.shipType === 'super_dreadnought'),
              )
              const biome = BIOME_BADGE[level.biome ?? 'plains']

              return (
                <div
                  key={level.id}
                  className={`relative flex flex-col gap-4 rounded-2xl p-5 backdrop-blur-md transition sm:ml-16 sm:flex-row sm:items-center sm:justify-between ${
                    unlocked
                      ? 'steampunk-panel hover:brightness-105'
                      : 'bg-slate-900/55 opacity-60 ring-1 ring-white/10'
                  }`}
                >
                  {/* Mốc huy hiệu số ải trên dòng sông */}
                  <div
                    className={`hidden h-11 w-11 items-center justify-center rounded-full text-sm font-extrabold shadow-xl ring-2 sm:absolute sm:-left-13.5 sm:flex ${
                      unlocked
                        ? stars > 0
                          ? 'bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 ring-amber-200'
                          : 'bg-gradient-to-br from-sky-400 to-cyan-600 text-slate-950 ring-amber-300'
                        : 'bg-slate-800 text-slate-400 ring-slate-600'
                    }`}
                  >
                    {unlocked ? stageNum : <Lock className="h-4 w-4" />}
                  </div>

                  {/* Thông tin ải */}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300 ring-1 ring-amber-400/40">
                        Ải {stageNum}
                      </span>
                      <span className={`rounded px-2 py-0.5 text-[11px] font-bold ring-1 ${biome.badgeClass}`}>
                        {biome.label}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-sky-300">
                        <Waves className="h-3 w-3" />
                        {branchCount > 1 ? `${branchCount} nhánh (Cù lao)` : '1 nhánh sông'}
                      </span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                        {level.waves.length} đợt thuyền
                      </span>
                      {hasBoss && (
                        <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-300 ring-1 ring-rose-400/40">
                          <Skull className="h-3 w-3" />
                          BOSS Siêu Hạm
                        </span>
                      )}
                    </div>

                    <h2 className="mt-1.5 text-lg font-extrabold text-white">{level.name}</h2>
                    {level.description && (
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{level.description}</p>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs">
                      <Stars count={stars} />
                      <span className="inline-flex items-center gap-1 font-mono text-slate-400">
                        <Shield className="h-3.5 w-3.5 text-rose-400" />
                        {level.castleA.maxHp.toLocaleString()} HP
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-amber-300/90">
                        <Coins className="h-3.5 w-3.5" />
                        {level.startingGold}
                      </span>
                      {rec && rec.bestScore > 0 && (
                        <span className="font-mono text-emerald-300">
                          Kỷ lục: {rec.bestScore}đ
                          {rec.bestTime !== null ? ` (${Math.floor(rec.bestTime)}s)` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Nút vào trận */}
                  <div className="shrink-0">
                    {unlocked ? (
                      <button
                        onClick={() => onSelectLevel(level.id)}
                        className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-700 px-5 py-2.5 text-sm font-extrabold text-white shadow-lg ring-1 ring-emerald-300/60 transition hover:brightness-110 active:scale-95 sm:w-auto"
                      >
                        <Play className="h-4 w-4 fill-white" />
                        {stars > 0 ? 'Chơi lại ải' : 'Vào trận'}
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800/80 px-4 py-2.5 text-xs font-semibold text-slate-400 ring-1 ring-white/10">
                        <Lock className="h-3.5 w-3.5" />
                        Thắng Ải {stageNum - 1} để mở
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </main>
    </div>
  )
}
