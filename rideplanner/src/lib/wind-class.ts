/**
 * The one wind classification. Head / tail / cross by the angle between the road and the
 * wind, and which cross winds are strong enough to count in the Crosswind figure. The
 * figure (lib/crosswind), the wind strip under the profile, the hover readout and the map
 * markers all classify through here, so they can't disagree.
 *
 * Pure: no store, no fetch.
 */

/** Forecast wind (at 10 m, as the readout shows it) from which a side wind counts */
export const CROSSWIND_MIN_KMH = 25
/** Angle between the wind and the road that counts as side-on, in degrees */
export const CROSSWIND_MIN_ANGLE = 60
export const CROSSWIND_MAX_ANGLE = 120

export type WindRelation = 'head' | 'tail' | 'cross'

/** Angle (0..180) between the direction of travel and where the wind comes from. 0 = head-on */
export function windAngle(travelBearing: number, windFrom: number): number {
  const d = Math.abs(((windFrom - travelBearing) % 360 + 360) % 360)
  return d > 180 ? 360 - d : d
}

/** Head under 60°, cross from 60° to 120°, tail beyond */
export function relationAtAngle(angle: number): WindRelation {
  if (angle < CROSSWIND_MIN_ANGLE) return 'head'
  if (angle > CROSSWIND_MAX_ANGLE) return 'tail'
  return 'cross'
}

/**
 * The same classification from a headwind factor (+1 head-on, -1 straight behind, the
 * cosine of the angle), for callers that only kept the factor (map markers)
 */
export function relationForFactor(factor: number): WindRelation {
  const angle = (Math.acos(Math.max(-1, Math.min(1, factor))) * 180) / Math.PI
  return relationAtAngle(angle)
}

/** A cross wind that counts in the Crosswind figure: side-on and at least CROSSWIND_MIN_KMH */
export function isStrongCrosswind(angle: number, speedKmh: number): boolean {
  return speedKmh >= CROSSWIND_MIN_KMH && relationAtAngle(angle) === 'cross'
}
