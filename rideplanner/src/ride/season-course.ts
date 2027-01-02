import { proEvent } from '../lib/race/pro-series'
import { profilePairs } from '../lib/race/stage-race'
import { riderFrom } from '../lib/ride-time'
import { grandStages, GRAND_TOURS } from './grand-tours'
import { proStage } from './pro-courses'
import { scenicRoute } from './scenic-routes'
import { tourCourse, WORLD_TOURS, type TourCourse } from './scenic-tours'
import type { Fixture } from './season-calendar'
import type { Season } from './season'

export function seasonCourse(f: Fixture, minutes: Season['minutes'], weightKg: number, ftpW: number, routeId?: string) {
  const rider = riderFrom({ weightKg, ftpW }, { effort: 'race' })
  const event = proEvent(f.slug, f.compact)
  const day = f.stage - 1
  const course = routeId ? tourCourse(routeId) : event
    ? proStage(WORLD_TOURS, event, day, minutes, rider)
    : grandStages(GRAND_TOURS.find(t => t.id === f.slug)!, minutes, rider)[day]
  if (!course) throw Error('Season course missing')
  return course
}

export function seasonRoute(course: TourCourse) {
  const route = scenicRoute(course)
  const profile = profilePairs(route.elevationData)
  const gain = route.elevationData.reduce((sum, p, i, a) => sum + (i ? Math.max(0, p.elevation - a[i - 1].elevation) : 0), 0)
  return { route, profile, gain: Math.round(gain) }
}
