import { expect, it } from 'vitest'
import { workoutAt } from '../lib/indoor/erg-workout'
import { rideWorkout } from '../lib/indoor/ride-workouts'
import { workoutFrame } from './protocol'

it('moves the upcoming cadence target into the current interval and clears it on untargeted steps', () => {
  const workout = rideWorkout('form', 'Intervals', 230)!
  const range = { low: 85, high: 95 }
  const exact = { low: 100, high: 100 }
  workout.steps[0].cadence = range
  workout.steps[1].cadence = exact
  delete workout.steps[2].cadence
  const at = (elapsed: number) => workoutFrame({
    workout, pos: workoutAt(workout.steps, elapsed), scale: 1, mode: 'erg',
    eased: false, toggleEase() {}, paused: false, cue: null,
  })
  const [first, second] = workout.steps
  expect(at(0)?.cadence).toEqual(range)
  expect(at(0)?.next?.cadence).toEqual(exact)
  expect(at(first.durationSec)?.cadence).toEqual(exact)
  expect(at(first.durationSec + second.durationSec)?.cadence).toBeUndefined()
})
