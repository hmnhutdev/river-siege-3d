// [LỚP 3B: HUD] - Giao diện Steampunk Diegetic: Thanh máu có damage trail, Toast thông báo sự kiện,
// Huy hiệu kỹ năng với Icon & Cooldown quạt tròn, Điều khiển Camera/Chất lượng đồ họa/Âm thanh SFX+BGM.
// Không chứa logic game: chỉ đọc GameState và gửi lệnh tới GameEngine / SoundManager.
import {
  Coins,
  Compass,
  FastForward,
  Map as MapIcon,
  Music,
  Pause,
  Play,
  Save,
  Shield,
  Skull,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react'
import { useEffect, useReducer, useRef, useState } from 'react'
import type { SoundManager } from '../audio/SoundManager'
import type { SkillId } from '../data/types'
import type { GameEngine, SkillFailReason } from '../engine/GameEngine'
import type { SaveManager } from '../engine/SaveManager'
import type { GraphicsQuality } from '../renderer/SceneManager'
import { SKILL_META } from './itemMeta'
import { useEngineTick } from './useEngineTick'

const SKILL_FAIL_TEXT: Record<SkillFailReason, string> = {
  game_over: 'Trận đã kết thúc',
  cooldown: 'Đang hồi chiêu',
  not_enough_gold: 'Không đủ vàng',
}

interface ToastMessage {
  id: number
  title: string
  subtitle?: string
  tone: 'amber' | 'emerald' | 'crimson'
}

function HealthBar({
  label,
  hp,
  maxHp,
  barClass,
  iconColor,
  testId,
}: {
  label: string
  hp: number
  maxHp: number
  barClass: string
  iconColor: string
  testId: string
}) {
  const pct = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0
  const [trailPct, setTrailPct] = useState(pct)
  const prevPctRef = useRef(pct)
  const [hitFlash, setHitFlash] = useState(false)

  useEffect(() => {
    if (pct < prevPctRef.current - 0.1) {
      const flashStart = window.setTimeout(() => setHitFlash(true), 0)
      const flashEnd = window.setTimeout(() => setHitFlash(false), 260)
      const trailTimer = window.setTimeout(() => setTrailPct(pct), 220)
      prevPctRef.current = pct
      return () => {
        window.clearTimeout(flashStart)
        window.clearTimeout(flashEnd)
        window.clearTimeout(trailTimer)
      }
    }
    const syncTimer = window.setTimeout(() => setTrailPct(pct), 0)
    prevPctRef.current = pct
    return () => window.clearTimeout(syncTimer)
  }, [pct])

  return (
    <div
      data-testid={testId}
      className={`steampunk-panel w-72 rounded-xl px-3 py-2 backdrop-blur-md transition ${
        hitFlash ? 'ring-2 ring-rose-400/90' : ''
      }`}
    >
      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-1.5 truncate font-bold tracking-wide text-amber-100">
          <Shield className={`h-3.5 w-3.5 shrink-0 ${iconColor}`} />
          <span className="truncate">{label}</span>
        </span>
        <span className="shrink-0 whitespace-nowrap font-mono text-slate-200">
          {Math.ceil(hp)} / {maxHp}
        </span>
      </div>
      <div className="relative h-2.5 overflow-hidden rounded-full bg-slate-800 ring-1 ring-white/10">
        {/* Vệt tụt máu trễ màu trắng/vàng nhạt giúp cảm nhận rõ lực sát thương */}
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-amber-100/80 transition-[width] duration-500 ease-out"
          style={{ width: `${Math.max(pct, trailPct)}%` }}
        />
        <div
          className={`relative h-full rounded-full transition-[width] duration-150 ease-linear ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

function SkillButton({ engine, skillId, hotkey }: { engine: GameEngine; skillId: SkillId; hotkey: string }) {
  const skill = engine.getState().skills[skillId]
  const check = engine.checkUseSkill(skillId)
  const meta = SKILL_META[skillId]
  const onCooldown = skill.cooldownRemaining > 0
  const cdDeg =
    skill.cooldownDuration > 0
      ? Math.max(0, Math.min(360, (skill.cooldownRemaining / skill.cooldownDuration) * 360))
      : 0

  const isFire = skillId === 'fire_ship'

  return (
    <button
      data-testid={`skill-${skillId}`}
      disabled={!check.ok}
      title={
        check.ok
          ? `[${hotkey}] ${skill.name}: ${meta.desc}`
          : `[${hotkey}] ${skill.name} — ${SKILL_FAIL_TEXT[check.reason]}`
      }
      onClick={() => engine.useSkill(skillId)}
      className={`pointer-events-auto relative flex w-50 items-center gap-2.5 overflow-hidden rounded-xl p-2 text-left shadow-xl backdrop-blur-md transition ${
        check.ok
          ? isFire
            ? 'cursor-pointer bg-gradient-to-r from-orange-800/95 to-amber-700/95 text-white ring-1 ring-amber-300 hover:brightness-110 active:scale-95'
            : 'cursor-pointer bg-gradient-to-r from-rose-800/95 to-orange-700/95 text-white ring-1 ring-amber-300 hover:brightness-110 active:scale-95'
          : 'cursor-not-allowed bg-slate-900/92 text-slate-300 ring-1 ring-amber-500/35 opacity-85'
      }`}
    >
      {/* Icon kỹ năng kèm lớp phủ Cooldown dạng quạt tròn */}
      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-lg ring-1 ring-amber-300/70">
        <img src={meta.icon} alt={skill.name} draggable={false} className="h-full w-full object-cover" />
        {onCooldown && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `conic-gradient(rgba(2,6,23,0.78) ${cdDeg}deg, transparent ${cdDeg}deg)`,
            }}
          />
        )}
        <span className="absolute right-0.5 bottom-0.5 rounded bg-slate-950/85 px-1 font-mono text-[9px] font-extrabold text-amber-300">
          {hotkey}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-xs font-extrabold">{meta.shortName}</span>
          {onCooldown && (
            <span className="shrink-0 rounded bg-slate-950/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
              {skill.cooldownRemaining.toFixed(1)}s
            </span>
          )}
        </div>
        <div className="mt-1 flex items-center justify-between text-[11px]">
          <span
            className={`flex items-center gap-0.5 font-mono font-bold ${
              !check.ok && check.reason === 'not_enough_gold' ? 'text-rose-400' : 'text-amber-300'
            }`}
          >
            <Coins className="h-3 w-3" />
            {skill.cost}
          </span>
          <span className="text-[10px] text-slate-200/85">
            {onCooldown ? 'Đang hồi' : check.ok ? 'Sẵn sàng' : 'Thiếu vàng'}
          </span>
        </div>
      </div>
    </button>
  )
}

export default function HUD({
  engine,
  saveManager,
  soundManager,
  graphicsQuality,
  disabledHotkeys = false,
  onOpenSave,
  onReturnToMap,
  onResetCamera,
  onToggleQuality,
}: {
  engine: GameEngine
  saveManager: SaveManager
  soundManager: SoundManager
  graphicsQuality: GraphicsQuality
  disabledHotkeys?: boolean
  onOpenSave: () => void
  onReturnToMap: () => void
  onResetCamera: () => void
  onToggleQuality: () => void
}) {
  useEngineTick()
  const [, syncAudio] = useReducer((n: number) => n + 1, 0)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const toastIdRef = useRef(1)

  useEffect(() => soundManager.subscribe(syncAudio), [soundManager])

  // Lắng nghe EventBus để hiện Toast thông báo chiến thuật (Wave bắt đầu / Dọn sạch đợt / Cảnh báo Boss)
  useEffect(() => {
    let clearTimer: number | null = null
    const pushToast = (title: string, subtitle: string, tone: ToastMessage['tone']) => {
      setToast({ id: toastIdRef.current++, title, subtitle, tone })
      if (clearTimer) window.clearTimeout(clearTimer)
      clearTimer = window.setTimeout(() => setToast(null), 3000)
    }

    const offWave = engine.events.on('WAVE_STARTED', (e) => {
      pushToast(`Đợt thuyền ${e.waveNumber}/${e.totalWaves} bắt đầu!`, 'Hạm đội Phương Bắc đang rời cảng Thành A.', 'amber')
    })
    const offCleared = engine.events.on('WAVE_CLEARED', (e) => {
      pushToast(
        `Dọn sạch Đợt ${e.waveNumber}!`,
        `Thành B khai hỏa pháo kích -${e.barrageDamage.toLocaleString()} HP Thành A!`,
        'emerald',
      )
    })
    const offBoss = engine.events.on('BOSS_SPAWNED', (e) => {
      pushToast(`CẢNH BÁO BOSS: ${e.name}!`, `${e.maxHp.toLocaleString()} HP · Chuyển Đại Pháo sang chế độ "Máu cao"!`, 'crimson')
    })

    return () => {
      offWave()
      offCleared()
      offBoss()
      if (clearTimer) window.clearTimeout(clearTimer)
    }
  }, [engine])

  // Phím tắt toàn cục trong trận đấu (tự khóa khi mở modal hoặc đang gõ trong input)
  useEffect(() => {
    if (disabledHotkeys) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return

      const state = engine.getState()
      const key = e.key.toLowerCase()

      if (e.key === 'Escape') {
        if (state.selectedSlotId) engine.selectSlot(null)
        return
      }
      if (key === 'r') {
        onResetCamera()
        return
      }
      if (state.status !== 'playing') return

      if (e.code === 'Space') {
        e.preventDefault()
        engine.togglePause()
      } else if (key === 'f') {
        engine.setSpeed(state.speedMultiplier === 1 ? 2 : 1)
      } else if (key === 'e') {
        engine.callNextWaveEarly()
      } else if (key === 'q') {
        engine.useSkill('fire_ship')
      } else if (key === 'w') {
        engine.useSkill('upstream_barrage')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [engine, disabledHotkeys, onResetCamera])

  const s = engine.getState()
  const rec = saveManager.getLevelRecord(s.levelId)
  const muted = soundManager.isMuted()
  const volume = soundManager.getVolume()
  const bgmMuted = soundManager.isBgmMuted()
  const bossShip = s.ships.find((sh) => sh.typeId === 'super_dreadnought' && sh.hp > 0)

  const btn =
    'pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-xs font-bold text-amber-100 shadow-lg ring-1 ring-amber-500/60 backdrop-blur-md transition hover:bg-slate-800 active:scale-95'

  const toastToneClass =
    toast?.tone === 'crimson'
      ? 'bg-rose-950/95 text-rose-100 ring-2 ring-rose-400'
      : toast?.tone === 'emerald'
        ? 'bg-emerald-950/95 text-emerald-100 ring-1 ring-emerald-400'
        : 'bg-slate-900/95 text-amber-100 ring-1 ring-amber-400/80'

  return (
    <div className="pointer-events-none absolute inset-0 select-none text-slate-100">
      {/* Trên: Thành A | Tên ải & đợt (+ Xem trước đợt tới + Boss + Toast) | Vàng + điều khiển + Âm thanh */}
      <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
        <div className="flex flex-col items-start gap-2">
          <HealthBar
            testId="castle-a-hp"
            label="Thành A (Phương Bắc)"
            hp={s.castleA.hp}
            maxHp={s.castleA.maxHp}
            barClass="bg-gradient-to-r from-red-600 to-rose-400"
            iconColor="text-rose-400"
          />
          <button
            data-testid="return-map-btn"
            className={btn}
            onClick={onReturnToMap}
            title="Quay về Bản đồ Chọn Ải"
          >
            <MapIcon className="h-3.5 w-3.5 text-amber-400" />
            Bản đồ
          </button>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div className="steampunk-panel rounded-xl px-4 py-2 text-center backdrop-blur-md">
            <div className="text-xs font-extrabold tracking-wide text-amber-200 sm:text-sm">{s.levelName}</div>
            <div className="text-xs text-slate-300" data-testid="wave-counter">
              Đợt thuyền{' '}
              <b className="font-mono text-white">
                {s.currentWave}/{s.totalWaves}
              </b>
              {s.allWavesSpawned && <span className="ml-1 text-amber-300">(đã xuất hiện hết)</span>}
            </div>
            {rec && rec.bestScore > 0 && (
              <div className="mt-0.5 text-[11px] font-medium text-amber-300/90">
                Kỷ lục: {rec.bestScore} điểm
              </div>
            )}
          </div>

          {/* Xem trước thành phần đợt thuyền tiếp theo */}
          {s.status === 'playing' && s.nextWavePreview && (
            <div
              data-testid="next-wave-preview"
              className="flex flex-wrap items-center justify-center gap-1.5 rounded-lg bg-slate-950/85 px-2.5 py-1 text-[11px] text-slate-200 shadow-lg ring-1 ring-amber-500/35 backdrop-blur-md"
            >
              <span className="font-bold text-amber-300">Đợt {s.nextWavePreview.waveNumber}:</span>
              {s.nextWavePreview.groups.map((g) => (
                <span key={g.shipType} className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-full ring-1 ring-white/40"
                    style={{ backgroundColor: g.color }}
                  />
                  <span className="font-mono font-bold text-white">{g.count}×</span>
                  <span className="text-slate-300">{g.name.replace(' (Boss)', '')}</span>
                </span>
              ))}
            </div>
          )}

          {s.status === 'playing' && s.canCallNextWaveEarly && (
            <button
              data-testid="call-wave-early-btn"
              onClick={() => engine.callNextWaveEarly()}
              title="Phím tắt [E]"
              className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 shadow-xl ring-2 ring-amber-200/90 transition hover:bg-amber-400 active:scale-95"
            >
              <Zap className="h-3.5 w-3.5 fill-slate-950" />
              Gọi đợt sớm (+{s.earlyCallReward} vàng) · {Math.ceil(s.timeToNextWave)}s [E]
            </button>
          )}

          {/* Thanh máu Boss Siêu Hạm Pháo Đài khi xuất hiện */}
          {bossShip && (
            <div
              data-testid="boss-hp-banner"
              className="w-76 rounded-xl bg-rose-950/92 px-3 py-2 shadow-2xl ring-2 ring-rose-400/80 backdrop-blur-md"
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-xs font-extrabold text-rose-200">
                <span className="flex items-center gap-1.5">
                  <Skull className="h-3.5 w-3.5 text-rose-400" />
                  BOSS: Siêu Hạm Pháo Đài
                </span>
                <span className="whitespace-nowrap font-mono">
                  {Math.ceil(bossShip.hp)} / {bossShip.maxHp}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-900 ring-1 ring-rose-300/30">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-600 via-red-500 to-amber-400 transition-[width] duration-100"
                  style={{ width: `${Math.max(0, Math.min(100, (bossShip.hp / bossShip.maxHp) * 100))}%` }}
                />
              </div>
            </div>
          )}

          {/* Toast thông báo sự kiện chiến thuật */}
          {toast && s.status === 'playing' && (
            <div
              key={toast.id}
              data-testid="tactical-toast"
              className={`animate-toast rounded-xl px-4 py-1.5 text-center shadow-2xl backdrop-blur-md ${toastToneClass}`}
            >
              <div className="text-xs font-extrabold tracking-wide">{toast.title}</div>
              {toast.subtitle && <div className="text-[10px] opacity-85">{toast.subtitle}</div>}
            </div>
          )}
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="steampunk-panel flex items-center gap-2.5 rounded-xl px-3.5 py-2 backdrop-blur-md">
            <Coins className="h-5 w-5 text-amber-400" />
            <div className="text-right">
              <div
                data-testid="gold-display"
                className="font-mono text-lg font-extrabold leading-none text-amber-300"
              >
                {Math.floor(s.gold)}
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-emerald-300">
                +{s.passiveGoldPerSec}/giây
              </div>
            </div>
          </div>

          <div className="flex flex-wrap justify-end gap-1.5">
            <button
              data-testid="speed-btn"
              className={btn}
              onClick={() => engine.setSpeed(s.speedMultiplier === 1 ? 2 : 1)}
              title="Tua nhanh 1x / 2x [F]"
            >
              <FastForward className="h-3.5 w-3.5 text-amber-400" />
              {s.speedMultiplier}x
            </button>
            <button
              data-testid="pause-btn"
              className={btn}
              onClick={() => engine.togglePause()}
              title="Tạm dừng / Tiếp tục [Space]"
            >
              {s.paused ? (
                <>
                  <Play className="h-3.5 w-3.5 text-emerald-400" /> Tiếp tục
                </>
              ) : (
                <>
                  <Pause className="h-3.5 w-3.5 text-amber-400" /> Tạm dừng
                </>
              )}
            </button>
            <button
              data-testid="reset-camera-btn"
              className={btn}
              onClick={onResetCamera}
              title="Đặt lại góc nhìn Camera [R] · Cuộn chuột để Zoom · Chuột phải / Mũi tên để lia"
            >
              <Compass className="h-3.5 w-3.5 text-amber-300" />
              <span className="hidden md:inline">Cam</span>
            </button>
            <button
              data-testid="quality-btn"
              className={btn}
              onClick={onToggleQuality}
              title={`Chất lượng đồ họa 3D: ${graphicsQuality === 'high' ? 'Cao (Bóng mềm + Hạt)' : 'Tiết kiệm (Tối ưu FPS)'}`}
            >
              <Sparkles className={`h-3.5 w-3.5 ${graphicsQuality === 'high' ? 'text-amber-300' : 'text-slate-400'}`} />
              <span className="hidden lg:inline">{graphicsQuality === 'high' ? 'Cao' : 'Nhẹ'}</span>
            </button>
            <button
              data-testid="open-save-btn"
              className={btn}
              onClick={onOpenSave}
              title="Xem tiến trình & Sao lưu Base64"
            >
              <Save className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden sm:inline">Lưu</span>
            </button>
          </div>

          {/* Điều khiển âm lượng SFX & âm nền sông (BGM) */}
          <div className="pointer-events-auto flex items-center gap-2 rounded-lg bg-slate-900/90 px-2.5 py-1.5 shadow-lg ring-1 ring-amber-500/50 backdrop-blur-md">
            <button
              onClick={() => soundManager.toggleMute()}
              className="cursor-pointer text-amber-300 transition hover:text-amber-200"
              title={muted ? 'Bật hiệu ứng âm thanh (SFX)' : 'Tắt hiệu ứng âm thanh (SFX)'}
            >
              {muted || volume <= 0 ? (
                <VolumeX className="h-4 w-4 text-slate-400" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => soundManager.setVolume(parseFloat(e.target.value))}
              aria-label="Âm lượng"
              className="h-1.5 w-16 cursor-pointer accent-amber-400"
            />
            <div className="h-3.5 w-px bg-amber-500/30" />
            <button
              onClick={() => soundManager.toggleBgmMute()}
              className="cursor-pointer transition hover:text-amber-200"
              title={bgmMuted ? 'Bật âm nền dòng sông' : 'Tắt âm nền dòng sông'}
            >
              <Music className={`h-3.5 w-3.5 ${muted || bgmMuted ? 'text-slate-500' : 'text-sky-300'}`} />
            </button>
          </div>
        </div>
      </div>

      {/* Banner tạm dừng */}
      {s.paused && s.status === 'playing' && (
        <div
          data-testid="pause-banner"
          className="absolute inset-x-0 top-1/3 text-center"
        >
          <span className="steampunk-panel rounded-xl px-7 py-3 text-2xl font-extrabold tracking-widest text-amber-200 backdrop-blur-md">
            TẠM DỪNG
          </span>
        </div>
      )}

      {/* Dưới phải (trên thanh xây dựng): Cụm 2 Kỹ năng Chủ động + Thanh máu Thành B */}
      <div className="absolute right-3 bottom-32 flex flex-col items-end gap-2">
        <div className="flex flex-col gap-1.5 sm:flex-row">
          <SkillButton engine={engine} skillId="fire_ship" hotkey="Q" />
          <SkillButton engine={engine} skillId="upstream_barrage" hotkey="W" />
        </div>
        <HealthBar
          testId="castle-b-hp"
          label="Thành B (Phương Nam)"
          hp={s.castleB.hp}
          maxHp={s.castleB.maxHp}
          barClass="bg-gradient-to-r from-sky-500 to-blue-400"
          iconColor="text-sky-400"
        />
      </div>
    </div>
  )
}
