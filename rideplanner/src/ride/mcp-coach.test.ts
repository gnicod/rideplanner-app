import { expect, test } from 'vitest'
import { createStageRace } from '../lib/race/stage'
import { debrief } from './mcp-director'
import { calendar, reviewTraining, todayBrief } from './mcp-coach'
import type { TrainingPlan } from '../lib/indoor/weekly-plan'

const plan: TrainingPlan = {
  goal: 'ftp', minutes: 45, rides: 3, days: [0, 2, 4], startsOn: '2026-12-01',
  eventDate: '2027-01-03', changes: [{ date: '2026-12-31', intensity: 'off' }],
}
const history = { asOf: new Date('2026-12-30T09:00:00').getTime(), rides: [] }
function edit(date: string, intensity: 'intervals' | 'automatic' | 'off') {
  return calendar({ name: 'ride_update_workout', args: { date, intensity, save: false } }, plan, history)
}

test('protects past days, event dates and the pre-event taper', () => {
  expect(() => edit('2026-12-29', 'off')).toThrow()
  expect(() => edit('2027-01-03', 'intervals')).toThrow()
  expect(() => edit('2027-01-02', 'intervals')).toThrow()
})

test('projects from Monday and preserves unrelated exceptions without mutating the plan', () => {
  const result = edit('2027-01-08', 'intervals')
  expect(result.days[0].date).toBe('2027-01-04')
  expect(result.days[4].intensity).toBe('intervals')
  expect(result.plan?.changes).toHaveLength(2)
  expect(edit('2026-12-31', 'automatic').plan?.changes).toEqual([])
  expect(plan.changes).toHaveLength(1)
})

test('coaching uses FTP only when known and honors days off', () => {
  expect(todayBrief(history, null).steps?.[0].startW).toBeUndefined()
  const step = todayBrief(history, null, 200).steps![0]
  expect(step.startW).toBe(step.startPct * 2)
  expect(todayBrief(history, edit('2026-12-30', 'off').plan).session).toBeNull()
})

test('training review splits the two weeks without counting a ride twice', () => {
  const rides = [0, 7].map(days => ({ clientId: String(days), movingS: 1800, distanceM: 12000,
    startedAt: new Date(history.asOf - days * 86400000).toISOString() }))
  const review = reviewTraining({ ...history, rides })
  expect(review.last7.minutes).toBe(30)
  expect(review.prior7.minutes).toBe(30)
  expect(review.last7.reviewed).toBe(0)
})

test('race report identifies the next GC position and an upcoming time trial', () => {
  const state = createStageRace({ size: 20, difficulty: 'amateur', mix: 'balanced', teammates: 2,
    user: { ftpW: 250, weightKg: 70, name: 'Rider' } }, 2, 123)
  const me = state.field.riders.find(r => r.isUser)!
  const leader = state.field.riders.find(r => !r.isUser)!
  state.done = 1
  for (const r of state.field.riders) state.gcTime[r.id] = r === me ? 1012 : r === leader ? 1000 : 1050
  const stage = { routeId: 'test', name: 'Hill', profile: [], distanceM: 10000 }
  const report = debrief({ clientId: 'test', name: 'Tour', kind: 'stage', state, initialState: state,
    config: {}, pending: [], updatedAt: 0, stages: [stage, { ...stage, format: 'itt' }] })
  expect(report.gc?.rival).toEqual({ name: leader.name, marginSeconds: 12, objective: 'catch' })
  expect(report.nextStage?.tactic).toContain('alone')
  expect(report.lastStage.place).toBeNull()
})

test('weekday budgets drive workouts, taper, and daily changes without mutating the defaults', () => {
  const request = { name: 'ride_set_availability', args: { availability: { mon: 20, wed: 20, fri: 30 }, save: false } } as const
  const result = calendar(request, plan, history)
  expect(plan.dayMinutes).toBeUndefined()
  expect(result.days[2].minutes).toBe(20)
  expect(result.days[4]).toMatchObject({ minutes: 30, intensity: 'recovery' })
  expect(todayBrief(history, result.plan, 200).steps?.reduce((sum,s) => sum + s.seconds, 0)).toBe(1200)
  const reset = calendar({ name: 'ride_set_availability', args: { availability: { wed: 'default' }, save: false } }, result.plan, history)
  expect(reset.days[2].minutes).toBe(45)
  expect(reset.days[4].minutes).toBe(30)
  expect(() => calendar({ name: 'ride_set_availability', args: { availability: { wed: 'off' }, save: false } }, plan, history)).toThrow()
})

test('all four 20-minute intensities fit the requested day', () => {
  for (const intensity of ['recovery', 'endurance', 'tempo', 'intervals'] as const) {
    const result = calendar({ name: 'ride_update_workout', args: { date: '2026-12-30', intensity, save: false } },
      { ...plan, minutes: 20 }, history)
    expect(result.days[2]).toMatchObject({ minutes: 20, intensity })
    expect(todayBrief(history, result.plan, 250).steps?.reduce((s,block) => s + block.seconds, 0)).toBe(1200)
  }
})
