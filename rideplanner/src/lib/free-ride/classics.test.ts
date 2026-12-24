import { describe, expect, it } from 'vitest'
import { buildTrack, gradeAt, localProjection } from '@terrae/engine/routes'
import { compiledWorld, livingPlan, routeLegs, routePoints, WorldGraph } from '../../../packages/terrae-worlds'
import { tourCourse } from '../../ride/scenic-tours'
import { AroundLeg, readJournal } from './around-world'
import { LEG_METRES } from './around-distance'
import { WorldRide } from './world-ride'

describe.each([
  { id: 'ardennaise', stages: ['stockeu', 'pass', 'huy'], metres: [1100, 1600, 1300], mean: [12.5, 9.4, 9.6], peak: [20, 20, 19], peakAt: [684, 1144, 916] },
  { id: 'flandrienne', stages: ['koppenberg', 'pass', 'paterberg'], metres: [600, 2200, 360], mean: [11.6, 4, 12.9], peak: [22, 11.6, 20.3], peakAt: [296, 836, 244] },
])('$id', ({ id, stages, metres, mean, peak, peakAt }) => {
  const w = compiledWorld(id)
  it('matches race distances and grades after the simulator resamples the road', () => {
    for (const [i, stage] of stages.entries()) {
      const course = tourCourse('world-' + id + '-' + stage)!
      const points = routePoints(w, stage)
      expect(course.format).toBe('itt')
      expect(course.km * 1000).toBeCloseTo(metres[i], 6)
      expect(course.climbGrade).toBeCloseTo(mean[i], 6)
      expect(course.peakGrade).toBeCloseTo(peak[i], 6)

      // Same projection and 25 m grade window as the HUD and ride physics.
      const track = buildTrack(points, localProjection(points[0].lng, points[0].lat), { profiled: true, cornerM: 0 })!
      expect(track.total).toBeCloseTo(metres[i], 6)
      expect(100 * track.y[track.n - 1] / track.total).toBeCloseTo(mean[i], 6)
      const grades = Array.from({ length: metres[i] }, (_, d) => 100 * gradeAt(track, d))
      expect(grades[peakAt[i]]).toBeCloseTo(peak[i], 6)
      expect(Math.max(...grades)).toBeCloseTo(peak[i], 6)
      expect(Math.min(...grades)).toBeLessThan(mean[i] - 1)
    }
  })

  it('joins the approach and summit roads without shifting any climb samples', () => {
    const graph = new WorldGraph(w)
    for (const { ports } of graph.junctions) {
      const positions = ports.map(({ road, s }) => {
        const { track: t } = w.roads.get(road)!
        const i = t.s.indexOf(s)
        return [t.x[i], t.y[i], t.z[i]]
      })
      for (const p of positions) p.forEach((v, i) => expect(v).toBeCloseTo(positions[0][i], 6))
    }
  })

  it('connects each stage continuously and rides the three summits uphill in order', () => {
    const climbs = routeLegs(w, 'signature').filter(l => w.roads.get(l.road)!.def.elevationsM)
    expect(climbs).toEqual(stages.flatMap(stage => routeLegs(w, stage)))
    expect(livingPlan(w, 0).some(p => p.monument)).toBe(true)
    for (const stage of ['signature', ...w.def.routes.map(r => r.id)]) {
      const points = routePoints(w, stage)
      expect(points.length).toBeGreaterThan(50)
      expect(points.slice(1).every((p, i) => p.distance - points[i].distance < 8.01 &&
        Math.abs(p.elevation - points[i].elevation) < 1.8)).toBe(true)
    }
    for (const dir of [1, -1] as const) {
      const leg = new AroundLeg({ ...readJournal(null), id, dir }, null)
      expect(Math.round(leg.initialPoints.at(-1)!.distance)).toBe(LEG_METRES[id][dir === 1 ? 0 : 1])
    }
  })
})

it('aligns the cobbled sectors with the ridden path, including a partial descent', () => {
  const w = compiledWorld('flandrienne')
  const ride = new WorldRide(w, 'signature')
  const sectors = ride.surfaces()
  expect(sectors).toHaveLength(3)
  expect(sectors.map(s => Math.round(s.endDistance - s.startDistance))).toEqual([600, 1500, 360])
  expect(new WorldRide(compiledWorld('ardennaise'), 'signature').surfaces()).toEqual([])
  ride.plan = { legs: [{ road: 'pass', s0: 1000, s1: 400 }] }
  expect(ride.surfaces()[0]).toMatchObject({ startDistance: 0, surface: 'cobbles' })
  expect(ride.surfaces()[0].endDistance).toBeCloseTo(300, 6)
  ride.plan = { legs: [{ road: 'pass', s0: 0, s1: 400 }] }
  expect(ride.surfaces()).toEqual([])
})
