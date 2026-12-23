// Straight on at every junction (the free ride's default when the rider asks for no turn): from a
// start point, follow the road graph node by node. The road we are on (same ref, else same name)
// is followed round its bends and hairpins, as a rider keeps to the road. Where it ends, the way
// that bends least wins: a drop to a smaller road, a track or a cycle path costs, a road already
// ridden costs a lot (no circling a block). A roundabout is ridden round to the exit
// closest to straight across. A dead end turns round. Tiles load as the walk reaches them.

import { bearingDeg, metresBetween, tileAt, turnDeg, type RoadGraph } from './road-graph'

/** Bearings are read over this much road (a kink at the node itself says nothing) */
const BEARING_M = 25
/** Road class order: a drop of one class costs this many degrees */
const CLASS_STEP_DEG = 10
const SAME_NAME_DEG = 30
const SAME_WAY_DEG = 10
const MINOR_DEG = 45
const RIDDEN_DEG = 120
const RING_STEPS = 120
/** Junctions kept to come back to, and comebacks at most in one walk */
const MAX_STACK = 200
const MAX_BACKTRACKS = 400
/** The road we are on is followed through turns up to this (a hairpin), not a U-turn */
const FOLLOW_MAX_DEG = 150
/** ...unless a bigger road goes on this straight while ours turns more */
const MERGE_STRAIGHT_DEG = 30

const RANK: Record<string, number> = {
  trunk: 0, primary: 1, secondary: 2, tertiary: 3, unclassified: 4, residential: 4, road: 4,
  living_street: 5, cycleway: 5, track: 6,
}
const rank = (k: string) => RANK[k.replace(/_link$/, '')] ?? 4
const minor = (k: string) => k === 'track' || k === 'cycleway'

/** A way to leave a node by: the way, the node's position in it, the direction */
export interface Option {
  w: number
  pos: number
  d: 1 | -1
}

export type WalkEnd = 'length' | 'stuck' | 'tiles' | 'steps'

/** A roundabout's exit picked on entering it: the ring node and the way out there */
export type RingPick = { node: number; exit: Option } | null

/** One choice the walk made among two or more ways (a junction, or a node round a roundabout) */
export interface Decision {
  /** Path index of the node */
  i: number
  node: number
  /** The way arrived on, and the arrival (the way, the node's position in it, the direction) */
  from: number
  arrived: Option
  /** Every way out but back, and the one taken */
  options: Option[]
  taken: Option
  /** The roundabout exit picked before the choice, and after it (entering a ring picks one) */
  ringBefore: RingPick
  ringAfter: RingPick
  /** Path length at the node, and how many steps were walked (Walk.trail) */
  lengthM: number
  trail: number
  /** Arrived on a roundabout's ring: riding round it, not a junction to choose at */
  onRing: boolean
  /** A turn the rider asked for (turns.ts), not straight on */
  forced?: 'left' | 'right'
  /** On a forced turn: the straight-on way it replaced (left and right are read from it) */
  straight?: { taken: Option; ringAfter: RingPick }
}

interface StackEntry {
  len: number
  lengthM: number
  jLen: number
  uLen: number
  dLen: number
  from: number
  node: number
  arrived: Option
  options: Option[]
  tried: Set<string>
  ring: RingPick
}

/** Where a walk stopped, to go on from (append only) */
interface Cursor {
  cur: Option
  ring: RingPick
  ridden: Set<string>
  stack: StackEntry[]
  backtracks: number
  /** At the end node of `cur` with its choice not made yet (the walk stopped for its length or a tile) */
  pending: boolean
}

export interface Walk {
  lng: number[]
  lat: number[]
  /** The way of the segment arriving at each point (the first point: the start's way) */
  ways: number[]
  lengthM: number
  /** Path indexes where the walk chose among two or more ways */
  junctions: number[]
  /** Path indexes where a dead end turned the walk round */
  uturns: number[]
  ended: WalkEnd
  /** The choices made, in path order (backtracked ones dropped) */
  decisions: Decision[]
  /** Every step walked, as way:position:direction (roads already ridden cost in straightOn) */
  trail: string[]
  /** Where to go on from (extendWalk); none on a walk that cannot go on */
  cursor?: Cursor
}

export interface WalkOptions {
  lengthM: number
  /** Load the tile holding this point into the graph; false when it failed */
  ensure: (lng: number, lat: number) => Promise<boolean>
  /** Preferred first bearing (degrees); none: along the road's node order where allowed */
  heading?: number
  maxSteps?: number
}

/** Bearing of leaving node `pos` of way `w` in direction `d`, over BEARING_M of road */
export function aheadBearing(g: RoadGraph, o: Option): number {
  const nodes = g.ways[o.w].nodes
  const n0 = nodes[o.pos]
  let last = n0
  let m = 0
  for (let p = o.pos + o.d; p >= 0 && p < nodes.length; p += o.d) {
    const n = nodes[p]
    m += metresBetween(g.lng[last], g.lat[last], g.lng[n], g.lat[n])
    last = n
    if (m >= BEARING_M) break
  }
  return bearingDeg(g.lng[n0], g.lat[n0], g.lng[last], g.lat[last])
}

/** Every way out of graph node `node` a bike may take, except straight back along `from` */
export function optionsAt(g: RoadGraph, node: number, from: Option | null): Option[] {
  const out: Option[] = []
  for (const [w, pos] of g.at.get(node) ?? []) {
    const len = g.ways[w].nodes.length
    for (const d of [1, -1] as const) {
      const next = pos + d
      if (next < 0 || next >= len || !g.allowed(w, d)) continue
      // Back the way we came: same way, the position we arrived at, the other direction
      if (from && from.w === w && from.pos === pos && from.d === -d) continue
      out.push({ w, pos, d })
    }
  }
  return out
}

/** An option as a string (the walk's trail, the ridden set) */
export const optionKey = (o: Option) => `${o.w}:${o.pos}:${o.d}`
const key = optionKey

/** The straight-on pick among options, arriving on way `cur` with bearing `inB` */
export function straightOn(g: RoadGraph, cur: number, inB: number, options: Option[], ridden: ReadonlySet<string> = new Set()): Option {
  const c = g.ways[cur]
  const turns = options.map((o) => Math.abs(turnDeg(inB, aheadBearing(g, o))))
  // Keep to the road we are on: its ref, else its name, round any bend short of a U-turn
  const same = (o: Option) => {
    const w = g.ways[o.w]
    return c.ref ? w.ref === c.ref : !!c.name && w.name === c.name
  }
  let follow = -1
  options.forEach((o, i) => {
    if (same(o) && !ridden.has(key(o)) && turns[i] <= FOLLOW_MAX_DEG && (follow < 0 || turns[i] < turns[follow])) follow = i
  })
  if (follow >= 0) {
    const bigger = options.findIndex((o, i) => rank(g.ways[o.w].k) < rank(c.k) && turns[i] <= MERGE_STRAIGHT_DEG)
    return bigger >= 0 && turns[follow] > MERGE_STRAIGHT_DEG ? options[bigger] : options[follow]
  }
  let best = options[0]
  let bestS = Infinity
  options.forEach((o, i) => {
    const w = g.ways[o.w]
    let s = turns[i]
    s += Math.max(0, rank(w.k) - rank(c.k)) * CLASS_STEP_DEG
    if ((c.name && w.name === c.name) || (c.ref && w.ref === c.ref)) s -= SAME_NAME_DEG
    if (o.w === cur) s -= SAME_WAY_DEG
    if (minor(w.k) && !minor(c.k)) s += MINOR_DEG
    if (ridden.has(key(o))) s += RIDDEN_DEG
    if (s < bestS) {
      bestS = s
      best = o
    }
  })
  return best
}

/**
 * Entering a roundabout by `entry` with bearing `inB`: ride the ring round once and list every
 * exit seen (ring node, the way out, its turn from `inB`, signed: right positive), in ring order
 */
export function ringExits(g: RoadGraph, entry: Option, inB: number): Array<{ node: number; exit: Option; turn: number }> {
  const entryNode = g.ways[entry.w].nodes[entry.pos]
  let at = entry
  const out: Array<{ node: number; exit: Option; turn: number }> = []
  for (let step = 0; step < RING_STEPS; step++) {
    const nextPos = at.pos + at.d
    const node = g.ways[at.w].nodes[nextPos]
    if (node === entryNode) break
    const arrived: Option = { w: at.w, pos: nextPos, d: at.d }
    const opts = optionsAt(g, node, arrived)
    let ring: Option | null = null
    for (const o of opts) {
      if (g.ways[o.w].roundabout) {
        ring ??= o
        continue
      }
      out.push({ node, exit: o, turn: turnDeg(inB, aheadBearing(g, o)) })
    }
    if (!ring) break
    at = ring
  }
  return out
}

/**
 * Entering a roundabout by `entry` with bearing `inB`: the exit closest to straight across (node
 * and the way out), or null when the ring has no exit we can see
 */
export function roundaboutExit(g: RoadGraph, entry: Option, inB: number): { node: number; exit: Option } | null {
  let best: { node: number; exit: Option; turn: number } | null = null
  for (const e of ringExits(g, entry, inB)) if (!best || Math.abs(e.turn) < Math.abs(best.turn)) best = e
  return best ? { node: best.node, exit: best.exit } : null
}

/** Bearing of the last BEARING_M of the path into point `n` (default: its last point) */
export function inBearing(lng: number[], lat: number[], n = lng.length - 1): number {
  let m = 0
  let i = n
  while (i > 0 && m < BEARING_M) {
    m += metresBetween(lng[i - 1], lat[i - 1], lng[i], lat[i])
    i--
  }
  return bearingDeg(lng[i], lat[i], lng[n], lat[n])
}

/** Straight on from the road nearest the start for `lengthM`; null when no road is near it */
export async function walkStraight(g: RoadGraph, startLng: number, startLat: number, opts: WalkOptions): Promise<Walk | null> {
  const ensure = async (lng: number, lat: number) => g.hasTile(tileAt(lng, lat).key) || opts.ensure(lng, lat)
  if (!(await ensure(startLng, startLat))) return null
  const snap = g.nearest(startLng, startLat)
  if (!snap) return null

  // First direction: towards the heading when given, else along the way where a bike may go
  const firsts: Option[] = []
  if (g.allowed(snap.w, 1)) firsts.push({ w: snap.w, pos: snap.pos, d: 1 })
  if (g.allowed(snap.w, -1)) firsts.push({ w: snap.w, pos: snap.pos + 1, d: -1 })
  if (firsts.length === 0) return null
  let cur = firsts[0]
  if (opts.heading !== undefined && firsts.length > 1) {
    const turn = (o: Option) => Math.abs(turnDeg(opts.heading as number, aheadBearing(g, o)))
    cur = turn(firsts[1]) < turn(firsts[0]) ? firsts[1] : firsts[0]
  }

  const walk: Walk = { lng: [snap.lng], lat: [snap.lat], ways: [snap.w], lengthM: 0, junctions: [], uturns: [], ended: 'steps', decisions: [], trail: [] }
  walk.cursor = { cur, ring: null, ridden: new Set(), stack: [], backtracks: 0, pending: false }
  await run(g, walk, opts)
  return walk
}

/**
 * Straight on from graph node `node`, leaving it by `take` (and `ring`, the exit to leave a
 * roundabout by when `take` enters one), for `lengthM`: a free ride that starts at a junction
 * of a planned route (deviate.ts)
 */
export async function walkFrom(g: RoadGraph, node: number, take: Option, ring: RingPick, opts: WalkOptions): Promise<Walk> {
  const walk: Walk = { lng: [g.lng[node]], lat: [g.lat[node]], ways: [take.w], lengthM: 0, junctions: [], uturns: [], ended: 'steps', decisions: [], trail: [] }
  walk.cursor = { cur: take, ring: g.ways[take.w].roundabout ? ring : null, ridden: new Set(), stack: [], backtracks: 0, pending: false }
  await run(g, walk, opts)
  return walk
}

/**
 * Go on from where `walk` stopped (its length, or a tile that did not load) until `lengthM`:
 * append only, the path so far is kept as it is. False when the walk cannot go on
 */
export async function extendWalk(g: RoadGraph, walk: Walk, opts: WalkOptions): Promise<boolean> {
  if (!walk.cursor || (walk.ended !== 'length' && walk.ended !== 'tiles') || walk.lengthM >= opts.lengthM) return false
  await run(g, walk, opts)
  return true
}

/**
 * The walk again from its choice `di` with `take` instead (and `ring`, the exit to leave a
 * roundabout by when `take` enters one): the path up to that node is kept exactly, the rest is
 * walked straight on again for `lengthM`. The given walk is not changed
 */
export async function rewalkFrom(g: RoadGraph, walk: Walk, di: number, take: Option, ring: RingPick, opts: WalkOptions & { forced?: 'left' | 'right' }): Promise<Walk> {
  const d = walk.decisions[di]
  const len = d.i + 1
  const junctions = walk.junctions.filter((j) => j < d.i)
  const uturns = walk.uturns.filter((u) => u < d.i)
  const ringAfter = g.ways[take.w].roundabout ? ring : null
  const out: Walk = {
    lng: walk.lng.slice(0, len),
    lat: walk.lat.slice(0, len),
    ways: walk.ways.slice(0, len),
    lengthM: d.lengthM,
    junctions: d.options.length > 1 ? [...junctions, d.i] : junctions,
    uturns,
    ended: 'steps',
    decisions: [...walk.decisions.slice(0, di), { ...d, taken: take, ringAfter, forced: opts.forced, straight: d.straight ?? { taken: d.taken, ringAfter: d.ringAfter } }],
    trail: walk.trail.slice(0, d.trail),
  }
  const stack: StackEntry[] = [{ len, lengthM: d.lengthM, jLen: junctions.length, uLen: uturns.length, dLen: di, from: d.from, node: d.node, arrived: d.arrived, options: d.options, tried: new Set([key(take)]), ring: d.ringBefore }]
  out.cursor = { cur: take, ring: ringAfter, ridden: new Set(out.trail), stack, backtracks: 0, pending: false }
  await run(g, out, opts)
  return out
}

/** The walk's loop: from its cursor, straight on until its length (or stuck, or a tile failed) */
async function run(g: RoadGraph, walk: Walk, opts: WalkOptions): Promise<void> {
  const c = walk.cursor as Cursor
  const maxSteps = opts.maxSteps ?? 20_000
  const ensure = async (lng: number, lat: number) => g.hasTile(tileAt(lng, lat).key) || opts.ensure(lng, lat)
  const { ridden, stack } = c
  /** Take `next` from a node arrived at on way `from` */
  const take = (from: number, next: Option) => {
    // Onto a roundabout: pick the exit now, ride the ring to it
    if (!g.ways[from].roundabout && g.ways[next.w].roundabout) c.ring = roundaboutExit(g, next, inBearing(walk.lng, walk.lat))
    if (!g.ways[next.w].roundabout) c.ring = null
    c.cur = next
  }
  /** Back to the last junction with a way not tried yet; false when there is none */
  const backtrack = (): boolean => {
    while (stack.length > 0 && c.backtracks < MAX_BACKTRACKS) {
      const j = stack[stack.length - 1]
      const left = j.options.filter((o) => !j.tried.has(key(o)))
      if (left.length === 0) {
        stack.pop()
        continue
      }
      c.backtracks++
      walk.lng.length = j.len
      walk.lat.length = j.len
      walk.ways.length = j.len
      walk.lengthM = j.lengthM
      walk.junctions.length = j.jLen
      walk.uturns.length = j.uLen
      walk.decisions.length = j.dLen
      walk.junctions.push(j.len - 1)
      c.ring = j.ring
      const ringBefore = c.ring
      const next = straightOn(g, j.from, inBearing(walk.lng, walk.lat), left, ridden)
      j.tried.add(key(next))
      take(j.from, next)
      walk.decisions.push({ i: j.len - 1, node: j.node, from: j.from, arrived: j.arrived, options: j.options, taken: next, ringBefore, ringAfter: c.ring, lengthM: j.lengthM, trail: walk.trail.length, onRing: g.ways[j.from].roundabout })
      return true
    }
    return false
  }
  walk.ended = 'steps'
  for (let step = 0; step < maxSteps; step++) {
    const { cur } = c
    const pos = cur.pos + cur.d
    const node = g.ways[cur.w].nodes[pos]
    const lng = g.lng[node]
    const lat = g.lat[node]
    if (!c.pending) {
      ridden.add(key(cur))
      walk.trail.push(key(cur))
      const last = walk.lng.length - 1
      const m = metresBetween(walk.lng[last], walk.lat[last], lng, lat)
      if (m > 0.05) {
        walk.lng.push(lng)
        walk.lat.push(lat)
        walk.ways.push(cur.w)
        walk.lengthM += m
      }
      if (walk.lengthM >= opts.lengthM) {
        c.pending = true
        walk.ended = 'length'
        return
      }
    }
    // Every road through this node is known once its tile is in
    if (!(await ensure(lng, lat))) {
      c.pending = true
      walk.ended = 'tiles'
      return
    }
    c.pending = false
    const arrived: Option = { w: cur.w, pos, d: cur.d }
    // Preview ways are clipped at tile edges. A rounded endpoint may
    // still fall in the departing tile, hiding the continuation.
    if (g.ways[cur.w].id < 0 && (pos === 0 || pos === g.ways[cur.w].nodes.length - 1)) {
      const tile = tileAt(lng, lat)
      for (const [dx, dy] of [[-1e-6, 0], [1e-6, 0], [0, -1e-6], [0, 1e-6]]) {
        if (tileAt(lng + dx, lat + dy).key !== tile.key) await ensure(lng + dx, lat + dy)
      }
    }
    const options = optionsAt(g, node, arrived)
    if (options.length === 0) {
      // A dead end: turn round; a one-way one (a slip road onto a motorway): back to the last junction
      if (g.allowed(cur.w, (-cur.d) as 1 | -1)) {
        walk.uturns.push(walk.lng.length - 1)
        c.cur = { w: cur.w, pos, d: (-cur.d) as 1 | -1 }
        continue
      }
      if (backtrack()) continue
      walk.ended = 'stuck'
      walk.cursor = undefined
      return
    }
    if (options.length === 1) {
      const ringBefore = c.ring
      take(cur.w, options[0])
      // Onto a roundabout by its only way in: its exits are the junction's ways (turns.ts)
      if (!g.ways[cur.w].roundabout && g.ways[options[0].w].roundabout) {
        walk.decisions.push({ i: walk.lng.length - 1, node, from: cur.w, arrived, options, taken: options[0], ringBefore, ringAfter: c.ring, lengthM: walk.lengthM, trail: walk.trail.length, onRing: false })
      }
      continue
    }
    const inB = inBearing(walk.lng, walk.lat)
    const ring = c.ring
    const onRing = g.ways[cur.w].roundabout
    let next: Option
    if (ring && onRing) {
      next = node === ring.node ? ring.exit : (options.find((o) => g.ways[o.w].roundabout) ?? straightOn(g, cur.w, inB, options, ridden))
    } else {
      next = straightOn(g, cur.w, inB, options, ridden)
    }
    const dLen = walk.decisions.length
    stack.push({ len: walk.lng.length, lengthM: walk.lengthM, jLen: walk.junctions.length, uLen: walk.uturns.length, dLen, from: cur.w, node, arrived, options, tried: new Set([key(next)]), ring })
    if (stack.length > MAX_STACK) stack.shift()
    walk.junctions.push(walk.lng.length - 1)
    take(cur.w, next)
    walk.decisions.push({ i: walk.lng.length - 1, node, from: cur.w, arrived, options, taken: next, ringBefore: ring, ringAfter: c.ring, lengthM: walk.lengthM, trail: walk.trail.length, onRing })
  }
}
