// The road network of an open world as a graph: junctions where roads meet, walks along it (straight on unless told
// otherwise, as free ride does), the left and right at each junction, and the shortest way to a point (go to).
// A path is a list of legs (a road ridden from s0 to s1, forward or back); its points are the world's, every STEP_M.
import { localProjection } from '@terrae/engine/simulation'
import { STEP_M, type CompiledWorld, type RoutePointOut } from './world-map'

export interface Port { road: string; s: number }
export interface Junction { id: number; x: number; z: number; ports: Port[] }
export interface Leg { road: string; s0: number; s1: number }
export type Side = 'left' | 'right'
/** Where a walk goes on from: a road, metres along it, and the way it rides it */
export interface Heading { road: string; s: number; dir: 1 | -1 }
export interface Exit extends Heading { turn: number }
/** A junction on a path: where it is along the path, the way taken and the sides it offers */
export interface Decision {
  atM: number
  junction: number
  arrive: Heading
  straight: Exit
  left: Exit | null
  right: Exit | null
  taken: Exit
}

const SIDE_MIN_DEG = 25
const BACK_DEG = 165

export class WorldGraph {
  readonly junctions: Junction[] = []
  /** Per road, its junction marks sorted by s */
  readonly marks = new Map<string, { s: number; j: number }[]>()
  readonly w: CompiledWorld
  constructor(w: CompiledWorld) {
    this.w = w
    const add = (road: string, s: number, x: number, z: number) => {
      let j = this.junctions.find((q) => Math.hypot(q.x - x, q.z - z) < 3)
      if (!j) this.junctions.push((j = { id: this.junctions.length, x, z, ports: [] }))
      if (!j.ports.some((p) => p.road === road && Math.abs(p.s - s) < 1)) j.ports.push({ road, s })
    }
    // Each road end laid on another road (compileWorld pins it exactly onto a sample of it) is a junction of both
    for (const [id, r] of w.roads) {
      const t = r.track
      for (const end of [0, t.n - 1]) {
        const x = t.x[end]
        const z = t.z[end]
        for (const [oid, o] of w.roads) {
          if (oid === id) continue
          const ot = o.track
          let best = -1
          let bd = 1.5
          for (let i = 0; i < ot.n; i++) {
            const d = Math.hypot(ot.x[i] - x, ot.z[i] - z)
            if (d < bd) {
              bd = d
              best = i
            }
          }
          if (best >= 0) {
            add(id, t.s[end], x, z)
            add(oid, ot.s[best], ot.x[best], ot.z[best])
          }
        }
      }
    }
    for (const j of this.junctions)
      for (const p of j.ports) {
        let list = this.marks.get(p.road)
        if (!list) this.marks.set(p.road, (list = []))
        list.push({ s: p.s, j: j.id })
      }
    for (const list of this.marks.values()) list.sort((a, b) => a.s - b.s)
  }

  total(road: string): number {
    return this.w.roads.get(road)!.track.total
  }

  /** Heading of the road at s, ridden in dir (radians, atan2(z, x)) */
  bearing(road: string, s: number, dir: 1 | -1): number {
    const t = this.w.roads.get(road)!.track
    const i = Math.max(0, Math.min(t.n - 2, Math.floor(s / STEP_M)))
    const a = Math.max(0, i - 3)
    const b = Math.min(t.n - 1, i + 4)
    return Math.atan2((t.z[b] - t.z[a]) * dir, (t.x[b] - t.x[a]) * dir)
  }

  /** The next junction mark strictly past s in dir, or the road's end (j = -1: a dead end) */
  next(h: Heading): { s: number; j: number } {
    const list = this.marks.get(h.road) ?? []
    if (h.dir > 0) {
      for (const m of list) if (m.s > h.s + 0.5) return m
      return { s: this.total(h.road), j: -1 }
    }
    for (let k = list.length - 1; k >= 0; k--) if (list[k].s < h.s - 0.5) return list[k]
    return { s: 0, j: -1 }
  }

  /** The ways out of junction j arriving along `arrive`, each with its turn off the arrival (degrees, right +) */
  exits(j: number, arrive: Heading): Exit[] {
    const inB = this.bearing(arrive.road, arrive.s, arrive.dir)
    const out: Exit[] = []
    for (const p of this.junctions[j].ports) {
      const T = this.total(p.road)
      for (const dir of [1, -1] as const) {
        if (dir > 0 && p.s > T - 1) continue
        if (dir < 0 && p.s < 1) continue
        if (p.road === arrive.road && dir === -arrive.dir) continue
        const b = this.bearing(p.road, p.s, dir)
        let turn = ((b - inB) * 180) / Math.PI
        turn = ((turn + 540) % 360) - 180
        if (Math.abs(turn) > BACK_DEG) continue
        out.push({ road: p.road, s: p.s, dir, turn })
      }
    }
    return out
  }

  /** Straight on (staying on the road when it bends less than 50°, else the least turn), and the nearest exit per side */
  choices(j: number, arrive: Heading): { straight: Exit | null; left: Exit | null; right: Exit | null } {
    const ex = this.exits(j, arrive)
    if (!ex.length) return { straight: null, left: null, right: null }
    const same = ex.find((e) => e.road === arrive.road && Math.abs(e.turn) < 50)
    const straight = same ?? ex.reduce((a, b) => (Math.abs(b.turn) < Math.abs(a.turn) ? b : a))
    let left: Exit | null = null
    let right: Exit | null = null
    for (const e of ex) {
      if (e === straight) continue
      const rel = e.turn - straight.turn
      if (Math.abs(rel) < SIDE_MIN_DEG) continue
      if (rel < 0 && (!left || Math.abs(rel) < Math.abs(left.turn - straight.turn))) left = e
      if (rel > 0 && (!right || rel < right.turn - straight.turn)) right = e
    }
    return { straight, left, right }
  }

  /**
   * Walk on from `from` for `lengthM`: straight on at every junction except where `picks` (by order of the junctions
   * met) says a side; a dead end turns round. The legs and the junctions met, their distance from the walk's start
   */
  walk(from: Heading, lengthM: number, picks: Map<number, Side> = new Map(), offsetM = 0): { legs: Leg[]; decisions: Decision[] } {
    const legs: Leg[] = []
    const decisions: Decision[] = []
    let h = { ...from }
    let m = 0
    let guard = 0
    while (m < lengthM && guard++ < 500) {
      const nx = this.next(h)
      legs.push({ road: h.road, s0: h.s, s1: nx.s })
      m += Math.abs(nx.s - h.s)
      const arrive: Heading = { road: h.road, s: nx.s, dir: h.dir }
      if (nx.j < 0) {
        h = { road: h.road, s: nx.s, dir: (-h.dir) as 1 | -1 }
        continue
      }
      const c = this.choices(nx.j, arrive)
      if (!c.straight) {
        h = { road: h.road, s: nx.s, dir: (-h.dir) as 1 | -1 }
        continue
      }
      const pick = picks.get(decisions.length)
      const taken = (pick === 'left' ? c.left : pick === 'right' ? c.right : null) ?? c.straight
      decisions.push({ atM: offsetM + m, junction: nx.j, arrive, straight: c.straight, left: c.left, right: c.right, taken })
      h = { road: taken.road, s: taken.s, dir: taken.dir }
    }
    return { legs, decisions }
  }

  /** The nearest point of any road to (x, z) */
  nearest(x: number, z: number): { road: string; s: number; d: number } {
    let best = { road: '', s: 0, d: Infinity }
    for (const [id, r] of this.w.roads) {
      const t = r.track
      for (let i = 0; i < t.n; i++) {
        const d = Math.hypot(t.x[i] - x, t.z[i] - z)
        if (d < best.d) best = { road: id, s: t.s[i], d }
      }
    }
    return best
  }

  /**
   * The shortest way from a heading to a point on a road (go to): Dijkstra over the junctions. Turning round where
   * one stands costs `uTurnM`. The legs, from `from` to the point
   */
  route(from: Heading, to: { road: string; s: number }, uTurnM = 400): Leg[] | null {
    // Nodes: the junctions, the start and the goal; edges along each road between neighbouring marks
    const extra = new Map<string, { s: number; key: string }[]>()
    const addExtra = (road: string, s: number, key: string) => {
      let l = extra.get(road)
      if (!l) extra.set(road, (l = []))
      l.push({ s, key })
    }
    addExtra(from.road, from.s, 'S')
    addExtra(to.road, to.s, 'D')
    const adj = new Map<string, { to: string; cost: number; leg: Leg }[]>()
    const edge = (a: string, b: string, cost: number, leg: Leg) => {
      let l = adj.get(a)
      if (!l) adj.set(a, (l = []))
      l.push({ to: b, cost, leg })
    }
    for (const road of this.w.roads.keys()) {
      const pts: { s: number; key: string }[] = (this.marks.get(road) ?? []).map((m) => ({ s: m.s, key: 'j' + m.j }))
      pts.push(...(extra.get(road) ?? []))
      pts.sort((a, b) => a.s - b.s)
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1]
        const b = pts[i]
        const len = b.s - a.s
        // The start rides only its own way (turning round costs more)
        const startPen = (k: string, dir: number) => (k === 'S' && dir !== from.dir ? uTurnM : 0)
        edge(a.key, b.key, len + startPen(a.key, 1), { road, s0: a.s, s1: b.s })
        edge(b.key, a.key, len + startPen(b.key, -1), { road, s0: b.s, s1: a.s })
      }
    }
    const dist = new Map<string, number>([['S', 0]])
    const prev = new Map<string, { from: string; leg: Leg }>()
    const done = new Set<string>()
    for (;;) {
      let u: string | null = null
      let ud = Infinity
      for (const [k, d] of dist) if (!done.has(k) && d < ud) {
        ud = d
        u = k
      }
      if (u === null) return null
      if (u === 'D') break
      done.add(u)
      for (const e of adj.get(u) ?? []) {
        const nd = ud + e.cost
        if (nd < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, nd)
          prev.set(e.to, { from: u, leg: e.leg })
        }
      }
    }
    const legs: Leg[] = []
    for (let k = 'D'; k !== 'S'; ) {
      const p = prev.get(k)!
      legs.unshift(p.leg)
      k = p.from
    }
    return legs
  }
}

/** A path's points in the world's frame [x, z, y] every STEP_M, and the metres along it at each */
export function legsXZ(w: CompiledWorld, legs: Leg[]): { x: number; z: number; y: number; m: number }[] {
  const out: { x: number; z: number; y: number; m: number }[] = []
  let m = 0
  for (const leg of legs) {
    const t = w.roads.get(leg.road)!.track
    const dir = leg.s1 >= leg.s0 ? 1 : -1
    const i0 = Math.round(leg.s0 / STEP_M)
    const i1 = Math.round(leg.s1 / STEP_M)
    for (let i = i0; dir > 0 ? i <= i1 : i >= i1; i += dir) {
      const k = Math.max(0, Math.min(t.n - 1, i))
      const last = out[out.length - 1]
      if (last) {
        const d = Math.hypot(t.x[k] - last.x, t.z[k] - last.z)
        if (d < 0.5) continue
        m += d
      }
      out.push({ x: t.x[k], z: t.z[k], y: t.y[k], m })
    }
  }
  return out
}

/** The path as the ride's points, projected about the world point `origin` (the ride's first point) */
export function legsToPoints(w: CompiledWorld, legs: Leg[], origin: { x: number; z: number }): RoutePointOut[] {
  const [lng0, lat0] = localProjection(w.def.lng, w.def.lat).toLngLat(origin.x, origin.z)
  const proj = localProjection(lng0, lat0)
  return legsXZ(w, legs).map((p) => {
    const [lng, lat] = proj.toLngLat(p.x - origin.x, p.z - origin.z)
    return { lat, lng, elevation: p.y, distance: p.m }
  })
}

/** Cut a path's legs at `m` metres: the legs before, and the heading there */
export function cutLegs(legs: Leg[], m: number): { before: Leg[]; at: Heading } {
  const before: Leg[] = []
  let acc = 0
  for (const leg of legs) {
    const len = Math.abs(leg.s1 - leg.s0)
    const dir = (leg.s1 >= leg.s0 ? 1 : -1) as 1 | -1
    if (acc + len >= m) {
      const s = leg.s0 + dir * (m - acc)
      // Snap onto the sample grid so the kept points are exactly the ridden ones
      const sq = Math.max(Math.min(leg.s0, leg.s1), Math.min(Math.max(leg.s0, leg.s1), Math.abs(leg.s1 - s) < 0.01 ? leg.s1 : Math.round(s / STEP_M) * STEP_M))
      if (Math.abs(sq - leg.s0) > 0.5) before.push({ road: leg.road, s0: leg.s0, s1: sq })
      return { before, at: { road: leg.road, s: sq, dir } }
    }
    before.push(leg)
    acc += len
  }
  const last = legs[legs.length - 1]
  return { before: legs.slice(), at: { road: last.road, s: last.s1, dir: (last.s1 >= last.s0 ? 1 : -1) as 1 | -1 } }
}
