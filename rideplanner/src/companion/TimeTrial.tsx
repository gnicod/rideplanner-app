import { useTranslation } from 'react-i18next'
import { BatteryMedium, Timer } from 'lucide-react'
import { clockText, type TTHud } from '../lib/race/race-view'
import { TTBoard } from '../components/race-mode/CheckTimes'

interface Props {
  tt: TTHud
  field: number
  kmToGo: number
  charge: number
  blown: boolean
}

function signedGap(seconds: number) {
  const magnitude = Math.abs(seconds)
  const time = magnitude > 0 && magnitude < 1 ? magnitude.toFixed(2) + ' s' : clockText(magnitude)
  return (seconds < 0 ? '−' : '+') + time
}

export function TimeTrial({ tt, field, kmToGo, charge, blown }: Props) {
  const { t } = useTranslation()
  const check = tt.lastCheck?.n ?? 0
  return (
    <section className="flex min-h-[21rem] flex-1 flex-col gap-2" aria-label={t('raceMode.ttPanel')} data-testid="companion-tt">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-sm text-text-muted">
            <Timer size={16} aria-hidden />{t('raceMode.ttPanel')}
          </div>
          <b className="font-display text-4xl leading-tight">{clockText(Math.floor(tt.elapsedS))}</b>
        </div>
        <div className="text-right text-sm">
          <div className="flex items-center justify-end gap-1.5 text-text-muted">
            {t('raceMode.ttLeft', { km: kmToGo.toFixed(1) })}
            <BatteryMedium size={18} aria-label={t('raceMode.battery')} className={charge > 20 ? 'text-accent' : 'text-orange-400'} />
            {blown ? t('raceMode.empty') : charge + '%'}
          </div>
          <b>{tt.nextCheck ? t('raceMode.ttNext', { n: tt.nextCheck.n, km: tt.nextCheck.km.toFixed(1) }) : t('raceMode.ttFinished')}</b>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-border pt-2">
        <h2 className="font-display text-xl font-semibold">{t('raceMode.standingsTab')}</h2>
        {tt.lastCheck && <span className="text-xs font-medium text-accent">{t('raceMode.checkCol', { n: check })} · #{tt.lastCheck.place} · {signedGap(tt.lastCheck.gapBestS)}</span>}
      </div>
      <TTBoard tt={tt} field={field} companion />
    </section>
  )
}
