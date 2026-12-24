import { expect, it } from 'vitest'
import { chapter } from './journeys'
import { matchingSessions, rideWorkout, SESSIONS } from './ride-workouts'
import { planWeek } from './weekly-plan'

const history = { asOf: new Date(2026, 11, 21, 12).getTime(), rides: [] }

it.each([
  [30, 'steadyPairs'], [45, 'steadyTriples'], [60, 'steadyDistance'],
] as const)('starts a %i-minute weight loss plan with steady blocks and rotates rides', (minutes, id) => {
  const week = planWeek({ goal: 'weightLoss', minutes, rides: 4, days: [0, 1, 3, 5], startsOn: '2026-12-21' }, history)
  const sessions = week.days.flatMap(day => day.session ? [day.session] : [])
  expect(sessions[0]).toBe(id)
  expect(sessions[2]).not.toBe(id)
  expect(sessions.map(key => SESSIONS[key].minutes)).toEqual([minutes, minutes, minutes, minutes])
  expect(sessions.map(key => SESSIONS[key].intensity)).toEqual(['endurance', 'recovery', 'endurance', 'endurance'])
})

it('gives the weight loss journey an easier fourth chapter', () => {
  const journey = { dream: 'weightLoss', start: '2026-12-01', target: 1, recovery: [],
    days: ['2026-12-01', '2026-12-08', '2026-12-15'] } as const
  expect(chapter({ ...journey, days: [...journey.days], recovery: [] }, '2026-12-22'))
    .toMatchObject({ weeks: 8, finished: 3, intensity: 'recovery' })
})

it.each([
  ['hiitMinute', 30, 6, 60, 230], ['hiitThree', 45, 5, 180, 216],
] as const)('lists %s under intervals and scales efforts to FTP', (id, minutes, count, seconds, watts) => {
  expect(matchingSessions(minutes, 'intervals')).toContain(id)
  const workout = rideWorkout(id, id, 200)!
  const efforts = workout.steps.filter(step => step.kind === 'on')
  expect(efforts).toHaveLength(count)
  expect(efforts.every(step => step.durationSec === seconds && step.wattsStart === watts)).toBe(true)
  expect(workout.steps.filter(step => step.kind === 'off')).toHaveLength(count - 1)
  expect(workout.steps.at(-1)?.kind).toBe('cooldown')
})
