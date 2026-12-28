import { FIELD } from '../components/ui/styles'
import { AROUND_ROUTE_ID, AROUND_MINUTES, timeGoal } from '../lib/free-ride/around-session'
import { WorkoutDestination } from '../components/indoor/workout-destination'
import { WorkoutDestinationPicker } from './WorkoutDestinationPicker'
import { DEVICE } from '../lib/access'
import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { OPEN_WORLDS } from '../../packages/terrae-worlds'
import { CoachPlan } from '../components/indoor/CoachPlan'
import { WorkoutProfile } from '../components/indoor/WorkoutProfile'
import { registerIndoorStrings } from '../components/indoor/strings'
import { useAuth } from '../hooks/use-auth'
import { recommend } from '../lib/indoor/adaptive-coach'
import { dailyPick, summarizeRide, trainingHistory, type DailyHistory } from '../lib/indoor/daily-coach'
import { queueWorkout, type WorkoutPick } from '../lib/indoor/erg-selection'
import { intervalsContext } from '../lib/indoor/intervals'
import { readPlan } from '../lib/indoor/plan-sync'
import { planWeek, type TrainingWeek } from '../lib/indoor/weekly-plan'
import type { RideRecord } from '../lib/indoor/recorder'
import { recentCoachRides } from '../lib/indoor/ride-store'
import { INTENSITIES, matchingSessions, rideWorkout, SESSIONS, type Intensity, type RideSession } from '../lib/indoor/ride-workouts'
import { localDate, type CoachContext } from '../lib/indoor/workout'
import { useRideFtp } from '../hooks/use-ride-ftp'
import { BUTTON_SECONDARY, HINT } from './ride-ui'
import { WORLD_RIDES, WORLD_TOURS } from './scenic-tours'
import { navigate } from './use-hash-route'
import { lastWorld, rememberWorld } from './world-selection'

const SELECT = FIELD + ' mt-1'

interface History {
  owner: string
  date: string
  rides: RideRecord[]
  context: CoachContext | null
  unavailable: boolean
  week: TrainingWeek | null
  daily: DailyHistory
}

export function WorkoutLibrary() {
  registerIndoorStrings()
  const { t } = useTranslation()
  const { login, isAuthenticated, isLoading, getToken, user } = useAuth()
  const owner = isAuthenticated ? user?.sub : DEVICE
  const ftp = useRideFtp(owner)
  const [history, setHistory] = useState<History | null>(null)
  const [tour, setTour] = useState(true)
  const [world, setWorld] = useState(lastWorld)
  const [minutes, setMinutes] = useState(0)
  const [intensity, setIntensity] = useState<Intensity | 'all'>('all')
  const [selected, setSelected] = useState<RideSession | null>(null)
  const date = localDate()
  const current = history?.owner === owner && history?.date === date ? history : null

  useEffect(() => {
    if (!owner) return
    let live = true
    // A library choice is independent of the scheduled workout. Only read coaching signals.
    void Promise.all([recentCoachRides(owner), intervalsContext(getToken, date)]).then(async ([rides, direct]) => {
      if (!live) return
      const saved = await readPlan(owner, getToken, ftp, direct)
      const week = saved?.plan && saved.history ? planWeek(saved.plan, saved.history) : null
      const context = direct.readiness ? { readiness: direct.readiness, rides: [] } : null
      const unavailable = saved === null || !week && !context && ['offline', 'reconnect'].includes(direct.state)
      const asOf = Date.now()
      const daily = saved?.history ?? { asOf, rides: trainingHistory(rides.map(r => summarizeRide(r, ftp)), null, asOf, direct.rides) }
      if (live) setHistory({ owner, date, rides, context, week, unavailable, daily })
    })
    return () => { live = false }
  }, [owner, getToken, date, ftp])

  const coach = useMemo(() => {
    if (!current || current.unavailable) return null
    const base = rideWorkout('form', '', ftp, date)
    if (!base) return null
    const { rides, context } = current
    const { reason, score } = recommend(base, context, rides)
    if (reason === 'rest') return { reason, id: null }
    if (rides.some(r => r.coach?.workout?.completed && localDate(new Date(r.startedAt)) === date)) return null
    if (current.week) {
      const id = current.week.current.session
      return id ? { reason: 'schedule', id } as const : null
    }
    if (reason === 'plan' && score === null) return null
    const pick = dailyPick(current.daily.rides, minutes === 20 || minutes === 30 || minutes === 60 ? minutes : 45, current.daily.asOf, reason !== 'plan')
    if (pick.reason === 'completed') return null
    return { reason, id: pick.id, daily: reason === 'plan' ? pick.reason : null } as const
  }, [current, ftp, date, minutes])

  const timed = minutes === 90 && (intensity === 'endurance' || intensity === 'all')
    ? timeGoal(minutes, t('rideApp.timedRide'), ftp, date) : null
  const name = selected ? t('indoor.sessions.' + selected) : ''
  const plan = useMemo(() => selected && rideWorkout(selected, name, ftp, date), [selected, name, ftp, date])
  const advice = useMemo(() => recommend(plan, current?.context ?? null, current?.rides ?? []), [plan, current])
  const ride = WORLD_RIDES.find(r => r.world?.id === world.world)
  const selectWorld = (id: string) => {
    const next = WORLD_TOURS.find(item => item.id === id)
    if (!next) return
    setWorld(next)
    rememberWorld(next.id)
  }
  const pick = (choice: WorkoutPick) => {
    if (tour) {
      queueWorkout(AROUND_ROUTE_ID, choice)
      navigate({ name: 'around' })
      return
    }
    if (!ride) return
    rememberWorld(world.id)
    queueWorkout(ride.id, choice)
    navigate({ name: 'route', id: ride.id })
  }
  const matches = matchingSessions(minutes, intensity)
  if (coach?.id && matches.includes(coach.id)) matches.unshift(...matches.splice(matches.indexOf(coach.id), 1))

  return (
    <section aria-labelledby="workouts-title">
      <h2 className="sr-only" id="workouts-title">{t('rideApp.navWorkouts')}</h2>
      <p className={HINT}>{t('rideApp.library.hint')}</p>
      {current?.unavailable && <p className="mt-3 text-sm" role="status">{t('rideApp.library.unavailable')}</p>}
      {coach && (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-accent-soft p-3 text-sm" data-testid="library-advice">
          <Sparkles size={18} className="shrink-0 text-accent" aria-hidden="true" />
          <p>{coach.reason === 'schedule' ? t('rideApp.plan.scheduled', { session: t('indoor.sessions.' + coach.id) })
            : coach.reason === 'rest' ? t('rideApp.library.rest') : coach.reason === 'plan'
            ? t('rideApp.today.reason.' + coach.daily) : t('indoor.coachReason.' + coach.reason)}
            {coach.id && <span className="mt-1 block">{t('rideApp.purpose.' + coach.id)}</span>}
          </p>
        </div>
      )}
      <div className="my-4 grid grid-cols-2 gap-3 text-xs font-medium text-text-muted sm:grid-cols-3">
        <label className="min-w-0">{t('rideApp.library.time')}
          <select className={SELECT} value={minutes} onChange={event => {
            setMinutes(Number(event.target.value))
            setSelected(null)
          }}>
            <option value="0">{t('rideApp.library.all')}</option>
            {AROUND_MINUTES.map(m => <option key={m} value={m}>{m} min</option>)}
          </select>
        </label>
        <label className="min-w-0">{t('rideApp.library.effort')}
          <select className={SELECT} value={intensity} onChange={event => {
            setIntensity(event.target.value as Intensity | 'all')
            setSelected(null)
          }}>
            <option value="all">{t('rideApp.library.any')}</option>
            {INTENSITIES.map(level => <option key={level} value={level}>{t('rideApp.library.' + level)}</option>)}
          </select>
        </label>
        <label className="col-span-2 min-w-0 sm:col-span-1">{t('rideApp.library.world')}
          <select className={SELECT} value={tour ? 'tour' : world.id} onChange={event => {
            if (event.target.value === 'tour') return setTour(true)
            selectWorld(event.target.value)
            setTour(false)
          }}>
            <option value="tour">{t('rideApp.tour')}</option>
            {WORLD_TOURS.map(tour => <option key={tour.id} value={tour.id}>{OPEN_WORLDS[tour.world].title}</option>)}
          </select>
        </label>
      </div>
      <ul className="grid items-start gap-3 md:grid-cols-2" data-testid="workout-library">
        {timed && <li className="rounded-2xl border border-border bg-bg-card p-4">
          <h3 className="font-semibold">{timed.workout.name} · 90 min</h3>
          <p className={HINT}>{t('rideApp.library.endurance')} · {timed.workout.steps[0].wattsStart} W</p>
          <button type="button" className={BUTTON_SECONDARY + ' mt-3 w-full'} disabled={isLoading || !owner || !ride}
            onClick={() => pick(timed)}>{t('rideApp.hub.rideNow')}</button>
        </li>}
        {!timed && matches.length === 0 && <li className={HINT} role="status">{t('rideApp.libraryEmpty')}</li>}
        {matches.map(id => {
          const session = SESSIONS[id]
          const open = selected === id
          return (
            <li key={id} className={`min-w-0 rounded-2xl border bg-bg-card ${open ? 'border-accent' : 'border-border'}`}>
              <button type="button" className="flex min-h-20 w-full items-center gap-3 rounded-2xl p-3 text-left hover:bg-bg-sunken focus-visible:outline-accent"
                aria-expanded={open} onClick={() => setSelected(open ? null : id)}>
                <span className="min-w-0 flex-1">
                  {coach?.id === id && <span className="block text-xs font-bold text-accent">{t('rideApp.library.suggested')}</span>}
                  <span className="block font-semibold">{t('indoor.sessions.' + id)}</span>
                  <span className="mt-1 block text-xs text-text-muted">{session.minutes} min · {t('rideApp.library.peak', { pct: session.peak })}</span>
                </span>
                <span className="w-1/4" aria-hidden="true"><WorkoutProfile thumbnail ftp={ftp} steps={session.steps} className="h-10" /></span>
                <ChevronDown size={16} aria-hidden="true" className={open ? 'rotate-180 text-accent' : 'text-text-muted'} />
              </button>
              {open && <div className="flex flex-col gap-2 p-3 pt-0">
                {isLoading || (owner && !current) ? <p role="status">{t('rideApp.loading')}</p>
                  : !owner ? <button type="button" className={BUTTON_SECONDARY} onClick={login}>{t('rideApp.library.login')}</button>
                  : !plan ? <a href="#/profile" className={BUTTON_SECONDARY}>{t('indoor.coachSetFtp')}</a>
                  : ride && <>
                    <WorkoutDestinationPicker tour={tour} change={setTour} world={world} selectWorld={selectWorld} />
                    <WorkoutDestination.Provider value={tour}>
                      <CoachPlan startGroup purpose={t('rideApp.purpose.' + selected)} key={plan.id + ':' + owner + ':' + ftp} plan={plan} advice={advice} onPick={pick} readiness={current?.context?.readiness} />
                    </WorkoutDestination.Provider>
                  </>}
              </div>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
