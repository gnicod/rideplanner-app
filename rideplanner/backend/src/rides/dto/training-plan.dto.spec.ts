import 'reflect-metadata'
import { validateSync } from 'class-validator'
import { TrainingPlanDto } from './training-plan.dto'

const validate = (dayMinutes?: number[]) => validateSync(Object.assign(new TrainingPlanDto(), {
  goal: 'ftp', minutes: 20, days: [0, 2, 4], rides: 3, startsOn: '2026-12-28', dayMinutes,
}))

it('accepts default-only or seven weekday session durations', () => {
  expect(validate()).toEqual([])
  expect(validate([20, 0, 30, 0, 45, 0, 60])).toEqual([])
})
it('rejects invalid weekday durations and incomplete lists', () => {
  expect(validate([20, 30])).toHaveLength(1)
  expect(validate([15, 0, 30, 0, 45, 0, 60])).toHaveLength(1)
})
