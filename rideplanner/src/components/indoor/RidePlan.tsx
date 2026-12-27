import { useWorkoutPreview } from './use-workout-preview'
import { DurationPicker } from './DurationPicker'
import { timeGoal } from '../../lib/free-ride/around-session'
import { fitWorkout } from '../../lib/indoor/workout-duration'
import { WorkoutDestination } from './workout-destination'
import { useContext, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { recommend } from '../../lib/indoor/adaptive-coach'
import { chooseSession, dailyPick, type DailyHistory } from '../../lib/indoor/daily-coach'
import type { Readiness } from '../../lib/indoor/intervals'
import type { WorkoutPick } from '../../lib/indoor/erg-selection'
import type { RideRecord } from '../../lib/indoor/recorder'
import { recentCoachRides } from '../../lib/indoor/ride-store'
import { type TrainingPlan, type Duration } from '../../lib/indoor/weekly-plan'
import { RIDE_SESSIONS, rideWorkout, SESSIONS, type Intensity, type RideSession } from '../../lib/indoor/ride-workouts'
import { localDate } from '../../lib/indoor/workout'
import { useRideFtp } from '../../hooks/use-ride-ftp'
import { WorkoutProfile } from './WorkoutProfile'
import { CoachPlan } from './CoachPlan'

/** Only mounted for an unlinked Ride account. TodayCard remounts on rider changes. */
export function RidePlan({ goal, focus, scenicHref, owner, history, readiness, load, scheduled, showAnother = false, onPick }: {
  load?: import('../../lib/indoor/intervals').TrainingLoad | null
  owner: string
  scenicHref?: string
  focus?: import('../../lib/indoor/journeys').JourneyFocus
  readiness?: Readiness | null
  goal?: TrainingPlan['goal']
  scheduled?: RideSession
  showAnother?: boolean
  history?: DailyHistory | null
  onPick(pick: WorkoutPick): void
}) {
  const { t } = useTranslation()
  const ftp = useRideFtp(owner)
  const destination = useContext(WorkoutDestination)
  const [guestMinutes, setGuestMinutes] = useState<number>()
  const [choice, setChoice] = useState<RideSession | null>(null)
  const [minutes, setMinutes] = useState<Duration>(scheduled ? SESSIONS[scheduled].minutes as Duration : 45)
  const [tired, setTired] = useState(false)
  const [showMore, setShowMore] = useState(showAnother)
  const [rides, setRides] = useState<RideRecord[] | null>(null)
  useEffect(() => {
    let live = true
    void recentCoachRides(owner).then(rows => { if (live) setRides(rows) })
    return () => { live = false }
  }, [owner])

  const last = history?.rides[0]
  const returning = history && last && !scheduled && !showAnother &&
    Date.parse(localDate(new Date(history.asOf))) - Date.parse(localDate(new Date(last.startedAt))) >= 7 * 86400000
  const pick = history ? dailyPick(history.rides, minutes, history.asOf, tired || readiness?.verdict === 'easy') : null
  const journeyGoal = focus?.dream === 'climb' ? 'climbing' : focus?.dream === 'weightLoss' ? 'weightLoss' : undefined
  const choose = (intensity: Intensity) =>
    chooseSession(minutes, intensity, history?.rides ?? [], history?.asOf ?? 0, goal ?? journeyGoal)
  const planned = scheduled && !tired
    ? SESSIONS[scheduled].minutes === minutes ? scheduled : choose(SESSIONS[scheduled].intensity)
    : null
  const showReason = pick && !choice && pick.reason !== 'completed' && pick.reason !== 'tired'
    && (!planned || ['race', 'hard', 'outdoor', 'recent'].includes(pick.reason))
  const recent = history?.rides.find(r => (r.outdoorLoad ?? 0) > 0)
  const guided = focus && (pick?.reason === 'base' || pick?.reason === 'variety' || pick?.reason === 'rotate' || pick?.reason === 'progress')
    ? choose(focus.intensity) : null
  const session = choice ?? planned ?? guided ?? pick?.id ?? 'form'
  const aim = planned && goal ? t('rideApp.plan.' + goal) : guided && focus ? t('rideApp.journey.' + focus.dream) : null
  const reason = !choice && pick && pick.reason !== 'completed'
    ? (showReason && !guided) || pick.reason === 'tired' ? t('rideApp.today.reason.' + pick.reason)
      : aim ? t('rideApp.plan.aim', { goal: aim }) : undefined
    : undefined
  const sessions: RideSession[] = [...RIDE_SESSIONS]
  if (pick && !sessions.includes(pick.id)) sessions.unshift(pick.id)
  if (planned && !sessions.includes(planned)) sessions.unshift(planned)
  if (guided && !sessions.includes(guided)) sessions.unshift(guided)
  if (choice && !sessions.includes(choice)) sessions.unshift(choice)
  const name = t('indoor.sessions.' + session)
  const date = localDate()
  const plan = rideWorkout(session, name, ftp, date)
  const advice = recommend(plan, { readiness: readiness ?? null, rides: [] }, rides ?? [])

  const guestPreview = !plan && scenicHref && pick && pick.reason !== 'completed' && readiness?.verdict !== 'rest'
  useWorkoutPreview(guestPreview ? name : undefined, guestMinutes ?? SESSIONS[session].minutes)

  if (!plan) {
    const duration = guestMinutes ?? SESSIONS[session].minutes
    const preview = fitWorkout(SESSIONS[session], duration)
    const timed = timeGoal(duration, t('rideApp.timedRide'))
    return <>
      {scenicHref && pick && pick.reason !== 'completed' && readiness?.verdict !== 'rest' && <>
        <p className="text-sm font-semibold text-accent">{t('rideApp.recommended')}</p>
        <h2 className="font-display text-2xl font-semibold">{name} · {duration} min</h2>
        <WorkoutProfile steps={preview.steps} className="h-14" />
        <p className="text-sm">{reason ?? t('rideApp.library.peak', { pct: SESSIONS[session].peak })}</p>
        <details className="text-sm" data-testid="coach-why">
          <summary className="cursor-pointer py-3 font-semibold text-accent">{t('indoor.coachWhy.open')}</summary>
          <div className="space-y-2 rounded-xl bg-bg-sunken p-3" data-testid="coach-why-panel">
            {reason && <p>{reason}</p>}
            <p>{t('rideApp.purpose.' + session)}</p>
            <p>{t('rideApp.library.peak', { pct: SESSIONS[session].peak })}</p>
          </div>
        </details>
      </>}
      {scenicHref && readiness?.verdict !== 'rest' && <>
        <DurationPicker minutes={duration} onChange={setGuestMinutes} />
        <button type="button" className="min-h-14 rounded-xl bg-accent px-2 font-bold text-accent-foreground" data-testid="today-start"
          onClick={() => onPick({ ...timed, quickStart: true })}>
          {t('rideApp.timedRide')} · {duration} min
        </button>
        <p className="text-sm text-text-muted">{t('rideApp.timePacer', { watts: timed.workout.steps[0].wattsStart })}</p>
        {!destination && <a className="grid min-h-11 place-items-center rounded-xl border border-border-strong font-semibold"
          href={scenicHref}>{t('rideApp.around.free')}</a>}
      </>}
      {scenicHref && readiness?.verdict === 'rest' && <p>{t('indoor.coachReason.rest')}</p>}
      <a className="inline-flex min-h-11 items-center text-sm font-semibold text-accent underline underline-offset-4"
        href="#/profile" data-testid="coach-set-ftp">{t('indoor.coachSetFtp')}</a>
    </>
  }
  if (!rides || history === null) return <p role="status" data-workout-pending>{t('indoor.wkLoading')}</p>
  if (pick?.reason === 'completed' && !showMore) return (
    <div className="rounded-xl bg-accent-soft p-3 text-sm" data-testid="today-completed">
      <p>{t('rideApp.today.reason.completed')}</p>
      <button type="button" className="min-h-11 font-semibold text-accent" onClick={() => setShowMore(true)}>
        {t('rideApp.today.another')}
      </button>
    </div>
  )
  return (
    <div className="flex flex-col gap-2" data-testid="ride-plan">
      {pick && <>
        {returning && !choice && !tired && advice.reason !== 'rest' &&
          <div className="rounded-xl bg-accent-soft px-3 pt-3 text-sm">
            <p>{t('rideApp.hub.welcome')}</p>
            <button type="button" className="min-h-11 font-semibold text-accent"
              onClick={() => { setMinutes(30); setChoice('recovery') }}>{t('rideApp.hub.ease')}</button>
          </div>}
        {showReason && !guided && (!scenicHref || pick.reason === 'outdoor') && pick.reason !== 'base' && advice.reason !== 'rest' && <p className="text-sm leading-relaxed text-text-muted" role="status" data-testid="daily-reason">
          {pick.reason === 'outdoor' && recent && <strong className="mb-1 block text-text-main">
            {recent.remote?.title || t('rideApp.history.outdoor')} · {(recent.distanceM / 1000).toFixed(1)} km
            {recent.remote?.gain != null && ' · ↗ ' + Math.round(recent.remote.gain) + ' m'}
          </strong>}
          {t('rideApp.today.reason.' + pick.reason)}
        </p>}
      </>}
      <CoachPlan scheduled={!!planned && !choice && !showReason} simple={!!scenicHref} startGroup={history !== undefined} key={plan.id + ':' + ftp} plan={plan} advice={advice} onPick={onPick}
        readiness={readiness} load={load} daily={reason} purpose={t('rideApp.purpose.' + session)} />
      {pick && advice.reason !== 'rest' && (!scenicHref || destination === null) && (
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-bg-sunken p-1" role="group" aria-label={t('rideApp.library.time')}>
          {([30, 45, 60] as const).map(m => (
            <button type="button" key={m} aria-pressed={choice ? plan.totalSeconds === m * 60 : minutes === m}
              className="min-h-11 rounded-lg text-sm font-medium aria-pressed:bg-bg-card aria-pressed:text-accent"
              onClick={() => { setChoice(null); setMinutes(m) }}>{m} min</button>
          ))}
        </div>
      )}
      <details open={!scenicHref} className={scenicHref ? 'order-last text-sm' : ''}>
        <summary className={scenicHref ? 'cursor-pointer py-3 font-medium text-text-muted' : 'hidden'}>{t('rideApp.hub.changeRide')}</summary>
        <label className="flex min-w-0 flex-col-reverse gap-1 text-sm">
          <span className="text-xs text-text-muted">{t('indoor.coachSession', { ftp })}</span>
          <select value={session} onChange={event => {
            const next = event.target.value as RideSession
            setChoice(next)
            setMinutes(SESSIONS[next].minutes as 30 | 45 | 60)
            setTired(false)
          }}
            className="min-h-11 w-full max-w-full truncate bg-bg-card font-display text-xl font-bold text-text-main">
            {sessions.map(id => <option key={id} value={id}>{t('indoor.sessions.' + id)}</option>)}
          </select>
        </label>
        {pick && <>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5 accent-accent" checked={tired}
              onChange={event => { setTired(event.target.checked); setChoice(null) }} />
            {t('rideApp.today.tired')}
          </label>
        </>}
        {scenicHref && <a className="inline-flex min-h-11 items-center font-semibold text-accent" href={scenicHref}>{t('rideApp.today.explore')}</a>}
      </details>
    </div>
  )
}
