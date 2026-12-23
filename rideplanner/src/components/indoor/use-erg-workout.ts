import { useCallback, useEffect, useRef, useState } from 'react'
import type { IndoorSession } from '../../lib/indoor/indoor-session'
import { advanceClock, clockPaused, effortCue, START_CLOCK, START_EFFORT, trackEffort, stepScale, workoutAt, type WorkoutClock, type WorkoutPosition } from '../../lib/indoor/erg-workout'
import type { WorkoutMode, WorkoutPick } from '../../lib/indoor/erg-selection'
import { reviewEffort, type WorkoutReview } from '../../lib/indoor/adaptive-coach'
import { withCadence } from '../../lib/indoor/cadence-target'
import type { IndoorWorkout } from '../../lib/indoor/workout'

/** The trainer is told the target again this often even when it did not change (keepalive) */
export const KEEPALIVE_MS = 5000

/** A workout being ridden */
export interface ErgWorkoutView {
  mode: WorkoutMode
  eased: boolean
  toggleEase(): void
  cue: 'ease' | 'steady' | null
  workout: IndoorWorkout
  pos: WorkoutPosition
  /** Intensity, 1 = the plan */
  scale: number
  /** The clock waits: the rider stopped pedalling */
  paused: boolean
  held?: boolean
}

/** What the done screen says about a workout that was ridden */
export interface WorkoutResult {
  review: WorkoutReview
  name: string
  completed: number
  total: number
  inTargetPct: number | null
}

export interface ErgWorkout {
  start(pick: WorkoutPick): void
  active: ErgWorkoutView | null
  result: WorkoutResult | null
  /** +1 / -1: intensity in 5 % steps (50-150 %) */
  adjust(delta: number): void
  /** "End workout": back to the road grade, the ride goes on */
  end(): void
  /** The ride ends: close the workout and keep what was ridden for the done screen */
  finishRide(): WorkoutResult | null
  clearResult(): void
}

/**
 * One clock drives the workout HUD in both modes. Only an explicit ERG
 * start can send power commands. A pacer leaves grade and gears in SIM.
 */
export function useErgWorkout(session: IndoorSession, riding: boolean, held: boolean, onErg: (w: number | null) => void): ErgWorkout {
  const [view, setView] = useState<ErgWorkoutView | null>(null)
  const [result, setResult] = useState<WorkoutResult | null>(null)
  const run = useRef<WorkoutPick & { easeIndex: number; effort: typeof START_EFFORT; clock: WorkoutClock; scale: number; at: number; lastTarget: number | null; lastSentAt: number } | null>(null)
  const heldRef = useRef(held)
  useEffect(() => { heldRef.current = held })
  const onErgRef = useRef(onErg)
  useEffect(() => { onErgRef.current = onErg })

  const hold = useCallback((w: number | null) => {
    if (session.ergWatts() === w) return
    session.holdWatts(w)
    onErgRef.current(w)
  }, [session])

  const toggleEase = useCallback((index: number) => {
    const r = run.current
    if (!r) return
    const pos = workoutAt(r.workout.steps, r.clock.elapsed, r.scale)
    if (pos.index !== index || !pos.targetW) return
    r.easeIndex = r.easeIndex === index ? -1 : index
    r.effort = { ...r.effort, below: 0, above: 0 }
    const eased = r.easeIndex === index
    const updated = workoutAt(r.workout.steps, r.clock.elapsed, r.scale, r.easeIndex)
    setView(v => v && { ...v, pos: updated, eased, cue: null })
  }, [])

  const publish = useCallback(() => {
    const r = run.current
    if (!r) return
    const pos = workoutAt(r.workout.steps, r.clock.elapsed, r.scale, r.easeIndex)
    setView({ workout: r.workout, pos, scale: r.scale, mode: r.mode, paused: clockPaused(r.clock), held: heldRef.current,
      eased: r.easeIndex === pos.index, toggleEase: () => toggleEase(pos.index),
      cue: effortCue(r.effort) })
  }, [toggleEase])

  /** Close the run: the result stays for the done screen, the trainer goes back to the grade */
  const stop = useCallback((): WorkoutResult | null => {
    const r = run.current
    if (!r) return null
    run.current = null
    const pos = workoutAt(r.workout.steps, r.clock.elapsed, r.scale)
    const { measured, inTarget } = r.effort
    const summary: WorkoutResult = {
      review: reviewEffort(r.workout.id, !!r.adapted, pos.done, r.effort),
      name: r.workout.name,
      completed: pos.completedSteps,
      total: r.workout.steps.filter(s => s.durationSec > 0).length,
      inTargetPct: measured > 0 ? Math.round(100 * inTarget / measured) : null,
    }
    setResult(summary)
    setView(null)
    if (r.mode === 'erg') hold(null)
    return summary
  }, [hold])

  const start = useCallback((pick: WorkoutPick) => {
    if (run.current) return
    const workout = withCadence(pick.workout, pick.cadence)
    run.current = { ...pick, workout, easeIndex: -1, clock: START_CLOCK, scale: 1, at: Date.now(), lastTarget: null, lastSentAt: 0, effort: START_EFFORT }
    setResult(null)
    publish()
  }, [publish])

  // The ride is over (or left): nothing keeps holding watts
  useEffect(() => {
    if (!riding && run.current) stop()
  }, [riding, stop])

  const running = view !== null
  useEffect(() => {
    if (!running) return
    const step = () => {
      const r = run.current
      if (!r) return
      const now = Date.now()
      const dt = Math.min(2, (now - r.at) / 1000)
      r.at = now
      const reading = session.mux.reading(now)
      r.clock = advanceClock(r.clock, reading.coasting ? null : reading.watts, dt, heldRef.current)
      const pos = workoutAt(r.workout.steps, r.clock.elapsed, r.scale, r.easeIndex)
      if (pos.done) return stop()
      const watts = heldRef.current || reading.coasting ? null : reading.watts
      r.effort = trackEffort(r.effort, pos, watts, dt)
      if (r.mode !== 'erg') return publish()
      if (pos.targetW === null) {
        hold(null)
        r.lastTarget = null
      } else if (pos.targetW !== r.lastTarget || now - r.lastSentAt >= KEEPALIVE_MS) {
        // holdWatts sends Set Target Power every time it is called (keepalive included)
        session.holdWatts(pos.targetW)
        onErgRef.current(pos.targetW)
        r.lastTarget = pos.targetW
        r.lastSentAt = now
      }
      publish()
    }
    // The first target goes out now, not a second later
    step()
    const id = setInterval(step, 1000)
    return () => clearInterval(id)
  }, [running, session, hold, stop, publish])

  const adjust = useCallback((delta: number) => {
    const r = run.current
    if (!r) return
    r.effort = { ...r.effort, below: 0, above: 0 }
    const index = workoutAt(r.workout.steps, r.clock.elapsed).index
    if (index === r.easeIndex) {
      r.scale = stepScale(r.scale, -1)
      r.easeIndex = -1
    }
    r.scale = stepScale(r.scale, delta)
    // Next tick sends the new target; show the new figure now
    publish()
  }, [publish])

  return {
    start,
    active: view,
    result,
    adjust,
    end: stop,
    finishRide: () => stop() ?? result,
    clearResult: () => setResult(null),
  }
}
