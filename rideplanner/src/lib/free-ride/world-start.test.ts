import { expect, it } from 'vitest'
import { compiledWorld } from '../../../packages/terrae-worlds'
import { hrefFor, parseHash } from '../../ride/use-hash-route'
import { scenicRoute } from '../../ride/scenic-routes'
import { WORLD_RIDES } from '../../ride/scenic-tours'
import { WorldRide } from './world-ride'

const world = compiledWorld('catalunya')
const route = WORLD_RIDES.find(r => r.world?.id === world.def.id)!
const road = world.def.roads[0].id
const track = world.roads.get(road)!.track
const index = Math.floor(track.n / 2)

for (const dir of [1, -1] as const) {
  it('starts on the selected sample in direction ' + dir + ' after reloading the link', () => {
    const start = { road, s: track.s[index], dir }
    const link = { name: 'route', id: route.id, start } as const
    expect(parseHash(hrefFor(link))).toEqual(link)
    const ride = new WorldRide(world, undefined, start)
    expect(ride.origin).toEqual({ x: track.x[index], z: track.z[index] })
    const leg = ride.plan.legs[0]
    expect(leg.s0).toBe(start.s)
    expect(Math.sign(leg.s1 - leg.s0)).toBe(dir)
    const points = scenicRoute(route, start).elevationData!
    expect(points[0].distance).toBe(0)
    expect(points[0].elevation).toBe(track.y[index])
    expect(points[1].elevation).toBe(track.y[index + dir])
    expect(points.slice(0, 3)).toEqual(ride.points().slice(0, 3))
    expect(ride.travelled(0, 50)[0].s0).toBe(start.s)
  })
}

it('keeps quick ride unchanged for stale or invalid start links', () => {
  const ordinary = new WorldRide(world)
  expect(new WorldRide(world, undefined, { road: 'missing', s: 100, dir: 1 }).plan).toEqual(ordinary.plan)
  expect(new WorldRide(world, undefined, { road, s: 1, dir: -1 }).origin).toEqual(ordinary.origin)
  expect(parseHash('#/route/world-catalunya-free?road=a&s=12&dir=0')).toEqual({ name: 'route', id: route.id })
})
