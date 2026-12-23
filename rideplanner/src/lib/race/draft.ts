// Drafting: the share of the rider's CdA left behind other riders. It multiplies the CdA in
// steadySpeed (lib/world3d/ride-speed.ts), so the shelter shrinks on climbs by itself: air
// drag is a smaller part of the power there.
//   on a wheel (gap under DRAFT_FULL_GAP_M): WHEEL_DRAFT
//   deep in a pack (PACK_DEPTH_FULL riders in the chain ahead): PACK_DRAFT
//   fading to no shelter at DRAFT_FADE_GAP_M behind or DRAFT_LATERAL_M to the side

export const WHEEL_DRAFT = 0.64
export const PACK_DRAFT = 0.52
export const PACK_DEPTH_FULL = 10
export const DRAFT_FULL_GAP_M = 1
export const DRAFT_FADE_GAP_M = 3
export const DRAFT_LATERAL_M = 1.5
/** Wheel to wheel length of a bike, m: gaps are from the rear wheel ahead to the front wheel */
export const BIKE_LENGTH_M = 1.8

/**
 * CdA factor behind a rider: `gapM` from their rear wheel to our front wheel (negative when
 * the wheels overlap), `lateralM` side offset, `packDepth` riders in the sheltered chain
 * ahead of us (1 on a single wheel).
 */
export function draftFactor(gapM: number, lateralM: number, packDepth = 1): number {
  const gapFade = gapM < 0
    ? Math.max(0, 1 + gapM)
    : gapM <= DRAFT_FULL_GAP_M ? 1 : Math.max(0, (DRAFT_FADE_GAP_M - gapM) / (DRAFT_FADE_GAP_M - DRAFT_FULL_GAP_M))
  if (gapFade <= 0) return 1
  const latFade = Math.max(0, 1 - Math.abs(lateralM) / DRAFT_LATERAL_M)
  if (latFade <= 0) return 1
  const depth = Math.min(1, Math.max(0, (packDepth - 1) / (PACK_DEPTH_FULL - 1)))
  const base = WHEEL_DRAFT - (WHEEL_DRAFT - PACK_DRAFT) * depth
  return 1 - (1 - base) * gapFade * latFade
}
