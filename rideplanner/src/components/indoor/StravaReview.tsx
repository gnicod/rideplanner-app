import { ArrowUpFromLine, Bike, CircleCheck, CircleAlert, LoaderCircle, LockKeyhole } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { StravaJob } from '../../lib/indoor/strava'
import { clock } from '../../lib/indoor/ghosts'
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from '../../ride/ride-ui'
import { ConnectStrava } from './ConnectStrava'
import { StravaStateLine } from './StravaStateLine'

export function DescriptionPreview({ job }: { job: StravaJob }) {
  const { t } = useTranslation()
  if (!job.description || (job.phase !== 'ready' && job.phase !== 'failed')) return null
  return <div className="min-w-0 max-w-full">
    <p className="text-xs font-medium text-text-muted">{t('indoor.stravaDescription')}</p>
    <p className="mt-1 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]" data-testid="strava-description">{job.description}</p>
  </div>
}

export function ReviewLoading() {
  const { t } = useTranslation()
  return <div className="grid min-h-[25rem] place-content-center justify-items-center gap-3 text-text-muted" role="status">
    <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />{t('rideApp.loading')}
  </div>
}

export function StravaReview({ job, connected, busy, error, check, send, connect }: {
  job: StravaJob | null
  connected: boolean
  busy: boolean
  error: boolean
  check(): void
  send(): void
  connect(): void
}) {
  const { t, i18n } = useTranslation()
  if (error) return <div role="alert" className="grid min-h-[25rem] place-content-center justify-items-center gap-5 px-6 text-center">
    <CircleAlert size={32} className="text-orange-400" aria-hidden="true" />
    <p className="max-w-xs">{t('indoor.stravaOffline')}</p>
    <button type="button" className={BUTTON_SECONDARY} onClick={check}>{t('indoor.stravaCheck')}</button>
  </div>
  if (!job) return <ReviewLoading />
  const ready = job.phase === 'ready' || job.phase === 'failed'
  const processing = job.phase === 'processing' || job.phase === 'sending'
  const elapsed = job.elapsedS
  const timed = elapsed != null && Number.isFinite(elapsed) && elapsed > 0 && elapsed >= job.movingS - 0.1
  const gap = timed && elapsed - job.movingS >= 0.5
  const km = job.distanceM != null && Number.isFinite(job.distanceM) && job.distanceM >= 0
    ? (job.distanceM / 1000).toLocaleString(i18n.language, { maximumFractionDigits: 2 }) : null
  const started = new Date(job.startedAt)
  const metrics = [
    [t('indoor.stravaMoving'), clock(job.movingS)],
    ...(timed ? [[t('indoor.stravaElapsed'), clock(elapsed)]] : []),
    ...(km ? [[t('indoor.stravaDistance'), km + ' km']] : []),
  ]
  return <div data-testid="indoor-strava" className="flex min-h-[25rem] flex-col">
    <div className="px-5 pt-6 sm:px-8 sm:pt-8">
      <div className="flex items-center gap-2 text-sm text-text-muted">
        <Bike size={19} aria-hidden="true" />
        <time dateTime={job.startedAt}>{started.toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })}</time>
      </div>
      <h2 className="mt-2 font-display text-[2rem] leading-[1.1] font-semibold [overflow-wrap:anywhere] sm:text-[2.5rem]" data-testid="strava-title">
        {job.title || t('rideApp.history.indoor')}
      </h2>
      <dl className="mt-6 flex flex-wrap justify-between gap-x-3 gap-y-2 tabular-nums">
        {metrics.map(([label, value]) => <div key={label}>
          <dt className="text-xs font-medium text-text-muted sm:text-sm">{label}</dt>
          <dd className="mt-0.5 font-display text-[clamp(1.125rem,5.7vw,1.75rem)] leading-tight font-semibold">{value}</dd>
        </div>)}
      </dl>
      {timed && job.gaps && <div aria-hidden="true" className="relative mt-4 h-2 overflow-hidden rounded-full bg-accent">
        {job.gaps.map(([start, end], index) => <span key={index} className="absolute inset-y-0 bg-border-strong"
          style={{ left: start / elapsed * 100 + '%', width: (end - start) / elapsed * 100 + '%' }} />)}
      </div>}
      {gap && <p className="mt-3 text-sm leading-5 text-text-muted">{t('indoor.stravaGap', { duration: clock(elapsed - job.movingS) })}</p>}
    </div>
    <div className="mt-6 flex min-h-44 flex-1 flex-col justify-center gap-4 border-t border-border bg-bg-sunken/40 p-5 sm:px-8 sm:py-6">
      <DescriptionPreview job={job} />
      {(ready || (!connected && processing)) && <div className="flex items-start gap-2.5 text-sm leading-5 text-text-muted">
        <LockKeyhole size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <p>{t(connected ? 'indoor.stravaShare' : 'indoor.stravaAccountConsent')}</p>
      </div>}
      {!busy && job.phase !== 'ready' && <div className="flex items-center justify-center gap-3 font-medium">
        {processing ? <LoaderCircle aria-hidden="true" className="shrink-0 motion-safe:animate-spin" /> :
          job.phase === 'done' ? <CircleCheck aria-hidden="true" className="shrink-0 text-accent" /> :
            <CircleAlert aria-hidden="true" className="shrink-0 text-orange-400" />}
        <StravaStateLine job={job} />
      </div>}
      {connected && ready && <button type="button" className={BUTTON_PRIMARY + ' min-h-12 w-full'} disabled={busy} onClick={send}>
        {busy ? <LoaderCircle size={18} className="motion-safe:animate-spin" aria-hidden="true" /> : <ArrowUpFromLine size={18} aria-hidden="true" />}
        <span aria-live="polite">{t(busy ? 'indoor.stravaUploading' : 'indoor.stravaUpload')}</span>
      </button>}
      {!connected && (ready || processing) && <div className="flex justify-center" aria-busy={busy}>
        <ConnectStrava disabled={busy} onClick={connect} />
      </div>}
    </div>
  </div>
}
