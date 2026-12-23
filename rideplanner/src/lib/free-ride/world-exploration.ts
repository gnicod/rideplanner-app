import { progressChanged } from '../progress-events'
import { scopedKey } from '../access'
import type { CompiledWorld, Leg } from '../../../packages/terrae-worlds'
import type { WorldRide } from './world-ride'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

export interface Exploration {
  roads: Leg[]
  covered: number
  total: number
  /** Original network size used by existing jersey awards. */
  challengeTotal?: number
  visited: Set<string>
  savedLocally: boolean
}

// Sorted, non-overlapping intervals. Save only road IDs and distances,
// never the rider's location, speed, time or the planned itinerary.
function merge(roads: Leg[], incoming: Leg): Leg[] {
  const { road } = incoming
  let s0 = Math.min(incoming.s0, incoming.s1)
  let s1 = Math.max(incoming.s0, incoming.s1)
  if (s0 === s1) return roads
  const keep: Leg[] = []
  for (const old of roads) {
    if (old.road !== road || old.s1 < s0 || old.s0 > s1) {
      keep.push(old)
      continue
    }
    if (old.s0 <= s0 && old.s1 >= s1) return roads
    s0 = Math.min(old.s0, s0)
    s1 = Math.max(old.s1, s1)
  }
  keep.push({ road, s0, s1 })
  return keep.sort((a, b) => a.road.localeCompare(b.road) || a.s0 - b.s0)
}

export const explorationKey = (id: string) => scopedKey('rideplanner:explored:v1:' + id)

// A missing record never loads its map. Both the passport and the locker
// apply the same road bounds and union overlapping intervals before counting.
export function readExploration(storage: StorageLike | null, key: string, world: () => CompiledWorld) {
  let roads: Leg[] = []
  try {
    const raw = storage?.getItem(key)
    if (!raw) return roads
    const items: unknown = JSON.parse(raw)
    if (!Array.isArray(items)) return roads
    for (const item of items) {
      if (!Array.isArray(item)) continue
      const [road, a, b] = item
      if (typeof road !== 'string' || !Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b <= a) continue
      const limit = world().roads.get(road)?.track.total
      if (limit && b <= limit) roads = merge(roads, { road, s0: a, s1: b })
    }
  } catch {
    // A damaged record can be replaced when the next road is ridden.
  }
  return roads
}

export class WorldExploration {
  private roads: Leg[] = []
  private last?: number
  private dirty = false
  private savedLocally: boolean
  private readonly key: string
  private readonly total: number
  private readonly challengeTotal: number
  private readonly visited = new Set<string>()
  private readonly stops: { name: string; road: string; s: number }[] = []

  private readonly nav: WorldRide
  private readonly storage: StorageLike | null

  constructor(nav: WorldRide, storage: StorageLike | null) {
    this.nav = nav
    this.storage = storage
    const world = nav.graph.w
    this.key = explorationKey(world.def.id)
    this.total = 0
    this.challengeTotal = 0
    for (const { def, track } of world.roads.values()) {
      this.total += track.total
      if (def.id !== 'highroad' && !def.extension) this.challengeTotal += track.total
    }
    this.savedLocally = !!storage
    // A village can be reached from any road at the junction.
    for (const stop of world.def.stops) {
      for (const [road, { track }] of world.roads) {
        let best = 30
        let s = -1
        for (let i = 0; i < track.n; i++) {
          const d = Math.hypot(track.x[i] - stop.x, track.z[i] - stop.z)
          if (d >= best) continue
          best = d
          s = track.s[i]
        }
        if (s >= 0) this.stops.push({ name: stop.name, road, s })
      }
    }
    this.restore()
  }

  private restore() {
    for (const leg of readExploration(this.storage, this.key, () => this.nav.graph.w)) {
      this.roads = merge(this.roads, leg)
      this.discover(leg)
    }
  }

  private discover(leg: Leg) {
    let found: string | undefined
    for (const p of this.stops) {
      if (p.road !== leg.road || this.visited.has(p.name)) continue
      if (Math.min(leg.s0, leg.s1) <= p.s + 18 && Math.max(leg.s0, leg.s1) >= p.s - 18) {
        this.visited.add(p.name)
        found = p.name
      }
    }
    return found
  }

  sample(m: number, paused: boolean, onMovement?: (leg: Leg) => void) {
    const previous = this.last
    this.last = m
    // Never fill in distance before the first HUD sample, jumps or restarts.
    if (paused || previous === undefined || m <= previous || m - previous > 40) return
    let arrival: string | undefined
    for (const leg of this.nav.travelled(previous, m)) {
      if (leg.s0 !== leg.s1) onMovement?.(leg)
      const next = merge(this.roads, leg)
      if (next !== this.roads) this.dirty = true
      this.roads = next
      arrival = this.discover(leg) ?? arrival
    }
    return arrival
  }

  save() {
    if (!this.dirty || !this.storage) return
    try {
      // Merge progress from another ride tab before updating the device.
      this.restore()
      this.storage.setItem(this.key, JSON.stringify(this.roads.map(r => [r.road, r.s0, r.s1])))
      progressChanged()
      this.dirty = false
      this.savedLocally = true
    } catch {
      this.savedLocally = false
    }
  }

  snapshot(): Exploration {
    return {
      roads: this.roads,
      covered: this.roads.reduce((m, r) => m + r.s1 - r.s0, 0),
      total: this.total,
      challengeTotal: this.challengeTotal,
      visited: new Set(this.visited),
      savedLocally: this.savedLocally,
    }
  }
}
