import { expect, it } from 'vitest'
import { compiledWorld, livingPlan, routeLegs, routePoints, WorldGraph } from '../../../packages/terrae-worlds'
import { tourCourse } from '../../ride/scenic-tours'
import { WorldRide } from './world-ride'
import { WorldExploration } from './world-exploration'
import { challenge } from './passport'

const jura = compiledWorld('jura')
const graph = new WorldGraph(jura)

it('connects each Revermont destination to the original circuit in both directions', () => {
  const lake = graph.nearest(-810, 1290)
  for (const stop of jura.def.stops.filter(s => s.stamp)) {
    const target = graph.nearest(stop.x, stop.z)
    expect(target.d).toBeLessThan(2)
    expect(graph.route({ ...lake, dir: 1 }, target)).toBeTruthy()
    expect(graph.route({ ...target, dir: -1 }, lake)).toBeTruthy()
  }
  for (const road of ['poupet', 'vignoble']) {
    const marks = graph.marks.get(road)!
    expect(marks[0].s).toBe(0)
    expect(marks.at(-1)?.s).toBe(graph.total(road))
  }
  const [approach] = routeLegs(jura, 'revermont')
  const fork = graph.marks.get(approach.road)!.find(turn => turn.s === approach.s1)!
  const choices = graph.choices(fork.j, { road: approach.road, s: fork.s, dir: 1 })
  expect(choices.straight?.road).toBe('vignoble')
  expect(choices.left?.road).toBe('poupet')
})

it('ends the time trial beside the summit stamp and continues over the top on the full ride', () => {
  const summit = jura.def.stops.find(s => s.name === 'Mont Poupet')!
  const finish = routeLegs(jura, 'poupet')[0]
  expect(finish.s1).toBe(graph.nearest(summit.x, summit.z).s)
  const ascent = routePoints(jura, 'poupet')
  expect(Math.round(ascent.at(-1)!.elevation)).toBe(853)
  expect(tourCourse('world-jura-poupet')).toMatchObject({ format: 'itt', ascentM: 326 })
  const full = routePoints(jura, 'revermont')
  expect(tourCourse('world-jura-revermont')?.km).toBeCloseTo(16.38, 2)
  expect(full.at(-1)!.elevation).toBeLessThan(730)
  expect(full.every((p,i) => !i || p.distance-full[i-1].distance < 8.1)).toBe(true)
})

it('awards all three stops without moving the migration or increasing the jersey target', () => {
  const record = new WorldExploration(new WorldRide(jura, 'revermont'), null)
  for (let m = 0; m < 16380; m += 20) record.sample(m, false)
  const progress = record.snapshot()
  expect([...progress.visited]).toEqual(expect.arrayContaining(['Château-Chalon', 'Salins-les-Bains', 'Mont Poupet']))
  expect(challenge(progress)).toEqual({ earned: true, km: 10, stamps: 3 })
  expect(Math.round(routePoints(jura, 'loop').at(-1)!.distance)).toBe(26918)
  for (const week of [0, 5, 23]) {
    const plan = livingPlan(jura, week)
    expect(plan.find(p => p.scale === 'rare')).toMatchObject({ road: 'ridge', s: 3474, kind: 'migration' })
    expect(plan.filter(p => p.kind === 'paragliders' && p.road === 'poupet')).toHaveLength(1)
  }
})
