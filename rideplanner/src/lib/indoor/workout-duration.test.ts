import { describe, expect, it } from 'vitest'
import { matchingSessions, rideWorkout } from './ride-workouts'
import { fitWorkout } from './workout-duration'
import { clearPendingWorkout, pendingWorkout, queueWorkout } from './erg-selection'
import { AROUND_ROUTE_ID, AROUND_MINUTES, timeGoal } from '../free-ride/around-session'

describe('Today workout duration', () => {
  for (const id of matchingSessions(0, 'all')) {
    it('preserves targets and the original plan for ' + id, () => {
      const plan = rideWorkout(id, id, 230)!
      const original = structuredClone(plan)
      for (const minutes of [30, 45, 60, 90]) {
        const adjusted = fitWorkout(plan, minutes)
        expect(adjusted.totalSeconds).toBe(minutes * 60)
        expect(adjusted.steps.reduce((n, s) => n + s.durationSec, 0)).toBe(minutes * 60)
        expect(adjusted.steps).toHaveLength(plan.steps.length)
        adjusted.steps.forEach((step, index) => {
          expect(step.durationSec).toBeGreaterThan(0)
          if (step.kind === 'warmup' || step.kind === 'cooldown') expect(step).toEqual(plan.steps[index])
          expect({ ...step, durationSec: 0 }).toEqual({ ...plan.steps[index], durationSec: 0 })
        })
      }
      expect(plan).toEqual(original)
    })
  }
  it('only hands the adjusted workout to the intended tour', () => {
    const workout = fitWorkout(rideWorkout('form', 'Endurance', 240)!, 90)
    const pick = { workout, mode: 'group', quickStart: true } as const
    queueWorkout(AROUND_ROUTE_ID, pick)
    expect(pendingWorkout('another-route')).toBeNull()
    expect(pendingWorkout(AROUND_ROUTE_ID)).toEqual(pick)
    clearPendingWorkout()
    expect(pendingWorkout(AROUND_ROUTE_ID)).toBeNull()
  })
})

it.each(AROUND_MINUTES)('keeps a %i minute timed ride without FTP', minutes => {
  const pick = timeGoal(minutes, 'Timed ride')
  expect(pick.mode).toBe('pacer')
  expect(pick.workout.ftp).toBe(0)
  expect(pick.workout.totalSeconds).toBe(minutes * 60)
  expect(pick.workout.steps[0].durationSec).toBe(minutes * 60)
})
