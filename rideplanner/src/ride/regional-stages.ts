import { compiledWorld, itineraryId, legsXZ, routeLegs, STEP_M, WorldGraph, type Heading, type Leg } from '../../packages/terrae-worlds'
import { MAX_SPEED_MS, segmentSpeed, type Rider } from '../lib/ride-time'
import type { TourCourse } from './scenic-tours'
import type { StageRaceDuration } from './world-stage-races'

export const REGIONAL_STAGE_COUNT = 5
type Region = { world: string; stages: TourCourse[] }

// Keep the actual road samples in the ID. Practice rides and resumed races must
// resolve the same course even after the rider's power or weight changes.
const courses = new Map<string, TourCourse>()
export function regionalCourse(region: Region, id: string): TourCourse | undefined {
  const cached = courses.get(id)
  if (cached) return cached
  const match = /^world-([a-z]+)-day([1-5])-(path\..+)$/.exec(id)
  if (!match || match[1] !== region.world) return
  const route = match[3]
  const w = compiledWorld(region.world)
  const legs = routeLegs(w, route)
  if (!legs.length) return
  const course: TourCourse = {
    id, name: w.roads.get(legs[0].road)!.def.name,
    style: region.stages[0].style, landscape: 'massif', heights: [],
    lat: w.def.lat, lng: w.def.lng, format: match[2] === '3' ? 'itt' : 'road',
    world: { id: region.world, route },
    get km() { return legsXZ(w, legs).at(-1)!.m / 1000 },
  }
  courses.set(id, course)
  return course
}

function timedPath(graph: WorldGraph, road: string, minutes: number, rider: Rider) {
  const track = graph.w.roads.get(road)!.track
  const uphill = track.y[0] <= track.y[track.n - 1]
  const start: Heading = { road, s: uphill ? 0 : track.total, dir: uphill ? 1 : -1 }
  const target = minutes * 60
  const walk = graph.walk(start, target * MAX_SPEED_MS + 1000)
  const legs: Leg[] = []
  let seconds = 0
  let gain = 0
  for (const leg of walk.legs) {
    const points = legsXZ(graph.w, [leg])
    const direction = Math.sign(leg.s1 - leg.s0)
    for (let i = 1; i < points.length; i++) {
      const rise = points[i].y - points[i - 1].y
      const distance = points[i].m - points[i - 1].m
      gain += Math.max(0, rise)
      seconds += distance / segmentSpeed(rider, rise / distance)
      if (seconds >= target) {
        // The last sample may sit just beyond the regular four-metre grid.
        const last = graph.w.roads.get(leg.road)!.track.n - 1
        const first = Math.min(last, Math.round(leg.s0 / STEP_M))
        legs.push({ ...leg, s1: (first + direction * i) * STEP_M })
        return { route: itineraryId(graph.w, legs), gain }
      }
    }
    if (points.length > 1) legs.push(leg)
  }
  throw new Error(`Incomplete stage in ${graph.w.def.id} on ${road}`)
}

/** Five distinct departures. Save the two biggest climbing days for the finale. */
export function regionalStages(region: Region, minutes: StageRaceDuration | 60 | 90, rider: Rider) {
  const graph = new WorldGraph(compiledWorld(region.world))
  const paths = [...graph.w.roads.values()]
    .sort((a, b) => b.track.total - a.track.total)
    .slice(0, REGIONAL_STAGE_COUNT)
    .map(({ def }) => timedPath(graph, def.id, minutes, rider))
    .sort((a, b) => a.gain - b.gain)
  return [0, 2, 1, 3, 4].map((index, i) =>
    regionalCourse(region, `world-${region.world}-day${i + 1}-${paths[index].route}`)!)
}
