import { useTranslation } from 'react-i18next'
import { RefreshCw } from 'lucide-react'
import { formatClock, formatPrintClock } from '../../lib/ride-eta'
import type { ForecastStatus } from '../../hooks/use-forecast'

// The sheet is white paper in both themes, so the light theme's amber (--color-warning), fixed
const AMBER_ON_PAPER = 'text-[#a16207]'

/**
 * The forecast's source line, in the header flow: "Forecast fetched 07:40 · Open-Meteo"
 * (amber once older than 6 h, with Refresh on screen), "Forecast opens 7 days before",
 * "Forecast unavailable", or nothing without a start time. `data-print-pending` holds the
 * team pack's print queue until the values are in
 */
export function ForecastStamp({ status, fetchedAt, stale, onRefresh, tone = 'paper', className = '' }: {
  status: ForecastStatus
  fetchedAt: number | null
  stale: boolean
  onRefresh: () => void
  /** 'paper': the roadbook sheet, fixed ink on white in both themes; 'app': theme colours */
  tone?: 'paper' | 'app'
  className?: string
}) {
  const { t } = useTranslation()
  if (status === 'none') return null
  const text = status === 'ready' && fetchedAt !== null
    ? t('forecast.stamp', { time: (tone === 'paper' ? formatPrintClock : formatClock)(new Date(fetchedAt)) })
    : status === 'closed'
      ? t('forecast.opens')
      : status === 'error'
        ? t('forecast.unavailable')
        : t('forecast.loading')
  return (
    <div
      data-testid="forecast-stamp"
      data-forecast={status}
      data-stale={stale || undefined}
      data-print-pending={status === 'loading' || undefined}
      role={status === 'loading' ? 'status' : undefined}
      className={`flex flex-wrap items-center gap-x-1.5 tabular-nums ${stale ? `${tone === 'paper' ? AMBER_ON_PAPER : 'text-warning'} font-semibold` : ''} ${status === 'loading' ? 'print:hidden' : ''} ${className}`}
    >
      <span>{text}</span>
      {stale && (
        <>
          <span className="italic font-normal">({t('forecast.staleHint')})</span>
          <button
            type="button"
            data-testid="forecast-refresh"
            onClick={onRefresh}
            className="min-h-11 sm:min-h-6 px-1.5 inline-flex items-center gap-1 rounded border border-current font-sans font-medium print:hidden"
          >
            <RefreshCw size={11} aria-hidden="true" />
            {t('forecast.refresh')}
          </button>
        </>
      )}
    </div>
  )
}
