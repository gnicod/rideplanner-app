import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import { request } from '../lib/indoor/coach-request'
import type { TrainingRide } from '../lib/indoor/daily-coach'
import { EFFORTS, type HistoryDay } from '../lib/indoor/training-history'
import { localDate } from '../lib/indoor/workout'
import { useRouteStore } from '../store/route-store'
import { RouteTrace } from '../components/indoor/RouteTrace'
import { CARD, HINT } from './ride-ui'

const ActivityWorldMap = lazy(() => import('./ActivityWorldMap'))

export type ChartPage = 'performance' | 'training' | 'recovery'
type Value = number | undefined | null
interface Detail {
  samples: { point: number[] | null; elevation: Value; watts: Value; hr: Value }[]
  best: Value[]
}

function Trend({ values, title, unit, colour = 'text-sky-300' }: {
  values: Value[]
  title: string
  unit: string
  colour?: string
}) {
  const { t } = useTranslation()
  const valid = values.filter((x): x is number => x != null && Number.isFinite(x))
  const low = Math.min(...valid)
  const high = Math.max(...valid)
  const points = values.map((value, i) => value == null ? null : [
    values.length < 2 ? 150 : 5 + i * 290 / (values.length - 1),
    high === low ? 36 : 66 - 60 * (value - low) / (high - low),
  ])
  return <section className={'min-w-0 rounded-xl bg-bg-sunken p-3 ' + colour}>
    <h3 className="flex flex-wrap items-baseline justify-between gap-1 text-sm font-medium">
      <span className="text-text-main">{title}</span>
      {!!valid.length && <span className="tabular-nums">{+low.toFixed(1)}–{+high.toFixed(1)} {unit}</span>}
    </h3>
    {!valid.length ? <p className={HINT}>{t('rideApp.history.noValues')}</p> :
      <svg className="mt-2 h-20 w-full" viewBox="0 0 300 72" preserveAspectRatio="none" aria-hidden="true">
        <path d="M5 6H295M5 36H295M5 66H295" className="stroke-border" strokeDasharray="3 3" />
        <path stroke="currentColor" strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke"
          d={points.map((p, i) => p ? (points[i - 1] ? 'L' : 'M') + p.join(' ') : '').join(' ')} />
        {points.map((p, i) => p && (values.length <= 31 || !points[i - 1] || !points[i + 1]) &&
          <circle key={i} cx={p[0]} cy={p[1]} r="2" fill="currentColor" />)}
      </svg>}
  </section>
}

function Zones({ rides, kind }: { rides: TrainingRide[]; kind: 'powerZones' | 'hrZones' }) {
  const { t } = useTranslation()
  const totals: number[] = []
  for (const ride of rides) ride.remote?.[kind]?.forEach((n, i) => { totals[i] = (totals[i] ?? 0) + n })
  const sum = totals.reduce((a, b) => a + b, 0)
  return <section className="grid gap-2 rounded-xl bg-bg-sunken p-3">
    <h3 className="text-sm font-semibold">{t('rideApp.hub.' + kind)}</h3>
    {!sum && <p className={HINT}>{t('rideApp.history.noValues')}</p>}
    {totals.map((n, i) => <div key={i} className="flex items-center gap-2 text-xs tabular-nums">
      Z{i + 1}
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-bg-card">
        <div className={'h-full rounded-full ' + (i < 2 ? 'bg-sky-400' : i < 4 ? 'bg-violet-400' : 'bg-amber-400')} style={{ width: 100 * n / sum + '%' }} />
      </div>
      <span className="w-16 text-right">{Math.round(n / 60)} min</span>
    </div>)}
  </section>
}

function Efforts({ best }: { best: Value[] }) {
  const { t } = useTranslation()
  const kg = useRouteStore(s => s.currentUser?.weightKg)
  return <div>
    <Trend title={t('rideApp.hub.curve')} values={best} unit="W" colour="text-accent" />
    <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs tabular-nums sm:grid-cols-6">
      {EFFORTS.map((n, i) => {
        const w = best[i]
        return <div key={n}>{n < 60 ? n + ' s' : n / 60 + ' min'}
          <strong className="block text-sm">{w ? w + ' W' : '—'}</strong>
          {kg && w ? <span className="text-text-muted">{(w / kg).toFixed(2)} W/kg</span> : null}
        </div>
      })}
    </div>
  </div>
}

export function ActivityDetail({ ride, remember }: { ride: TrainingRide; remember?(best: Value[]): void }) {
  const { t } = useTranslation()
  const { getToken } = useAuth()
  const [detail, setDetail] = useState<Detail | 'loading' | 'error'>()
  const [open, setOpen] = useState(false)
  const r = ride.remote
  if (!r && !ride.best && !ride.review && !ride.localTrack) return null
  const loaded = typeof detail === 'object' ? detail : null
  const points = loaded?.samples.flatMap(s => s.point ? [s.point] : [])
  const track = ride.localTrack ?? (r?.indoor && points ? { points } : undefined)
  async function load() {
    if (!r) return
    setDetail('loading')
    const params = new URLSearchParams({ id: r.id, date: localDate(new Date(ride.startedAt)) })
    const result = await request<Detail>('/intervals/activity?' + params, getToken, { cache: 'no-store' })
    if (!result.ok || !result.data.samples.length) return setDetail('error')
    setDetail(result.data)
    remember?.(result.data.best)
  }
  return <details onToggle={e => setOpen(e.currentTarget.open)} className="mb-2 text-sm" data-testid="activity-detail">
    <summary className="min-h-11 cursor-pointer py-3 font-semibold text-sky-300">{t('rideApp.hub.details')}</summary>
    <div className="grid gap-2 pb-3">
      <dl className="grid grid-cols-2 gap-3 tabular-nums">
        {([['gain', r?.gain, 'm'], ['power', r?.watts, 'W'], ['normalized', r?.normalized, 'W'],
          ['hr', r?.hr, 'bpm'], ['cadence', r?.rpm, 'rpm'], ['compliance', r?.compliance, '%'],
          ['vertical', r?.gain && r.gain * 3600 / ride.movingS, 'm/h']] as const).map(([key, n, unit]) =>
          n != null && <div key={key}><dt className="text-xs text-text-muted">{t('rideApp.hub.' + key)}</dt><dd>{Math.round(n)} {unit}</dd></div>)}
      </dl>
      {open && (track ? <Suspense fallback={<p role="status">{t('rideApp.loading')}</p>}>
        <ActivityWorldMap track={track} fallback={points} />
      </Suspense> : points && <RouteTrace points={points} />)}
      {r?.powerZones && <Zones kind="powerZones" rides={[ride]} />}
      {r?.hrZones && <Zones kind="hrZones" rides={[ride]} />}
      {ride.review && <p>{t('rideApp.hub.completed')} · {ride.review.completed ? '✓' : '—'}</p>}
      {r && !loaded && <button type="button" className="min-h-11 rounded-xl border border-border font-medium" disabled={detail === 'loading'} onClick={load}>
        {t(detail === 'loading' ? 'rideApp.loading' : 'rideApp.hub.streams')}</button>}
      {detail === 'error' && <p role="status">{t('rideApp.hub.noStreams')}</p>}
      {loaded && <>
        {(['elevation', 'watts', 'hr'] as const).map((key, i) => loaded.samples.some(s => s[key] != null) &&
          <Trend key={key} title={t('rideApp.hub.' + key)} unit={['m', 'W', 'bpm'][i]} values={loaded.samples.map(s => s[key])} />)}
      </>}
      {(loaded?.best ?? ride.best)?.some(Boolean) && <Efforts best={loaded?.best ?? ride.best ?? []} />}
    </div>
  </details>
}

function PowerAnalysis({ rides, peaks, remember }: {
  rides: TrainingRide[]
  peaks: Map<string, Value[]>
  remember(id: string, best: Value[]): void
}) {
  const { getToken } = useAuth()
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  const imported = rides.filter(r => r.remote)
  const missing = imported.filter(r => !peaks.has(r.clientId))
  const batch = missing.slice(-5)
  async function analyse() {
    const abort = new AbortController()
    controller.current = abort
    setBusy(true)
    setFailed(false)
    for (const ride of batch) {
      if (!ride.remote || abort.signal.aborted) break
      const params = new URLSearchParams({ id: ride.remote.id, date: localDate(new Date(ride.startedAt)), power: '1' })
      const result = await request<{ best: Value[] }>('/intervals/activity?' + params, getToken, {
        cache: 'no-store', signal: abort.signal,
      })
      if (abort.signal.aborted) return
      if (result.ok && Array.isArray(result.data.best)) remember(ride.clientId, result.data.best)
      else setFailed(true)
    }
    setBusy(false)
  }
  return <div className="space-y-2 text-sm text-text-muted">
    <p>{t('rideApp.hub.coverageShort')}</p>
    {!!imported.length && <p>{t('rideApp.hub.checked', { n: imported.length - missing.length, total: imported.length })}</p>}
    {!!batch.length && <button type="button" disabled={busy} onClick={analyse}
      className="min-h-11 rounded-xl bg-accent-soft px-4 font-semibold text-accent">
      {busy ? t('rideApp.loading') : t('rideApp.hub.calculate', { n: batch.length })}
    </button>}
    {failed && <p role="status">{t('rideApp.hub.noStreams')}</p>}
  </div>
}

export function ProgressCharts({ days, view, peaks, remember }: {
  days: HistoryDay[]
  view: ChartPage
  peaks: Map<string, Value[]>
  remember(id: string, best: Value[]): void
}) {
  const { t } = useTranslation()
  const rides = days.flatMap(d => d.rides)
  const active = days.filter(d => d.rides.length)
  const ftp = days.map(d => d.rides.find(r => r.remote?.ftp)?.remote?.ftp)
  const best = EFFORTS.map((_, i) => Math.max(0, ...rides.map(r =>
    Math.max(r.best?.[i] ?? 0, peaks.get(r.clientId)?.[i] ?? 0, i === 0 ? r.remote?.maxWatts ?? 0 : 0))) || null)
  return <section className={CARD + ' grid min-w-0 gap-4 p-4'} data-testid={'progress-' + view}>
    {view === 'recovery' ? <>
      <Trend title={t('rideApp.hub.sleep')} values={days.map(d => d.sleep)} unit="h" />
      <Trend title="HRV" values={days.map(d => d.hrv)} unit="ms" colour="text-violet-300" />
      <Trend title={t('rideApp.hub.resting')} values={days.map(d => d.restingHR)} unit="bpm" colour="text-amber-300" />
    </> : view === 'performance' ? <>
      <Trend title="FTP" values={ftp} unit="W" />
      <Efforts best={best} />
      {([5, 60, 300, 1200, 3600] as const).map(seconds => {
        const i = EFFORTS.indexOf(seconds)
        const marks = rides.flatMap(r => {
          const value = r.best?.[i] ?? peaks.get(r.clientId)?.[i]
          return value ? [{ value, date: localDate(new Date(r.startedAt)) }] : []
        })
        if (marks.length < 2) return null
        const first = marks[0]
        const latest = marks[marks.length - 1]
        const diff = latest.value - first.value
        return <div key={seconds} className="text-sm tabular-nums">
          <strong>{t('rideApp.career.compare')} · {seconds < 60 ? seconds + ' s' : seconds / 60 + ' min'}</strong>
          <p className="text-text-muted">{first.date} · {first.value} W → {latest.date} · {latest.value} W ({diff > 0 ? '+' : ''}{diff} W)</p>
        </div>
      })}
      <PowerAnalysis rides={rides} peaks={peaks} remember={remember} />
      <h3 className="font-bold">{t('rideApp.hub.bests')}</h3>
      {(['distanceM', 'movingS', 'gain'] as const).map((key, i) => {
        const value = (r: TrainingRide) => key === 'gain' ? r.remote?.gain ?? 0 : r[key]
        const top = [...rides].sort((a,b) => value(b) - value(a))[0]
        return top && value(top) > 0 && <p key={key} className="flex justify-between gap-2 text-sm">
          {localDate(new Date(top.startedAt))}<strong>{+(value(top) / [1000, 60, 1][i]).toFixed(1)} {['km','min','m'][i]}</strong>
        </p>
      })}
    </> : <>
      <div className="text-lg font-semibold">{t('rideApp.hub.active', { n: active.length, total: days.length })}</div>
      <Trend title={t('rideApp.history.load')} values={days.map(d => d.rides.some(r => r.remote?.load != null)
        ? d.rides.reduce((n, r) => n + (r.remote?.load ?? 0), 0) : null)} unit="" colour="text-violet-300" />
      <Trend title={t('rideApp.progress.volume')} values={days.map(d => d.rides.reduce((n,r) => n + r.movingS, 0) / 60)} unit="min" />
      <div className="grid gap-3 sm:grid-cols-2"><Zones rides={rides} kind="powerZones" /><Zones rides={rides} kind="hrZones" /></div>
    </>}
  </section>
}
