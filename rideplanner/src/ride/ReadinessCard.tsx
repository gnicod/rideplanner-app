import { ChevronRight, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { IntervalsData } from '../lib/indoor/intervals'

const units = { form: '', hrv: ' ms', sleep: ' h', restingHR: ' bpm', ramp: '' }

export function ReadinessCard({ data, refreshing, refresh }: {
  data: IntervalsData
  refreshing: boolean
  refresh(): void
}) {
  const { t, i18n } = useTranslation()
  if (data.state === 'disabled') return null
  const ready = data.readiness
  const pending = data.pendingSignals
  const dates = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' })
  const format = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })
  return (
    <section className="space-y-3 border-t border-border py-4 text-sm" data-testid="native-readiness">
      <h2 className="flex items-center justify-between gap-2 text-sm font-semibold">
        {t('rideApp.icu.title')}
        {ready && <span className="shrink-0 font-display text-2xl tabular-nums text-accent">{ready.score}<span className="text-sm text-text-muted"> / 100</span></span>}
      </h2>
      {data.state !== 'connected' ? <a href="#/connections" className="flex min-h-11 items-center text-accent underline underline-offset-4">
        {t('rideApp.icu.' + data.state)}
      </a> : <>
        {ready ? <>
          <p className="flex flex-wrap items-baseline justify-between gap-1">
            <strong>{t('rideApp.icu.' + ready.verdict)}</strong>
            <span className="text-xs text-text-muted">{t('rideApp.icu.' + ready.confidence)}</span>
          </p>
          <dl className="divide-y divide-border">
            {ready.signals.map(s => (
              <div key={s.key} className="flex flex-wrap items-center justify-between gap-1 py-1.5">
                <dt>{t('rideApp.icu.' + s.key)}</dt>
                <dd className="tabular-nums">{format.format(s.value)}{units[s.key]}
                  <span className="ml-2 text-xs text-text-muted">{t('rideApp.icu.' + s.impact)}</span>
                </dd>
              </div>
            ))}
          </dl>
          {!data.load && ready.ctl !== null && ready.atl !== null && <p className="text-xs text-text-muted">
            CTL {format.format(ready.ctl)} · ATL {format.format(ready.atl)}
          </p>}
        </> : data.wellnessAvailable && (pending?.length ? <>
          <p role="status">{t(pending.some(s => s.state === 'ready') ? 'rideApp.icu.oneMore' : 'rideApp.icu.missing')}</p>
          <dl className="divide-y divide-border">
            {pending.map(s => (
              <div key={s.key} className="flex flex-wrap justify-between gap-x-2 py-1.5">
                <dt>{t('rideApp.icu.' + s.key)}</dt>
                <dd className={s.state === 'ready' ? 'font-medium text-accent' : 'text-text-muted'}>
                  {s.state === 'ready' ? t('rideApp.icu.received')
                    : s.state === 'baseline' ? t('rideApp.icu.baseline', { n: s.daysNeeded })
                    : s.lastDate ? t('rideApp.icu.latest', { date: dates.format(new Date(s.lastDate + 'T12:00:00')) })
                    : t('rideApp.icu.noReading')}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-text-muted">{t('rideApp.icu.sync')}</p>
        </> : <p>{t('rideApp.icu.missing')}</p>)}
        {(!data.activitiesAvailable || !data.wellnessAvailable) && <p role="status">{t('rideApp.icu.partial')}</p>}
        {data.ftp != null && <a className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl bg-bg-sunken px-3 py-2" href="#/profile">
          <span>{t('rideApp.icu.ftp', { ftp: data.ftp })}</span>
          <span className="inline-flex items-center gap-1 font-semibold text-accent">{t('rideApp.garage')}<ChevronRight size={16} aria-hidden="true" /></span>
        </a>}
      </>}
      {(data.state === 'offline' || (data.state === 'connected' && (!ready || !data.activitiesAvailable))) &&
        <button type="button" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-strong font-semibold disabled:opacity-60"
          disabled={refreshing} onClick={refresh}>
          <RefreshCw size={15} aria-hidden="true" className={refreshing ? 'motion-safe:animate-spin' : ''} />
          {t(refreshing ? 'rideApp.loading' : 'rideApp.icu.refresh')}
        </button>}
    </section>
  )
}
