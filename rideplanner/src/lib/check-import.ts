// Route Check: a parsed file becomes the route on the map with one elevation source.
// The DEM (lib/dem-elevation) when every tile loads; else the file's own heights, labelled as
// the file's; never a mix. Pure apart from the injected tile fetcher (vitest: check-import.test.ts).

import type { ElevationPoint, RouteData } from '../types'
import { haversineDistance } from './geo'
import { totalGain } from './elevation-gain'
import { hasGainData } from './target-check'
import { densifyLine, measureLine, type DemFailure, type TileFetcher } from './dem-elevation'
import { markDemPoints } from './dem-profile'

/** How the route's heights were measured, for the card's "D+" and "The file says" lines */
export interface CheckMeasure {
  /** 'dem': our measurement; 'file': the file's own heights (the DEM failed); 'none': no heights at all */
  source: 'dem' | 'file' | 'none'
  /** The file's own <ele> through the one gain rule, only when the file has elevation */
  fileGain: number | null
  /** Why our measurement failed, when it did */
  demFailure: DemFailure | null
}

const heightsOf = (data: Pick<RouteData, 'elevationData'>) => data.elevationData.map((p) => p.elevation as number | null)

/**
 * The file's own D+ ("The file says N m"), or null when the file carries no usable elevation
 * (the parser's hasElevation: none, or part of the line only, build F)
 */
export function fileGainOf(data: Pick<RouteData, 'elevationData'> & { hasElevation?: boolean }): number | null {
  if (data.hasElevation === false) return null
  return hasGainData(data.elevationData) ? totalGain(heightsOf(data)) : null
}

/** What the rider reads about heights the terrain filled in: the file's lack, then what to do */
export function filledElevationText(filled: RouteData['elevationFilled']): { title: string; hint: string } | null {
  if (filled === 'file') return { title: 'elevation.noElevationFile', hint: 'elevation.filledFromTerrainHint' }
  if (filled === 'partial') return { title: 'elevation.noElevationPartial', hint: 'elevation.filledFromTerrainHint' }
  return null
}

/** The file's line with the DEM's heights: densified where sparse, distances recomputed */
export function demRoute<T extends RouteData>(data: T, coords: [number, number][], elevations: readonly number[]): T {
  const elevationData: ElevationPoint[] = []
  let d = 0
  for (let i = 0; i < coords.length; i++) {
    if (i > 0) d += haversineDistance(coords[i - 1], coords[i])
    elevationData.push({ distance: d, elevation: elevations[i], lat: coords[i][1], lng: coords[i][0] })
  }
  // No steepest-500 m is measured on these heights anywhere (lib/dem-profile)
  markDemPoints(elevationData)
  // The DEM is the one source now: the file's missing heights are filled, not missing
  const { elevationMissing, ...rest } = data
  const filled = elevationMissing === 'file' || elevationMissing === 'partial' ? elevationMissing : undefined
  return { ...rest, coordinates: coords, elevationData, totalDistance: d, elevationSource: 'dem', ...(filled ? { elevationFilled: filled } : {}) } as T
}

/**
 * The route to put on the map for a parsed file, and how its heights were measured. The
 * file's heights are only ever the fallback, whole: one tile missing and the DEM is not used
 */
export async function withDemElevation<T extends RouteData & { hasElevation?: boolean }>(
  data: T,
  fetchTile: TileFetcher,
  opts: { signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<{ data: T; measure: CheckMeasure }> {
  const fileGain = fileGainOf(data)
  const dense = densifyLine(data.coordinates)
  const r = await measureLine(dense.coords, fetchTile, opts)
  if (r.ok) return { data: demRoute(data, dense.coords, r.elevations), measure: { source: 'dem', fileGain, demFailure: null } }
  // The file as parsed: its own heights (the store labels them 'file'), or none with the
  // reason build F gave (elevationMissing: every figure reads "—")
  return {
    data,
    measure: { source: fileGain !== null ? 'file' : 'none', fileGain, demFailure: r.reason },
  }
}
