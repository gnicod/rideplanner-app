import { expect, it } from 'vitest'
import { compiledWorld, routePoints, routeOrigin } from '../../../packages/terrae-worlds'
import { activityWorld, activityWorlds } from './activity-world'

const world = compiledWorld('catalunya')
const route = world.def.routes[0].id
const start = routeOrigin(world, route)
const points = routePoints(world, route).slice(0, 101).map(p => [p.lng, p.lat])

it('projects even a short recorded ride onto its saved world', () => {
  const map = activityWorld({ worldId: world.def.id, points: points.slice(0, 2) })
  expect(map?.world.def.id).toBe(world.def.id)
  expect(map?.ridden.split(' ')[0]).toBe(Math.round(start.x) + ',' + Math.round(start.z))
})

it('identifies an older track on the virtual roads and marks its finish', () => {
  const map = activityWorld({ points })
  expect(map?.world.def.id).toBe(world.def.id)
  expect(map?.ridden.split(' ')).toHaveLength(points.length)
  expect(map?.ridden.split(' ').at(-1)).toBe(Math.round(map!.rider.x) + ',' + Math.round(map!.rider.z))
})

it('does not infer a world from proximity or a stationary sample', () => {
  expect(activityWorld({ points: [points[0], points[0]] })).toBeNull()
  expect(activityWorld({ points: [...points, [world.def.lng + .04, world.def.lat + .02]] })).toBeNull()
  expect(activityWorld({ worldId: 'missing', points: [] })).toBeNull()
})

it('separates the maps of a journey at the border', () => {
  const next = compiledWorld('alps')
  const leg = routePoints(next, next.def.routes[0].id).slice(0, 101).map(p => [p.lng, p.lat])
  const maps = activityWorlds({ journey: true, points: [...points, ...leg] })
  expect(maps.map(m => m.world.def.id)).toEqual(['catalunya', 'alps'])
})
