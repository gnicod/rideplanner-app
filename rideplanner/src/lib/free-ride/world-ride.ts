import type { SurfaceSegment } from '../../types'
import { rideLoops, type RideLoop } from './ride-loops'
import { ANNOUNCE_M, MIN_REACT_M, type JunctionAhead, type TurnSource } from './turns'
import {
  WorldGraph, cutLegs, legsToPoints, type Leg, type Port, type Side, routeLegs, routeOrigin, STEP_M,
  type CompiledWorld, type Heading,
} from '../../../packages/terrae-worlds'

const HORIZON = 12_000

interface Plan {
  legs: Leg[]
  target?: { port: Port; name: string; atM: number; loop?: boolean }
}

/** A free ride uses the same fixed map throughout. Only the itinerary changes.
 * Replacing the future keeps the original projection and every ridden point. */
export class WorldRide implements TurnSource {
  readonly graph: WorldGraph
  readonly origin: { x: number; z: number }
  plan: Plan
  private previous: Plan | null = null
  private readonly measured = new Map<string, Float64Array>()
  version = 0

  constructor(w: CompiledWorld, stage?: string, start?: Heading) {
    this.graph = new WorldGraph(w)
    // Route recording measures straight chords between spline samples.
    // Account for that small difference on every lap of the hairpins.
    for (const [id, { track }] of w.roads) {
      const d = new Float64Array(track.n)
      for (let i = 1; i < d.length; i++) {
        d[i] = d[i - 1] + Math.hypot(track.x[i] - track.x[i - 1], track.z[i] - track.z[i - 1])
      }
      this.measured.set(id, d)
    }
    if (stage) {
      this.plan = { legs: routeLegs(w, stage) }
      this.origin = routeOrigin(w, stage)
      return
    }
    // Only accept exact road samples. Old bookmarks may refer to a road that changed.
    if (start) {
      const track = w.roads.get(start.road)?.track
      const i = track?.s.indexOf(start.s) ?? -1
      if (track && i > 0 && i < track.n - 1) {
        this.origin = { x: track.x[i], z: track.z[i] }
        this.plan = { legs: this.graph.walk(start, HORIZON).legs }
        return
      }
    }
    const road = w.def.roads[0].id
    const t = w.roads.get(road)!.track
    const entry = this.graph.marks.get(road)?.find(m => m.s >= 240 && m.s < t.total)?.s ?? 0
    const s = Math.max(0, entry - 240)
    const i = t.s.indexOf(s)
    this.origin = { x: t.x[Math.max(0, i)], z: t.z[Math.max(0, i)] }
    this.plan = { legs: this.graph.walk({ road, s, dir: 1 }, HORIZON).legs }
  }

  private span({ road, s0, s1 }: Leg) {
    const d = this.measured.get(road)!
    const at = (s: number) => d[Math.min(d.length - 1, Math.round(s / STEP_M))]
    return Math.abs(at(s1) - at(s0))
  }

  private length(legs: Leg[]) {
    return legs.reduce((sum, leg) => sum + this.span(leg), 0)
  }

  /** Map uphill road stations to the current itinerary, including partial
   * sections and descents. Unlisted stretches use the default asphalt. */
  surfaces(): SurfaceSegment[] {
    const out: SurfaceSegment[] = []
    let at = 0
    for (const leg of this.plan.legs) {
      const length = this.span(leg)
      const { road, s0, s1 } = leg
      const start = this.graph.w.roads.get(road)!.def.cobblesFromM
      if (start !== undefined && length > 0 && Math.max(s0, s1) > start) {
        const boundary = at + length * Math.max(0, Math.min(1, (start - s0) / (s1 - s0)))
        out.push({
          startDistance: s1 > s0 ? boundary : at,
          endDistance: s1 > s0 ? at + length : boundary,
          surface: 'cobbles',
        })
      }
      at += length
    }
    return out
  }

  /** Convert a ridden interval to metres on each underlying road. Both
   * directions of travel share one coordinate system, even after a turn. */
  travelled(fromM: number, toM: number): Leg[] {
    const out: Leg[] = []
    let at = 0
    for (const leg of this.plan.legs) {
      if (at >= toM) break
      const length = this.span(leg)
      if (length > 0 && at + length > fromM) {
        const { road, s0, s1 } = leg
        const local = (m: number) => s0 + (s1 - s0) * Math.max(0, Math.min(1, (m - at) / length))
        out.push({ road, s0: local(fromM), s1: local(toM) })
      }
      at += length
    }
    return out
  }

  private cut(riderM: number) {
    let gridM = 0
    for (const leg of this.plan.legs) {
      const metres = this.span(leg)
      if (metres > riderM) {
        const d = this.measured.get(leg.road)!
        const start = Math.min(d.length - 1, Math.round(leg.s0 / STEP_M))
        const dir = Math.sign(leg.s1 - leg.s0)
        // Keep the first point beyond the rider so an immediate reversal
        // does not move the bike back along a segment already travelled.
        let i = start
        while (Math.abs(d[i] - d[start]) < riderM) i += dir
        gridM += Math.abs(this.graph.w.roads.get(leg.road)!.track.s[i] - leg.s0)
        break
      }
      gridM += Math.abs(leg.s1 - leg.s0)
      riderM -= metres
    }
    return cutLegs(this.plan.legs, gridM)
  }

  points() {
    return legsToPoints(this.graph.w, this.plan.legs, this.origin)
  }

  // The geographic free ride uses this hook to fetch new map tiles.
  ridePath() { return null }

  private replace(plan: Plan) {
    this.previous = this.plan
    this.plan = plan
    this.version++
  }

  revert() {
    if (this.previous) this.plan = this.previous
    this.previous = null
    this.version++
  }

  private choice(i: number) {
    const leg = this.plan.legs[i]
    const dir = leg.s1 > leg.s0 ? 1 : -1
    const mark = this.graph.marks.get(leg.road)?.find(m => Math.abs(m.s - leg.s1) < 0.1)
    if (!mark) return null
    return this.graph.choices(mark.j, { road: leg.road, s: leg.s1, dir })
  }

  ahead(riderM: number): JunctionAhead | null {
    let atM = 0
    const { legs } = this.plan
    for (let di = 0; di + 1 < legs.length; di++) {
      atM += this.span(legs[di])
      const aheadM = atM - riderM
      if (aheadM > ANNOUNCE_M) break
      if (aheadM < MIN_REACT_M) continue
      const c = this.choice(di)
      if (!c?.left && !c?.right) continue
      const next = legs[di + 1]
      const picked = (['left', 'right'] as const).find(side =>
        c[side]?.road === next.road && c[side]?.dir === Math.sign(next.s1 - next.s0)) ?? null
      return { di, aheadM, atM, picked, left: !!c.left, right: !!c.right }
    }
    return null
  }

  async turn(side: Side, riderM: number) {
    const d = this.ahead(riderM)
    if (!d || !d[side]) return null
    const exit = this.choice(d.di)?.[d.picked === side ? 'straight' : side]
    if (!exit) return null
    this.replace({ legs: [...this.plan.legs.slice(0, d.di + 1), ...this.graph.walk(exit, HORIZON).legs] })
    return { atM: d.atM }
  }

  directions(riderM: number, port: Port) {
    const { before, at } = this.cut(riderM)
    const path = this.graph.route(at, port)?.filter(l => Math.abs(l.s1 - l.s0) > 0.1)
    if (!path?.length) return null
    return { before, path, distance: this.length(path) }
  }

  loops(riderM: number, covered: readonly Leg[]) {
    const { at, before } = this.cut(riderM)
    // cutLegs returns the incoming arm when exactly on a junction.
    // Keep the rider's selected exit even when the previous road ends.
    const last = before.at(-1), next = this.plan.legs[before.length]
    if (last && next && last.s1 === this.plan.legs[before.length - 1].s1) {
      at.road = next.road
      at.s = next.s0
      at.dir = next.s1 > next.s0 ? 1 : -1
    }
    return rideLoops(this.graph, at, covered)
  }

  followLoop(riderM: number, loop: RideLoop, name: string) {
    // The rider may have moved during preview. Recompute the start on
    // this arm and reject a stale choice after crossing a junction.
    const same = this.loops(riderM, []).find(candidate => candidate.path.length === loop.path.length &&
      candidate.path.every(({ road, s0, s1 }, i) => {
        const chosen = loop.path[i]
        return road === chosen.road && (i === 0 || s0 === chosen.s0) &&
          (i === loop.path.length - 1 || s1 === chosen.s1)
      }))
    if (!same) return false
    const { before } = this.cut(riderM)
    return this.follow(before, same.path, name, true)
  }

  goTo(riderM: number, port: Port, name: string) {
    const result = this.directions(riderM, port)
    if (!result) return false
    return this.follow(result.before, result.path, name, false)
  }

  private follow(before: Leg[], path: Leg[], name: string, loop: boolean) {
    const end = path[path.length - 1]
    const mark = this.graph.marks.get(end.road)?.find(m => Math.abs(m.s - end.s1) < 0.1)
    const arrival = { road: end.road, s: end.s1, dir: end.s1 > end.s0 ? 1 as const : -1 as const }
    const exit = mark && this.graph.choices(mark.j, arrival).straight
    const onward = this.graph.walk(exit ?? arrival, HORIZON)
    this.replace({
      legs: [...before, ...path, ...onward.legs.filter(l => l.s1 !== l.s0)],
      target: { port: { road: end.road, s: end.s1 }, name, atM: this.length(before) + this.length(path), loop },
    })
    return true
  }

  resume(riderM: number) {
    const { before, at } = this.cut(riderM)
    this.replace({ legs: [...before, ...this.graph.walk(at, HORIZON).legs] })
  }

  extend(riderM: number) {
    const { legs } = this.plan
    if (this.length(legs) - riderM > 2500) return false
    const last = legs[legs.length - 1]
    // Walk the last leg again so its terminal junction chooses straight on.
    const extra = this.graph.walk({ road: last.road, s: last.s0, dir: last.s1 > last.s0 ? 1 : -1 }, HORIZON + Math.abs(last.s1 - last.s0))
    this.replace({ ...this.plan, legs: [...legs.slice(0, -1), ...extra.legs] })
    return true
  }
}
