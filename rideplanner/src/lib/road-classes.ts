import type { RoadClass, RoadClassSegment, RoadStats } from '../types'

const round2 = (km: number) => Math.round(km * 100) / 100

/**
 * Km per road class from the stretches (main = trunk + primary, as on the server). A fresh
 * route and a spliced one both go through here, so after a detour Apply the figure is the
 * one a fresh route of the same vias shows. Null without stretches
 */
export function roadStatsFromClasses(segments: readonly RoadClassSegment[] | null | undefined): RoadStats | null {
  if (!segments || segments.length === 0) return null
  const metres: Record<RoadClass, number> = { trunk: 0, primary: 0, secondary: 0, other: 0 }
  for (const s of segments) {
    const m = s.endDistance - s.startDistance
    if (m > 0) metres[s.roadClass] += m
  }
  const total = metres.trunk + metres.primary + metres.secondary + metres.other
  if (total <= 0) return null
  return {
    mainKm: round2((metres.trunk + metres.primary) / 1000),
    totalKm: round2(total / 1000),
    byClass: {
      trunk: round2(metres.trunk / 1000),
      primary: round2(metres.primary / 1000),
      secondary: round2(metres.secondary / 1000),
      other: round2(metres.other / 1000),
    },
  }
}

/** Stretches inside [from, to] metres, moved by `shift` (surface and road classes alike) */
export function clipStretches<T extends { startDistance: number; endDistance: number }>(
  segments: readonly T[],
  from: number,
  to: number,
  shift: number,
): T[] {
  return segments
    .filter((s) => s.endDistance > from && s.startDistance < to)
    .map((s) => ({ ...s, startDistance: Math.max(s.startDistance, from) + shift, endDistance: Math.min(s.endDistance, to) + shift }))
}

/** Neighbours of the same class become one stretch again after a splice */
export function mergeRoadClasses(segments: readonly RoadClassSegment[]): RoadClassSegment[] {
  const out: RoadClassSegment[] = []
  for (const s of segments) {
    if (s.endDistance <= s.startDistance) continue
    const last = out[out.length - 1]
    if (last && last.roadClass === s.roadClass && Math.abs(last.endDistance - s.startDistance) < 1e-6) last.endDistance = s.endDistance
    else out.push({ ...s })
  }
  return out
}
