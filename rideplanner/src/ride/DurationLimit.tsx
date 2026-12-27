import { useTranslation } from 'react-i18next'
import { FIELD } from '../components/ui/styles'

export function DurationLimit({ value, change, stage = false }: {
  value: number
  change: (minutes: number) => void
  stage?: boolean
}) {
  const { t } = useTranslation()
  return <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-text-muted">
    {t(stage ? 'rideApp.stageLength' : 'rideApp.library.time')}
    <select value={value} onChange={event => change(Number(event.target.value))}
      className={FIELD + ' max-w-48 text-text-main'} data-testid="duration-limit">
      <option value={0}>{t('rideApp.library.all')}</option>
      {[20, 30, 45, 60, 90].map(n => <option key={n} value={n}>{t('rideApp.hub.upTo', { n })}</option>)}
    </select>
  </label>
}
