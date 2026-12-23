import { useTranslation } from 'react-i18next'
import { useForecast } from '../../hooks/use-forecast'
import { useRideTimes } from '../../hooks/use-ride-times'
import { useRouteStore, selectRouteStats } from '../../store/route-store'
import { formatClock } from '../../lib/ride-eta'
import { forecastText } from '../../lib/forecast'
import { ForecastStamp } from '../roadbook/ForecastStamp'

/**
 * Team pack, the stage on the map: the forecast at its start and finish ETAs, with the same
 * source stamp as its roadbook (one shared fetch). Nothing without a start time
 */
export function PackForecast() {
  const { t } = useTranslation()
  const forecast = useForecast()
  const { etaAt, departure } = useRideTimes()
  const total = useRouteStore(selectRouteStats).distance
  if (forecast.status === 'none') return null
  const finish = etaAt(total)
  const rows = [
    { key: 'start', label: t('roadbook.start'), eta: departure as Date | null, text: forecastText(t, forecast.at(0, departure)) },
    { key: 'finish', label: t('roadbook.finish'), eta: finish, text: forecastText(t, forecast.at(total, finish)) },
  ]
  return (
    <div data-testid="team-pack-forecast" className="mt-1.5 text-[11.5px] text-text-muted">
      <ForecastStamp status={forecast.status} fetchedAt={forecast.fetchedAt} stale={forecast.stale} onRefresh={forecast.refresh} tone="app" />
      {forecast.status === 'ready' && (
        <ul className="mt-0.5 flex flex-wrap gap-x-3 font-mono-data tabular-nums">
          {rows.map((r) => (
            <li key={r.key} data-testid={`team-pack-forecast-${r.key}`} className="whitespace-nowrap">
              <span className="font-sans">{r.label}</span> {r.eta ? formatClock(r.eta) : '–'}{r.text ? ` · ${r.text}` : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
