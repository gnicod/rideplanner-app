import { useTranslation } from 'react-i18next'
import { AROUND_MINUTES } from '../../lib/free-ride/around-session'

export function DurationPicker({ minutes, onChange }: { minutes: number; onChange(value: number): void }) {
  const { t } = useTranslation()
  return <div role="group" aria-label={t('rideApp.library.time')} className="grid grid-cols-4 gap-1 rounded-xl bg-bg-sunken p-1">
    {AROUND_MINUTES.map(m => <button key={m} type="button" aria-pressed={minutes === m}
      className="min-h-11 rounded-lg text-sm font-semibold aria-pressed:bg-bg-card aria-pressed:text-accent"
      onClick={() => onChange(m)}>{m} min</button>)}
  </div>
}
