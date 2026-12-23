import { flagOn } from '../config/flags'
import { RIDE_ID } from '../lib/indoor/strava'
import { accountsEnabled, DEVICE } from '../lib/access'
import { useEffect, useRef, useState } from 'react'
import { GaragePassport } from './WorldPassport'
import { TrophyShelf } from './TrophyShelf'
import { Bike, ChevronLeft, ChevronRight, RefreshCw, TrendingUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../hooks/use-auth'
import type { TrainingRide } from '../lib/indoor/daily-coach'
import { fetchHistory, periodEnding, PERIOD, type Metric } from '../lib/indoor/training-history'
import { localDate } from '../lib/indoor/workout'
import { ActivityDetail, ProgressCharts, type ChartPage } from './ProgressCharts'
import { HistoryChart } from './HistoryChart'
import { BUTTON_SECONDARY, CARD, HINT } from './ride-ui'
import { hrefFor } from './use-hash-route'

type View = 'progress' | 'activities' | ChartPage
type Peaks = (number | null | undefined)[]
type RideFilter = 'all' | 'inside' | 'outside'
type Page = Awaited<ReturnType<typeof fetchHistory>> & { filtered?: boolean }
const STEP = 'grid min-h-11 min-w-11 place-items-center rounded-xl hover:bg-bg-sunken disabled:opacity-30'

function StravaExport({ page, id }: { page: Page; id: string }) {
  const { t } = useTranslation()
  if (!accountsEnabled || !flagOn('stravaupload') || page.savedTrainers.get(id) === 'exported') return null
  const reason = page.guest ? 'guest' : id.startsWith('icu:') ? 'external'
    : page.localOnly ? 'offline' : !page.savedTrainers.has(id) ? 'local'
      : page.savedTrainers.get(id) === 'missing' ? 'missing'
        : page.savedTrainers.get(id) !== 'measured' || !RIDE_ID.test(id) ? 'unverified' : null
  if (reason) return <p className="mb-2 text-sm text-text-muted" data-testid="strava-unavailable">
    Strava · {t('rideApp.history.strava.' + reason)}
  </p>
  // The detail page checks provider status, offers retry and requires explicit confirmation.
  return <a className="mb-2 inline-flex min-h-11 items-center rounded-xl border-2 border-[#FC5200] px-4 text-sm font-semibold hover:bg-[#FC5200]/10 focus-visible:outline-2"
    href={hrefFor({ name: 'strava', id })}>{t('rideApp.history.strava.open')}</a>
}

function RideRow({ ride, remember, page }: { page: Page; ride: TrainingRide; remember?(best: Peaks): void }) {
  const { t, i18n } = useTranslation()
  const kind = ride.outdoorLoad !== undefined ? 'outdoor' : ride.race ? 'race' : ride.review ? 'workout' : 'indoor'
  return (
    <li><div className="flex items-center gap-3 py-3 text-sm">
      <Bike size={18} className="shrink-0 text-text-muted" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{ride.remote?.title || t('rideApp.history.' + kind)}</p>
        {ride.remote?.title && <span className="block text-xs text-text-muted">{t('rideApp.history.' + kind)}</span>}
        <time dateTime={ride.startedAt} className="text-xs text-text-muted">
          {new Date(ride.startedAt).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })}
        </time>
        {ride.outdoorLoad != null && <span className="text-xs text-text-muted"> · {t('rideApp.history.effort', { n: Math.round(ride.outdoorLoad) })}</span>}
      </div>
      <div className="text-right tabular-nums">
        <p>{Math.round(ride.movingS / 60)} min</p>
        <p className="text-xs text-text-muted">{t('rideApp.km', { km: (ride.distanceM / 1000).toFixed(1) })}</p>
      </div>
    </div>
    <StravaExport page={page} id={ride.clientId} />
    <ActivityDetail ride={ride} remember={remember} /></li>
  )
}

function Totals({ rides }: { rides: TrainingRide[] }) {
  const { t } = useTranslation()
  const distance = rides.reduce((sum, r) => sum + r.distanceM, 0)
  const total = rides.reduce((sum, r) => sum + r.movingS, 0)
  return (
    <p className="my-3 flex flex-wrap items-baseline gap-x-3 text-sm text-text-muted tabular-nums">
      <strong className="font-display text-2xl text-text-main">{Math.round(total / 60)} min</strong>
      <span>{t('rideApp.km', { km: (distance / 1000).toFixed(1) })}</span>
      <span>{t('rideApp.today.rides', { n: rides.length })}</span>
    </p>
  )
}

function Activities({ page, remember }: { page: Page; remember(id: string, best: Peaks): void }) {
  const { t, i18n } = useTranslation()
  const label = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short' })
  const groups = page.days.filter(d => d.rides.length).reverse()
  return (
    <section className={CARD + ' p-4'}>
      <Totals rides={page.rides} />
      {groups.length ? groups.map(d => (
        <section key={d.date} className="mt-3">
          <h2 className="rounded-lg bg-bg-sunken px-2 py-1.5 text-sm font-semibold">
            <time dateTime={d.date}>{label.format(new Date(d.date + 'T12:00:00'))}</time>
          </h2>
          <ul className="divide-y divide-border px-2">{d.rides.map(r => <RideRow page={page} key={r.clientId} ride={r} remember={best => remember(r.clientId, best)} />)}</ul>
        </section>
      )) : <p className={HINT}>{t(page.filtered ? 'rideApp.progress.noMatches' : 'rideApp.history.empty')}</p>}
    </section>
  )
}

function RidingTime({ days }: { days: Page['days'] }) {
  const { t, i18n } = useTranslation()
  const label = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' })
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => {
    const week = days.slice(i * 7, (i + 1) * 7)
    return {
      start: week[0].date, end: week[week.length - 1].date,
      minutes: Math.round(week.flatMap(d => d.rides).reduce((sum, r) => sum + r.movingS, 0) / 60),
    }
  })
  const max = Math.max(...weeks.map(w => w.minutes), 1)
  return (
    <section className={CARD + ' p-4'} data-testid="progress-volume">
      <h2 className="mb-3 font-semibold">{t('rideApp.progress.volume')}</h2>
      <ol className="grid max-h-60 gap-3 overflow-y-auto text-xs tabular-nums text-text-muted">
        {weeks.map(w => (
          <li key={w.start} className="grid grid-cols-[7rem_1fr_4rem] items-center gap-2">
            <span>{label.formatRange(new Date(w.start + 'T12:00:00'), new Date(w.end + 'T12:00:00'))}</span>
            <div className="h-2 overflow-hidden rounded-full bg-bg-sunken">
              <div className="h-full rounded-full bg-accent" style={{ width: w.minutes * 100 / max + '%' }} />
            </div>
            <span className="text-right text-text-main">{w.minutes} min</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function PeriodView({ page: original, view, filter, setFilter, metric, setMetric }: {
  page: Page
  view: View
  filter: RideFilter
  setFilter(f: RideFilter): void
  metric: Metric
  setMetric(m: Metric): void
}) {
  const { t, i18n } = useTranslation()
  const [peaks, setPeaks] = useState(new Map<string, Peaks>())
  const remember = (id: string, data: Peaks) => setPeaks(prev => new Map(prev).set(id, data))
  const days = original.days.map(d => ({ ...d, rides: d.rides.filter(ride => filter === 'all' ||
    (filter === 'outside') === (ride.outdoorLoad !== undefined)) }))
  const rides = days.flatMap(d => d.rides)
  const page = { ...original, days, rides, filtered: original.rides.length > 0 }
  const [selected, select] = useState<number>()
  const rideDays = days.filter(d => d.rides.length).reverse()
  const index = selected ?? (page.connected || !rideDays.length ? days.length - 1 : days.indexOf(rideDays[0]))
  const detail = useRef<HTMLElement>(null)

  function openDay(n: number) {
    select(n)
    requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'nearest' }))
  }
  const day = days[index]
  const label = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' })
  const stamp = (date: string) => label.format(new Date(date + 'T12:00:00'))
  return <div data-testid={view === 'activities' ? 'progress-activities' : undefined}>
    {page.localOnly && <p className={HINT} role="status">{t('rideApp.today.local')}</p>}
    {accountsEnabled && page.notice && <p role="status" className="mb-3 text-sm text-text-muted">
      {page.notice === 'partial' ? t('rideApp.icu.partial') :
        <a className="inline-flex min-h-11 items-center text-accent underline" href="#/connections">{t('rideApp.icu.' + page.notice)}</a>}
    </p>}
    {view === 'progress' && <Totals rides={rides} />}
    {view === 'progress' && filter !== 'all' && page.connected && <p className="mb-3 text-xs text-text-muted">{t('rideApp.hub.allLoad')}</p>}
    {view === 'activities' ? <Activities page={page} remember={remember} /> : view !== 'progress'
      ? <ProgressCharts key={filter} remember={remember} view={view} days={days} peaks={peaks} /> :
      !page.connected && !rides.length ? <div className={CARD + ' flex flex-wrap items-center justify-between gap-2 p-4'}>
        <p className={HINT}>{t(page.filtered ? 'rideApp.progress.noMatches' : 'rideApp.history.empty')}</p>
        {filter !== 'all' ? <button type="button" className={BUTTON_SECONDARY} onClick={() => setFilter('all')}>{t('rideApp.progress.all')}</button> :
          <a className={BUTTON_SECONDARY} href={hrefFor({ name: 'home', page: 'ride' })}>{t('rideApp.navRide')}</a>}
      </div> : <div className="grid items-start gap-4 md:grid-cols-[1.4fr_1fr]">
      <div className="grid min-w-0 gap-3">
        {page.connected && <HistoryChart days={days} index={index} select={select} metric={metric} setMetric={setMetric} />}
        {!page.connected && <RidingTime days={days} />}
        <section ref={detail} className={CARD + ' scroll-m-4 lg:scroll-mt-24 px-4 py-3'} data-testid="history-day" aria-live="polite">
          <h2 className="font-semibold">{t('rideApp.history.onDate', { date: stamp(day.date) })}</h2>
          {day.rides.length ? <ul className="divide-y divide-border">{day.rides.map(r => <RideRow page={page} key={r.clientId} ride={r} remember={best => remember(r.clientId, best)} />)}</ul>
            : <p className={HINT}>{t('rideApp.history.noRide')}</p>}
        </section>
      </div>
      <div className="grid min-w-0 gap-3">
        {page.connected && <RidingTime days={days} />}
        <section className={CARD + ' min-w-0 p-4'} data-testid="history-log">
          <h2 className="font-semibold">{t('rideApp.history.log')}</h2>
          {rideDays.length ? <ol className="space-y-1">
            {rideDays.map(d => (
              <li key={d.date}>
                <button type="button" className="flex min-h-12 w-full flex-wrap items-center justify-between gap-1 rounded-xl px-2 text-sm tabular-nums hover:bg-bg-sunken aria-pressed:bg-accent-soft aria-pressed:text-accent"
                  aria-pressed={day === d} onClick={() => openDay(days.indexOf(d))}>
                  <time dateTime={d.date} className="font-semibold">{stamp(d.date)}</time>
                  <span>{Math.round(d.rides.reduce((n, r) => n + r.movingS, 0) / 60)} min</span>
                  <span>{t('rideApp.km', { km: (d.rides.reduce((n, r) => n + r.distanceM, 0) / 1000).toFixed(1) })}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol> : <p className={HINT}>{t('rideApp.history.empty')}</p>}
        </section>
      </div>
    </div>}
  </div>
}

export default function TrainingHistory({ view }: { view: View | 'passport' }) {
  const { t, i18n } = useTranslation()
  const { user, isAuthenticated, isLoading, getToken, login } = useAuth()
  const owner = isAuthenticated ? user?.sub : DEVICE
  const today = localDate()
  const [count, setCount] = useState(PERIOD)
  const [end, setEnd] = useState(today)
  const [filter, setFilter] = useState<RideFilter>('all')
  const [metric, setMetric] = useState<Metric>('form')
  const [revision, retry] = useState(0)
  const [state, setState] = useState<{ owner: string; count: number; end: string; revision: number; page: Page | null }>()
  const passport = view === 'passport'
  const period = periodEnding(end, count)
  const current = state && state.owner === owner && state.count === count && state.end === end && state.revision === revision ? state : null
  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })
  useEffect(() => {
    if (!owner || passport) return
    let live = true
    void fetchHistory(owner, getToken, end, count).then(page => {
      if (live) setState({ owner, count, end, revision, page })
    }).catch(() => {
      if (live) setState({ owner, count, end, revision, page: null })
    })
    return () => { live = false }
  }, [owner, count, end, getToken, revision, passport])

  if (passport) return <GaragePassport />
  return <section aria-label={t('rideApp.navProgress')}>
    {isLoading ? <p role="status">{t('rideApp.loading')}</p> : !owner ?
      <div className={CARD + ' mt-4 flex flex-col items-center gap-4 px-5 py-8 text-center'}>
        <TrendingUp className="text-accent" size={28} aria-hidden="true" />
        <p className="max-w-sm text-text-muted">{t('rideApp.progress.intro')}</p>
        <button type="button" className={BUTTON_SECONDARY} onClick={login}>{t('rideApp.history.login')}</button>
      </div> :
      <>
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="flex min-w-[184px] flex-1 rounded-xl bg-bg-sunken p-1 md:flex-none">
            {[7, 28, 90, 365].map(n => <button key={n} type="button" aria-pressed={count === n}
              className="min-h-11 min-w-11 flex-1 whitespace-nowrap rounded-lg sm:px-3 text-sm font-semibold aria-pressed:bg-bg-card aria-pressed:text-accent"
              onClick={() => { setEnd(today); setCount(n) }}>{n === 365 ? t('rideApp.hub.year') : n + t('rideApp.hub.day')}</button>)}
          </div>
          {view !== 'recovery' && <select aria-label={t('rideApp.progress.filter')} value={filter}
            className="min-h-11 rounded-xl border border-border bg-bg-card px-2 text-sm font-medium focus-visible:outline-accent"
            onChange={event => setFilter(event.target.value as RideFilter)}>
            {(['all', 'inside', 'outside'] as const).map(f => <option key={f} value={f}>{t('rideApp.progress.' + f)}</option>)}
          </select>}
          <div className="flex w-full items-center gap-1 md:ml-auto md:w-auto">
            <div className="flex min-w-0 flex-1 items-center justify-between gap-1 rounded-xl bg-bg-sunken md:min-w-72">
              <button type="button" className={STEP} disabled={period.previous < '1970-01-01'} aria-label={t('rideApp.history.previous').replace('28', String(count))}
                onClick={() => setEnd(period.previous)}><ChevronLeft size={18} /></button>
              <span className="text-center text-sm font-medium">{date.formatRange(new Date(period.since), new Date(period.before - 1))}</span>
              <button type="button" className={STEP} disabled={end >= today} aria-label={t('rideApp.history.next').replace('28', String(count))}
                onClick={() => setEnd(period.next > today ? today : period.next)}><ChevronRight size={18} /></button>
            </div>
            <button type="button" className={STEP} disabled={!current} aria-label={t('rideApp.history.refresh')}
              onClick={() => retry(n => n + 1)}><RefreshCw size={16} /></button>
          </div>
          {end !== today && <button type="button" className="min-h-11 w-full text-sm font-medium text-accent lg:order-first lg:w-auto"
            onClick={() => setEnd(today)}>{t('rideApp.history.latest').replace('28', String(count))}</button>}
        </div>
        {!current ? <p role="status" className={HINT}>{t('rideApp.loading')}</p>
          : current.page ? <PeriodView key={owner + end + count} view={view} page={current.page}
            filter={filter} setFilter={setFilter} metric={metric} setMetric={setMetric} />
          : <p role="alert">{t('rideApp.history.error')}</p>}
        {view === 'progress' && <div className="mt-4"><TrophyShelf key={owner + ':' + revision} owner={owner} /></div>}
      </>}
  </section>
}
