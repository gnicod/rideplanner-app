// Open worlds: invented, painted maps per biome with a road network, where every route (a stage) is a path through
// the same roads. Pure data and geometry, no three.js: the world's frame is the 3D world's (x metres east, z metres
// south, y metres of altitude), anchored at a fictional lng/lat so a route has real coordinates for the rest of the app.
//
// A world is authored as a raw terrain function, roads as control points and routes as legs along roads. compileWorld
// smooths the roads (centripetal Catmull-Rom, resampled every STEP_M), gives them a grade-limited profile that hugs the
// terrain, pins the ends that meet another road onto it (junctions share one point and one height), and carves the
// terrain to the roads (a flat bed under the asphalt, blended back into the hillside).
import type { LandmarkStamp } from './landmark-stamps'
import { localProjection } from '@terrae/engine/simulation'
import type { Track } from '@terrae/engine/simulation'
import { signatureLegs } from './signature-routes'
import { ROAD_GRADE_CHANGE_PER_10M } from '@terrae/engine/simulation'

export const STEP_M = 4

export interface RoadDef {
  id: string
  name: string
  /** Control points [x, z], metres */
  pts: [number, number][]
  /** A point on this road where the scenery should line up with a map stop. */
  destination?: { x: number; z: number }
  /** Half width of the asphalt, metres */
  half?: number
  /** Steepest grade the profile allows (0.09 = 9 %) */
  maxGrade?: number
  /** Fixed profile. Each point has an elevation and sits STEP_M from the previous point. */
  elevationsM?: readonly number[]
  /** Start of a cobbled sector extending to the end of the road, in road metres. */
  cobblesFromM?: number
  /** Narrow country lanes have neither centre nor edge paint. */
  unmarked?: boolean
  /** Adds discoverable distance without raising the original jersey target. */
  extension?: boolean
  /** Keep the natural valley floor under an elevated span. */
  bridge?: { span: number; halfSpan: number }
}

/** A leg of a route: a road ridden forward or backward between two marks (metres along the road, 'start', 'end', or the id of a road that meets it there) */
export interface LegDef {
  road: string
  from?: number | string
  to?: number | string
}

export interface RouteDef {
  id: string
  name: string
  blurb?: string
  district?: boolean
  legs: LegDef[]
  format?: 'road' | 'itt'
}

export interface PlaceDef {
  kind: string
  x: number
  z: number
  /** Kind-specific: size, count, facing, a polyline... */
  [k: string]: unknown
}

export interface WorldDef {
  id: string
  name: string
  /** Short title, stops and low-to-high relief colours for the ride map. */
  title: string
  stops: { name: string; x: number; z: number; viewpoint?: boolean; secret?: boolean; stamp?: LandmarkStamp }[]
  palette: string[]
  waterLevel?: number
  /** The fictional anchor of the map's origin */
  lng: number
  lat: number
  /** Map extent, metres */
  bounds: { x0: number; z0: number; x1: number; z1: number }
  /** Raw ground altitude, metres (the sea is under 0) */
  terrain: (x: number, z: number) => number
  /** Additional relief away from the roads. Excluded from the ridden profile. */
  hillside?: (x: number, z: number) => number
  roads: RoadDef[]
  routes: RouteDef[]
  places: PlaceDef[]
  /** The biome kit that dresses it */
  kit: string
}

export interface CompiledRoad {
  def: RoadDef
  /** A Track in world coordinates (y = altitude, baseAlt 0) */
  track: Track
}

export interface CompiledWorld {
  def: WorldDef
  roads: Map<string, CompiledRoad>
  /** Ground altitude after the roads are carved in */
  heightAt: (x: number, z: number) => number
  /** Distance to the nearest road's centre line and that road's height there (Infinity, NaN far from any road) */
  roadNear: (x: number, z: number) => { d: number; y: number; id: string }
}

/** Centripetal Catmull-Rom through the control points, sampled densely */
function spline(pts: [number, number][]): [number, number][] {
  const out: [number, number][] = []
  const P = [pts[0], ...pts, pts[pts.length - 1]]
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]]
    const seg = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
    const n = Math.max(2, Math.ceil(seg / 2))
    const tj = (a: [number, number], b: [number, number]) => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])))
    const t0 = 0
    const t1 = t0 + tj(p0, p1)
    const t2 = t1 + tj(p1, p2)
    const t3 = t2 + tj(p2, p3)
    for (let k = 0; k < n; k++) {
      const t = t1 + ((t2 - t1) * k) / n
      const L = (a: [number, number], b: [number, number], ta: number, tb: number): [number, number] => {
        const u = (t - ta) / (tb - ta)
        return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
      }
      const A1 = L(p0, p1, t0, t1)
      const A2 = L(p1, p2, t1, t2)
      const A3 = L(p2, p3, t2, t3)
      const B1 = L(A1, A2, t0, t2)
      const B2 = L(A2, A3, t1, t3)
      out.push(L(B1, B2, t1, t2))
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

/** Resample a polyline every `step` metres */
function resample(line: [number, number][], step: number, intervals?: number): { x: number[]; z: number[]; s: number[] } {
  const acc = [0]
  for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
  const total = acc[acc.length - 1]
  const n = (intervals ?? Math.max(1, Math.floor(total / step))) + 1
  const spacing = intervals ? total / intervals : step
  const x: number[] = []
  const z: number[] = []
  const s: number[] = []
  let j = 0
  for (let k = 0; k < n; k++) {
    const d = k === n - 1 ? total : k * spacing
    while (j < acc.length - 2 && acc[j + 1] < d) j++
    const span = acc[j + 1] - acc[j]
    const t = span > 0 ? (d - acc[j]) / span : 0
    x.push(line[j][0] + (line[j + 1][0] - line[j][0]) * t)
    z.push(line[j][1] + (line[j + 1][1] - line[j][1]) * t)
    s.push(d)
  }
  return { x, z, s }
}

/** A road profile: the terrain smoothed over `win` metres, then grade-limited both ways; pinned ends stay put */
function profile(raw: number[], step: number, maxGrade: number, pinA: number | null, pinB: number | null): number[] {
  const n = raw.length
  const win = Math.max(1, Math.round(60 / step))
  const sm = raw.map((_, i) => {
    let a = 0
    let c = 0
    for (let k = Math.max(0, i - win); k <= Math.min(n - 1, i + win); k++) {
      a += raw[k]
      c++
    }
    return a / c
  })
  // Pins pull the ends onto their junction heights, blended over 200 m
  const start = sm[0]
  const blend = Math.round(200 / step)
  for (let i = 0; i < n; i++) {
    if (pinA !== null && i < blend) sm[i] += (pinA - start) * (1 - i / blend) ** 2
    if (pinB !== null && i > n - 1 - blend) sm[i] += (pinB - sm[n - 1]) * (1 - (n - 1 - i) / blend) ** 2
  }
  if (pinA !== null) sm[0] = pinA
  if (pinB !== null) sm[n - 1] = pinB
  const g = maxGrade * step
  const y = sm.slice()
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < n; i++) y[i] = Math.min(y[i - 1] + g, Math.max(y[i - 1] - g, y[i]))
    if (pinB !== null) y[n - 1] = pinB
    for (let i = n - 2; i >= 0; i--) y[i] = Math.min(y[i + 1] + g, Math.max(y[i + 1] - g, y[i]))
    if (pinA !== null) y[0] = pinA
  }
  return y
}

// The simulator measures straight chords between points. Following the surveyed
// tangents with exact length chords prevents bends shortening the stage and
// changing its grades when projected back into a ride.
export function surveyPoints(controls: [number, number][], intervals: number) {
  const { x, z } = resample(spline(controls), STEP_M, intervals)
  const pts = [controls[0]]
  for (let i = 1; i <= intervals; i++) {
    const dx = x[i] - x[i - 1], dz = z[i] - z[i - 1]
    const scale = STEP_M / Math.hypot(dx, dz)
    pts.push([pts[i - 1][0] + scale * dx, pts[i - 1][1] + scale * dz])
  }
  return pts
}

// Move the connecting road onto each fixed climb endpoint. Ease the sub-step
// offset over 40 m on both sides so the junction doesn't kink the approach.
function alignJunction(line: ReturnType<typeof resample>, [x, z]: [number, number]) {
  const { x: xs, z: zs } = line
  let nearest = 0, distance = Infinity
  for (let i = 0; i < xs.length; i++) {
    const d = (xs[i] - x) ** 2 + (zs[i] - z) ** 2
    if (d < distance) {
      nearest = i
      distance = d
    }
  }
  const dx = x - xs[nearest], dz = z - zs[nearest]
  for (let i = Math.max(1, nearest - 10); i <= Math.min(xs.length - 2, nearest + 10); i++) {
    const weight = (1 + Math.cos(Math.PI * (i - nearest) / 10)) / 2
    xs[i] += dx * weight
    zs[i] += dz * weight
  }
}

/** Round only abrupt vertical bends left by the two-way grade clamp.
 * Moving one vertex toward its neighbours' chord brings both grades
 * closer without changing their combined rise or exceeding either slope.
 * Use actual spacings because the last segment can be nearly two steps. */
function roundGrades(y: number[], s: number[]) {
  const end = y.length - 1
  const limit = ROAD_GRADE_CHANGE_PER_10M / 10
  // Alternate directions to spread a sharp break to both sides. A bounded
  // pass count keeps compilation cheap even on a very long alpine road.
  for (let pass = 0; pass < 24; pass++) {
    let moved = false
    for (let j = 1; j < end; j++) {
      const i = pass % 2 ? end - j : j
      const a = s[i] - s[i - 1]
      const b = s[i + 1] - s[i]
      const bend = (y[i + 1] - y[i]) / b - (y[i] - y[i - 1]) / a
      const excess = Math.abs(bend) - limit * (a + b) / 2
      if (excess < 1e-6) continue
      y[i] += Math.sign(bend) * excess * a * b / (a + b)
      moved = true
    }
    if (!moved) break
  }
}

const CELL = 50

export function compileWorld(def: WorldDef): CompiledWorld {
  const roads = new Map<string, CompiledRoad>()
  // Spatial hash of every road sample: [x, z, y, roadIndex]
  const grid = new Map<number, number[]>()
  const ids: string[] = []
  const key = (cx: number, cz: number) => cx * 65536 + cz
  const nearestOn = (x: number, z: number, maxD: number, skip?: string) => {
    const best = { d: Infinity, x: 0, z: 0, y: NaN, id: '' }
    let distance2 = Infinity
    const r = Math.ceil(maxD / CELL)
    const cx = Math.floor(x / CELL)
    const cz = Math.floor(z / CELL)
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        const list = grid.get(key(cx + i, cz + j))
        if (!list) continue
        for (let k = 0; k < list.length; k += 4) {
          if (skip && ids[list[k + 3]] === skip) continue
          const dx = list[k] - x, dz = list[k + 1] - z
          const d2 = dx * dx + dz * dz
          if (d2 >= distance2) continue
          distance2 = d2
          best.x = list[k]
          best.z = list[k + 1]
          best.y = list[k + 2]
          best.id = ids[list[k + 3]]
        }
      }
    best.d = Math.sqrt(distance2)
    return best
  }
  const junctions = def.roads.filter(r => r.elevationsM).flatMap(r => [r.pts[0], r.pts[r.pts.length - 1]])
  function roadLine(r: RoadDef) {
    if (r.elevationsM) {
      if (r.elevationsM.length !== r.pts.length) throw new Error('Missing elevation sample on ' + r.name)
      return {
        x: r.pts.map(p => p[0]), z: r.pts.map(p => p[1]),
        s: r.pts.map((_, i) => i * STEP_M), y: r.elevationsM,
      }
    }
    const pts = r.pts.map((p) => [p[0], p[1]] as [number, number])
    // An end within 30 m of a road already laid joins it: same point, same height
    let pinA: number | null = null
    let pinB: number | null = null
    const a = nearestOn(pts[0][0], pts[0][1], 30)
    if (a.d < 30) {
      pts[0] = [a.x, a.z]
      pinA = a.y
    }
    const b = nearestOn(pts[pts.length - 1][0], pts[pts.length - 1][1], 30)
    if (b.d < 30) {
      pts[pts.length - 1] = [b.x, b.z]
      pinB = b.y
    }
    const line = resample(spline(pts), STEP_M)
    for (const point of junctions) {
      if (r.pts.some(p => p[0] === point[0] && p[1] === point[1])) alignJunction(line, point)
    }
    const raw = line.x.map((x, i) => Math.max(1.5, def.terrain(x, line.z[i])))
    const y = profile(raw, STEP_M, r.maxGrade ?? 0.085, pinA, pinB)
    roundGrades(y, line.s)
    return { ...line, y }
  }
  for (const r of def.roads) {
    const line = roadLine(r)
    const { y } = line
    const n = line.s.length
    const track: Track = {
      n,
      s: Float64Array.from(line.s),
      x: Float64Array.from(line.x),
      z: Float64Array.from(line.z),
      y: Float64Array.from(y),
      baseAlt: 0,
      total: line.s[n - 1],
      truncated: false,
      routeTotal: line.s[n - 1],
    }
    roads.set(r.id, { def: r, track })
    const idx = ids.push(r.id) - 1
    for (let i = 0; i < n; i++) {
      const k = key(Math.floor(line.x[i] / CELL), Math.floor(line.z[i] / CELL))
      let list = grid.get(k)
      if (!list) grid.set(k, (list = []))
      list.push(line.x[i], line.z[i], y[i], idx)
    }
  }
  const decks = new Map<string,{ x:number; z:number; dx:number; dz:number; half:number }>()
  for(const [id,{def,track:t}] of roads) {
    if(!def.bridge)continue
    const {span,halfSpan}=def.bridge
    const i=Math.round(span/STEP_M)
    const n=Math.floor(halfSpan/STEP_M)
    const dx=t.x[i+n]-t.x[i-n], dz=t.z[i+n]-t.z[i-n]
    const len=Math.hypot(dx,dz)
    decks.set(id,{x:t.x[i],z:t.z[i],dx:dx/len,dz:dz/len,half:halfSpan})
  }
  // On steep massifs, grade limiting can put the road hundreds of metres
  // below the raw surface. Ease those deep cuts out into the surrounding
  // slopes, beyond the precise road bed. Bake the affected cells once,
  // only when the world is rendered. The rider's profile stays untouched.
  const banks = new Map<number, number>()
  let prepared = false
  function prepareBanks() {
    prepared = true
    for (const { track: t, def: road } of roads.values()) {
      for (let k = 0; k < t.n; k += 12) {
        if (road.bridge && Math.abs(t.s[k] - road.bridge.span) < road.bridge.halfSpan) continue
        const x = t.x[k], z = t.z[k], y = t.y[k]
        const cut = def.terrain(x, z) + (def.hillside?.(x, z) ?? 0) - y
        if (cut < 90) continue
        const radius = Math.min(15, 5 + Math.ceil(Math.sqrt(cut) / 3))
        const cx = Math.round(x / CELL), cz = Math.round(z / CELL)
        for (let i = cx - radius; i <= cx + radius; i++) {
          const dx = i * CELL - x
          for (let j = cz - radius; j <= cz + radius; j++) {
            const dz = j * CELL - z
            const d2 = dx * dx + dz * dz
            const ceiling = y + 34 + .29 * Math.sqrt(d2) + .0027 * d2
            const id = key(i, j)
            if (ceiling < (banks.get(id) ?? Infinity)) banks.set(id, ceiling)
          }
        }
      }
    }
  }
  function valley(x: number, z: number, raw: number) {
    if (!prepared) prepareBanks()
    if (!banks.size) return raw
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL)
    const u = x / CELL - i, v = z / CELL - j, id = key(i, j)
    // Interpolate the excess, so a hillside that clears the ceiling
    // retains its own shape, including on the perimeter of the grid.
    const excess = (k: number) => Math.max(0, raw - (banks.get(k) ?? Infinity))
    const lower = (1 - v) * ((1 - u) * excess(id) + u * excess(id + 65536)) +
      v * ((1 - u) * excess(id + 1) + u * excess(id + 65537))
    if (!lower) return raw
    const fold = Math.sin(.035 * x + .012 * z) + .7 * Math.sin(.059 * z - .018 * x)
    return raw - lower + Math.min(lower * .05, 7) * fold
  }
  const BED = 9
  const BLEND = 40
  const REACH = 130
  const roadNear = (x: number, z: number) => {
    const b = nearestOn(x, z, 54)
    return { d: b.d, y: b.y, id: b.id }
  }
  // The ground meets the road: a flat bed under the asphalt, then a bank back to the hillside, as wide as the cut is deep
  // (a road cut 60 m into a slope opens a valley 130 m wide, not a trench)
  const alpine = [
    'alps',
    'dolomites',
    'asturias',
    'norway',
    'rockies',
    'nepal',
    'patagonia',
    'peru',
    'china',
    'iceland',
    'pyrenees',
    'newzealand',
    'scotland',
    'utah',
  ].includes(def.id)
  const heightAt = (x: number, z: number) => {
    let raw = def.terrain(x, z) + (def.hillside?.(x, z) ?? 0)
    // The sea floor stays where it is (a quay road runs right along the water)
    if (raw < 0) return raw
    const b = nearestOn(x, z, REACH)
    const deck = decks.size ? decks.get(b.id) : undefined
    let keep = 0
    if (deck) {
      const along = Math.abs((x-deck.x)*deck.dx + (z-deck.z)*deck.dz)
      const cross = Math.abs((z-deck.z)*deck.dx - (x-deck.x)*deck.dz)
      const t = Math.max(0, Math.min(1, (deck.half-along)/18, (76-cross)/36))
      keep = t*t*(3-2*t)
    }
    // A bridge does not flatten the existing mountain relief below it.
    // The two attachment zones blend into the usual road bed.
    const reliefDistance = keep ? Math.max(b.d, keep*REACH) : b.d
    // Broad folds cut the distant slopes. Mask both the shore and the
    // entire inner road bed. No relief enters the sampled trainer profile.
    if (alpine && reliefDistance > 62 && raw > 140) {
      const falloff = Math.min(1, (reliefDistance - 62) / 64)
      const ridge = Math.sin(0.008 * x + 0.004 * z + 1.24 * Math.sin(z * 0.006))
      const gully = Math.abs(Math.sin(0.013 * z - 0.005 * x + 0.52 * ridge))
      raw +=
        falloff * falloff * (3 - 2 * falloff) * Math.min(53, (raw - 140) * 0.15) * (0.48 * ridge + 0.92 * gully - 0.74)
    }
    if (raw > 45 && keep < 1) {
      const relief = valley(x, z, raw)
      // Preserve higher roads and the ends of viaducts at switchbacks.
      const floor = b.d < REACH ? b.y + 35 - Math.max(0, b.d - 55) ** 2 * .12 : -Infinity
      raw -= (1 - keep) * Math.max(0, raw - Math.max(floor, relief))
    }
    if (!(b.d < REACH)) return raw
    const bed = b.y - 0.25
    const span = Math.min(REACH, Math.max(BLEND, BED + Math.abs(raw - bed) * 1.5))
    if (b.d >= span) return raw
    const t = Math.max(0, Math.min(1, (b.d - BED) / (span - BED)))
    const w = t * t * (3 - 2 * t)
    return bed + (raw - bed) * (raw < bed ? Math.max(w, keep) : w)
  }
  return { def, roads, heightAt, roadNear }
}

/** The metres along `road` nearest to where `other` road meets it (its start or its end) */
function junctionS(w: CompiledWorld, road: string, other: string): number {
  const t = w.roads.get(road)!.track
  const o = w.roads.get(other)!.track
  let best = 0
  let bd = Infinity
  for (const [ox, oz] of [[o.x[0], o.z[0]], [o.x[o.n - 1], o.z[o.n - 1]]]) {
    for (let i = 0; i < t.n; i++) {
      const d = Math.hypot(t.x[i] - ox, t.z[i] - oz)
      if (d < bd) {
        bd = d
        best = t.s[i]
      }
    }
  }
  return best
}

export interface RoutePointOut {
  lat: number
  lng: number
  elevation: number
  distance: number
}

/** Persist a custom itinerary on the same sample grid as authored routes. */
export function itineraryId(w: CompiledWorld, legs: readonly { road: string; s0: number; s1: number }[]): string {
  return 'path.' + legs.map(({ road, s0, s1 }) => {
    const last = w.roads.get(road)!.track.n - 1
    const sample = (s: number) => Math.min(last, Math.round(s / STEP_M))
    return [road, sample(s0), sample(s1)].join('_')
  }).join('.')
}

function itineraryLegs(w: CompiledWorld, id: string) {
  const legs = []
  if (id.length > 4096) return []
  let samples = 0
  for (const part of id.slice(5).split('.')) {
    const match = /^([a-z0-9_-]+)_(\d+)_(\d+)$/i.exec(part)
    if (!match) return []
    const [, road, a, b] = match
    const track = w.roads.get(road)?.track
    samples += Math.abs(+a - +b)
    if (!track || Math.max(+a, +b) >= track.n || a === b || samples > 50000) return []
    legs.push({ road, s0: +a * STEP_M, s1: +b * STEP_M })
  }
  return legs
}

// Riding and discovery must follow the same junction marks in either direction.
export function routeLegs(w: CompiledWorld, routeId: string) {
  if (routeId.startsWith('path.')) return itineraryLegs(w, routeId)
  if (routeId === 'signature') return signatureLegs(w)
  if (routeId === 'highroad') {
    const road = w.roads.get(routeId)
    return road ? [{ road: routeId, s0: 0, s1: road.track.total }] : []
  }
  const route = w.def.routes.find(r => r.id === routeId)
  return (route?.legs ?? []).map(leg => {
    const t = w.roads.get(leg.road)!.track
    const mark = (m: number | string | undefined, dflt: number) => (m === undefined ? dflt : typeof m === 'number' ? m : m === 'start' ? 0 : m === 'end' ? t.total : junctionS(w, leg.road, m))
    return { road: leg.road, s0: mark(leg.from, 0), s1: mark(leg.to, t.total) }
  })
}

/** A route of the world as points every STEP_M, in lng/lat from the world's anchor (the ride app's RouteData input) */
export function routePoints(w: CompiledWorld, routeId: string): RoutePointOut[] {
  const pts: [number, number, number][] = []
  for (const { road, s0: a, s1: b } of routeLegs(w, routeId)) {
    const t = w.roads.get(road)!.track
    const dir = b >= a ? 1 : -1
    const i0 = Math.round(a / STEP_M)
    const i1 = Math.round(b / STEP_M)
    for (let i = i0; dir > 0 ? i <= i1 : i >= i1; i += dir) {
      const k = Math.max(0, Math.min(t.n - 1, i))
      const last = pts[pts.length - 1]
      if (last && Math.hypot(t.x[k] - last[0], t.z[k] - last[1]) < 0.5) continue
      pts.push([t.x[k], t.z[k], t.y[k]])
    }
  }
  if (!pts.length) return []
  // Projected about the route's own start: the ride projects a route about its first point, so the track it builds
  // lands exactly on the world's road (a projection about the world's anchor drifts metres over a long route)
  const [x0, z0] = [pts[0][0], pts[0][1]]
  const [lng0, lat0] = localProjection(w.def.lng, w.def.lat).toLngLat(x0, z0)
  const proj = localProjection(lng0, lat0)
  const out: RoutePointOut[] = []
  let dist = 0
  for (let i = 0; i < pts.length; i++) {
    if (i) dist += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    const [lng, lat] = proj.toLngLat(pts[i][0] - x0, pts[i][1] - z0)
    out.push({ lat, lng, elevation: pts[i][2], distance: dist })
  }
  return out
}

/** The world's metres of a route's first point (the ride's track is drawn relative to it) */
export function routeOrigin(w: CompiledWorld, routeId: string): { x: number; z: number } {
  const leg = routeLegs(w, routeId)[0]
  const t = w.roads.get(leg.road)!.track
  const a = leg.s0
  const k = Math.max(0, Math.min(t.n - 1, Math.round(a / STEP_M)))
  return { x: t.x[k], z: t.z[k] }
}
