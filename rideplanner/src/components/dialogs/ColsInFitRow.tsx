import { useTranslation } from 'react-i18next'
import { Mountain } from 'lucide-react'
import type { POI } from '../../types'

/**
 * "1 col in the FIT" in Export and share -> Files: the cols put in the course go in as summit
 * points, always (no toggle: the rider chose them). Lists the names the Garmin will show
 */
export function ColsInFitRow({ pois }: { pois: POI[] }) {
  const { t } = useTranslation()
  if (pois.length === 0) return null
  return (
    <div data-testid="fit-cols" className="rounded-control border border-border px-3 py-2 flex items-start gap-3">
      <Mountain size={15} className="mt-0.5 text-text-muted shrink-0" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p data-testid="fit-cols-count" className="text-[13px] font-medium leading-tight text-text-main">
          {t('exportShare.colsInFit', { count: pois.length })}
        </p>
        <p className="text-[12px] text-text-muted leading-tight">{t('exportShare.colsInFitHint')}</p>
        <ol className="mt-1 flex flex-col gap-0.5">
          {pois.map((p) => (
            <li key={p.id} data-testid="fit-cols-row" className="flex items-baseline gap-2 text-[12px] leading-tight">
              <span className="w-32 shrink-0 font-mono text-[11px] font-semibold text-text-main">{p.name}</span>
              <span className="flex-1 min-w-0 text-text-muted tabular-nums">km {(p.distanceAlongRoute / 1000).toFixed(1)}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
