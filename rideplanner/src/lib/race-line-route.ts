// A bundled race line on the map, the Route Check's way: the heights in our GPX are the ones
// the card's own sampler (lib/dem-elevation, Terrarium z12, 150 m along-road average) measured
// at build on exactly these points (scripts/build-race-line.mjs), so they are taken as the
// DEM's: one elevation source, no tile download, and the race page's figures equal the card's
// to the metre (race-lines.test.ts recomputes them from the committed GPX). Pure.

import type { RouteData } from '../types'
import { demRoute, type CheckMeasure } from './check-import'
import { densifyLine } from './dem-elevation'

/**
 * The race line's route with its DEM heights, and the card's measure ("dem"; no "The file
 * says" line: the file's heights are ours). Null when the file is not as the builder writes
 * it (a height missing, or a gap the card would densify): the caller measures it then
 */
export function raceLineRoute<T extends RouteData & { hasElevation?: boolean }>(data: T): { data: T; measure: CheckMeasure } | null {
  if (data.hasElevation === false || data.elevationMissing) return null
  const elevations = data.elevationData.map((p) => p.elevation)
  if (elevations.length !== data.coordinates.length || elevations.some((e) => !Number.isFinite(e))) return null
  if (densifyLine(data.coordinates).coords.length !== data.coordinates.length) return null
  return { data: demRoute(data, data.coordinates, elevations), measure: { source: 'dem', fileGain: null, demFailure: null } }
}
