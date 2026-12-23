import { localDate, type IndoorWorkout } from './workout'

export type WorkoutMode = 'pacer' | 'group' | 'erg'

export interface WorkoutPick {
  workout: IndoorWorkout
  mode: WorkoutMode
  quickStart?: boolean
  adapted?: boolean
  cadence?: import('./cadence-target').CadenceRange
}

// A single, in-memory handoff to Get ready. Never save a workout or start
// a trainer in the background when following an unrelated link.
let queued: { routeId: string; pick: WorkoutPick; expires: number } | null = null

export function queueWorkout(routeId: string, pick: WorkoutPick) {
  queued = { routeId, pick, expires: Date.now() + 60_000 }
}

export function pendingWorkout(routeId: string) {
  return queued?.routeId === routeId && Date.now() < queued.expires && queued.pick.workout.date === localDate()
    ? queued.pick : null
}

export function clearPendingWorkout() {
  queued = null
}

export function steadyPacer(watts: number, name: string): WorkoutPick {
  const power = Math.max(50, Math.min(500, Math.round(watts)))
  return {
    mode: 'pacer',
    workout: {
      id: 'manual', date: localDate(), name, description: null, source: 'manual',
      totalSeconds: 1800, ftp: 0, tss: null,
      steps: [{ index: 0, kind: 'steady', durationSec: 1800, powerStart: 1, powerEnd: 1, wattsStart: power, wattsEnd: power }],
    },
  }
}
