// [LỚP 3B: HUD] - Thanh chọn mua ụ súng (Bờ) & bẫy (Sông) Steampunk với Icon riêng, Tooltip DPS & Phím tắt 1–5.
// Không chứa luật chơi: bật/tắt nút dựa hoàn toàn vào engine.checkBuild(), xây qua engine.buildItem().
import { Anchor, Coins, Mountain, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { BuildItemDef } from '../data/types'
import type { BuildFailReason, GameEngine } from '../engine/GameEngine'
import { computeDisplayDps, ITEM_META } from './itemMeta'
import { useEngineTick } from './useEngineTick'

const REASON_TEXT: Record<BuildFailReason, string> = {
  game_over: 'Trận đã kết thúc',
  no_slot_selected: 'Hãy chọn một ô trên bản đồ',
  unknown_slot: 'Ô không tồn tại',
  unknown_item: 'Vật phẩm không tồn tại',
  wrong_placement: 'Không đặt được trên loại ô này',
  occupied: 'Ô đã có công trình',
  not_enough_gold: 'Không đủ vàng',
}

function ItemButton({
  engine,
  def,
  hotkey,
  onHoverChange,
}: {
  engine: GameEngine
  def: BuildItemDef
  hotkey: number
  onHoverChange: (def: BuildItemDef | null) => void
}) {
  const s = engine.getState()
  const slot = s.selectedSlotId ? engine.getSlotDef(s.selectedSlotId) : undefined
  const check = engine.checkBuild(s.selectedSlotId, def.id)
  const meta = ITEM_META[def.id]

  const typeMatches = !!slot && slot.type === def.placement
  const canBuild = check.ok
  const goldProgress =
    typeMatches && !canBuild && check.reason === 'not_enough_gold' && def.cost > 0
      ? Math.max(0, Math.min(100, (s.gold / def.cost) * 100))
      : 0

  let style: string
  if (canBuild) {
    style =
      'bg-slate-800/95 ring-2 ring-amber-400 hover:bg-slate-700/95 hover:-translate-y-0.5 cursor-pointer shadow-[0_0_16px_rgba(245,158,11,0.38)]'
  } else if (typeMatches) {
    style = 'bg-slate-800/85 ring-1 ring-amber-500/40 opacity-85 cursor-not-allowed'
  } else {
    style = 'bg-slate-900/75 ring-1 ring-white/10 opacity-45 cursor-not-allowed'
  }

  return (
    <div
      data-testid={`build-card-${def.id}`}
      className="pointer-events-auto shrink-0"
      onMouseEnter={() => {
        engine.setPreviewItem(def.id)
        onHoverChange(def)
      }}
      onMouseLeave={() => {
        engine.setPreviewItem(null)
        onHoverChange(null)
      }}
    >
      <button
        data-testid={`build-item-${def.id}`}
        disabled={!canBuild}
        title={check.ok ? `[${hotkey}] Xây ${def.name}` : REASON_TEXT[check.reason]}
        className={`group relative flex w-25 flex-col items-center overflow-hidden rounded-xl px-1.5 pt-1.5 pb-1.5 text-center transition xl:w-27 ${style}`}
        onClick={() => engine.buildItem(s.selectedSlotId!, def.id)}
      >
      {/* Icon Steampunk viền đồng thau */}
      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg shadow-md ring-1 ring-amber-400/50">
        {meta ? (
          <img
            src={meta.icon}
            alt={def.name}
            draggable={false}
            className={`h-full w-full object-cover transition duration-200 ${
              canBuild ? 'group-hover:scale-105' : 'grayscale-[25%]'
            }`}
          />
        ) : (
          <div className="h-full w-full" style={{ backgroundColor: def.color }} />
        )}
        <span className="absolute top-0.5 right-0.5 rounded bg-slate-950/85 px-1 font-mono text-[9px] font-extrabold text-amber-300 ring-1 ring-amber-400/50">
          {hotkey}
        </span>
      </div>

      {/* Tên ngắn */}
      <div className="mt-1 w-full truncate text-[10px] font-bold leading-tight text-amber-50">
        {meta?.shortName ?? def.name}
      </div>

      {/* Giá vàng */}
      <div className="mt-0.5 flex items-center justify-center gap-0.5 font-mono text-[11px] font-extrabold leading-none">
        <Coins
          className={`h-3 w-3 ${
            typeMatches && !check.ok && check.reason === 'not_enough_gold'
              ? 'text-rose-400'
              : 'text-amber-400'
          }`}
        />
        <span
          className={
            typeMatches && !check.ok && check.reason === 'not_enough_gold'
              ? 'text-rose-400'
              : 'text-amber-300'
          }
        >
          {def.cost}
        </span>
      </div>

      {/* Thanh tiến trình vàng đang tích lũy khi chưa đủ tiền */}
      {goldProgress > 0 && (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-slate-950/80">
          <div
            className="h-full bg-gradient-to-r from-amber-600 to-amber-300 transition-[width] duration-150"
            style={{ width: `${goldProgress}%` }}
          />
        </div>
      )}
      </button>
    </div>
  )
}

export default function BuildMenu({
  engine,
  disabledHotkeys = false,
}: {
  engine: GameEngine
  disabledHotkeys?: boolean
}) {
  useEngineTick()
  const [hoveredItem, setHoveredItem] = useState<BuildItemDef | null>(null)

  const s = engine.getState()
  const slot = s.selectedSlotId ? engine.getSlotDef(s.selectedSlotId) : undefined
  const built = slot ? engine.getBuildingAtSlot(slot.id) : null

  const items = Object.values(engine.itemDefs)
  const turrets = items.filter((d) => d.placement === 'land')
  const traps = items.filter((d) => d.placement === 'water')

  // Hỗ trợ phím tắt 1–5 trên PC: xây nhanh ụ súng (ô Bờ) hoặc bẫy (ô Sông) đang chọn
  useEffect(() => {
    if (disabledHotkeys) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA') return
      const digit = parseInt(e.key, 10)
      if (Number.isNaN(digit) || digit < 1 || digit > 5) return

      const state = engine.getState()
      if (state.status !== 'playing' || !state.selectedSlotId) return
      const selected = engine.getSlotDef(state.selectedSlotId)
      if (!selected) return

      const list = Object.values(engine.itemDefs).filter((d) => d.placement === selected.type)
      const target = list[digit - 1]
      if (target) engine.buildItem(selected.id, target.id)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [engine, disabledHotkeys])

  let hint: string
  if (!slot)
    hint = 'Click ô tròn trên bản đồ để xây · Phím tắt: [1–5] Xây · [Space] Dừng · [F] 2x · [Q/W] Kỹ năng · [Cuộn/Chuột phải] Camera'
  else if (built) hint = `Ô ${slot.id}: đã xây ${engine.itemDefs[built.defId]?.name ?? built.defId}`
  else
    hint = `Ô ${slot.id} (${slot.type === 'land' ? 'Bờ → Ụ súng' : 'Sông → Bẫy sông'}): click chọn hoặc bấm phím 1–5`

  const hoveredMeta = hoveredItem ? ITEM_META[hoveredItem.id] : null

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center gap-1.5 px-2 pb-2 sm:px-3 sm:pb-2.5">
      {/* Tooltip thông số & gợi ý khắc chế khi hover vật phẩm */}
      {hoveredItem && hoveredMeta && (
        <div
          data-testid="item-tooltip"
          className="steampunk-panel animate-toast flex w-96 max-w-[92vw] items-start gap-3 rounded-xl px-3.5 py-2.5 text-left shadow-2xl backdrop-blur-md"
        >
          <img
            src={hoveredMeta.icon}
            alt={hoveredItem.name}
            className="h-12 w-12 shrink-0 rounded-lg ring-1 ring-amber-400/60"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-extrabold text-amber-200">{hoveredItem.name}</span>
              <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-xs font-extrabold text-amber-300">
                <Coins className="h-3.5 w-3.5" />
                {hoveredItem.cost}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                {hoveredItem.placement === 'land'
                  ? `DPS ${computeDisplayDps(hoveredItem)} · ST ${hoveredItem.damage}`
                  : hoveredItem.consumable
                    ? `Nổ ${hoveredItem.damage} ST`
                    : `${hoveredItem.damage} ST/giây`}
              </span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-200">
                Tầm {hoveredItem.range}
              </span>
              {hoveredMeta.roleTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200"
                >
                  {tag}
                </span>
              ))}
            </div>
            <p className="mt-1 flex items-start gap-1 text-[11px] leading-snug text-slate-300">
              <Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-amber-400" />
              <span>{hoveredMeta.counterTip}</span>
            </p>
          </div>
        </div>
      )}

      <div
        data-testid="build-hint"
        className="rounded-lg bg-slate-900/90 px-3 py-1 text-[11px] font-medium text-amber-100/90 shadow-lg ring-1 ring-amber-500/50 backdrop-blur-md"
      >
        {hint}
      </div>

      <div className="steampunk-panel build-menu-scroll pointer-events-auto flex max-w-full items-stretch gap-2 overflow-x-auto rounded-2xl p-1.5 backdrop-blur-md">
        {/* Nhóm Bờ: 5 Ụ súng */}
        <div
          className={`flex items-center gap-1 rounded-xl p-0.5 transition ${
            slot?.type === 'land' ? 'bg-emerald-500/10 ring-1 ring-emerald-400/40' : ''
          }`}
        >
          <div className="flex flex-col items-center justify-center rounded-lg bg-emerald-500/15 px-1.5 py-1.5 text-emerald-300 ring-1 ring-emerald-400/30">
            <Mountain className="h-3.5 w-3.5" />
            <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wider">Bờ</span>
          </div>
          {turrets.map((d, i) => (
            <ItemButton key={d.id} engine={engine} def={d} hotkey={i + 1} onHoverChange={setHoveredItem} />
          ))}
        </div>

        <div className="w-px self-stretch bg-amber-500/35" />

        {/* Nhóm Sông: 5 Bẫy sông */}
        <div
          className={`flex items-center gap-1 rounded-xl p-0.5 transition ${
            slot?.type === 'water' ? 'bg-sky-500/10 ring-1 ring-sky-400/40' : ''
          }`}
        >
          <div className="flex flex-col items-center justify-center rounded-lg bg-sky-500/15 px-1.5 py-1.5 text-sky-300 ring-1 ring-sky-400/30">
            <Anchor className="h-3.5 w-3.5" />
            <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wider">Sông</span>
          </div>
          {traps.map((d, i) => (
            <ItemButton key={d.id} engine={engine} def={d} hotkey={i + 1} onHoverChange={setHoveredItem} />
          ))}
        </div>
      </div>
    </div>
  )
}
