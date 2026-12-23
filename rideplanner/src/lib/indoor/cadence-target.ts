import type { IndoorWorkout, WorkoutStep } from './workout'

export type CadenceRange = NonNullable<WorkoutStep['cadence']>

export function validCadence(range?: CadenceRange): range is CadenceRange {
  return !!range && Number.isInteger(range.low) && Number.isInteger(range.high)
    && range.low > 0 && range.low <= range.high && range.high <= 250
}

export function cadenceLabel({ low, high }: CadenceRange) {
  return (low === high ? String(low) : low + '–' + high) + ' rpm'
}

export function cadenceCue(range: CadenceRange, rpm?: number) {
  if (!validCadence(range) || rpm == null || !Number.isFinite(rpm) || rpm <= 0 || rpm > 250) return null
  const current = Math.round(rpm)
  return current < range.low ? 'faster' : current > range.high ? 'slower' : 'onTarget'
}

// Apply only to the in-memory ride, leaving the scheduled steps untouched.
export function withCadence(workout: IndoorWorkout, cadence?: CadenceRange): IndoorWorkout {
  if (!validCadence(cadence)) return workout
  return { ...workout, steps: workout.steps.map(step => ({ ...step, cadence })) }
}
