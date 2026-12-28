import { safeCallback } from './oauth.controller'
import { changePlan, execute } from './tools'
import type { DataSource } from 'typeorm'

it('accepts HTTPS and local loopback callbacks only', () => {
  for (const uri of ['https://assistant.example/cb', 'http://127.0.0.1:8080', 'http://[::1]:4000/finish']) {
    expect(safeCallback(uri)).toBe(true)
  }
  for (const uri of ['http://example.org','https://user@evil.example','https://example.org/#x','javascript:alert(1)','http://localhost.evil.example','https://example.org?code=x']) {
    expect(safeCallback(uri)).toBe(false)
  }
})

it('preserves weekday limits and other overrides when editing a day', () => {
  const args = { goal: 'ftp', availability: { mon: 20, fri: 45 }, rides: 2, minutes: 30, startsOn: '2026-12-28', save: false }
  const plan = changePlan(null, 'ride_plan_week', args)
  const updated = changePlan(plan, 'ride_set_availability', { availability: { wed: 30 }, save: true })
  const day = { date: '2026-12-30', intensity: 'tempo' }
  const edited = changePlan(updated, 'ride_update_workout', { ...day, save: true })
  expect(edited.dayMinutes).toEqual([20,0,30,0,45,0,0])
  expect(edited.changes).toEqual([day])
  expect(plan.days).toEqual([0,4])
  expect(() => changePlan(plan, 'ride_set_availability', { availability: { fri: 'off' }, save: true })).toThrow()
  expect(() => changePlan(plan, 'ride_update_workout', { ...day, date: '2026-02-31', save: true })).toThrow()
})

it('rejects write attempts and supplied account ids before querying data', async () => {
  const db = {} as DataSource
  await expect(execute(db, 'a', false, 'ride_set_event', { date: null, save: true })).rejects.toThrow('Invalid arguments')
  await expect(execute(db, 'a', true, 'ride_get_week', { owner: 'b' })).rejects.toThrow('Invalid arguments')
})
