import { useWorkoutPreview } from './use-workout-preview'
import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { steadyPacer, type WorkoutPick } from '../../lib/indoor/erg-selection'
import { intervalsContext, type IntervalsData } from '../../lib/indoor/intervals'
import { WorkoutProfile } from './WorkoutProfile'
import { localDate } from '../../lib/indoor/workout'
import type { DailyHistory } from '../../lib/indoor/daily-coach'
import type { TokenGetter } from '../../lib/indoor/ride-sync'
import { onRideApp } from '../../lib/ride-app'
import { registerIndoorStrings } from './strings'
import { WeeklyCoach } from './WeeklyCoach'
import { PaceButtons } from './CoachPlan'

interface Props {
  focus?: import('../../lib/indoor/journeys').JourneyFocus
  calendar?: boolean
  scenicHref?: string
  owner?: string
  getToken: TokenGetter
  loggedIn: boolean
  onPick(pick: WorkoutPick): void
  history?: DailyHistory | null
}

export function TodayCard(props: Props) {
  return <CoachCard key={props.loggedIn ? props.owner ?? 'linked' : 'guest'} {...props} />
}

function CoachCard({ focus, calendar, scenicHref, owner, getToken, loggedIn, onPick, history }: Props) {
  registerIndoorStrings()
  const { t } = useTranslation()
  const [watts, setWatts] = useState(150)
  const [routeData, setRouteData] = useState<IntervalsData | null>(null)
  const ride = onRideApp()
  const simple = !!scenicHref
  const atRoute = ride && !!owner && history === undefined
  const direct = atRoute ? routeData : history?.direct
  const scheduled = ride && loggedIn && direct?.scheduled?.date === localDate() ? direct.scheduled : null
  const workout = scheduled?.workout
  useWorkoutPreview(scheduled?.name, Math.round((workout?.totalSeconds ?? scheduled?.seconds ?? 0) / 60),
    workout && direct?.readiness?.verdict !== 'rest' ? () => onPick({ workout, mode: 'group' }) : undefined)

  useEffect(() => {
    if (!atRoute) return
    let live = true
    void intervalsContext(getToken, localDate(), true).then(data => { if (live) setRouteData(data) })
    return () => { live = false }
  }, [getToken, atRoute])

  if (atRoute && !direct) return <p role="status" data-workout-pending>{t('indoor.wkLoading')}</p>
  return (
    <div className={`flex flex-col gap-2 bg-bg-card p-4 ${history === undefined ? 'rounded-xl border border-border' : ''}`} data-testid="indoor-coach">
      {ride && !simple && <h2 className="font-display text-xl font-semibold">{t(calendar ? 'rideApp.hub.calendar' : 'indoor.wkToday')}</h2>}
      {scheduled && <section className="grid gap-2" data-testid="intervals-scheduled">
        <p className="text-xs font-semibold text-accent">{t('rideApp.hub.scheduled')}</p>
        <h2 className="font-display text-xl font-semibold break-words">{scheduled.name}</h2>
        {scheduled.seconds && <p className="text-sm text-text-muted">{Math.round(scheduled.seconds / 60)} min</p>}
        {direct?.readiness?.verdict === 'rest' && <p>{t('indoor.coachReason.rest')}</p>}
        {workout ? <>
          <WorkoutProfile steps={workout.steps} />
          <details className="text-sm">
            <summary className="cursor-pointer py-2">{t('rideApp.hub.workoutDetails')}</summary>
            <ol>{workout.steps.map(step => <li key={step.index} className="flex justify-between tabular-nums">
              <span>{Math.floor(step.durationSec / 60)}:{String(step.durationSec % 60).padStart(2, '0')}</span>
              <span>{step.kind === 'freeride' ? '—' : step.wattsStart + (step.wattsEnd === step.wattsStart ? '' : ' → ' + step.wattsEnd) + ' W'}</span>
            </li>)}</ol>
          </details>
          <button type="button" className="min-h-14 rounded-xl bg-accent font-bold text-accent-foreground"
            data-testid="today-start" onClick={() => onPick({ workout, mode: 'group' })}>{t('rideApp.hub.rideNow')}</button>
        </> : <p className="text-sm text-text-muted">{t('rideApp.hub.metadata')}</p>}
      </section>}
      {direct?.calendarState === 'offline' && <p role="status">{t('rideApp.hub.calendarOffline')}</p>}
      {direct?.calendarState === 'reconnect' && <a className="text-accent" href="#/connections">{t('rideApp.hub.relink')}</a>}
      {ride && owner && (!scheduled || calendar) && (direct
        ? <WeeklyCoach focus={focus} scenicHref={scenicHref} calendar={calendar} owner={owner} getToken={getToken} history={history ?? undefined} direct={direct} onPick={onPick} />
        : <p role="status" data-workout-pending>{t('indoor.wkLoading')}</p>)}
      {!simple && <details className="group/manual border-t border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 pt-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          {t('indoor.wkManual')}
          <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-text-muted group-open/manual:rotate-180" />
        </summary>
        <div className="flex items-center gap-3">
          <input type="range" min={50} max={500} step={5} value={watts} onChange={event => setWatts(Number(event.target.value))}
            className="h-11 min-w-0 flex-1 accent-accent" aria-label={t('indoor.wkTarget')} />
          <output className="font-semibold tabular-nums">{watts} W</output>
        </div>
        <p className="mb-2 text-sm text-text-muted">{t('indoor.wkManualHint')}</p>
        <PaceButtons manual workout={steadyPacer(watts, t('indoor.wkManual')).workout} onPick={onPick} />
      </details>}
    </div>
  )
}
