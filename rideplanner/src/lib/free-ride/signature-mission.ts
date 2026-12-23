import { type CompiledWorld, signature, signatureLegs, livingPlan } from '../../../packages/terrae-worlds'
import type { Exploration } from './world-exploration'

type Mark = { road: string; s: number; elevation: number; distance: number }
const routes = new WeakMap<CompiledWorld, ReturnType<typeof survey>>()

// Look for the largest uninterrupted climb, allowing short dips in a ridge.
// Use the actual road samples so a reverse itinerary gets the correct summit.
function survey(w: CompiledWorld) {
  const spec = signature(w.def.id)!
  const legs = signatureLegs(w)
  const target = livingPlan(w, 0).find((p) => p.monument === spec.monument)!
  const points: Mark[] = []
  let distance = 0
  let monument = 0
  let last: Mark | undefined
  for (const leg of legs) {
    const t = w.roads.get(leg.road)!.track
    const dir = leg.s1 > leg.s0 ? 1 : -1
    for (let i = 0; i < t.n; i++) {
      const k = dir > 0 ? i : t.n - i - 1
      const s = t.s[k]
      if ((s - leg.s0) * dir < 0 || (s - leg.s1) * dir > 0) continue
      const current = { road: leg.road, s, elevation: t.y[k], distance: distance + Math.abs(s - leg.s0) }
      if (last && last.road === leg.road && Math.abs(last.s - s) < 0.01) continue
      points.push(current)
      last = current
    }
    if (leg.road === target.road) monument = distance + Math.abs(target.s - leg.s0)
    distance += Math.abs(leg.s1 - leg.s0)
  }
  let bottom = points[0],
    peak = bottom,
    start = bottom,
    end = bottom
  let low = Infinity,
    high = -Infinity
  for (const p of points) {
    low = Math.min(low, p.elevation)
    high = Math.max(high, p.elevation)
    if (p.elevation < bottom.elevation || p.elevation < peak.elevation - 15) bottom = peak = p
    if (p.elevation > peak.elevation) peak = p
    if (peak.elevation - bottom.elevation > end.elevation - start.elevation) {
      start = bottom
      end = peak
    }
  }
  const profile = Array.from({ length: 156 }, (_, i) => {
    const p = points[Math.round(((points.length - 1) * i) / 155)]
    return [i * 2, 56 - (50 * (p.elevation - low)) / Math.max(1, high - low)].join(',')
  }).join(' ')
  return {
    spec,
    legs,
    profile,
    monument,
    distance,
    target,
    climb: { start, end, gain: Math.round(end.elevation - start.elevation) },
  }
}

export function signatureMission(w: CompiledWorld, progress: Exploration) {
  let route = routes.get(w)
  if (!route) {
    route = survey(w)
    routes.set(w, route)
  }
  const { target, climb, legs } = route
  let covered = 0,
    ascent = 0,
    base = 0
  // Only fully credited pieces count. A map seek or an isolated visit to
  // the top cannot earn a climb. Existing rides count in either direction.
  for (const leg of legs) {
    const low = Math.min(leg.s0, leg.s1),
      high = Math.max(leg.s0, leg.s1)
    for (const part of progress.roads) {
      if (part.road !== leg.road) continue
      const a = Math.max(low, part.s0),
        b = Math.min(high, part.s1)
      if (b <= a) continue
      covered += b - a
      const from = base + Math.min(Math.abs(a - leg.s0), Math.abs(b - leg.s0))
      ascent += Math.max(0, Math.min(from + b - a, climb.end.distance) - Math.max(from, climb.start.distance))
    }
    base += high - low
  }
  const climbLength = climb.end.distance - climb.start.distance
  const visit = progress.roads.some((l) => l.road === target.road && l.s0 <= target.s && l.s1 >= target.s)
  const summit = ascent >= climbLength * 0.98
  const explore = covered >= route.distance * 0.95
  return { ...route, visit, summit, explore, covered, climbLength, earned: visit && summit && explore }
}
