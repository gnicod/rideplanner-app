// Leaving a planned route (founder, 2026-10-12): on a normal ride the rider MAY press Left or
// Right at a junction to go and explore; the planned route is left there and the ride goes on as
// a free ride from that junction (straight on again, more turns possible). No press: the planned
// route, as always; nothing waits. The planned route's junctions are read from the road graph
// (z13 tiles from /v1/world/roads, loaded a little ahead of the rider): a graph node on the route
// line where another road leaves it. The planned way on is the road whose bearing follows the
// route; left and right are read against it, as at a free ride's junction (turns.ts).

import type { ElevationPoint } from '../../types'
import { bearingDeg, metresBetween, RoadGraph, tileAt, turnDeg, type RoadsTile } from './road-graph'
import { aheadBearing, optionsAt, walkFrom, type Option, type WalkOptions } from './walk'
import { ANNOUNCE_M, FreeRidePath, MIN_REACT_M, sideChoices, type JunctionAhead, type Side, type TurnSource } from './turns'
import { FREE_RIDE_M } from './free-ride'

/** A graph node this close to the route line is on the route */
const ON_ROUTE_M = 6
/** Bearings along the route are read over this much of it */
const ROUTE_BEARING_M = 25
/** The planned way on must follow the route's bearing this closely, else the route left the graph there */
const PLANNED_MAX_DEG = 35
/** Road tiles are loaded this far ahead of the rider */
const LOAD_AHEAD_M = ANNOUNCE_M + 700
/** A press far from any junction looks this far ahead for one with that side road */
const SEARCH_M = 5_000
const CELL_M = 20

/** A junction of the planned route: where it is along the route and the ways off it per side */
export interface RouteJunction {
  /** Metres along the route from its start */
  atM: number
  node: number
  left: Option | null
  right: Option | null
}

type Fetch = (x: number, y: number) => Promise<RoadsTile | null>

/** Where the ride left the planned route, to which side, and the free ride from there */
interface Deviation {
  atM: number
  node: number
  side: Side
  path: FreeRidePath
}

/** The route as a line in metres from its start (lng, lat and distance per point) */
interface Line {
  lng: number[]
  lat: number[]
  d: number[]
}

/** The route's bearing over ROUTE_BEARING_M before (dir -1) or after (dir 1) the point at `m` metres */
function lineBearing(l: Line, m: number, dir: 1 | -1): number {
  const at = pointAt(l, m)
  const far = pointAt(l, m + dir * ROUTE_BEARING_M)
  return dir === 1 ? bearingDeg(at[0], at[1], far[0], far[1]) : bearingDeg(far[0], far[1], at[0], at[1])
}

function pointAt(l: Line, m: number): [number, number] {
  const n = l.d.length
  if (m <= l.d[0]) return [l.lng[0], l.lat[0]]
  if (m >= l.d[n - 1]) return [l.lng[n - 1], l.lat[n - 1]]
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (l.d[mid] <= m) lo = mid
    else hi = mid
  }
  const t = l.d[hi] > l.d[lo] ? (m - l.d[lo]) / (l.d[hi] - l.d[lo]) : 0
  return [l.lng[lo] + t * (l.lng[hi] - l.lng[lo]), l.lat[lo] + t * (l.lat[hi] - l.lat[lo])]
}

/**
 * The junctions of the planned route between `fromM` and `toM` (route metres), for the graph's
 * loaded tiles only (a node's every road is known once its tile is in). Roundabouts are left out
 */
export function routeJunctions(g: RoadGraph, l: Line, fromM: number, toM: number, grid = nodeGrid(g)): RouteJunction[] {
  const out: RouteJunction[] = []
  const seen = new Set<number>()
  for (let i = 1; i < l.d.length; i++) {
    if (l.d[i] < fromM) continue
    if (l.d[i - 1] > toM) break
    const aLng = l.lng[i - 1]
    const aLat = l.lat[i - 1]
    const bLng = l.lng[i]
    const bLat = l.lat[i]
    const segM = metresBetween(aLng, aLat, bLng, bLat)
    const kx = Math.cos((aLat * Math.PI) / 180) * 111_320
    const ky = 110_540
    // Every grid cell the segment runs through (plus a ring) holds the candidate nodes
    const steps = Math.max(1, Math.ceil(segM / CELL_M))
    const cand = new Set<number>()
    for (let s = 0; s <= steps; s++) {
      const lng = aLng + ((bLng - aLng) * s) / steps
      const lat = aLat + ((bLat - aLat) * s) / steps
      for (const n of grid.near(lng, lat)) cand.add(n)
    }
    for (const n of cand) {
      if (seen.has(n)) continue
      const tile = tileAt(g.lng[n], g.lat[n]).key
      if (!g.hasTile(tile)) continue
      // Distance to the segment, and where along it
      const px = (g.lng[n] - aLng) * kx
      const py = (g.lat[n] - aLat) * ky
      const dx = (bLng - aLng) * kx
      const dy = (bLat - aLat) * ky
      const len2 = dx * dx + dy * dy
      const t = len2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0
      if (Math.hypot(px - t * dx, py - t * dy) > ON_ROUTE_M) continue
      const atM = l.d[i - 1] + t * (l.d[i] - l.d[i - 1])
      if (atM < fromM || atM > toM) continue
      seen.add(n)
      const j = junctionAt(g, l, n, atM)
      if (j) out.push(j)
    }
  }
  return out.sort((a, b) => a.atM - b.atM)
}

/** The node `n` at `atM` along the route as a junction: its ways off the route per side, or null */
function junctionAt(g: RoadGraph, l: Line, n: number, atM: number): RouteJunction | null {
  const ways = g.at.get(n) ?? []
  if (ways.some(([w]) => g.ways[w].roundabout)) return null
  const inB = lineBearing(l, atM, -1)
  const outB = lineBearing(l, atM, 1)
  // Every way out a bike may take, but back along the route
  const exits = optionsAt(g, n, null)
    .map((o) => ({ take: o, ring: null, b: aheadBearing(g, o) }))
    .filter((e) => Math.abs(turnDeg(inB, e.b)) <= 155)
  if (exits.length < 2) return null
  let planned = exits[0]
  for (const e of exits) if (Math.abs(turnDeg(outB, e.b)) < Math.abs(turnDeg(outB, planned.b))) planned = e
  if (Math.abs(turnDeg(outB, planned.b)) > PLANNED_MAX_DEG) return null
  const c = sideChoices(exits, planned, inB)
  if (!c.left && !c.right) return null
  return { atM, node: n, left: c.left?.take ?? null, right: c.right?.take ?? null }
}

/** Graph nodes by 20 m cell, kept up to date as tiles come in */
function nodeGrid(g: RoadGraph) {
  const cells = new Map<string, number[]>()
  let done = 0
  const cellOf = (lng: number, lat: number) => {
    const k = Math.cos((lat * Math.PI) / 180) * 111_320
    return [Math.floor((lng * k) / CELL_M), Math.floor((lat * 110_540) / CELL_M)]
  }
  const sync = () => {
    for (; done < g.lng.length; done++) {
      const [x, y] = cellOf(g.lng[done], g.lat[done])
      const key = `${x}/${y}`
      const list = cells.get(key)
      if (list) list.push(done)
      else cells.set(key, [done])
    }
  }
  return {
    near(lng: number, lat: number): number[] {
      sync()
      const [x, y] = cellOf(lng, lat)
      const out: number[] = []
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) out.push(...(cells.get(`${x + dx}/${y + dy}`) ?? []))
      return out
    },
  }
}

/**
 * Turns off a planned route: Left / Right at its junctions, then a free ride from the junction
 * left by. Route metres are the rider's metres along the planned route (the world's distance)
 */
export class PlannedRideTurns implements TurnSource {
  private readonly g = new RoadGraph()
  private readonly line: Line
  private readonly fetch: Fetch
  private readonly grid: ReturnType<typeof nodeGrid>
  private readonly loading = new Map<string, Promise<boolean>>()
  private loadedTo = -Infinity
  private queue: Promise<unknown> = Promise.resolve()
  /** The junction left by, the side, and the free ride from it (its metres start at the junction) */
  private dev: Deviation | null = null
  version = 0

  constructor(points: readonly ElevationPoint[], fetch: Fetch) {
    const d0 = points[0]?.distance ?? 0
    this.line = { lng: points.map((p) => p.lng), lat: points.map((p) => p.lat), d: points.map((p) => p.distance - d0) }
    this.fetch = fetch
    this.grid = nodeGrid(this.g)
  }

  /** The last change, for revert: leaving the route (the state before it) or a turn on the free ride after */
  private last: { kind: 'leave'; dev: Deviation | null } | { kind: 'turn' } | null = null

  ridePath(): { path: FreeRidePath; atM: number } | null {
    return this.dev ? { path: this.dev.path, atM: this.dev.atM } : null
  }

  revert(): void {
    const l = this.last
    this.last = null
    if (!l) return
    if (l.kind === 'turn') this.dev?.path.revert()
    else this.dev = l.dev
    this.version++
  }

  /** Where the ride left the planned route (route metres) and to which side; null while it follows it */
  get left(): { atM: number; side: Side } | null {
    return this.dev ? { atM: this.dev.atM, side: this.dev.side } : null
  }

  private ensure: WalkOptions['ensure'] = async (lng, lat) => {
    const { x, y, key } = tileAt(lng, lat)
    if (this.g.hasTile(key)) return true
    let p = this.loading.get(key)
    if (!p) {
      p = this.fetch(x, y).then((t) => {
        if (t) this.g.addTile(t)
        else this.loading.delete(key)
        return !!t
      }, () => {
        this.loading.delete(key)
        return false
      })
      this.loading.set(key, p)
    }
    return p
  }

  /** Load the road tiles along the route from `riderM` to `toM`; true when a tile came in */
  private async load(riderM: number, toM: number): Promise<boolean> {
    const keys = new Map<string, [number, number]>()
    const l = this.line
    for (let i = 0; i < l.d.length; i++) {
      if (l.d[i] < riderM - 50) continue
      if (l.d[i] > toM) break
      keys.set(tileAt(l.lng[i], l.lat[i]).key, [l.lng[i], l.lat[i]])
    }
    // Long segments: their far end too
    const end = pointAt(l, toM)
    keys.set(tileAt(end[0], end[1]).key, end)
    const before = this.g.tileCount
    await Promise.all([...keys.values()].map(([lng, lat]) => this.ensure(lng, lat)))
    return this.g.tileCount > before
  }

  /** Keep the roads ahead of the rider loaded (call as the rider moves); true when the junctions ahead changed */
  async prepare(riderM: number): Promise<boolean> {
    if (this.dev && riderM >= this.dev.atM) return this.dev.path.extend(riderM - this.dev.atM).catch(() => false)
    const to = riderM + LOAD_AHEAD_M
    if (to <= this.loadedTo) return false
    const changed = await this.load(riderM, to)
    this.loadedTo = to
    if (changed) this.version++
    return changed
  }

  private junctions(fromM: number, toM: number): RouteJunction[] {
    return routeJunctions(this.g, this.line, fromM, toM, this.grid)
  }

  ahead(riderM: number): JunctionAhead | null {
    const dev = this.dev
    if (dev && riderM >= dev.atM - MIN_REACT_M) {
      const a = dev.path.ahead(Math.max(0, riderM - dev.atM))
      if (a) return a
      // Still before the junction left by: show the turn taken there
      if (riderM < dev.atM) return { di: -1, atM: dev.atM, aheadM: dev.atM - riderM, left: dev.side === 'left', right: dev.side === 'right', picked: dev.side }
      return null
    }
    const j = this.junctions(riderM + MIN_REACT_M, riderM + ANNOUNCE_M).find((x) => x.atM > riderM + MIN_REACT_M)
    if (j) return { di: -1, atM: j.atM, aheadM: j.atM - riderM, left: !!j.left, right: !!j.right, picked: dev && dev.node === j.node ? dev.side : null }
    if (dev) return { di: -1, atM: dev.atM, aheadM: dev.atM - riderM, left: dev.side === 'left', right: dev.side === 'right', picked: dev.side }
    return null
  }

  /**
   * Leave the planned route `side` at its next junction with a road that way (or, past the
   * junction already left by, turn on the free ride). Null when there is none within reach
   */
  turn(side: Side, riderM: number): Promise<{ atM: number } | null> {
    const run = async () => {
      const dev = this.dev
      if (dev && riderM >= dev.atM - MIN_REACT_M) {
        const v = dev.path.version
        const r = await dev.path.turn(side, Math.max(0, riderM - dev.atM))
        if (r && dev.path.version !== v) {
          this.last = { kind: 'turn' }
          this.version++
        }
        return r ? { atM: dev.atM + r.atM } : null
      }
      // The planned route ahead: the next junction with that side road, loading roads as needed
      for (let from = riderM + MIN_REACT_M; from < riderM + SEARCH_M; from += LOAD_AHEAD_M) {
        const to = Math.min(riderM + SEARCH_M, from + LOAD_AHEAD_M)
        await this.load(from, to)
        this.loadedTo = Math.max(this.loadedTo, to)
        const j = this.junctions(from, to).find((x) => x.atM > riderM + MIN_REACT_M && x[side])
        if (!j) continue
        if (dev && dev.node === j.node && dev.side === side) return { atM: j.atM }
        const take = j[side] as Option
        const walk = await walkFrom(this.g, j.node, take, null, { lengthM: FREE_RIDE_M, ensure: this.ensure })
        this.last = { kind: 'leave', dev: this.dev }
        this.dev = { atM: j.atM, node: j.node, side, path: new FreeRidePath(this.g, walk, this.ensure) }
        this.version++
        return { atM: j.atM }
      }
      return null
    }
    const p = this.queue.then(run, run)
    this.queue = p.catch(() => null)
    return p
  }

  /** The free ride after leaving the route (its walk starts at the junction), null while on it */
  get freeRide(): FreeRidePath | null {
    return this.dev?.path ?? null
  }
}
