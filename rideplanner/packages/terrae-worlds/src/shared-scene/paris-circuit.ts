import { frenchApproach } from './french-approaches'

// Stationing of the compressed Paris stage. A lap is a physical repeat:
// elapsed race distance always increases, while position wraps on the map.
// Sector 14 remains the second pass at Sacré-Cœur on all three time budgets.
export function parisCircuit(length: number) {
  const block = length / 24
  const peak = 14 * block
  const hillLap = 6 * block
  const firstPeak = peak - hillLap
  const climb = Math.min(865, 2.28 * block)
  const exit = Math.min(135, .37 * block)
  const lap = 3 * block
  const line = 18 * block
  const radius = Math.min(42, .103 * block)
  const flare = .62 * radius
  const lane = Math.min(7.5, radius * .4)
  // Two tangent curves lead into each place. The long arc runs around
  // the monument, then the opposite carriageway comes back beside us.
  const angle = Math.acos((lane + flare) / (radius + flare))
  const turn = 2 * flare * angle + radius * (Math.PI + 2 * angle)
  const straight = lap / 2 - turn
  const lead = Math.min(straight * .64, .74 * block)
  const ahead = straight - lead
  const reach = (radius + flare) * Math.sin(angle)
  const merge = line - .8 * lead
  return {
    block, peak, hillLap, firstPeak, climb, exit, lap, line, merge,
    tower: .129 * length,
    radius, flare, angle, lane, turn, straight, lead, ahead,
    arc: ahead + reach,
    concorde: -lead - reach,
  }
}

type Point = { x: number; z: number }

// Ink the road once in metres. Only the opening run along the Seine and
// the two departures from the hill are different between passages.
export function parisRoute(length: number) {
  const c = parisCircuit(length)
  const { firstPeak, peak, hillLap, climb, exit, merge, line, lap } = c
  const approach = frenchApproach('gt-sacre-coeur', length)!
  const a = firstPeak - climb, b = firstPeak + exit
  const last = peak + exit
  const smooth = (t: number) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
  // Sample the varying street bearings at metre intervals, once per
  // course. Interpolate the same table on both climbs.
  function street(start: Point, from: number, to: number, heading: (s: number) => number) {
    const n = Math.max(1, Math.ceil(to - from)), step = (to - from) / n
    const points = [start]
    for (let i = 0; i < n; i++) {
      const t = heading(from + (i + .5) * step)
      const p = points[i]
      points.push({ x: p.x + step * Math.cos(t), z: p.z + step * Math.sin(t) })
    }
    return (at: number) => {
      const u = Math.max(0, Math.min(n, (at - from) / step))
      const i = Math.min(n - 1, Math.floor(u))
      const p = points[i], q = points[i + 1]
      return { x: p.x + (q.x - p.x) * (u - i), z: p.z + (q.z - p.z) * (u - i) }
    }
  }
  const seine = street({ x: 0, z: 0 }, 0, a, s => {
    const u = s - c.tower
    const quay = .185 * (1 - smooth((u + 412) / 142)) - .08 * smooth((u + 300) / 98) * (1 - smooth((u - 188) / 91))
    const turn = .6 * smooth((u - 108) / 98) * (1 - smooth((s - a + 95) / 95))
    return (quay + turn) * smooth((a - s) / 45)
  })
  const up = street(seine(a), a, b, s => {
    const u = s - firstPeak
    const full = u < 0 ? u * 865 / climb : u * 135 / exit
    return approach(peak + full, 0) * smooth((s - a) / 90) * smooth((b - s) / 71)
  })
  const low = up(a), high = up(b)
  const width = high.x - low.x
  // Two semicircles and a westbound street close the first descent.
  // Unequal radii absorb the north/south offset of Rue Lepic.
  const sum = (hillLap - (b - a) - width) / Math.PI
  const r = sum / 2 - (high.z - low.z) / 4
  const q = sum - r
  function descent(d: number) {
    if (d < Math.PI * r) return { x: high.x + r * Math.sin(d / r), z: high.z + r * (1 - Math.cos(d / r)) }
    d -= Math.PI * r
    if (d < width) return { x: high.x - d, z: high.z + 2 * r }
    const t = (d - width) / q
    return { x: low.x - q * Math.sin(t), z: low.z + q * (1 + Math.cos(t)) }
  }
  // Approach Concorde from outside the circuit. Join the avenue on the
  // finish side of the obelisk, clear of the returning carriageway.
  const link = street(high, last, merge, s => {
    const f = (s - last) / (merge - last)
    return -.50 * smooth(f / .15) * (1 - smooth((f - .22) / .2)) -
      .95 * smooth((f - .52) / .22) * smooth((1 - f) / .064)
  })
  const join = link(merge)
  const { lane, ahead, lead, straight, turn, flare, angle, arc, concorde, radius } = c
  const centre = { x: join.x + (line - merge), z: join.z - lane }
  function round(d: number, sign: number) {
    const start = sign > 0 ? ahead : -lead
    const pivot = sign > 0 ? arc : concorde
    const entry = angle * flare
    if (d < entry || d > turn - entry) {
      const f = Math.min(d, turn - d) / flare
      return { x: start + sign * flare * Math.sin(f), z: sign * (d < entry ? 1 : -1) * (lane + flare * (1 - Math.cos(f))) }
    }
    const f = (d - entry) / radius - angle
    return { x: pivot + sign * radius * Math.sin(f), z: sign * radius * Math.cos(f) }
  }
  function avenue(s: number) {
    let d = ((s - line) % lap + lap) % lap
    if (d < ahead) return { x: d, z: lane }
    d -= ahead
    if (d < turn) return round(d, 1)
    d -= turn
    if (d < straight) return { x: ahead - d, z: -lane }
    d -= straight
    if (d < turn) return round(d, -1)
    return { x: -lead + d - turn, z: lane }
  }
  return (s: number) => {
    if (s <= a) return seine(s)
    if (s <= b) return up(s)
    if (s < a + hillLap) return descent(s - b)
    if (s <= last) return up(s - hillLap)
    if (s < merge) return link(s)
    const p = avenue(s)
    return { x: centre.x + p.x, z: centre.z + p.z }
  }
}
