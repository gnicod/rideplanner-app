import { Clock } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { HoursVerdict } from '../../lib/refill-gaps'
import { formatClock, formatDayClock } from '../../lib/ride-eta'

interface Props {
  verdict: HoursVerdict
  eta: Date
  departure: Date
  /** Raw OSM tag, shown when it couldn't be checked */
  raw?: string
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** "Open at ~13:40", "Closed at ~13:40 (opens 16:00)" or "Hours unknown" */
export function ArrivalHoursLabel({ verdict, eta, departure, raw }: Props) {
  const { t } = useTranslation()
  const time = formatClock(eta)
  const tooltip = t('hours.etaTooltip', { time, departure: formatDayClock(departure) })

  if (verdict.state === 'open') {
    return (
      <span title={tooltip} className="inline-flex items-center gap-1 text-[10.5px] font-medium text-success">
        <Clock size={9} /> {t('hours.openAt', { time })}
      </span>
    )
  }

  if (verdict.state === 'closed') {
    const opens = verdict.opensAt
      ? t('hours.opens', { time: sameDay(verdict.opensAt, eta) ? formatClock(verdict.opensAt) : formatDayClock(verdict.opensAt) })
      : null
    return (
      <span title={tooltip} className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-danger">
        <Clock size={9} /> {t('hours.closedAt', { time })}{opens && <span className="font-normal">({opens})</span>}
      </span>
    )
  }

  if (verdict.pending) {
    return (
      <span role="status" className="inline-flex items-center gap-1 text-[10.5px] font-medium text-text-muted">
        <Clock size={9} className="animate-pulse" /> {t('hours.checking')}
      </span>
    )
  }

  // Unknown: raw hours we couldn't check are shown as-is, flagged unverified
  const label = verdict.unverified && raw ? `${t('hours.unverified')}: ${raw}` : t('hours.unknown')
  return (
    <span title={`${tooltip}${raw ? `\n${raw}` : ''}`} className="inline-flex items-center gap-1 text-[10.5px] font-medium text-text-muted min-w-0">
      <Clock size={9} className="shrink-0" /> <span className="truncate">{label}</span>
    </span>
  )
}
