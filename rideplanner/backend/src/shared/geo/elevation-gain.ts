// Honest D+: a copy of the frontend's src/lib/elevation-gain.ts (the core functions). Both
// run the fixtures in rideplanner/test-fixtures/elevation-gain: change them together.
//
// A dead band (a "play" hysteresis): a level follows the profile up at once, and only
// follows it down once it has dropped more than GAIN_DEAD_BAND_M below it. Climbing is how
// far that level rises, so ups and downs under the band (elevation-data noise) never count.
// It is BRouter's own "filtered ascend" filter for our tiles. See docs/elevation-gain.md.

/** Ups and downs smaller than this (m) are not climbing */
export const GAIN_DEAD_BAND_M = 5

const finite = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v)

/**
 * Climbing from the first sample to each sample, in metres (not rounded). Never decreases;
 * the last value is the total. Samples without an elevation keep the previous value
 */
export function cumulativeGain(
  elevations: ArrayLike<number | null | undefined>,
  band = GAIN_DEAD_BAND_M,
): Float64Array {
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

/** D+ of a stored profile, rounded to the metre: what the API returns as elevationGain */
export function elevationGainOfProfile(points: ReadonlyArray<{ elevation: number }> | null | undefined): number {
  if (!points || points.length < 2) return 0
  return Math.round(totalGain(points.map((p) => p.elevation)))
}
