import { WorldsPanel } from './WorldChampionships'
import { RideLaunch } from './RideLaunch'
import { WorkoutPreviewContext, type WorkoutPreview } from '../components/indoor/use-workout-preview'
import { WorldStartMap } from './WorldStartMap'
import { accountsEnabled, DEVICE } from '../lib/access'
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Bike, Dumbbell, Earth, Activity, ChevronDown, ChevronRight, Shuffle, Shirt } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { challenge, passport, passportStorage } from '../lib/free-ride/passport'
import { AdventureBook } from './AdventureBook'
import { compiledWorld, OPEN_WORLDS } from '../../packages/terrae-worlds'
import { chapter, credit, readJourney, saveJourney, type Journey } from '../lib/indoor/journeys'
import { JourneyCard } from './JourneyCard'
import { WorkoutDestinationPicker } from './WorkoutDestinationPicker'
import { WorkoutDestination } from '../components/indoor/workout-destination'
import { useAroundJournal } from '../lib/free-ride/around-sync'
import { destination, titleOf } from '../lib/free-ride/around-world'
import { AROUND_ROUTE_ID } from '../lib/free-ride/around-session'
import { TodayCard } from '../components/indoor/TodayCard'
import { useAuth } from '../hooks/use-auth'
import { fetchHistory } from '../lib/indoor/training-history'
import { trainingWeek, type DailyHistory } from '../lib/indoor/daily-coach'
import { intervalsContext } from '../lib/indoor/intervals'
import { queueWorkout } from '../lib/indoor/erg-selection'
import { registerIndoorStrings } from '../components/indoor/strings'
import { readHistory } from '../lib/indoor/plan-sync'
import { localDate } from '../lib/indoor/workout'
import { useRideFtp } from '../hooks/use-ride-ftp'
import { LoadSummary } from './LoadSummary'
import { ReadinessCard } from './ReadinessCard'
import { CARD, HINT, PAGE_TITLE } from './ride-ui'
import { WORLD_RIDES, WORLD_TOURS } from './scenic-tours'
import { hrefFor, navigate } from './use-hash-route'
import { lastWorld, rememberWorld } from './world-selection'

const RaceLauncher = lazy(() => import('../companion/RaceLauncher'))

interface History extends DailyHistory {
  owner: string
  date: string
  localOnly: boolean
  revision: number
  journey: Journey | null
}

function Week({ history }: { history: History }) {
  const { t, i18n } = useTranslation()
  registerIndoorStrings()
  const week = trainingWeek(history.rides, history.asOf)
  const max = Math.max(...week.days.map(day => day.movingS), 1)
  const label = new Intl.DateTimeFormat(i18n.language, { weekday: 'short' })
  return (
    <section className={`${CARD} p-4`} data-testid="today-week">
      <div className="-mt-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold">{t('rideApp.today.week')}</h2>
        <a className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-accent"
          href={hrefFor({ name: 'home', page: 'progress' })} data-testid="history-link">
          {t('rideApp.history.title')}<ChevronRight size={15} aria-hidden="true" />
        </a>
      </div>
      <p className="flex flex-wrap items-baseline gap-x-4 text-sm text-text-muted tabular-nums">
        <strong className="font-display text-2xl text-text-main">{Math.round(week.movingS / 60)} min</strong>
        <span>{t('rideApp.km', { km: (week.distanceM / 1000).toLocaleString(i18n.language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) })}</span>
        <span>{t('rideApp.today.rides', { n: week.count })}</span>
      </p>
      <ol className="mt-3 grid grid-cols-7 gap-1">
        {week.days.map(({ date, day, movingS }) => (
          <li key={date} aria-current={date === history.date ? 'date' : undefined}
            className="min-w-0 text-center text-xs text-text-muted aria-[current=date]:text-accent">
            <div className="mx-auto mb-2 flex h-9 w-3 items-end overflow-hidden rounded-md bg-bg-sunken">
              {movingS > 0 && <div className="w-full rounded-md bg-accent" style={{ height: Math.max(8, 100 * movingS / max) + '%' }} />}
            </div>
            {label.format(day)}<span className="sr-only"> {Math.round(movingS / 60)} min</span>
          </li>
        ))}
      </ol>
      <p className={history.localOnly ? 'mt-3 text-xs text-text-muted' : 'sr-only'}>{t(history.localOnly ? 'rideApp.today.local' : 'rideApp.today.indoor')}
        {history.direct?.activitiesAvailable && ' ' + t('rideApp.icu.outdoor')}
      </p>
    </section>
  )
}

export function Today({ calendar = false, section }: { calendar?: boolean; section?: 'goals' | 'readiness' }) {
  const { t, i18n } = useTranslation()
  const { isLoading, getToken, isAuthenticated, user } = useAuth()
  const owner = isAuthenticated ? user?.sub : DEVICE
  const ftp = useRideFtp(owner)
  const [revision, setRevision] = useState(0)
  const [history, setHistory] = useState<History | null>(null)
  const [world, setWorld] = useState(lastWorld)
  const chosen = useRef(false)
  const [date, setDate] = useState(() => localDate())
  const current = history?.owner === owner && history?.date === date ? history : null
  const { journal } = useAroundJournal(getToken, isAuthenticated, isLoading)
  const [onTour, setOnTour] = useState(true)
  const [repeat, setRepeat] = useState(false)
  const [workout, setWorkout] = useState<WorkoutPreview | null>(null)
  const options = useRef<HTMLElement>(null)
  const changeRide = () => {
    const panel = options.current
    if (!(panel instanceof HTMLDetailsElement)) return
    panel.open = true
    panel.querySelector('summary')?.focus({ preventScroll: true })
    panel.scrollIntoView({ block: 'start' })
  }

  useEffect(() => {
    const refresh = () => setDate(localDate())
    const timer = window.setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  useEffect(() => {
    if (!owner) return
    let live = true
    const direct = intervalsContext(getToken, date, !section)
    const source = calendar
      ? Promise.all([direct, fetchHistory(owner, getToken, date, 90)]).then(([data, page]) =>
        ({ asOf: Date.now(), direct: data, rides: page.rides, localOnly: page.localOnly }))
      : readHistory(owner, getToken, ftp, direct)
    void source.then(data => {
      if (!live) return
      const previous = readJourney(owner)
      const journey = previous && credit(previous, data.rides, date)
      if (journey !== previous) saveJourney(owner, journey)
      if (!calendar && !section && journey && !chosen.current) {
        const step = chapter(journey, date)
        const region = WORLD_TOURS.find(tour => tour.world === step.region)
        if (!step.complete && region) {
          setWorld(region)
          rememberWorld(region.id)
        }
      }
      if (!calendar && !section && !chosen.current && !journey) {
        const last = data.rides[0]
        const previousWorld = WORLD_TOURS.find(item => item.world === last?.worldId)
        if (previousWorld && !last.race) {
          setWorld(previousWorld)
          setOnTour(false)
          setRepeat(true)
        }
      }
      setHistory({ owner, date, revision, ...data, journey })
    })
    return () => { live = false }
  }, [owner, date, ftp, getToken, revision, calendar, section])

  const goal = current?.journey && chapter(current.journey, date)
  const tourWorld = WORLD_TOURS.find(item => item.world === journal.id)
    ?? WORLD_TOURS.find(item => item.world === destination(journal.id, journal.dir))
  const route = WORLD_RIDES.find(r => r.world?.id === world.world)
  const selectWorld = (id: string) => {
    const next = WORLD_TOURS.find(tour => tour.id === id)
    if (next) { chosen.current = true; setRepeat(false); setWorld(next); rememberWorld(next.id) }
  }
  const adventure = useMemo(() => {
    if (calendar || section || onTour) return null
    const map = compiledWorld(world.world)
    const progress = passport(map, passportStorage())
    return { map, progress, jersey: challenge(progress) }
  }, [calendar, section, world, onTour])
  if (section) {
    if (!current) return <p role="status">{t('rideApp.loading')}</p>
    return <section className="space-y-4" aria-label={t('rideApp.' + section)}>
      {section === 'goals' ? (owner && <JourneyCard expanded key={owner} date={date} journey={current.journey} choose={selectWorld}
            update={journey => {
              const credited = journey && credit(journey, current.rides, date)
              if (!saveJourney(owner, credited)) return false
              setHistory({ ...current, journey: credited })
              return true
            }} />) : <>
        {current.direct?.load && <LoadSummary load={current.direct.load} />}
        {accountsEnabled && current.direct && current.direct.state !== 'disabled' ?
          <ReadinessCard data={current.direct} refreshing={current.revision !== revision}
            refresh={() => { setDate(localDate()); setRevision(n => n + 1) }} /> :
          <p className={HINT}>{t('indoor.coachWhy.noLoad')}</p>}
        <a className="block py-3 text-accent" href="#/progress/recovery">{t('rideApp.hub.recovery')} ›</a>
      </>}
    </section>
  }
  const Options = calendar ? 'div' : 'details'
  const preview = <>
    {onTour && <div className="relative isolate flex min-h-40 flex-wrap items-end justify-between gap-2 overflow-hidden bg-bg-sunken px-4 py-4 text-white sm:min-h-52 sm:p-5">
      <img className="absolute inset-0 -z-20 size-full object-cover" alt="" src={'/ride/thumbs/' + (tourWorld ?? world).id + '.webp'} />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 to-transparent" />
      <div className="font-semibold">
        <span className="mb-1 flex items-center gap-1.5 text-sm"><Earth size={16} aria-hidden="true" />{t('rideApp.tour')}</span>
        <span className="font-display text-xl leading-tight tracking-tight sm:text-3xl">{titleOf(journal.id)} → {titleOf(destination(journal.id, journal.dir))}</span>
      </div>
      <a href={hrefFor({ name: 'around' })} className="flex min-h-11 shrink-0 items-center gap-2 rounded-control border border-white/40 bg-black/60 px-3 text-sm font-semibold hover:bg-black/80">
        <Bike size={17} aria-hidden="true" />{t('rideApp.around.free')}
      </a>
    </div>}
    {!onTour && <div className="relative isolate flex min-h-40 flex-col sm:min-h-52 justify-end gap-2 p-4 text-white">
      <img className="absolute inset-0 -z-20 size-full object-cover" alt="" src={'/ride/thumbs/' + world.id + '.webp'} />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 via-black/45 to-transparent" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <select aria-label={t('rideApp.library.world')} value={world.id}
          className="min-h-11 max-w-full rounded-xl bg-black/70 px-3 text-base font-semibold focus-visible:outline-accent"
          onChange={event => selectWorld(event.target.value)}>
          {WORLD_TOURS.map(tour => <option key={tour.id} value={tour.id}>{OPEN_WORLDS[tour.world].title}</option>)}
        </select>
        {adventure && route && <WorldStartMap world={adventure.map} routeId={route.id} progress={adventure.progress} />}
        <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-black/70 px-3 text-sm font-semibold"
          onClick={() => {
            const choices = WORLD_TOURS.filter(tour => tour !== world)
            selectWorld(choices[Math.floor(Math.random() * choices.length)].id)
          }}>
          <Shuffle size={16} aria-hidden="true" />{t('rideApp.hub.shuffle')}
        </button>
      </div>
    </div>}
  </>
  return (
    <section aria-label={t(calendar ? 'rideApp.navCoach' : 'rideApp.navToday')}>
      {!calendar && isAuthenticated && <Suspense fallback={null}>
        <RaceLauncher key={owner} today={current ? workout : null} date={date}
          destination={onTour ? t('rideApp.tour') : OPEN_WORLDS[world.world].title} />
      </Suspense>}
      {!calendar && <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className={PAGE_TITLE}>{t('rideApp.navToday')}</h1>
        <span className="text-sm capitalize text-text-muted">{new Date(date + 'T12:00:00').toLocaleDateString(i18n.language, { weekday: 'long', month: 'short', day: 'numeric' })}</span>
      </div>}
      {!calendar && <WorldsPanel key={`worlds-${owner}`} availableOnly />}
      {!calendar && route && <RideLaunch key={owner} owner={owner}
        image={(onTour ? tourWorld ?? world : world).id}
        title={onTour ? titleOf(journal.id) + ' → ' + titleOf(destination(journal.id, journal.dir)) : OPEN_WORLDS[world.world].title}
        href={onTour ? hrefFor({ name: 'around' }) : hrefFor({ name: 'route', id: route.id })}
        progress={onTour && journal.metres > 0 ? t('rideApp.km', { km: (journal.metres / 1000).toFixed(1) }) : undefined}
        tour={onTour} repeat={repeat} lastRide={current?.rides[0]?.startedAt} workout={current ? workout : null} change={changeRide} />}
      <div className={calendar ? 'grid items-start gap-4 md:grid-cols-[1.4fr_1fr] lg:grid-cols-[1.95fr_1fr]' : 'mt-5 grid items-start gap-4 md:grid-cols-2'}>
        <Options ref={(node: HTMLElement | null) => { options.current = node }} className={CARD + ' group/options min-w-0 scroll-mt-24 overflow-hidden'}>
          {!calendar && <summary className="flex min-h-44 cursor-pointer list-none flex-col justify-center gap-3 p-5 hover:bg-bg-sunken">
            <span className="flex items-center gap-2 text-sm font-medium text-text-muted">
              <Dumbbell size={18} aria-hidden="true" />
              {t(workout && !workout.start ? 'rideApp.recommended' : 'indoor.wkToday')}
              <ChevronDown className="ml-auto group-open/options:rotate-180" size={18} />
            </span>
            <strong className="font-display text-2xl leading-tight">{workout?.name ?? t('rideApp.hub.workoutDetails')}</strong>
            <span className="text-sm text-text-muted">{workout ? workout.minutes + ' min · ' : ''}{t('rideApp.hub.changeRide')}</span>
          </summary>}
          {!calendar && preview}
          <WorkoutPreviewContext.Provider value={calendar ? null : setWorkout}>
            <div className="workout-content">
              <div className="workout-loading loading-ring text-accent" role="status" aria-label={t('rideApp.loading')} />
              {isLoading || (owner && !current) ? <p role="status" data-workout-pending>{t('rideApp.loading')}</p> : route && (
                <>
                  <div className="border-b border-border bg-bg-sidebar px-4 py-3">
                    <WorkoutDestinationPicker tour={onTour} change={value => { chosen.current = true; setRepeat(false); setOnTour(value) }} world={world} selectWorld={selectWorld} />
                  </div>
                  <WorkoutDestination.Provider value={onTour}>
                    <TodayCard scenicHref={calendar ? undefined : onTour ? hrefFor({ name: 'around' }) : hrefFor({ name: 'route', id: route.id })} calendar={calendar} key={date + String(calendar)} owner={owner} loggedIn={isAuthenticated} getToken={getToken}
                    history={current} focus={goal && !goal.complete && current?.journey ? { dream: current.journey.dream, intensity: goal.intensity } : undefined} onPick={pick => {
                      if (onTour) {
                        queueWorkout(AROUND_ROUTE_ID, pick)
                        navigate({ name: 'around' })
                        return
                      }
                      queueWorkout(route.id, pick)
                      navigate({ name: 'route', id: route.id })
                    }} />
                  </WorkoutDestination.Provider>
                </>
              )}
            </div>
          </WorkoutPreviewContext.Provider>
        </Options>
        <div className="grid min-w-0 gap-4">
          {owner && (current ? <Week history={current} /> : <div className={CARD + ' min-h-40'} aria-busy="true" />)}
          {calendar && <div className={CARD + ' overflow-hidden'}>{preview}</div>}
          {adventure && <details className={CARD + ' group/world min-w-0 px-4 open:pb-4'}>
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-3 text-sm [&::-webkit-details-marker]:hidden">
              <Shirt size={18} className="shrink-0 text-accent" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <strong>{t('rideApp.navExplore')} · {adventure.map.def.title}</strong>
                <span className="mt-1 block text-xs text-text-muted" role="status">
                  {adventure.jersey.earned ? t('rideApp.hub.earned') : t('rideApp.hub.jersey', {
                    km: Math.min(adventure.jersey.km, Math.floor(adventure.progress.covered / 1000)), goal: adventure.jersey.km,
                    stamps: Math.min(adventure.progress.visited.size, adventure.jersey.stamps), total: adventure.jersey.stamps,
                  })}
                </span>
              </span>
              <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-text-muted group-open/world:rotate-180" />
            </summary>
            <AdventureBook optional key={world.id + date} world={adventure.map} progress={adventure.progress} />
          </details>}
          {accountsEnabled && current?.direct && current.direct.state !== 'disabled' && <details className={CARD + ' group/metrics min-w-0 px-4'} data-testid="recovery-panel">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
              <Activity size={18} aria-hidden="true" className="shrink-0 text-accent" />
              <span className="flex-1">{t('rideApp.hub.metrics')}</span>
              <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-text-muted group-open/metrics:rotate-180" />
            </summary>
            {current.direct.load && <LoadSummary load={current.direct.load} />}
            <ReadinessCard data={current.direct} refreshing={current.revision !== revision}
              refresh={() => { setDate(localDate()); setRevision(n => n + 1) }} />
          </details>}
        </div>
      </div>
      {!calendar && <div className="mt-3 flex flex-wrap justify-center gap-x-6 text-sm font-semibold text-accent">
        <a className="inline-flex min-h-11 items-center gap-1" href="#/coach">{t('rideApp.hub.calendar')} <ChevronRight size={16} /></a>
        <a className="inline-flex min-h-11 items-center gap-1" href="#/workouts">{t('rideApp.chooseWorkout')} <ChevronRight size={16} /></a>
        <a className="inline-flex min-h-11 items-center gap-1" href="#/ride">{t('rideApp.navExplore')} <ChevronRight size={16} /></a>
      </div>}
    </section>
  )
}
