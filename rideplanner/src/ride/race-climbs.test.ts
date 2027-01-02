import { expect, it } from 'vitest'
import { buildTrack, gradeAt, localProjection } from '@terrae/engine/routes'
import { compiledWorld, routeLegs } from '../../packages/terrae-worlds'
import { buildCourse, CELL_M } from '../lib/race/course'
import { proEvent } from '../lib/race/pro-series'
import { profileFromTrack } from '../lib/race/race-view'
import { riderFrom } from '../lib/ride-time'
import { proStages } from './pro-courses'
import { WORLD_TOURS } from './scenic-tours'
import { scenicRoute } from './scenic-routes'

const climbs: [string, string, number, number, number, number?][] = [
  // Calendar entry, final road, length of the rise, gain and peak.
  ['ochre-week', 'willunga', 3000, 224, 11, 5],
  ['flandria-classic', 'grove', 600, 69.6, 22],
  ['harelbeke-hills', 'pass', 2200, 88, 11.6],
  ['ronde-bergen', 'spur', 360, 46.44, 20.3],
  ['liege-peaks', 'pass', 1600, 150.4, 20],
  ['ardenne-arrow', 'spur', 1300, 124.8, 19],
  ['vistula', 'grove', 1100, 137.5, 20],
  ['riviera-opener', 'poggio', 3700, 136.9, 8],
  ['strade-rosse', 'caterina', 1000, 0, 16],
  ['limburg-gold', 'cauberg', 800, 52, 12.8],
  ['basque-classic', 'murgil', 1800, 203.4, 21],
  ['maple-gp', 'montagne', 376, 37.5, 13],
  ['royal-hill', 'houde', 1800, 144, 10],
]

it.each(climbs)('rides the complete uphill road and matches AI to rider on %s', (slug, road, length, gain, peak, day) => {
  const event = proEvent(slug)!
  for (const minutes of [20, 30, 45] as const) {
    const stage = proStages(WORLD_TOURS, event, minutes).at(day ? day - 1 : -1)!
    const { id, route, raceRoad } = stage.world!
    const w = compiledWorld(id, route)
    const last = routeLegs(w, route).at(-1)!
    const t = w.roads.get(road)!.track
    expect(last).toEqual({ road, s0: 0, s1: t.total })
    if (gain) expect(Math.abs(t.y[length / 4] - t.y[0] - gain)).toBeLessThan(.45)
    const p = scenicRoute(stage).elevationData
    const track = buildTrack(p, localProjection(p[0].lng, p[0].lat), { profiled: true, cornerM: 0 })!
    const race = buildCourse(profileFromTrack(track, 0, 0), { raceRoad })
    const start = track.total - t.total
    let steepest = 0, error = 0
    for (let c = Math.ceil(start / CELL_M); c < race.grade.length; c++) {
      const d = Math.min(track.total, (c + .5) * CELL_M)
      error = Math.max(error, Math.abs(gradeAt(track, d) - race.grade[c]))
      steepest = Math.max(steepest, race.grade[c] * 100)
    }
    expect(error).toBeLessThan(1e-6)
    expect(Math.abs(steepest - peak)).toBeLessThan(.2)
    if (!compiledWorld(id).roads.has(road)) {
      expect(w).not.toBe(compiledWorld(id))
      // Check the approach actually meets the surveyed junction, then
      // retain each authored turn through the rider's projection.
      const offset = p.length - t.n
      expect(Math.abs(p[offset].distance - start)).toBeLessThan(.1)
      for (let j = 0; j < t.n; j += 20) {
        const [x, z] = localProjection(p[0].lng, p[0].lat).toLocal(p[offset + j].lng, p[offset + j].lat)
        const [x0, z0] = localProjection(p[0].lng, p[0].lat).toLocal(p[offset].lng, p[offset].lat)
        expect(x - x0).toBeCloseTo(t.x[j] - t.x[0], 3)
        expect(z - z0).toBeCloseTo(t.z[j] - t.z[0], 3)
      }
    }
  }
})

it('allows extra time at low power instead of cutting through the featured climb', () => {
  const rider = riderFrom({ weightKg: 100, ftpW: 90 }, { effort: 'race' })
  const course = proStages(WORLD_TOURS, proEvent('basque-classic')!, 20, rider)[0]
  const { id, route } = course.world!
  const w = compiledWorld(id, route)
  expect(routeLegs(w, route).at(-1)).toEqual({ road: 'murgil', s0: 0, s1: 2260 })
})
