import type { SurfaceSegment, SurfaceType } from '../types'
import { SURFACE_COLORS, SURFACE_PATTERNS } from '../config/palette'

/** Band order, smooth to rough, then unknown. Same classes as backend/src/surface/surface-class.ts */
export const SURFACE_TYPES: SurfaceType[] = ['paved', 'compacted-gravel', 'loose-gravel', 'unpaved-dirt', 'cobbles', 'unknown']

/** CSS background of a band cell: the fill plus its pattern, for the on-screen profile */
export function surfaceBackground(type: SurfaceType, dark: boolean): string {
  const { fill, ink } = dark ? SURFACE_COLORS.dark : SURFACE_COLORS.light
  const pattern = SURFACE_PATTERNS[type]
  const base = fill[type]
  if (pattern === 'dots') return `radial-gradient(circle, ${ink} 0.9px, transparent 1.3px) 0 0 / 4px 4px, ${base}`
  if (pattern === 'checker') return `repeating-conic-gradient(${ink} 0 25%, transparent 0 50%) 0 0 / 6px 6px, ${base}`
  if (pattern === 'hatch') return `repeating-linear-gradient(135deg, ${ink} 0 1px, transparent 1px 5px), ${base}`
  return base
}

/**
 * Below this share of tagged surface, the band says nothing useful and is hidden. The stat
 * still says so ("Surface: mostly not tagged"): it never disappears silently
 */
export const MIN_KNOWN_SHARE = 0.2

/** Metres per class, and the route length they cover */
export interface SurfaceSummary {
  metres: Record<SurfaceType, number>
  total: number
}

const summaryCache = new WeakMap<SurfaceSegment[], SurfaceSummary>()

export function summarizeSurface(segments: SurfaceSegment[]): SurfaceSummary {
  const cached = summaryCache.get(segments)
  if (cached) return cached
  const metres = Object.fromEntries(SURFACE_TYPES.map((t) => [t, 0])) as Record<SurfaceType, number>
  let total = 0
  for (const s of segments) {
    const len = Math.max(0, s.endDistance - s.startDistance)
    metres[s.surface] += len
    total += len
  }
  const summary = { metres, total }
  summaryCache.set(segments, summary)
  return summary
}

/** Whether enough of the route has a known surface to show the band and summary */
export function hasUsefulSurface(segments: SurfaceSegment[] | null): segments is SurfaceSegment[] {
  if (!segments || segments.length === 0) return false
  const { metres, total } = summarizeSurface(segments)
  return total > 0 && (total - metres.unknown) / total >= MIN_KNOWN_SHARE
}

/**
 * Share of the route with no surface tag, as a whole percent for riders. Never 0 while
 * some of it is untagged, never 100 while some of it is tagged (rounding would lie either way)
 */
export function untaggedPct(segments: SurfaceSegment[]): number {
  const { metres, total } = summarizeSurface(segments)
  if (total <= 0) return 100
  const share = metres.unknown / total
  if (share <= 0) return 0
  if (share >= 1) return 100
  return Math.min(99, Math.max(1, Math.round(share * 100)))
}

/**
 * What the surface stat can say about a route:
 * - none: no surface read at all (not loaded yet, or the lookup failed)
 * - mostly-untagged: read, but under MIN_KNOWN_SHARE of it is tagged (no band, "mostly not tagged")
 * - tagged: the band, the shares and "X% surface not tagged"
 */
export type SurfaceCoverage = 'none' | 'mostly-untagged' | 'tagged'

export function surfaceCoverage(segments: SurfaceSegment[] | null): SurfaceCoverage {
  if (!segments || segments.length === 0 || summarizeSurface(segments).total <= 0) return 'none'
  return hasUsefulSurface(segments) ? 'tagged' : 'mostly-untagged'
}

/** One item of the rider-facing summary: "Gravel 12 km (18%)" */
export interface SurfaceShare {
  type: SurfaceType
  km: number
  pct: number
}

/** Rough surfaces to call out in the summary, in this order. Paved is the default */
const CALLED_OUT: SurfaceType[] = ['compacted-gravel', 'loose-gravel', 'unpaved-dirt', 'cobbles']

/**
 * The shares worth telling a rider: each rough surface over 100 m, with km and % of the
 * route. Empty when the route is all paved (the caller shows "Paved")
 */
export function roughShares(segments: SurfaceSegment[]): SurfaceShare[] {
  const { metres, total } = summarizeSurface(segments)
  if (total <= 0) return []
  return CALLED_OUT
    .filter((type) => metres[type] >= 100)
    .map((type) => ({
      type,
      km: metres[type] >= 10_000 ? Math.round(metres[type] / 1000) : Math.round(metres[type] / 100) / 10,
      pct: Math.round((metres[type] / total) * 100),
    }))
}

/**
 * Km off tarmac, for the one-number stat: gravel, dirt and cobbles (rough, unpaved riding
 * for tyres; the same classes as the longest unpaved stretch in lib/unpaved-stretch)
 */
export function unpavedKm(segments: SurfaceSegment[]): { km: number; pct: number } {
  const { metres, total } = summarizeSurface(segments)
  const m = metres['compacted-gravel'] + metres['loose-gravel'] + metres['unpaved-dirt'] + metres.cobbles
  return {
    km: m >= 10_000 ? Math.round(m / 1000) : Math.round(m / 100) / 10,
    pct: total > 0 ? Math.round((m / total) * 100) : 0,
  }
}

/** The stretches between two distances, cut at the ends and re-based to start at 0 (a day of a trip) */
export function sliceSurface(segments: SurfaceSegment[], startM: number, endM: number): SurfaceSegment[] {
  return segments
    .filter((s) => s.endDistance > startM && s.startDistance < endM)
    .map((s) => ({
      ...s,
      startDistance: Math.max(s.startDistance, startM) - startM,
      endDistance: Math.min(s.endDistance, endM) - startM,
    }))
}

/**
 * Stretches from a surface read every `step` metres: each sample's surface is taken to
 * hold from halfway to the previous sample to halfway to the next, and neighbours of the
 * same class are merged. `samples` must be in route order
 */
export function segmentsFromSamples(
  samples: Array<{ distance: number; surface: SurfaceType; info?: string }>,
  totalM: number,
): SurfaceSegment[] {
  const segments: SurfaceSegment[] = []
  for (let i = 0; i < samples.length; i++) {
    const start = i === 0 ? 0 : (samples[i - 1].distance + samples[i].distance) / 2
    const end = i === samples.length - 1 ? totalM : (samples[i].distance + samples[i + 1].distance) / 2
    if (end <= start) continue
    const last = segments[segments.length - 1]
    if (last && last.surface === samples[i].surface) last.endDistance = end
    else segments.push({ startDistance: start, endDistance: end, surface: samples[i].surface, surfaceInfo: samples[i].info })
  }
  return segments
}
