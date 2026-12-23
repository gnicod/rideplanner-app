// Free ride turns (slice 2, ?ff=freeride): the rider MAY ask for a left or a right; nothing ever
// waits for it. With no press the road ahead is the straight-on walk (walk.ts, founder 2026-10-11:
// "if no news, go straight"). A press picks the nearest sensible exit on that side at the next
// junction that has one (pressed far from a junction: the next one), and the road ahead is walked
// again from that junction; the path up to the junction (the ridden past) is kept exactly, so a
// recording along it stays continuous. Distances are along the path as the route's are
// (haversine, as RouteData.elevationData), from its start.

import { haversineDistance } from '../geo'
import type { RoadGraph } from './road-graph'
import { turnDeg } from './road-graph'
import { aheadBearing, extendWalk, inBearing, optionKey, rewalkFrom, ringExits, type Decision, type Option, type RingPick, type Walk, type WalkOptions } from './walk'

export type Side = 'left' | 'right'

/** The turn buttons show this far before a junction with a left or a right */
export const ANNOUNCE_M = 300
/** Closer than this, a junction is too late to turn at: a press goes to the next one */
export const MIN_REACT_M = 30
/** The path is decided this far ahead of the rider (slice 2's streamed world: append only) */
export const COMMIT_M = 2_000

/** Extend the committed line earlier on fast descents, with extra time
 * where the rider may select a new exit. Never guess which turn to take. */
export function extendThreshold(speedKmh: number, approaching: boolean) {
  const speed = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) / 3.6 : 0
  return Math.min(2500, Math.max(1500, speed * 110) + (approaching ? ANNOUNCE_M : 0))
}
/** Exits within this of straight on are straight on, not a side */
const SIDE_MIN_DEG = 20
/** An exit turning back more than this (the way we came, round a roundabout) is no turn */
const BACK_DEG = 165
/** Past this off straight on, left or right is read from the arrival instead (a T where our road turns) */
const BEHIND_DEG = 150

/** One way to turn at a junction: the way to take and, entering a roundabout, the exit to leave by */
export interface TurnChoice {
  side: Side
  take: Option
  ring: RingPick
  /** Off the arrival bearing, degrees (right positive) */
  turn: number
}

/** The exits off straight on at the walk's choice `di`, the nearest sensible one per side */
export function choicesAt(g: RoadGraph, walk: Walk, di: number): { left: TurnChoice | null; right: TurnChoice | null } {
  const none = { left: null, right: null }
  const d: Decision | undefined = walk.decisions[di]
  if (!d || d.onRing) return none
  const inB = inBearing(walk.lng, walk.lat, d.i)
  // Every way out as the rider sees it: a roundabout's exits round its ring, the others as they leave
  const exits: Exit[] = []
  for (const o of d.options) {
    if (g.ways[o.w].roundabout && !g.ways[d.from].roundabout) {
      for (const e of ringExits(g, o, inB)) exits.push({ take: o, ring: { node: e.node, exit: e.exit }, b: aheadBearing(g, e.exit) })
    } else exits.push({ take: o, ring: null, b: aheadBearing(g, o) })
  }
  // Straight on: the way the walk took (round a roundabout, the exit it rode to)
  // (on a turn already asked for, the straight on it replaced: left and right stay as they were)
  const s = d.straight ?? { taken: d.taken, ringAfter: d.ringAfter }
  const straightKey = optionKey(s.taken)
  const ringKey = s.ringAfter ? optionKey(s.ringAfter.exit) : null
  const straight = exits.find((e) => optionKey(e.take) === straightKey && (!ringKey || (e.ring && optionKey(e.ring.exit) === ringKey)))
  return straight ? sideChoices(exits, straight, inB) : none
}

/** A way out of a junction as the rider sees it: the way to take, the roundabout exit, its bearing */
export interface Exit {
  take: Option
  ring: RingPick
  b: number
}

/**
 * Left and right among `exits` against the straight-on one, arriving with bearing `inB`: per
 * side the exit nearest straight on past SIDE_MIN_DEG, never one turning back
 */
export function sideChoices(exits: readonly Exit[], straight: Exit, inB: number): { left: TurnChoice | null; right: TurnChoice | null } {
  const bS = straight.b
  let left: (TurnChoice & { rel: number }) | null = null
  let right: (TurnChoice & { rel: number }) | null = null
  for (const e of exits) {
    if (e === straight) continue
    const turn = turnDeg(inB, e.b)
    const rel = turnDeg(bS, e.b)
    if (Math.abs(turn) > BACK_DEG || Math.abs(rel) < SIDE_MIN_DEG) continue
    const side: Side = (Math.abs(rel) > BEHIND_DEG ? turn : rel) < 0 ? 'left' : 'right'
    const c = { side, take: e.take, ring: e.ring, turn, rel: Math.abs(rel) }
    if (side === 'left' && (!left || c.rel < left.rel)) left = c
    if (side === 'right' && (!right || c.rel < right.rel)) right = c
  }
  const strip = (c: (TurnChoice & { rel: number }) | null): TurnChoice | null => (c ? { side: c.side, take: c.take, ring: c.ring, turn: c.turn } : null)
  return { left: strip(left), right: strip(right) }
}

/** What the turn buttons read: the junction to show, a press, and a counter that moves when the road ahead changes */
export interface TurnSource {
  ahead(riderM: number): JunctionAhead | null
  turn(side: Side, riderM: number): Promise<{ atM: number } | null>
  version: number
  /** Load what the junctions ahead need (called as the rider moves); true when they changed */
  prepare?(riderM: number): Promise<boolean>
  /**
   * The free ride the world now rides from `atM` metres of the route on (the whole free ride:
   * 0), null while a planned route is followed
   */
  ridePath(): { path: FreeRidePath; atM: number } | null
  /** Undo the last turn that changed the road (the world could not follow it in time) */
  revert(): void
}

/** The path's distance from its start at each point (metres, haversine as the route's) */
export function pathDistances(walk: Walk, prefix: readonly number[] = [0], keep = prefix.length): number[] {
  const out = prefix.slice(0, keep)
  for (let i = out.length; i < walk.lng.length; i++) out[i] = out[i - 1] + haversineDistance([walk.lng[i - 1], walk.lat[i - 1]], [walk.lng[i], walk.lat[i]])
  return out
}

/** The next junction where the rider could turn, as the buttons show it */
export interface JunctionAhead {
  /** The walk's choice index */
  di: number
  /** Distance along the path, from its start, and from the rider */
  atM: number
  aheadM: number
  left: boolean
  right: boolean
  /** The side already asked for there, null for straight on */
  picked: Side | null
}

/**
 * The road ahead of a free ride and the turns asked for on it. Holds the road graph (tiles load
 * as the walk reaches them) and the current walk; a turn replaces the walk from its junction on
 */
export class FreeRidePath implements TurnSource {
  private g: RoadGraph
  private ensure: WalkOptions['ensure']
  private current: Walk
  private readonly first: Walk
  private dist: number[]
  private queue: Promise<unknown> = Promise.resolve()
  private undo: { walk: Walk; dist: number[] } | null = null
  /** Bumped each time the path ahead changes */
  version = 0

  constructor(g: RoadGraph, walk: Walk, ensure: WalkOptions['ensure']) {
    this.g = g
    this.current = walk
    this.first = walk
    this.dist = pathDistances(walk)
    this.ensure = ensure
  }

  /** The same road graph from the walk it started with, no turn asked (a new ride from the same start) */
  fresh(): FreeRidePath {
    return new FreeRidePath(this.g, this.first, this.ensure)
  }

  get walk(): Walk {
    return this.current
  }

  /** The road graph the path is walked on (its ways' tags: the surface) */
  get graph(): RoadGraph {
    return this.g
  }

  ridePath(): { path: FreeRidePath; atM: number } {
    return { path: this, atM: 0 }
  }

  revert(): void {
    if (!this.undo) return
    this.current = this.undo.walk
    this.dist = this.undo.dist
    this.undo = null
    this.version++
  }

  get lengthM(): number {
    return this.dist[this.dist.length - 1] ?? 0
  }

  /** Decisions stay in distance order, including on a loop or an out-and-back. */
  private firstAfter(m: number): number {
    const choices = this.current.decisions
    let lo = 0
    let hi = choices.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (this.dist[choices[mid].i] <= m) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  /** The first junction past `riderM` (+ the reaction margin) with a left or a right, within `withinM` */
  next(riderM: number, withinM = Infinity): JunctionAhead | null {
    const w = this.current
    for (let di = this.firstAfter(riderM + MIN_REACT_M); di < w.decisions.length; di++) {
      const d = w.decisions[di]
      const atM = this.dist[d.i]
      if (d.onRing) continue
      if (atM - riderM > withinM) return null
      const c = choicesAt(this.g, w, di)
      if (!c.left && !c.right) continue
      return { di, atM, aheadM: atM - riderM, left: !!c.left, right: !!c.right, picked: d.forced ?? null }
    }
    return null
  }

  /** The next junction past `riderM` where a turn was asked for (pressed early: shown until it is passed) */
  picked(riderM: number): JunctionAhead | null {
    const w = this.current
    for (let di = this.firstAfter(riderM); di < w.decisions.length; di++) {
      const d = w.decisions[di]
      const atM = this.dist[d.i]
      if (!d.forced) continue
      const c = choicesAt(this.g, w, di)
      return { di, atM, aheadM: atM - riderM, left: !!c.left, right: !!c.right, picked: d.forced }
    }
    return null
  }

  /** What the buttons show: the next junction with a side road within ANNOUNCE_M, else a turn asked for further on */
  ahead(riderM: number): JunctionAhead | null {
    return this.next(riderM, ANNOUNCE_M) ?? this.picked(riderM)
  }

  /**
   * Turn `side` at the next junction past `riderM` that has an exit that way: the path from that
   * junction is walked again (straight on after the turn) to at least the length it had. Null when
   * no junction ahead has one (the path stays as it is). Presses run one after another
   */
  turn(side: Side, riderM: number): Promise<{ atM: number } | null> {
    const run = async () => {
      const w = this.current
      for (let di = this.firstAfter(riderM + MIN_REACT_M); di < w.decisions.length; di++) {
        const d = w.decisions[di]
        const atM = this.dist[d.i]
        if (d.onRing) continue
        // Asked again for the turn already taken there: nothing changes
        if (d.forced === side) return { atM }
        const c = choicesAt(this.g, w, di)[side]
        if (!c) continue
        const next = await rewalkFrom(this.g, w, di, c.take, c.ring, { lengthM: Math.max(w.lengthM, d.lengthM + 1), ensure: this.ensure, forced: side })
        this.undo = { walk: w, dist: this.dist }
        this.current = next
        this.dist = pathDistances(next, this.dist, d.i + 1)
        this.version++
        return { atM }
      }
      return null
    }
    const p = this.queue.then(run, run)
    this.queue = p.catch(() => null)
    return p
  }

  async extend(riderM: number, aheadM = COMMIT_M): Promise<boolean> {
    return (await this.extendFrom(riderM, aheadM)) !== null
  }

  /** Return the actual splice position. Discovering a one-way dead end
   * can change a future choice before the old endpoint. Never reconsider
   * a junction we passed, are about to cross or explicitly chose. */
  extendFrom(riderM: number, aheadM = COMMIT_M): Promise<number | null> {
    const run = async () => {
      const want = riderM + aheadM
      const w = this.current
      const cursor = w.cursor
      if (this.lengthM >= want || !cursor) return null
      // The walker appends or truncates arrays. Only the cursor's visited
      // edges and per-fork attempts mutate inside them. Reuse decisions
      // and map data so undo costs no deep copy of the ride history.
      let locked = riderM + MIN_REACT_M
      for (let i = w.decisions.length - 1; i >= 0; i--) {
        const d = w.decisions[i]
        if (this.dist[d.i] <= locked) break
        if (d.forced) {
          locked = this.dist[d.i]
          break
        }
      }
      const stack = cursor.stack.filter(j => this.dist[j.len - 1] > locked)
        .map(j => ({ ...j, tried: new Set(j.tried) }))
      const next: Walk = {
        ...w, lng: w.lng.slice(), lat: w.lat.slice(), ways: w.ways.slice(), trail: w.trail.slice(),
        junctions: w.junctions.slice(), uturns: w.uturns.slice(), decisions: w.decisions.slice(),
        cursor: { ...cursor, stack, ridden: new Set(cursor.ridden) },
      }
      const ok = await extendWalk(this.g, next, { lengthM: w.lengthM + (want - this.lengthM), ensure: this.ensure })
      if (!ok || next.lengthM <= w.lengthM) return null
      const changed = w.decisions.find((d, i) => next.decisions[i] !== d)
      const join = changed?.i ?? w.lng.length - 1
      const atM = this.dist[join]
      this.undo = { walk: w, dist: this.dist }
      this.current = next
      this.dist = pathDistances(next, this.dist, join + 1)
      this.version++
      return atM
    }
    const p = this.queue.then(run, run)
    this.queue = p.catch(() => null)
    return p
  }
}
