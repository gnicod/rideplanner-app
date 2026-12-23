// Honest D+: the one rule for every climbing figure the app shows (headline, days, detours,
// a dragged selection, saved routes, the FIT file's total ascent).
//
// Summing every positive step of a routed profile counts the elevation data's noise as
// climbing: about 6 m/km, 1.19x BRouter's own figure on average and 1.7x on a flat coast.
// This is a dead band (a "play" hysteresis): a level follows the profile up at once, and
// only follows it down once it has dropped more than GAIN_DEAD_BAND_M below it. Climbing is
// how far that level rises. Ups and downs under the band never count; a real climb counts
// in full, less at most the band after a descent.
//
// It is BRouter's own "filtered ascend" filter for our tiles (5 m on its high-resolution
// elevation type), so a routed D+ matches what BRouter reports. Checked on six captured
// routes: test-fixtures/elevation-gain and docs/elevation-gain.md.
//
// The backend has a copy (backend/src/shared/geo/elevation-gain.ts). Both run the same
// fixtures: change them together.

/** Ups and downs smaller than this (m) are not climbing */
export const GAIN_DEAD_BAND_M = 5

const finite = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * Climbing from the first sample to each sample, in metres (not rounded). Never decreases,
 * and the last value is the total, so the D+ of any stretch (a day, a detour, a selection)
 * is the difference of two values and the days add up to the route. Samples without an
 * elevation keep the previous value
 */
export function cumulativeGain(elevations: ArrayLike<number | null | undefined>, band = GAIN_DEAD_BAND_M): Float64Array {
  const n = elevations.length
  const cum = new Float64Array(n)
  let level: number | null = null
  let gain = 0
  for (let i = 0; i < n; i++) {
    const e = elevations[i]
    if (finite(e)) {
      if (level === null) level = e
      else if (e > level) {
        gain += e - level
        level = e
      } else if (e < level - band) level = e + band
    }
    cum[i] = gain
  }
  return cum
}

/** Total climbing (D+), metres, not rounded */
export function totalGain(elevations: ArrayLike<number | null | undefined>, band = GAIN_DEAD_BAND_M): number {
  const n = elevations.length
  return n === 0 ? 0 : cumulativeGain(elevations, band)[n - 1]
}

/** Total descending (D-) with the same dead band, metres, not rounded */
export function totalLoss(elevations: ArrayLike<number | null | undefined>, band = GAIN_DEAD_BAND_M): number {
  let level: number | null = null
  let loss = 0
  for (let i = 0; i < elevations.length; i++) {
    const e = elevations[i]
    if (!finite(e)) continue
    if (level === null) level = e
    else if (e < level) {
      loss += level - e
      level = e
    } else if (e > level + band) level = e - band
  }
  return loss
}

const profiles = new WeakMap<readonly { elevation: number }[], Float64Array>()

/** cumulativeGain of a profile, memoised per array (profiles are replaced, never mutated) */
export function gainProfile(points: readonly { elevation: number }[]): Float64Array {
  let cum = profiles.get(points)
  if (!cum) {
    cum = cumulativeGain(points.map((p) => p.elevation))
    profiles.set(points, cum)
  }
  return cum
}

/** D+ between two sample indices of a profile (from <= to), not rounded */
export function gainBetweenIndices(points: readonly { elevation: number }[], from: number, to: number): number {
  if (to <= from) return 0
  const cum = gainProfile(points)
  return cum[to] - cum[from]
}
