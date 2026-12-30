// [LỚP 3B: UI] - Bách khoa Hạm đội & Vũ khí (Codex) hiển thị thông số 5 tàu địch, 5 ụ bờ và 5 bẫy sông.
import { Anchor, BookOpen, Coins, Mountain, Shield, Ship as ShipIcon, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BUILD_ITEMS, SHIPS } from '../data'
import { computeDisplayDps, ITEM_META, SHIP_LORE } from './itemMeta'

type CodexTab = 'turrets' | 'traps' | 'ships'

export default function CodexModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<CodexTab>('turrets')

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const items = Object.values(BUILD_ITEMS)
  const turrets = items.filter((d) => d.placement === 'land')
  const traps = items.filter((d) => d.placement === 'water')
  const ships = Object.values(SHIPS)

  const tabBtn = (id: CodexTab, label: string, Icon: typeof Mountain) => (
    <button
      onClick={() => setTab(id)}
      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
        tab === id
          ? 'bg-amber-500 text-slate-950 ring-1 ring-amber-200'
          : 'bg-slate-800/80 text-slate-300 ring-1 ring-white/10 hover:bg-slate-700'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  )

  return (
    <div
      data-testid="codex-modal"
      className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
    >
      <div className="steampunk-panel flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl p-6 text-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 ring-1 ring-amber-400/50">
              <BookOpen className="h-5 w-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-amber-200">Bách khoa Hạm đội & Vũ khí</h2>
              <p className="text-xs text-slate-400">Tra cứu thông số, xuyên giáp, làm chậm và chiến thuật khắc chế</p>
            </div>
          </div>
          <button
            className="cursor-pointer rounded-lg bg-slate-800 p-1.5 text-slate-300 ring-1 ring-white/10 hover:bg-slate-700"
            onClick={onClose}
            title="Đóng (Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {tabBtn('turrets', '5 Ụ Súng Bờ', Mountain)}
          {tabBtn('traps', '5 Bẫy Sông', Anchor)}
          {tabBtn('ships', '5 Tàu Chiến Địch', ShipIcon)}
        </div>

        <div className="mt-4 grid flex-1 grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
          {tab === 'turrets' &&
            turrets.map((t) => {
              const meta = ITEM_META[t.id]
              return (
                <div
                  key={t.id}
                  className="flex gap-3 rounded-xl bg-slate-950/70 p-3 ring-1 ring-amber-500/30"
                >
                  <img
                    src={meta?.icon}
                    alt={t.name}
                    className="h-14 w-14 shrink-0 rounded-xl ring-1 ring-amber-400/60"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-amber-100">{t.name}</span>
                      <span className="inline-flex items-center gap-0.5 font-mono text-xs font-extrabold text-amber-300">
                        <Coins className="h-3 w-3" />
                        {t.cost}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-amber-200">
                        DPS {computeDisplayDps(t)}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-200">
                        ST {t.damage} · Tầm {t.range}
                      </span>
                      {meta?.roleTags.map((tag) => (
                        <span key={tag} className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200">
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-slate-300">{meta?.counterTip}</p>
                  </div>
                </div>
              )
            })}

          {tab === 'traps' &&
            traps.map((t) => {
              const meta = ITEM_META[t.id]
              return (
                <div
                  key={t.id}
                  className="flex gap-3 rounded-xl bg-slate-950/70 p-3 ring-1 ring-sky-500/35"
                >
                  <img
                    src={meta?.icon}
                    alt={t.name}
                    className="h-14 w-14 shrink-0 rounded-xl ring-1 ring-sky-400/60"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-sky-100">{t.name}</span>
                      <span className="inline-flex items-center gap-0.5 font-mono text-xs font-extrabold text-amber-300">
                        <Coins className="h-3 w-3" />
                        {t.cost}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-sky-200">
                        ST {t.damage} · Tầm {t.range}
                      </span>
                      {meta?.roleTags.map((tag) => (
                        <span key={tag} className="rounded bg-sky-500/20 px-1.5 py-0.5 text-sky-200">
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1.5 text-[11px] leading-snug text-slate-300">{meta?.counterTip}</p>
                  </div>
                </div>
              )
            })}

          {tab === 'ships' &&
            ships.map((sh) => {
              const lore = SHIP_LORE[sh.id]
              const isBoss = sh.id === 'super_dreadnought'
              return (
                <div
                  key={sh.id}
                  className={`rounded-xl bg-slate-950/70 p-3.5 ${
                    isBoss ? 'ring-2 ring-rose-500/70 sm:col-span-2' : 'ring-1 ring-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-4 w-4 rounded-sm ring-1 ring-white/40"
                        style={{ backgroundColor: sh.color }}
                      />
                      <span className={`text-sm font-extrabold ${isBoss ? 'text-rose-300' : 'text-white'}`}>
                        {sh.name}
                      </span>
                    </div>
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                      +{sh.rewardGold} vàng
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] font-semibold text-amber-200/80">{lore?.role}</div>
                  <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px] text-slate-300">
                    <span className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-0.5">
                      <Shield className="h-3 w-3 text-emerald-400" /> HP {sh.maxHp.toLocaleString()}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5">Giáp {sh.armor}</span>
                    <span className="rounded bg-slate-800 px-2 py-0.5">Tốc {sh.speed}</span>
                    <span className="rounded bg-rose-500/15 px-2 py-0.5 text-rose-300">
                      Đâm Thành B: -{sh.castleDamage}
                    </span>
                  </div>
                  <p className="mt-2 text-[11px] leading-snug text-slate-300">{lore?.tip}</p>
                </div>
              )
            })}
        </div>
      </div>
    </div>
  )
}
