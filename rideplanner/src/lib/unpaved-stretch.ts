import type { SurfaceSegment, SurfaceType } from '../types'
import { summarizeSurface } from './surface'

/**
 * Off-tarmac classes. Cobbles count: for tyres a pavé sector is rough, unpaved riding, and a
 * cobbled bridge between two gravel sectors doesn't end the stretch. `unknown` is its own
 * class: it is never unpaved and never paved, so it always ends a stretch
 */
export const UNPAVED_TYPES: ReadonlySet<SurfaceType> = new Set(['compacted-gravel', 'loose-gravel', 'unpaved-dirt', 'cobbles'])

/** The rough part of unpaved: what makes the tyre hint say "rough" when it dominates */
const ROUGH_TYPES: ReadonlySet<SurfaceType> = new Set(['unpaved-dirt', 'cobbles'])

/** The longest stretch is only claimed when at least this share of the route is known */
export const MIN_KNOWN_FOR_STRETCH = 0.7

/** Shorter runs are not a stretch worth naming (same floor as the surface summary) */
export const MIN_STRETCH_M = 100

/** Shorter stretches are named in the figures but not outlined on the profile or the map */
export const MARK_MIN_M = 500

/** Tyre hint tiers, by the longest unpaved stretch: a fixed rule table, not advice */
export const TYRE_TIERS = [
  { maxM: 2_000, tier: 'road' },
  { maxM: 10_000, tier: 'mid' },
  { maxM: Infinity, tier: 'wide' },
] as const

export type TyreTier = (typeof TYRE_TIERS)[number]['tier']

/** What a rider calls the stretch: both gravels are "gravel" */
export type UnpavedKind = 'gravel' | 'dirt' | 'cobbles'

const KIND: Partial<Record<SurfaceType, UnpavedKind>> = {
  'compacted-gravel': 'gravel',
  'loose-gravel': 'gravel',
  'unpaved-dirt': 'dirt',
  cobbles: 'cobbles',
}

export interface UnpavedStretch {
  /** Metres from the start of the route (or of the slice) */
  startM: number
  endM: number
  lengthM: number
  /** The kind with the most metres inside the stretch (set by unpavedVerdict) */
  mainType?: UnpavedKind
}

export type UnpavedVerdict =
  | {
      state: 'known'
      /** Share of the route with a known surface, 0..1 */
      knownShare: number
      /** Null when there is no unpaved run of at least MIN_STRETCH_M */
      stretch: UnpavedStretch | null
      tyre: { tier: TyreTier; rough: boolean }
    }
  | { state: 'unknown'; knownShare: number }

/** Share of the covered length whose surface is known (0 when nothing is covered) */
export function knownShare(segments: SurfaceSegment[]): number {
  const { metres, total } = summarizeSurface(segments)
  return total > 0 ? (total - metres.unknown) / total : 0
}

/**
 * The longest continuous run of unpaved segments (gravel, dirt, cobbles). Neighbouring
 * unpaved segments join; anything else (paved, unknown, a hole between segments) ends the
 * run. Null when the longest run is under MIN_STRETCH_M
 */
export function longestUnpaved(segments: SurfaceSegment[]): UnpavedStretch | null {
  let best: UnpavedStretch | null = null
  let run: UnpavedStretch | null = null
  for (const s of segments) {
    const len = s.endDistance - s.startDistance
    if (len <= 0) continue
    if (!UNPAVED_TYPES.has(s.surface)) {
      run = null
      continue
    }
    // Joined only when it starts where the run ended (1 m of rounding slack)
    if (run && Math.abs(s.startDistance - run.endM) <= 1) {
      run.endM = s.endDistance
      run.lengthM = run.endM - run.startM
    } else {
      run = { startM: s.startDistance, endM: s.endDistance, lengthM: len }
    }
    if (!best || run.lengthM > best.lengthM) best = { ...run }
  }
  return best && best.lengthM >= MIN_STRETCH_M ? best : null
}

/**
 * The main surface of a stretch: the kind (gravel, dirt, cobbles) with the most metres
 * between its ends. Ties go to the first kind met along the route
 */
export function mainType(segments: SurfaceSegment[], stretch: UnpavedStretch): UnpavedKind | null {
  const metres = new Map<UnpavedKind, number>()
  for (const s of segments) {
    const kind = KIND[s.surface]
    if (!kind) continue
    const len = Math.min(s.endDistance, stretch.endM) - Math.max(s.startDistance, stretch.startM)
    if (len > 0) metres.set(kind, (metres.get(kind) ?? 0) + len)
  }
  let best: UnpavedKind | null = null
  for (const [kind, m] of metres) if (best === null || m > (metres.get(best) ?? 0)) best = kind
  return best
}

/** Whether dirt and cobbles make up more than half of the unpaved metres */
export function roughDominates(segments: SurfaceSegment[]): boolean {
  const { metres } = summarizeSurface(segments)
  let unpaved = 0
  let rough = 0
  for (const type of UNPAVED_TYPES) {
    unpaved += metres[type]
    if (ROUGH_TYPES.has(type)) rough += metres[type]
  }
  return unpaved > 0 && rough / unpaved > 0.5
}

/** The tyre tier for a longest stretch (none counts as road) */
export function tyreTier(stretchM: number): TyreTier {
  return TYRE_TIERS.find((t) => stretchM < t.maxM)?.tier ?? 'wide'
}

/**
 * What we may say about unpaved riding on this route: the longest stretch and a tyre hint
 * when at least 70% of the surface is known, else "unknown" (no stretch, no hint)
 */
export function unpavedVerdict(segments: SurfaceSegment[] | null): UnpavedVerdict {
  if (!segments || segments.length === 0) return { state: 'unknown', knownShare: 0 }
  const share = knownShare(segments)
  if (share < MIN_KNOWN_FOR_STRETCH) return { state: 'unknown', knownShare: share }
  const longest = longestUnpaved(segments)
  const main = longest ? mainType(segments, longest) : null
  const stretch = longest && main ? { ...longest, mainType: main } : longest
  return {
    state: 'known',
    knownShare: share,
    stretch,
    tyre: { tier: tyreTier(stretch?.lengthM ?? 0), rough: roughDominates(segments) },
  }
}

/** "9.4" km, and the km range "62–71" (one decimal on short stretches, where whole km lie) */
export function formatStretch(stretch: UnpavedStretch): { km: string; from: string; to: string } {
  const digits = stretch.lengthM < 2_000 ? 1 : 0
  return {
    km: (stretch.lengthM / 1000).toFixed(1),
    from: (stretch.startM / 1000).toFixed(digits),
    to: (stretch.endM / 1000).toFixed(digits),
  }
}
