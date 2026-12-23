import { type Heading, type Leg, type WorldGraph, STEP_M } from '../../../packages/terrae-worlds'

export interface RideLoop {
  path: Leg[]
  distance: number
  gain: number
  minutes: number
  fresh: number
}

/** Simple circuits from the rider's current heading. Each junction is
 * visited once, so the two ends of the starting road cannot be counted
 * twice. Map progress is already merged by WorldExploration. */
export function rideLoops(graph: WorldGraph, start: Heading, covered: readonly Leg[]): RideLoop[] {
  const candidates: RideLoop[] = []
  const path: Leg[] = []
  const seen = new Set<number>()
  const origin = graph.marks.get(start.road)?.find(m => Math.abs(m.s - start.s) < .5)?.j
  const entry = graph.next(start)
  const costs = new Map<string, { distance: number; gain: number; fresh: number }>()
  const cost = ({ road, s0, s1 }: Leg) => {
    const key = road + '/' + s0 + '/' + s1
    const saved = costs.get(key)
    if (saved) return saved
    const t = graph.w.roads.get(road)!.track
    const dir = s0 < s1 ? 1 : -1
    const index = (s: number) => Math.min(t.n - 1, Math.round(s / STEP_M))
    let distance = 0, gain = 0
    const end = index(s1)
    for (let i = index(s0); i !== end; i += dir) {
      distance += Math.hypot(t.x[i + dir] - t.x[i], t.z[i + dir] - t.z[i])
      gain += Math.max(0, t.y[i + dir] - t.y[i])
    }
    const a = Math.min(s0, s1), b = Math.max(s0, s1)
    let fresh = b - a
    for (const leg of covered) if (leg.road === road)
      fresh -= Math.max(0, Math.min(leg.s1, b) - Math.max(leg.s0, a))
    const result = { distance, gain, fresh: distance * Math.max(0, fresh) / (b - a) }
    costs.set(key, result)
    return result
  }

  // Allow 25 km/h on the flat and another 3 minutes per 100 m of ascent.
  const duration = (distance: number, gain: number) => Math.ceil(distance * 60 / 25000 + gain * .03)
  const visit = (h: Heading, d: number, up: number, unvisited: number) => {
    const next = graph.next(h)
    const home = path.length > 0 && h.road === start.road && h.dir === start.dir &&
      (start.s - h.s) * h.dir > 0 && (next.s - start.s) * h.dir >= 0
    const leg = { road: h.road, s0: h.s, s1: home ? start.s : next.s }
    if (Math.abs(leg.s1 - leg.s0) < .5) return
    const stats = cost(leg)
    const distance = d + stats.distance, gain = up + stats.gain, fresh = unvisited + stats.fresh
    path.push(leg)
    if (home || next.j === origin) {
      const minutes = duration(distance, gain)
      candidates.push({ path: path.slice(), distance, gain: Math.round(gain), minutes, fresh })
    } else if (origin === undefined && entry.j >= 0 && next.j === entry.j && path.length > 2) {
      // A spur (e.g. the approach to Catalunya's corniche) can only
      // return along its first stretch. Count that stretch as new once.
      const exits = graph.exits(next.j, { ...h, s: next.s })
      if (exits.some(e => e.road === start.road && e.dir === -start.dir)) {
        const back = { road: start.road, s0: entry.s, s1: start.s }
        const tail = cost(back)
        const metres = distance + tail.distance
        const rise = gain + tail.gain
        candidates.push({ path: [...path, back], distance: metres, gain: Math.round(rise),
          minutes: duration(metres, rise), fresh })
      }
    } else if (next.j >= 0 && !seen.has(next.j)) {
      seen.add(next.j)
      for (const exit of graph.exits(next.j, { ...h, s: next.s })) visit(exit, distance, gain, fresh)
      seen.delete(next.j)
    }
    path.pop()
  }
  visit(start, 0, 0, 0)
  return candidates.sort((a, b) => b.fresh - a.fresh || a.minutes - b.minutes || a.gain - b.gain)
}

export function suggestLoop(loops: RideLoop[], minutes: number, ascent: number) {
  return loops.find(loop => loop.minutes <= minutes && loop.gain <= ascent)
}
