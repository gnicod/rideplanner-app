import { localDate, type CoachContext, type IndoorWorkout } from './workout'
import type { RideRecord } from './recorder'
import type { START_EFFORT } from './erg-workout'

const DAY_MS = 86_400_000
const HARD_BANDS = [0.9, 1.05, 1.2] as const

export interface WorkoutReview {
  id: string
  adapted: boolean
  completed: boolean
  verdict: 'low' | 'high' | 'steady' | 'partial' | 'short'
}

export function reviewEffort(id: string, adapted: boolean, completed: boolean, effort: typeof START_EFFORT): WorkoutReview {
  const { measured, lowTime, inTarget } = effort
  const high = measured - lowTime - inTarget
  const verdict = measured < 60 ? 'short'
    : lowTime > measured * 0.3 ? 'low'
    : high > measured * 0.3 ? 'high'
    : completed ? 'steady' : 'partial'
  return { id, adapted, completed, verdict }
}

export type CoachReason = 'rest' | 'covered' | 'completed' | 'readiness' | 'recent' | 'hard' | 'plan'

export interface CoachFacts {
  /** Moving minutes at or above 90% FTP in the last 24 h (the 'hard' rule fires at 10) */
  hardMinutes: number
  /** A workout in the last 2 days was ridden below target */
  struggled: boolean
  /** The last outdoor/linked ride's verdict in the last 2 days */
  lastVerdict: string | null
}

export interface Recommendation {
  reason: CoachReason
  score: number | null
  easier: IndoorWorkout | null
  facts?: CoachFacts
}

// Compare accumulated moving seconds above each power threshold. A long
// tempo ride cannot replace a sprint set just because their loads match.
export function hardTime(ride: RideRecord, ftp: number) {
  const totals = HARD_BANDS.map(() => 0)
  for (let i = 1; i < ride.samples.length; i++) {
    const { w, mt } = ride.samples[i]
    if (w == null || !Number.isFinite(w)) continue
    const dt = Math.min(2, Math.max(0, mt - ride.samples[i - 1].mt))
    for (let b = 0; b < HARD_BANDS.length; b++) {
      if (w >= ftp * HARD_BANDS[b]) totals[b] += dt
    }
  }
  return totals
}

function raceCovers(ride: RideRecord, workout: IndoorWorkout, actual: number[]) {
  if (!ride.coach?.race || workout.steps.some(step => step.hr)) return false
  const planned = HARD_BANDS.map(fraction => workout.steps.reduce((sum, step) => {
    if (step.kind === 'freeride') return sum
    const low = Math.min(step.wattsStart, step.wattsEnd)
    const high = Math.max(step.wattsStart, step.wattsEnd)
    const threshold = fraction * workout.ftp
    const share = low >= threshold ? 1 : high <= threshold ? 0 : (high - threshold) / (high - low)
    return sum + step.durationSec * share
  }, 0))
  return planned[0] >= 180 && planned.every((seconds, i) => actual[i] >= seconds)
}

/** A local alternative retains the step timings, easier ramps and free sections.
 * Recompute the profile from the actual watts and drop the original load estimate. */
function easierWorkout(workout: IndoorWorkout): IndoorWorkout | null {
  const cap = Math.round(workout.ftp * 0.65)
  if (workout.steps.some(s => s.hr) || !workout.steps.some(s => s.kind !== 'freeride' && Math.max(s.wattsStart, s.wattsEnd) > cap)) return null
  const steps = workout.steps.map(s => {
    if (s.kind === 'freeride') return s
    const wattsStart = Math.min(cap, s.wattsStart)
    const wattsEnd = Math.min(cap, s.wattsEnd)
    return { ...s, wattsStart, wattsEnd, powerStart: wattsStart / workout.ftp, powerEnd: wattsEnd / workout.ftp }
  })
  return { ...workout, steps, tss: null, coachNote: null }
}

export function recommend(workout: IndoorWorkout | null, context: CoachContext | null, rides: RideRecord[], now = Date.now()): Recommendation {
  const today = localDate(new Date(now))
  const day = context?.readiness
  const ready = day?.date === today && (day.confidence === 'medium' || day.confidence === 'high') ? day : null
  const score = ready?.score ?? null
  const ftp = workout?.ftp ?? 0
  const valid = !!workout && workout.date === today && Number.isFinite(ftp) && ftp >= 50 && ftp <= 700
  let hard = 0
  let struggled = false
  let lastVerdict: string | null = null
  function advice(reason: CoachReason): Recommendation {
    const soften = reason === 'recent' || reason === 'hard' || reason === 'readiness'
    return {
      reason, score, easier: valid && soften ? easierWorkout(workout) : null,
      facts: { hardMinutes: Math.round(hard / 60), struggled, lastVerdict },
    }
  }
  if (ready?.verdict === 'rest') return advice('rest')
  for (const ride of rides) {
    if (ride.status !== 'done' || !ride.coach || ride.updatedAt > now || now - ride.updatedAt > 2 * DAY_MS) continue
    const result = ride.coach.workout
    const sameDay = localDate(new Date(ride.startedAt)) === today
    if (sameDay && result?.completed && result.id === workout?.id) return advice('completed')
    if (result?.verdict === 'low') struggled = true
    if (!valid) continue
    const seconds = hardTime(ride, ftp)
    if (sameDay && raceCovers(ride, workout, seconds)) return advice('covered')
    if (now - ride.updatedAt <= DAY_MS) hard += seconds[0]
  }
  if (ready?.verdict === 'easy') return advice('readiness')
  if (hard >= 600) return advice('hard')
  const last = context?.rides.find(r => {
    const elapsed = now - Date.parse(r.startedAt)
    return elapsed >= 0 && elapsed <= 2 * DAY_MS
  })
  lastVerdict = last?.verdict ?? null
  if (struggled || last?.verdict === 'struggled') return advice('recent')
  return advice('plan')
}
