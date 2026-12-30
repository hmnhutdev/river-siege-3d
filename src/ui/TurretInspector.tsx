// [LỚP 3B: HUD] - Bảng điều khiển công trình đang chọn (Steampunk):
// Hỗ trợ cả Ụ súng bờ (Icon, Cấp I/II/III, thanh chỉ số, chiến tích, ưu tiên mục tiêu, Nâng cấp, Bán) và Bẫy sông.
// Không chứa luật chơi: mọi thông số và điều kiện đọc trực tiếp từ GameEngine.
import { ArrowUp, Coins, Crosshair, Flame, Skull, Trash2, X } from 'lucide-react'
import type { TargetPriority } from '../data/types'
import { TARGET_PRIORITIES, type GameEngine, type UpgradeFailReason } from '../engine/GameEngine'
import { ITEM_META } from './itemMeta'
import { useEngineTick } from './useEngineTick'

const UPGRADE_FAIL_TEXT: Record<UpgradeFailReason, string> = {
  game_over: 'Trận đã kết thúc',
  no_slot_selected: 'Chưa chọn ô',
  no_turret: 'Không có ụ súng',
  max_level: 'Đã đạt cấp tối đa',
  not_enough_gold: 'Không đủ vàng để nâng cấp',
}

const PRIORITY_LABEL: Record<TargetPriority, string> = {
  first: 'Đầu đoàn',
  strongest: 'Máu cao',
  weakest: 'Yếu nhất',
  closest: 'Gần nhất',
}

const PRIORITY_HINT: Record<TargetPriority, string> = {
  first: 'Ưu tiên tàu tiến gần Thành B nhất',
  strongest: 'Ưu tiên tàu nhiều máu nhất (Boss / Thiết giáp)',
  weakest: 'Ưu tiên tàu ít máu nhất để kết liễu nhanh',
  closest: 'Ưu tiên tàu ở gần ụ súng nhất',
}

const ROMAN_TIER = ['', 'I', 'II', 'III']

function StatBar({
  label,
  valueText,
  nextText,
  pct,
  nextPct,
}: {
  label: string
  valueText: string
  nextText?: string
  pct: number
  nextPct?: number
}) {
  const cur = Math.max(4, Math.min(100, pct))
  const nxt = nextPct !== undefined ? Math.max(cur, Math.min(100, nextPct)) : cur
  return (
    <div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono font-semibold text-white">
          {valueText}
          {nextText && <span className="ml-1 text-emerald-400">→ {nextText}</span>}
        </span>
      </div>
      <div className="relative mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
        {nextPct !== undefined && nxt > cur && (
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-emerald-400/70"
            style={{ width: `${nxt}%` }}
          />
        )}
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-amber-500 to-amber-300"
          style={{ width: `${cur}%` }}
        />
      </div>
    </div>
  )
}

export default function TurretInspector({ engine }: { engine: GameEngine }) {
  useEngineTick()
  const s = engine.getState()
  if (s.status !== 'playing' || !s.selectedSlotId) return null

  const turret = engine.getTurretAtSlot(s.selectedSlotId)
  if (turret) {
    const def = engine.itemDefs[turret.defId]
    const stats = engine.getTurretStats(turret)
    if (!def || !stats) return null

    const meta = ITEM_META[turret.defId]
    const nextStats = engine.getNextLevelTurretStats(turret)
    const upgradeCheck = engine.checkUpgradeTurret(turret.slotId)
    const sellCheck = engine.checkSellTurret(turret.slotId)
    const isMax = stats.upgradeCost === null

    return (
      <div
        data-testid="turret-inspector"
        className="steampunk-panel pointer-events-auto absolute bottom-32 left-3 z-10 w-80 select-none rounded-2xl p-3.5 text-slate-100 backdrop-blur-md"
      >
        {/* Tiêu đề + Icon + Cấp độ */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            {meta ? (
              <img
                src={meta.icon}
                alt={def.name}
                className="h-12 w-12 shrink-0 rounded-xl shadow-md ring-1 ring-amber-400/60"
              />
            ) : (
              <span
                className="h-10 w-10 shrink-0 rounded-lg ring-1 ring-amber-300/60"
                style={{ backgroundColor: def.color }}
              />
            )}
            <div>
              <div className="text-sm font-extrabold leading-tight text-amber-100">{def.name}</div>
              <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                <span
                  data-testid="inspector-level"
                  className={`rounded px-1.5 py-0.5 font-bold ${
                    isMax
                      ? 'bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/60'
                      : 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40'
                  }`}
                >
                  Cấp {stats.level}/{stats.maxLevel} ({ROMAN_TIER[stats.level]})
                  {isMax ? ' · MAX' : ''}
                </span>
                <span className="text-slate-400">Ô {turret.slotId}</span>
              </div>
            </div>
          </div>
          <button
            className="cursor-pointer rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            onClick={() => engine.selectSlot(null)}
            title="Đóng (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Thanh thông số hiện tại + xem trước nâng cấp */}
        <div className="mt-3 space-y-2 rounded-xl bg-slate-950/65 px-3 py-2.5 ring-1 ring-white/10">
          <StatBar
            label="Sát thương"
            valueText={`${stats.damage}`}
            nextText={nextStats ? `${nextStats.damage}` : undefined}
            pct={(stats.damage / 650) * 100}
            nextPct={nextStats ? (nextStats.damage / 650) * 100 : undefined}
          />
          <StatBar
            label="Tầm bắn"
            valueText={`${stats.range}`}
            nextText={nextStats ? `${nextStats.range}` : undefined}
            pct={(stats.range / 22) * 100}
            nextPct={nextStats ? (nextStats.range / 22) * 100 : undefined}
          />
          <StatBar
            label="Tốc bắn (Hồi chiêu)"
            valueText={`${stats.cooldown.toFixed(2)}s`}
            nextText={nextStats ? `${nextStats.cooldown.toFixed(2)}s` : undefined}
            pct={(stats.fireRate / 2.2) * 100}
            nextPct={nextStats ? (nextStats.fireRate / 2.2) * 100 : undefined}
          />

          {/* Chiến tích ụ súng */}
          <div className="flex items-center justify-between border-t border-white/10 pt-1.5 text-[11px]">
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Skull className="h-3 w-3 text-rose-400" />
              Hạ: <b className="font-mono text-white">{turret.kills}</b>
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <Flame className="h-3 w-3 text-orange-400" />
              ST: <b className="font-mono text-white">{Math.round(turret.totalDamage).toLocaleString()}</b>
            </span>
            <span className="font-mono text-amber-300">{turret.totalInvestedGold}v</span>
          </div>
        </div>

        {/* Chế độ ưu tiên chọn mục tiêu */}
        <div className="mt-2.5">
          <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-300">
            <Crosshair className="h-3 w-3 text-amber-400" />
            Ưu tiên mục tiêu
          </div>
          <div className="grid grid-cols-4 gap-1">
            {TARGET_PRIORITIES.map((priority) => {
              const active = turret.targetPriority === priority
              return (
                <button
                  key={priority}
                  data-testid={`priority-${priority}`}
                  aria-pressed={active}
                  title={PRIORITY_HINT[priority]}
                  onClick={() => engine.setTurretPriority(turret.slotId, priority)}
                  className={`cursor-pointer rounded-lg px-1 py-1 text-[10px] font-bold transition ${
                    active
                      ? 'bg-amber-500 text-slate-950 ring-1 ring-amber-200'
                      : 'bg-slate-800/90 text-slate-300 ring-1 ring-white/10 hover:bg-slate-700'
                  }`}
                >
                  {PRIORITY_LABEL[priority]}
                </button>
              )
            })}
          </div>
        </div>

        {/* Nút Nâng cấp & Bán */}
        <div className="mt-3 flex flex-col gap-2">
          <button
            data-testid="upgrade-turret-btn"
            disabled={!upgradeCheck.ok}
            title={
              upgradeCheck.ok
                ? `Nâng cấp lên cấp ${upgradeCheck.newLevel}`
                : UPGRADE_FAIL_TEXT[upgradeCheck.reason]
            }
            onClick={() => engine.upgradeTurret(turret.slotId)}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-bold transition ${
              upgradeCheck.ok
                ? 'cursor-pointer bg-emerald-600 text-white ring-1 ring-emerald-300/60 hover:bg-emerald-500 active:scale-[0.98]'
                : 'cursor-not-allowed bg-slate-800/80 text-slate-400 ring-1 ring-white/10'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <ArrowUp className="h-3.5 w-3.5" />
              {isMax ? 'Đã đạt cấp tối đa (Cấp 3)' : `Nâng cấp Cấp ${stats.level + 1}`}
            </span>
            {!isMax && stats.upgradeCost !== null && (
              <span
                className={`inline-flex items-center gap-0.5 font-mono ${
                  !upgradeCheck.ok && upgradeCheck.reason === 'not_enough_gold'
                    ? 'text-red-400'
                    : 'text-amber-300'
                }`}
              >
                <Coins className="h-3 w-3" />
                {stats.upgradeCost}
              </span>
            )}
          </button>

          <button
            data-testid="sell-turret-btn"
            disabled={!sellCheck.ok}
            onClick={() => engine.sellTurret(turret.slotId)}
            className="flex w-full cursor-pointer items-center justify-between rounded-xl bg-rose-700/90 px-3 py-1.5 text-xs font-bold text-white ring-1 ring-rose-400/40 transition hover:bg-rose-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-400"
          >
            <span className="inline-flex items-center gap-1.5">
              <Trash2 className="h-3.5 w-3.5" />
              Bán ụ súng (70%)
            </span>
            <span className="inline-flex items-center gap-0.5 font-mono text-amber-300">
              +{stats.sellRefund}
              <Coins className="h-3 w-3" />
            </span>
          </button>
        </div>
      </div>
    )
  }

  // --- Bẫy sông (Water Trap Inspector + Bán 70%) ---
  const trap = engine.getTrapAtSlot(s.selectedSlotId)
  if (!trap) return null

  const trapDef = engine.itemDefs[trap.defId]
  const trapStats = engine.getTrapStats(trap)
  if (!trapDef || !trapStats) return null

  const trapMeta = ITEM_META[trap.defId]
  const sellTrapCheck = engine.checkSellTrap(trap.slotId)

  return (
    <div
      data-testid="trap-inspector"
      className="steampunk-panel pointer-events-auto absolute bottom-32 left-3 z-10 w-80 select-none rounded-2xl p-3.5 text-slate-100 ring-1 ring-sky-400/50 backdrop-blur-md"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          {trapMeta ? (
            <img
              src={trapMeta.icon}
              alt={trapDef.name}
              className="h-12 w-12 shrink-0 rounded-xl shadow-md ring-1 ring-sky-400/60"
            />
          ) : (
            <span
              className="h-10 w-10 shrink-0 rounded-lg ring-1 ring-sky-300/60"
              style={{ backgroundColor: trapDef.color }}
            />
          )}
          <div>
            <div className="text-sm font-extrabold leading-tight text-sky-100">{trapDef.name}</div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px]">
              <span
                className={`rounded px-1.5 py-0.5 font-bold ${
                  trapStats.consumable
                    ? 'bg-orange-500/20 text-orange-300 ring-1 ring-orange-400/40'
                    : 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40'
                }`}
              >
                {trapStats.consumable ? 'Nổ 1 lần' : 'Bẫy bền vững'}
              </span>
              <span className="text-slate-400">Ô {trap.slotId}</span>
            </div>
          </div>
        </div>
        <button
          className="cursor-pointer rounded-md p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          onClick={() => engine.selectSlot(null)}
          title="Đóng (Esc)"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 rounded-xl bg-slate-950/65 px-3 py-2 text-xs ring-1 ring-white/10">
        <dt className="text-slate-400">
          {trapStats.consumable ? 'Sát thương nổ (xuyên giáp)' : 'Sát thương/giây (xuyên giáp)'}
        </dt>
        <dd className="text-right font-mono font-semibold text-white">{trapStats.damage}</dd>

        <dt className="text-slate-400">Tầm kích hoạt</dt>
        <dd className="text-right font-mono font-semibold text-white">{trapStats.range}</dd>

        {trapStats.aoeRadius > 0 && (
          <>
            <dt className="text-slate-400">Bán kính nổ AOE</dt>
            <dd className="text-right font-mono font-semibold text-amber-300">{trapStats.aoeRadius}</dd>
          </>
        )}

        {trapStats.slowFactor > 0 && (
          <>
            <dt className="text-slate-400">Làm chậm</dt>
            <dd className="text-right font-mono font-semibold text-sky-300">
              -{Math.round(trapStats.slowFactor * 100)}%
            </dd>
          </>
        )}

        <dt className="text-slate-400">Giá đã đặt</dt>
        <dd className="text-right font-mono text-amber-300">{trap.totalInvestedGold} vàng</dd>
      </dl>

      <div className="mt-3">
        <button
          data-testid="sell-trap-btn"
          disabled={!sellTrapCheck.ok}
          onClick={() => engine.sellTrap(trap.slotId)}
          className="flex w-full cursor-pointer items-center justify-between rounded-xl bg-rose-700/90 px-3 py-2 text-xs font-bold text-white ring-1 ring-rose-400/40 transition hover:bg-rose-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-400"
        >
          <span className="inline-flex items-center gap-1.5">
            <Trash2 className="h-3.5 w-3.5" />
            Tháo & Bán bẫy (70%)
          </span>
          <span className="inline-flex items-center gap-0.5 font-mono text-amber-300">
            +{trapStats.sellRefund}
            <Coins className="h-3 w-3" />
          </span>
        </button>
      </div>
    </div>
  )
}
