// One time per climb. The col sheet's side line, the Compare table and the climb card all read
// it, so a climb never shows two times. Pure: no React, no store (vitest: climb-time.test.ts).
//
// Why one input: the sheet used to ride the curated side's profile (200 points, smoothed) with
// a stop allowance, the card the routed climb's raw samples (16 m apart). On Alpe d'Huez from
// Le Bourg-d'Oisans that was 1h 28m against 1h 34m: the raw samples carry 147 m of DEM
// up-and-down on a 1102 m climb, and the model loses time on each small rise that the next
// small dip doesn't give back. Now a climb that rides a listed side takes that side's time,
// whatever screen shows it.

import type { ClimbName, ClimbRef, Versant } from './cols'
import type { ElevationPoint } from '../types'
import { stretchSeconds, type Rider } from './ride-time'
import { MAX_GRAD_LONG_RUN, maxGradient } from './climbs'

/**
 * Seconds to ride a curated side foot to top: the one speed model (lib/ride-time
 * stretchSeconds) over the side's measured profile, still air, no stop allowance. 0 when the
 * profile has fewer than two points
 */
export function versantSeconds(versant: Versant, rider: Rider): number {
  const data = versant.profile.map(([km, ele]) => ({ distance: km * 1000, elevation: ele, lat: versant.start.lat, lng: versant.start.lon }))
  if (data.length < 2) return 0
  return stretchSeconds(data, 0, data.length - 1, rider)
}

/**
 * The climb card's time: the listed side's time when the climb rides one (the same number as
 * the col sheet), else the routed climb foot to top. Same model, still air, no stops
 */
export function climbSeconds(data: readonly ElevationPoint[], climb: ClimbRef, name: ClimbName | undefined, rider: Rider): number {
  if (name?.versantId && name.versant && name.versant.id === name.versantId) return versantSeconds(name.versant, rider)
  return stretchSeconds(data, climb.valleyIdx, climb.peakIdx, rider)
}

/**
 * The climb card's steepest 500 m, from the same profile as its time (climbSeconds): a climb
 * that rides a listed side shows that side's figure, the col sheet's "max 11.8% (500 m)", else
 * the routed climb's. Before R36 the card always measured the routed samples, so Alpe d'Huez
 * read 8.2% on the card and 11.8% on the sheet. `atKm`: route km where that 500 m starts (a
 * side's spot is placed back from the climb's top, where the col match holds, and never before
 * its foot). Null when the climb has no 500 m figure (precision rule: never a shorter max)
 */
export function climbMax500(
  data: readonly ElevationPoint[],
  climb: ClimbRef & { maxGrad500: number | null; maxGrad500At: number | null },
  name: ClimbName | undefined,
): { grade: number; atKm: number } | null {
  if (climbTimeFromSide(name) && name?.versant) {
    const v = name.versant
    const samples = v.profile.map(([km, ele]) => ({ distance: km * 1000, elevation: ele }))
    const sideM = samples.length >= 2 ? samples[samples.length - 1].distance : 0
    if (sideM <= MAX_GRAD_LONG_RUN || !Number.isFinite(v.steepest500Pct)) return null
    const sideAt = maxGradient(samples, 0, samples.length - 1, MAX_GRAD_LONG_RUN).at
    const topKm = (data[climb.peakIdx]?.distance ?? 0) / 1000
    const footKm = (data[climb.valleyIdx]?.distance ?? 0) / 1000
    const atKm = Math.max(footKm, topKm - (sideM / 1000 - sideAt))
    return { grade: v.steepest500Pct, atKm }
  }
  if (climb.maxGrad500 === null) return null
  return { grade: climb.maxGrad500, atKm: climb.maxGrad500At ?? 0 }
}

/** Whether the climb's time is its listed side's (the card's tooltip says so) */
export function climbTimeFromSide(name: ClimbName | undefined): boolean {
  return !!(name?.versantId && name.versant && name.versant.id === name.versantId)
}
