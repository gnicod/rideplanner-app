import { scopedKey } from '../access'
import { routeLegs, type CompiledWorld } from '../../../packages/terrae-worlds'
import type { Exploration } from './world-exploration'

export const GHOST_OPTION = 'rideplanner:ghost:climb:v1'
export function ghostEnabled(store: Pick<Storage,'getItem'> | null) {
  try { return store?.getItem(scopedKey(GHOST_OPTION)) === 'on' } catch { return false }
}

// One road book per group of regions. Each stop starts a real playable stage.
export const journeys = [
  ['jura', 'alps', 'dolomites', 'tuscany', 'provence'],
  ['atlantic', 'asturias', 'pyrenees', 'catalunya', 'canaries'],
  ['dales', 'norway', 'iceland', 'rockies', 'utah'],
  ['mexico', 'peru', 'patagonia', 'newzealand', 'outback'],
  ['japan', 'china', 'bali', 'cappadocia'],
  ['lapland', 'sweden', 'scotland', 'jordan', 'egypt'],
  ['vietnam', 'nepal', 'greece', 'cape', 'rio'],
  ['ardennaise', 'flandrienne'],
]

export function stagePercent(world: CompiledWorld, route: string, roads: Exploration['roads']) {
  let total = 0, travelled = 0
  for (const { road, s0, s1 } of routeLegs(world, route)) {
    const lo = Math.min(s0, s1), hi = Math.max(s0, s1)
    total += hi - lo
    // Exploration already merges overlapping intervals, in either direction.
    for (const part of roads) if (part.road === road) {
      travelled += Math.max(0, Math.min(hi, part.s1) - Math.max(lo, part.s0))
    }
  }
  if (total <= 0 || !travelled) return 0
  return total - travelled <= Math.min(2, total * .01) ? 100 : Math.min(99, Math.floor(100 * travelled / total))
}

export function dailyRide(world: CompiledWorld, progress: Exploration, date: Date) {
  const offset = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000)
  const routes = world.def.routes.filter(r => !r.legs.some(l => l.road === 'secret' || l.road === 'hidden'))
  const fresh = routes.filter(r => stagePercent(world, r.id, progress.roads) < 100)
  const pool = fresh.length ? fresh : routes
  return pool.length ? pool[((offset % pool.length) + pool.length) % pool.length].id : undefined
}
