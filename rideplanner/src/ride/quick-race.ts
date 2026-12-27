import { MAX_STAGES } from '../lib/race/stage-race'
import type { Rider } from '../lib/ride-time'
import { regionalStages } from './regional-stages'
import { WORLD_TOURS, type TourCourse } from './scenic-tours'
import { STAGE_RACE_DURATIONS } from './world-stage-races'

export const QUICK_MINUTES = [...STAGE_RACE_DURATIONS, 60, 90] as const

/** Keep the same persistent path IDs as regional races. Longer tours visit
 * neighbouring entries in the library, with five different starts per world. */
export function quickCourses(first: number, count: number, minutes: typeof QUICK_MINUTES[number], rider: Rider) {
  if (!WORLD_TOURS[first] || !Number.isInteger(count) || count < 1 || count > MAX_STAGES) {
    throw new RangeError('Invalid course selection')
  }
  const stages: TourCourse[] = []
  for (let i = 0; stages.length < count; i++) {
    const world = WORLD_TOURS[(first + i) % WORLD_TOURS.length]
    stages.push(...regionalStages(world, minutes, rider))
  }
  return stages.slice(0, count)
}
