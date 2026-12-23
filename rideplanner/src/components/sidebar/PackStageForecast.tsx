import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { formatClock } from '../../lib/ride-eta'
import { forecastText } from '../../lib/forecast'
import type { StageForecast } from '../../hooks/use-pack-forecast'

/**
 * A pack row's forecast line (team mode): the temperature and rain at the stage's start and
 * finish, with its own source and fetch time. Amber once older than 6 h or when the latest
 * refresh failed (the older time stays, never shown as fresh). "Forecast opens 7 days before"
 * further out; nothing without a start time or before the first Refresh
 */
export function PackStageForecast({ forecast }: { forecast: StageForecast }) {
  const { t } = useTranslation()
  const { status } = forecast
  if (status === 'none' || status === 'idle') return null
  const base = 'mt-1 pl-7 text-[11px] leading-snug'
  if (status !== 'ready') {
    const text = status === 'closed' ? t('forecast.opens') : status === 'loading' ? t('forecast.loading') : t('forecast.unavailable')
    return (
      <p data-testid="team-pack-row-forecast" data-forecast={status} role={status === 'loading' ? 'status' : undefined} className={`${base} flex items-center gap-1 ${status === 'error' ? 'text-warning font-semibold' : 'text-text-muted'}`}>
        {status === 'loading' && <Loader2 size={11} className="animate-spin" aria-hidden="true" />}
        {text}
      </p>
    )
  }
  const time = forecast.fetchedAt !== null ? formatClock(new Date(forecast.fetchedAt)) : ''
  return (
    <p
      data-testid="team-pack-row-forecast"
      data-forecast="ready"
      data-stale={forecast.stale || undefined}
      className={`${base} flex flex-wrap gap-x-2.5 text-text-muted font-mono-data tabular-nums`}
    >
      {forecast.values.map((v) => {
        const text = forecastText(t, v.value)
        return (
          <span key={v.key} data-testid={`team-pack-row-forecast-${v.key}`} className="whitespace-nowrap text-text-main">
            <span className="font-sans">{t(v.key === 'start' ? 'roadbook.start' : 'roadbook.finish')}</span> {formatClock(new Date(v.eta))}{text ? ` · ${text}` : ''}
          </span>
        )
      })}
      <span
        data-testid="team-pack-row-forecast-stamp"
        title={forecast.stale && !forecast.failed ? t('forecast.staleHint') : undefined}
        className={`whitespace-nowrap font-sans ${forecast.stale ? 'text-warning font-semibold' : ''}`}
      >
        {t('teamPack.forecastStamp', { time })}
        {forecast.failed && ` · ${t('teamPack.forecastRefreshFailed')}`}
      </span>
    </p>
  )
}
