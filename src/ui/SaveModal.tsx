// [LỚP 3B: HUD] - Hộp thoại xem tiến trình & Sao lưu / Khôi phục bằng chuỗi Base64 (Steampunk theme).
import { Lock, Star, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CAMPAIGN_LEVELS } from '../data'
import type { ImportResult, SaveManager } from '../engine/SaveManager'

const IMPORT_ERROR: Record<Exclude<ImportResult, { ok: true }>['reason'], string> = {
  empty: 'Vui lòng dán mã sao lưu trước khi nhập.',
  invalid_base64: 'Chuỗi không đúng định dạng Base64.',
  invalid_json: 'Dữ liệu sau khi giải mã không phải JSON hợp lệ.',
  invalid_format: 'Cấu trúc dữ liệu sao lưu không tương thích.',
}

export default function SaveModal({
  saveManager,
  onClose,
  onSaveChanged,
}: {
  saveManager: SaveManager
  onClose: () => void
  onSaveChanged?: () => void
}) {
  const [exportCode, setExportCode] = useState(() => saveManager.exportSave())
  const [importCode, setImportCode] = useState('')
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const highest = saveManager.getHighestUnlockedLevel()
  const totalStars = saveManager.getTotalStars()

  const handleCopy = async () => {
    const code = saveManager.exportSave()
    setExportCode(code)
    try {
      await navigator.clipboard.writeText(code)
      setNotice({ ok: true, text: 'Đã sao chép mã sao lưu vào clipboard.' })
    } catch {
      setNotice({ ok: true, text: 'Đã tạo mã sao lưu. Hãy chọn và sao chép thủ công.' })
    }
  }

  const handleImport = () => {
    const res = saveManager.importSave(importCode)
    if (res.ok) {
      setExportCode(saveManager.exportSave())
      setImportCode('')
      setNotice({ ok: true, text: 'Khôi phục tiến trình thành công!' })
      onSaveChanged?.()
    } else {
      setNotice({ ok: false, text: IMPORT_ERROR[res.reason] })
    }
  }

  return (
    <div
      data-testid="save-modal"
      className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-lg rounded-2xl bg-slate-900/95 p-6 text-slate-100 shadow-2xl ring-1 ring-amber-500/60 backdrop-blur-md">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-amber-200">Tiến trình & Sao lưu (LocalStorage)</h2>
          <button
            className="cursor-pointer rounded-lg bg-slate-800 p-1.5 text-slate-300 ring-1 ring-white/10 hover:bg-slate-700"
            onClick={onClose}
            title="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tiến trình đã lưu */}
        <div className="mt-4 rounded-xl bg-slate-950/60 p-3 text-xs ring-1 ring-amber-500/30">
          <div className="mb-2 flex items-center justify-between font-semibold text-slate-300">
            <span>
              Đã mở khóa:{' '}
              <span className="text-emerald-300">
                Ải {highest} / {CAMPAIGN_LEVELS.length}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Star className="h-3.5 w-3.5 fill-amber-400" />
              {totalStars} / {CAMPAIGN_LEVELS.length * 3}
            </span>
          </div>
          <div className="space-y-1.5">
            {CAMPAIGN_LEVELS.map((lvl) => {
              const rec = saveManager.getLevelRecord(lvl.id)
              const stars = saveManager.getLevelStars(lvl.id)
              const unlocked = saveManager.isUnlocked(lvl.id)
              return (
                <div
                  key={lvl.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/80 px-2.5 py-1.5"
                >
                  <span
                    className={`inline-flex items-center gap-1.5 truncate font-medium ${
                      unlocked ? 'text-white' : 'text-slate-500'
                    }`}
                  >
                    {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                    {lvl.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="inline-flex items-center gap-0.5">
                      {[1, 2, 3].map((n) => (
                        <Star
                          key={n}
                          className={`h-3.5 w-3.5 ${
                            n <= stars ? 'fill-amber-400 text-amber-300' : 'text-slate-700'
                          }`}
                        />
                      ))}
                    </span>
                    <span className="font-mono text-[11px] text-slate-300">
                      {rec ? `${rec.bestScore}đ (${rec.wins}/${rec.plays})` : '—'}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Export Base64 */}
        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-300">
            <span>Xuất mã sao lưu (Base64)</span>
            <button
              className="cursor-pointer rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-bold text-slate-950 hover:bg-amber-400"
              onClick={handleCopy}
            >
              Sao chép mã
            </button>
          </div>
          <textarea
            readOnly
            rows={2}
            value={exportCode}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-lg bg-slate-950 p-2 font-mono text-xs text-slate-200 ring-1 ring-amber-500/30 focus:outline-none"
          />
        </div>

        {/* Import Base64 */}
        <div className="mt-4">
          <label className="mb-1 block text-xs font-semibold text-slate-300">Khôi phục từ mã Base64</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={importCode}
              onChange={(e) => setImportCode(e.target.value)}
              placeholder="Dán mã Base64 vào đây..."
              className="flex-1 rounded-lg bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 ring-1 ring-amber-500/30 focus:ring-amber-400 focus:outline-none"
            />
            <button
              className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
              onClick={handleImport}
            >
              Nhập mã
            </button>
          </div>
        </div>

        {notice && (
          <p className={`mt-3 text-xs font-medium ${notice.ok ? 'text-emerald-400' : 'text-rose-400'}`}>
            {notice.text}
          </p>
        )}
      </div>
    </div>
  )
}
