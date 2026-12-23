// The ERG workout runner. Pure and framework free: from the steps and the
// seconds ridden, say which step the rider is in and what the trainer should hold. The hook that
// drives the trainer is components/indoor/use-erg-workout.ts.

import type { WorkoutStep } from './workout'

export const MIN_SCALE = 0.5
export const MAX_SCALE = 1.5
export const SCALE_STEP = 0.05
/** No power for longer than this stops the workout clock */
export const PAUSE_AFTER_S = 3

export function clampScale(s: number): number {
  if (!Number.isFinite(s)) return 1
  return Math.round(Math.max(MIN_SCALE, Math.min(MAX_SCALE, s)) * 100) / 100
}

/** One +5 % / -5 % press (delta +1 / -1), kept on the 5 % grid and in range */
export function stepScale(scale: number, delta: number): number {
  return clampScale(Math.round((scale + delta * SCALE_STEP) / SCALE_STEP) * SCALE_STEP)
}

export interface WorkoutPosition {
  done: boolean
  /** Position in `steps` of the current step (steps.length once done) */
  index: number
  step: WorkoutStep | null
  stepElapsed: number
  stepRemaining: number
  /** Watts the trainer holds now; null in a freeride step (back to the road grade) and once done */
  targetW: number | null
  next: WorkoutStep | null
  elapsed: number
  total: number
  /** 0..1 */
  progress: number
  /** Steps ridden to the end so far */
  completedSteps: number
}

const len = (s: WorkoutStep) => Math.max(0, s.durationSec)

export function totalSeconds(steps: readonly WorkoutStep[]): number {
  return steps.reduce((t, s) => t + len(s), 0)
}

/** Target of one step at `at` seconds into it: a straight line from wattsStart to wattsEnd */
export function stepTarget(step: WorkoutStep, at: number, scale = 1): number | null {
  if (step.kind === 'freeride') return null
  const d = len(step)
  const f = d > 0 ? Math.max(0, Math.min(1, at / d)) : 0
  return Math.max(0, Math.round((step.wattsStart + (step.wattsEnd - step.wattsStart) * f) * clampScale(scale)))
}

export function workoutAt(steps: readonly WorkoutStep[], elapsed: number, scale = 1, easeIndex = -1): WorkoutPosition {
  const total = totalSeconds(steps)
  const at = Math.max(0, elapsed)
  let start = 0
  let first = -1
  for (let i = 0; i < steps.length; i++) {
    const d = len(steps[i])
    if (d <= 0) continue
    if (first < 0) first = i
    if (at < start + d) {
      const stepElapsed = at - start
      const next = steps.slice(i + 1).find((s) => len(s) > 0) ?? null
      return { done: false, index: i, step: steps[i], stepElapsed, stepRemaining: d - stepElapsed, targetW: stepTarget(steps[i], stepElapsed, i === easeIndex ? stepScale(scale, -1) : scale), next, elapsed: at, total, progress: total > 0 ? at / total : 0, completedSteps: steps.slice(0, i).filter((s) => len(s) > 0).length }
    }
    start += d
  }
  return { done: true, index: steps.length, step: null, stepElapsed: 0, stepRemaining: 0, targetW: null, next: null, elapsed: total, total, progress: 1, completedSteps: steps.filter((s) => len(s) > 0).length }
}

export interface WorkoutClock {
  /** Seconds of the workout ridden (the clock stops while the rider is not pedalling) */
  elapsed: number
  /** Seconds in a row without power */
  idle: number
}

export const START_CLOCK: WorkoutClock = { elapsed: 0, idle: 0 }

/** Has the rider stopped pedalling long enough for the clock to wait */
export function clockPaused(c: WorkoutClock): boolean {
  return c.idle > PAUSE_AFTER_S
}

/**
 * One tick of `dtSec`: no power (null or 0 W) for more than PAUSE_AFTER_S seconds pauses the clock;
 * power again resumes it. `held` (the world is paused) stops it too
 */
export function advanceClock(c: WorkoutClock, powerW: number | null, dtSec: number, held = false): WorkoutClock {
  const dt = Math.max(0, dtSec)
  const idle = powerW !== null && powerW > 0 ? 0 : c.idle + dt
  if (held || idle > PAUSE_AFTER_S) return { elapsed: c.elapsed, idle }
  return { elapsed: c.elapsed + dt, idle }
}

export const START_EFFORT = { below: 0, above: 0, measured: 0, inTarget: 0, lowTime: 0 }

/** Compare only live power after settling into each step. Brief excursions
 * count in the summary, but only sustained deviations warrant a prompt. */
export function trackEffort(prev: typeof START_EFFORT, pos: WorkoutPosition, watts: number | null, seconds: number) {
  const target = pos.targetW
  const dt = Math.min(Math.max(0, seconds), pos.stepElapsed - 10)
  if (watts === null || !Number.isFinite(watts) || watts <= 0 || !target || dt <= 0) {
    return { ...prev, below: 0, above: 0 }
  }
  const low = watts < target * 0.9
  const high = watts > target * 1.1
  return {
    below: low ? prev.below + dt : 0,
    above: high ? prev.above + dt : 0,
    measured: prev.measured + dt,
    lowTime: prev.lowTime + (low ? dt : 0),
    inTarget: prev.inTarget + (low || high ? 0 : dt),
  }
}

export function effortCue(effort: typeof START_EFFORT) {
  if (effort.below >= 15) return 'ease'
  if (effort.above >= 10) return 'steady'
  return null
}

/** Power zone colour by % of FTP (Coggan-style bands), for the profile chart */
export function zoneColor(pctFtp: number): string {
  if (pctFtp < 0.55) return '#9ca3af'
  if (pctFtp < 0.76) return '#3b82f6'
  if (pctFtp < 0.9) return '#22c55e'
  if (pctFtp < 1.05) return '#eab308'
  if (pctFtp < 1.2) return '#f97316'
  return '#ef4444'
}
