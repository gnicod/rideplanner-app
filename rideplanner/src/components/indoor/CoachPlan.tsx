import { useWorkoutPreview } from './use-workout-preview'
import { BUTTON_COMPACT as BTN } from '../ui/styles'
import { DurationPicker } from './DurationPicker'
import { UserRound, UsersRound, Zap } from 'lucide-react'
import { fitWorkout } from '../../lib/indoor/workout-duration'
import { WorkoutDestination } from './workout-destination'
import { useContext, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Recommendation } from '../../lib/indoor/adaptive-coach'
import type { WorkoutPick } from '../../lib/indoor/erg-selection'
import type { IndoorWorkout } from '../../lib/indoor/workout'
import { onRideApp } from '../../lib/ride-app'
import { OutdoorSession } from './OutdoorSession'
import { WorkoutProfile } from './WorkoutProfile'
import { CoachWhy, type CoachReadiness } from './CoachWhy'
import type { TrainingLoad } from '../../lib/indoor/intervals'

const PRIMARY = 'min-h-11 rounded-xl bg-accent px-2 text-sm font-bold text-accent-foreground hover:bg-accent-hover focus-visible:outline-2'

function powerRange(workout: IndoorWorkout): string {
  const watts = workout.steps.flatMap(step => [step.wattsStart, step.wattsEnd])
  const low = Math.min(...watts)
  const high = Math.max(...watts)
  return low === high ? `${low} W` : `${low}–${high} W`
}

function duration(seconds: number): string {
  const m = Math.round(seconds / 60)
  return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`
}

export function ModeLabel({ mode, explain }: { mode: WorkoutPick['mode']; explain?: boolean }) {
  const { t } = useTranslation()
  const Icon = mode === 'group' ? UsersRound : mode === 'pacer' ? UserRound : Zap
  return <span className="flex flex-col items-center gap-1 py-1">
    <Icon size={18} aria-hidden="true" />
    <span>{mode === 'erg' ? 'ERG' : t('indoor.' + mode + 'Count')}</span>
    {explain && <span className="text-xs font-normal text-text-muted">{t('indoor.' + mode + 'How')}</span>}
  </span>
}

export function PaceButtons({ workout, adapted, onPick, manual = false, startGroup = false }: {
  workout: IndoorWorkout
  adapted?: boolean
  onPick(pick: WorkoutPick): void
  manual?: boolean
  startGroup?: boolean
}) {
  if (startGroup && !manual && onRideApp()) return (
    <div className="grid min-w-0 grid-cols-2 gap-2">
      <button type="button" className={PRIMARY + ' px-2 py-1'} data-testid="coach-group"
        onClick={() => onPick({ workout, adapted, mode: 'group' })}><ModeLabel mode="group" /></button>
      <OutdoorSession key={workout.id + String(adapted)} workout={workout} onPick={onPick} adapted={adapted} />
      <button type="button" className={BTN + ' col-start-1 row-start-2'} data-testid="coach-pacer"
        onClick={() => onPick({ workout, adapted, mode: 'pacer' })}><ModeLabel mode="pacer" /></button>
      <button type="button" className={BTN + ' col-start-2 row-start-2'} data-testid="indoor-coach-ride"
        onClick={() => onPick({ workout, adapted, mode: 'erg' })}>ERG</button>
    </div>
  )
  return (
    <div className={manual || startGroup ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-[1fr_1fr_auto] gap-1.5'}>
      <button type="button" className={startGroup ? BTN : PRIMARY} data-testid={manual ? 'steady-pacer' : 'coach-pacer'}
        onClick={() => onPick({ workout, adapted, mode: 'pacer' })}><ModeLabel mode="pacer" /></button>
      <button type="button" className={startGroup ? PRIMARY + ' col-span-2 row-start-1' : BTN} data-testid={manual ? 'steady-group' : 'coach-group'}
        onClick={() => onPick({ workout, adapted, mode: 'group' })}><ModeLabel mode="group" /></button>
      {!manual && <button type="button" className={BTN} data-testid="indoor-coach-ride"
        onClick={() => onPick({ workout, adapted, mode: 'erg' })}>ERG</button>}
    </div>
  )
}

export function CoachPlan({ scheduled, plan, advice, onPick, startGroup = false, simple = false, readiness, load, daily, purpose }: {
  /** For "Why this workout?": the day's readiness and training load, and the daily pick's sentence */
  readiness?: CoachReadiness
  load?: TrainingLoad | null
  daily?: string
  purpose?: string
  scheduled?: boolean
  simple?: boolean
  startGroup?: boolean
  plan: IndoorWorkout | null
  advice: Recommendation
  onPick(pick: WorkoutPick): void
}) {
  const { t } = useTranslation()
  const tour = useContext(WorkoutDestination)
  const [minutes, setMinutes] = useState<number>()
  const [choice, setChoice] = useState<'pending' | 'easy' | 'original'>('pending')
  const { reason, score, easier } = advice
  const original = choice === 'easy' ? easier : plan
  const adjustable = original && original.source === 'rideplanner' && simple && tour !== null
  const workout = adjustable && minutes ? fitWorkout(original, minutes) : original
  const hold = choice === 'pending' && ['rest', 'completed', 'covered'].includes(reason)
  const showReason = reason !== 'plan' || score !== null
  const hr = workout?.steps.some(s => s.hr)
  const detail = choice === 'easy' ? undefined : purpose
  const explanation = choice === 'easy' ? undefined : [daily, detail].filter(Boolean).join(' ')
  const why = <CoachWhy workout={workout} advice={advice} readiness={readiness} load={load} daily={explanation} />
  const quick = simple && workout && !hold && !hr ? workout : null
  const start = quick ? () => onPick({ workout: quick, adapted: choice === 'easy', mode: 'group', quickStart: true }) : undefined
  useWorkoutPreview(quick?.name, Math.round((quick?.totalSeconds ?? 0) / 60),
    scheduled && reason === 'plan' && readiness?.verdict !== 'rest' ? start : undefined)
  if (simple && workout && !hold && !hr) return <>
    <div data-testid="indoor-coach-workout">
      <p className="text-xs font-semibold text-accent">{t('rideApp.recommended')}</p>
      <h2 className="font-display text-2xl font-semibold leading-tight">{workout.name}</h2>
      <p className="mt-1 text-sm tabular-nums text-text-muted">
        {duration(workout.totalSeconds)} · {powerRange(workout)}
        {workout.ftp > 0 && workout.steps.length > 0 && <> · {t('rideApp.library.peak', {
          pct: Math.round(100 * Math.max(...workout.steps.map(step => Math.max(step.powerStart, step.powerEnd)))),
        })}</>}
      </p>
      <WorkoutProfile className="mt-2 h-14" steps={workout.steps} testId="indoor-coach-profile" />
      {reason === 'plan' && <p className="mt-2 text-sm leading-relaxed" data-testid="coach-summary">
        {daily || detail || t('indoor.coachReason.plan')}
      </p>}
    </div>
    {!['plan', 'rest', 'completed', 'covered'].includes(reason) && <div className="text-sm" data-testid="coach-advice">
      {choice === 'easy' ? t('indoor.coachApplied', { watts: Math.round(workout.ftp * 0.65) })
        : t('indoor.coachReason.' + reason)}
      {easier && <button type="button" className="block min-h-11 font-semibold text-accent"
        aria-pressed={choice === 'easy'} data-testid="coach-adapt"
        onClick={() => setChoice(choice === 'easy' ? 'original' : 'easy')}>
        {choice === 'easy' ? t('indoor.coachReset') : t('indoor.coachEase', { watts: Math.round(easier.ftp * 0.65) })}
      </button>}
    </div>}
    {why}
    {adjustable && <DurationPicker minutes={workout.totalSeconds / 60} onChange={setMinutes} />}
    <button type="button" className="min-h-14 rounded-xl bg-accent px-2 text-[15px] font-bold text-accent-foreground hover:bg-accent-hover" data-testid="today-start"
      onClick={start}>
      {t(tour ? 'rideApp.rideTourWorkout' : 'rideApp.hub.rideNow')} · {duration(workout.totalSeconds)}
    </button>
    <details className="order-last text-sm">
      <summary className="cursor-pointer py-3 font-medium text-text-muted">{t('rideApp.hub.workoutDetails')}</summary>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2 grid gap-2">
          {workout.tss !== null && <p>{t('indoor.wkTss', { tss: Math.round(workout.tss) })}</p>}
          {workout.coachNote && <p>{workout.coachNote}</p>}
          {detail && <p data-testid="coach-purpose">{detail}</p>}
          <ol className="grid gap-1">
            {workout.steps.map(step => <li key={step.index} className="flex justify-between gap-2 tabular-nums">
              <span>{Math.floor(step.durationSec / 60)}:{String(step.durationSec % 60).padStart(2, '0')}</span>
              <span>{step.wattsStart}{step.wattsStart !== step.wattsEnd && ' → ' + step.wattsEnd} W</span>
            </li>)}
          </ol>
        </div>
        <OutdoorSession key={workout.id + choice + workout.totalSeconds} workout={workout} onPick={onPick} adapted={choice === 'easy'} />
      </div>
    </details>
  </>
  return (
    <>
      {showReason && (
        <div className="rounded-lg bg-bg-sunken px-3 py-2 text-sm" data-testid="coach-advice">
          <p className="flex items-center justify-between gap-2 font-semibold text-accent">
            <span>{t('indoor.coachTitle')}</span>
            {score !== null && <span className="tabular-nums">{t('indoor.coachScore', { score })}</span>}
          </p>
          <p className="mt-1">{t(`indoor.coachReason.${reason}`)}</p>
          {easier && !hr && (
            <button type="button" className="min-h-11 text-left font-semibold text-accent underline underline-offset-4"
              aria-pressed={choice === 'easy'} data-testid="coach-adapt"
              onClick={() => setChoice(choice === 'easy' ? 'original' : 'easy')}>
              {choice === 'easy' ? t('indoor.coachReset') : t('indoor.coachEase', { watts: Math.round(easier.ftp * 0.65) })}
            </button>
          )}
          {hold && plan && <button type="button" className="min-h-11 text-left font-semibold underline underline-offset-4"
            onClick={() => setChoice('original')}>{t('indoor.coachShow')}</button>}
        </div>
      )}
      {why}
      {!workout ? <p className="text-sm text-text-muted" data-testid="indoor-coach-none">{t('indoor.wkNone')}</p> : !hold && (
        <>
          <p className="flex flex-wrap items-baseline gap-x-2" data-testid="indoor-coach-workout">
            <span className="font-semibold">{workout.name} · {powerRange(workout)}</span>
            <span className="text-sm text-text-muted tabular-nums">{duration(workout.totalSeconds)}{workout.tss !== null && ` · ${t('indoor.wkTss', { tss: Math.round(workout.tss) })}`}</span>
          </p>
          {choice === 'easy' && <p className="text-sm text-accent" role="status">{t('indoor.coachApplied', { watts: Math.round(workout.ftp * 0.65) })}</p>}
          {workout.coachNote && <p className="text-sm text-text-muted">{workout.coachNote}</p>}
          <WorkoutProfile steps={workout.steps} testId="indoor-coach-profile" />
          {hr ? <p>{t('indoor.wkHrOnly')}</p> : <>
            {tour && <button type="button" className={PRIMARY + ' py-2'} onClick={() =>
              onPick({ workout, adapted: choice === 'easy', mode: 'group', quickStart: true })}>
              {t('rideApp.rideTourWorkout')} · {duration(workout.totalSeconds)}
            </button>}
            <PaceButtons startGroup={startGroup} workout={workout} adapted={choice === 'easy'} onPick={onPick} />
            <p className="text-xs text-text-muted">{t('indoor.wkModes')}</p>
          </>}
        </>
      )}
    </>
  )
}
