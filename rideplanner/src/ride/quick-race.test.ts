import { expect, it } from 'vitest'
import { riderFrom } from '../lib/ride-time'
import { MAX_STAGES } from '../lib/race/stage-race'
import { quickCourses } from './quick-race'
import { WORLD_TOURS, tourCourse } from './scenic-tours'
import { scenicRoute } from './scenic-routes'
import { stageMinutes } from './world-stage-races'

const rider = riderFrom(null, { effort: 'race' })

it('builds a full tour from the last region and keeps every stage addressable', () => {
  const stages = quickCourses(WORLD_TOURS.length - 1, MAX_STAGES, 30, rider)
  expect(new Set(stages.map(s => s.id)).size).toBe(MAX_STAGES)
  expect(stages[5].world?.id).toBe(WORLD_TOURS[0].world)
  for (const stage of stages) expect(tourCourse(stage.id)).toBe(stage)
  expect(() => quickCourses(0, MAX_STAGES + 1, 30, rider)).toThrow()
})

it.each([60, 90] as const)('supports a %i minute one-day race', minutes => {
  const stages = quickCourses(0, 1, minutes, rider)
  expect(stages).toHaveLength(1)
  expect(Math.abs(stageMinutes(scenicRoute(stages[0]).elevationData, rider) - minutes)).toBeLessThan(0.25)
})
