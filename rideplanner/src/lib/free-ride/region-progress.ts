import { progressChanged } from '../progress-events'
import type { CompiledWorld } from '../../../packages/terrae-worlds'
import type { Exploration } from './world-exploration'
import type { ClimbSplit } from '../indoor/climb-records'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
interface Summit {
  key: string
  name: string | null
  gain: number
  time: number
  trainer: boolean
}

function shelf(world: string, account: string) {
  return 'rideplanner:summits:v1:' + encodeURIComponent(world) + '/' + encodeURIComponent(account)
}

export function summits(storage: StorageLike | null, world: string, account: string): Summit[] {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(shelf(world, account)) ?? '[]')
    if (!Array.isArray(saved)) return []
    return saved.filter((v): v is Summit => v && typeof v.key === 'string' &&
      (typeof v.name === 'string' || v.name === null) && Number.isFinite(v.gain) &&
      v.gain >= 0 && typeof v.trainer === 'boolean' && Number.isFinite(v.time) && v.time > 0)
      .sort((a, b) => b.gain - a.gain).slice(0, 40)
  } catch {
    return []
  }
}

/** Only the existing crossing detector may award a summit. Index the
 * best time it validated, including any earlier result on the device. */
export function saveSummit(storage: StorageLike | null, world: string, account: string, trainer: boolean, split: ClimbSplit) {
  if (!split.finish || !split.time || !storage || !split.persistent) return false
  const { key, name, gain } = split.climb
  const entries = summits(storage, world, account)
  const prev = entries.find(e => e.trainer === trainer && e.key === key)
  const time = Math.min(split.time, split.best ?? Infinity, prev?.time ?? Infinity)
  if (prev?.time === time) return true
  const next = entries.filter(e => e !== prev)
  next.push({ key, name, gain, time, trainer })
  try {
    storage.setItem(shelf(world, account), JSON.stringify(next.sort((a, b) => b.gain - a.gain).slice(0, 40)))
    progressChanged()
    return true
  } catch {
    return false
  }
}

export function regionProgress(world: CompiledWorld, progress: Exploration) {
  const roads = Array.from(world.roads, ([id, { def, track }]) => {
    const metres = progress.roads.reduce((n, leg) => leg.road === id ? n + leg.s1 - leg.s0 : n, 0)
    const left = Math.max(0, track.total - metres)
    // Allow a wheel length at either endpoint, and never round an
    // incomplete road up to 100 percent.
    const complete = metres > 0 && left <= Math.min(2, track.total * .01)
    return { id, name: def.name, complete, left, percent: complete ? 100 : Math.floor(100 * metres / track.total) }
  })
  const stops = world.def.stops.filter(s => s.viewpoint)
  const views = stops.filter(s => progress.visited.has(s.name)).length
  const completed = roads.filter(r => r.complete).length
  const goal = Math.min(3, roads.length)
  const next = roads.filter(r => !r.complete).sort((a, b) => a.left - b.left)[0]
  return { roads, completed, goal, next, views, viewpoints: stops.length,
    earned: completed >= goal && views === stops.length,
    percent: completed === roads.length ? 100 : Math.min(99, Math.floor(100 * progress.covered / Math.max(progress.total, 1))) }
}
