import { Lock, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { lockKmRange, lockRowTitle } from '../../lib/race-mine'
import type { RaceLock } from '../../types'

/**
 * The race's slice in a rider's version (RL2): one row, kept as published. It can be removed
 * (Undo brings it back) but never dragged or routed; new points go before it
 */
export function RaceLockRow({ lock, onRemove }: { lock: RaceLock; onRemove: () => void }) {
  const { t } = useTranslation()
  const km = lockKmRange(lock)
  const row = lockRowTitle(lock)
  const title = row.km === null ? t(row.key) : t(row.key, { km: row.km })
  const removeLabel = t('waypoint.removeNamed', { name: title })
  return (
    <div data-testid="race-mine-row" className="relative flex items-center gap-2.5 py-1 pl-1.5 sm:pl-[26px] pr-1 rounded-control bg-bg-sunken">
      <div aria-hidden="true" className="relative z-10 w-7 h-7 rounded-full bg-bg-inverse text-text-inverse ring-2 ring-course-casing shadow-sm flex items-center justify-center shrink-0">
        <Lock size={13} />
      </div>
      <div className="flex-1 min-w-0 py-1">
        <div className="text-[13.5px] font-semibold leading-tight text-text-main">{title}</div>
        <div className="mt-0.5 flex gap-2 text-[11.5px] leading-tight text-text-muted tabular-nums min-w-0">
          <span className="truncate font-medium">{lock.title}</span>
          <span className="shrink-0">km {km.from}–{km.to}</span>
        </div>
      </div>
      <button
        type="button"
        className="shrink-0 w-11 h-11 sm:w-9 sm:h-9 rounded-lg text-text-muted hover:bg-danger/10 hover:text-danger flex items-center justify-center transition-colors"
        onClick={onRemove}
        title={removeLabel}
        aria-label={removeLabel}
      >
        <X size={15} />
      </button>
    </div>
  )
}
