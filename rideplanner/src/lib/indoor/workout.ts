export type StepKind = 'warmup' | 'steady' | 'on' | 'off' | 'ramp' | 'cooldown' | 'freeride'

export interface WorkoutStep {
  index: number
  kind: StepKind
  durationSec: number
  /** Fractions of FTP (0.55 = 55 %) */
  powerStart: number
  powerEnd: number
  wattsStart: number
  wattsEnd: number
  cadence?: { low: number; high: number }
  hr?: { low: number; high: number }
  rep?: { n: number; of: number }
}

export interface IndoorWorkout {
  id: string
  date: string
  name: string
  description: string | null
  ftp: number
  totalSeconds: number
  tss: number | null
  source: 'intervals-doc' | 'parsed-description' | 'manual' | 'rideplanner'
  coachNote?: string | null
  steps: WorkoutStep[]
}

export interface CoachContext {
  readiness: { date: string; verdict: 'go' | 'easy' | 'rest'; confidence: 'low' | 'medium' | 'high'; score: number } | null
  rides: { startedAt: string; verdict: 'nailed' | 'solid' | 'struggled' | 'cut-short' }[]
}

/** The rider's LOCAL date as YYYY-MM-DD (not the UTC one: a late ride is still "today") */
export function localDate(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function validSteps(workout: IndoorWorkout) {
  // Reject malformed steps before they reach the profile or the FTMS control point.
  return Array.isArray(workout.steps) && workout.steps.length > 0 && workout.steps.every(step => step &&
    ['warmup', 'steady', 'on', 'off', 'ramp', 'cooldown', 'freeride'].includes(step.kind) &&
    Number.isFinite(step.durationSec) && step.durationSec > 0 &&
    [step.powerStart, step.powerEnd].every(p => Number.isFinite(p) && p >= 0) &&
    [step.wattsStart, step.wattsEnd].every(w => Number.isFinite(w) && w >= 0 && w <= 4000))
  && Number.isFinite(workout.totalSeconds) && workout.totalSeconds > 0
}
