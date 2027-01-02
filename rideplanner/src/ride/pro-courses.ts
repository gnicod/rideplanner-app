import { compiledWorld, itineraryId, legsXZ, routeLegs, STEP_M, WorldGraph, type Leg } from '../../packages/terrae-worlds'
import { MAX_SPEED_MS, riderFrom, segmentSpeed, type Rider } from '../lib/ride-time'
import { PRO_SERIES, proEvent, type Finale, type ProEvent } from '../lib/race/pro-series'
import type { TourCourse } from './scenic-tours'
import type { StageRaceDuration } from './world-stage-races'

type Regions = readonly { world: string, stages: TourCourse[] }[]

// Build backwards from the line. A shorter ride drops approach kilometres,
// keeping the same final road, direction, gradients and landmark. Integrate
// power in the racing direction, including when tracing down a steep climb.
function approach(finish: Finale, seconds: number, rider: Rider) {
  const w = compiledWorld(finish.world, finish.road)
  const road = w.roads.get(finish.road)!
  const index = Math.round(finish.at * (road.track.n - 1))
  const graph = new WorldGraph(w)
  let start = { road: finish.road, s: road.track.s[index], dir: finish.dir === 1 ? -1 as const : 1 as const }
  const closing: Leg[] = []
  if (finish.world === 'flandrienne' && finish.road === 'spur') {
    // Trace backwards over the Paterberg, down Paterbergstraat in the
    // racing direction, then back over the Oude Kwaremont. Use the
    // junctions of the two authored loops so the descent joins exactly.
    const [south, spur, ridge, descent] = routeLegs(w, 'link')
    const [approach, climb, north] = routeLegs(w, 'secret')
    for (const { road, s0, s1 } of [spur, south, descent, { ...north, s1: ridge.s1 }, climb])
      closing.push({ road, s0: s1, s1: s0 })
    start = { road: 'south', s: approach.s1, dir: -1 }
  }
  const route = graph.walk(start, seconds * MAX_SPEED_MS + 1000)
  const legs: Leg[] = []
  for (const leg of closing.concat(route.legs)) {
    const t = w.roads.get(leg.road)!.track
    const a = Math.min(t.n - 1, Math.round(leg.s0 / STEP_M))
    const b = Math.min(t.n - 1, Math.round(leg.s1 / STEP_M))
    const step = Math.sign(b - a)
    if (!step) continue
    for (let i = a; i !== b; i += step) {
      const j = i + step
      const length = Math.hypot(t.x[j] - t.x[i], t.z[j] - t.z[i])
      if (length < .5) continue
      seconds -= length / segmentSpeed(rider, (t.y[i] - t.y[j]) / length)
      // A low-power rider may need more than the chosen time just
      // for the final rise. Start at its foot and show the actual ETA.
      const protectClimb = leg.road === finish.road && road.def.elevationsM && step < 0 && j > 0
      if (seconds <= 0 && !protectClimb) {
        legs.push({ road: leg.road, s0: j * STEP_M, s1: a * STEP_M })
        return itineraryId(w, legs.reverse())
      }
    }
    legs.push({ road: leg.road, s0: b * STEP_M, s1: a * STEP_M })
  }
  throw Error('Incomplete race approach in ' + finish.world + '/' + finish.road)
}

// Store the actual sample indices so training and resuming still work
// after a change of power, weight or target duration.
export function proCourse(regions: Regions, id: string): TourCourse | undefined {
  const match = /^world-([a-z]+)-cup-([a-z-]+)-(d?)(\d+)-(path\..+)$/.exec(id)
  if (!match) return
  const [, world, slug, edition, day, route] = match
  // Numeric-only course IDs predate the full weeks. A saved stage 2
  // must still resolve to its original road and time-trial format.
  const event = proEvent(slug, !edition)
  if (!event) return
  const finale = event.finales[Number(day) - 1]
  const region = regions.find(r => r.world === world)
  if (!region || finale?.world !== world) return
  const w = compiledWorld(world, route)
  const legs = routeLegs(w, route)
  if (!legs.length || legs.at(-1)?.road !== finale.road) return
  const road = w.roads.get(finale.road)!.def.name
  const name = event.name + ' · ' + (event.finales.length > 1 ? day + ' · ' : '') + road
  let stats: { km: number, ascentM: number } | undefined
  function measure() {
    if (stats) return stats
    const points = legsXZ(w, legs)
    let ascent = 0
    for (let i = 1; i < points.length; i++) ascent += Math.max(0, points[i].y - points[i - 1].y)
    return stats = { km: points.at(-1)!.m / 1000, ascentM: Math.round(ascent) }
  }
  return {
    id, name, style: region.stages[0].style, landscape: 'massif', heights: [],
    lat: w.def.lat, lng: w.def.lng, format: finale.terrain === 'tt' ? 'itt' : 'road',
    world: { id: world, route, raceRoad: true },
    get km() { return measure().km },
    get ascentM() { return measure().ascentM },
  }
}

export function proStage(regions: Regions, event: ProEvent, index: number, minutes: StageRaceDuration, rider: Rider) {
  const finish = event.finales[index]
  const route = approach(finish, minutes * 60, rider)
  const fullWeek = event.kind === 'stage' && event.finales.length === proEvent(event.slug)?.finales.length
  const day = (fullWeek ? 'd' : '') + (index + 1)
  return proCourse(regions, 'world-' + finish.world + '-cup-' + event.slug + '-' + day + '-' + route)!
}

export function proStages(regions: Regions, event: ProEvent, minutes: StageRaceDuration = 30,
  rider = riderFrom(null, { effort: 'race' })) {
  return event.finales.map((_, i) => proStage(regions, event, i, minutes, rider))
}

export function worldRaceCourses(regions: Regions, world: string, minutes: StageRaceDuration) {
  const rider = riderFrom(null, { effort: 'race' })
  return PRO_SERIES.flatMap(event => event.finales.flatMap((f, i) =>
    f.world === world ? [proStage(regions, event, i, minutes, rider)] : []))
}
