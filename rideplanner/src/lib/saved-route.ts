// A saved route as the app holds it, and what a save sends about the heights of a file's line.
//
// A file's line keeps where its heights came from (R40 C): reopened from My routes, Explore,
// a public or a share link, map-terrain heights are still marked (lib/dem-profile: no
// steepest-500 m is measured on them) and the sides still go through the matcher for lines
// we didn't route (lib/check-sides). A route saved from a Route Check also keeps the card's
// facts the profile can't tell (CheckSummary), so the link opens with the same card.

import type { CheckSummary, ElevationPoint, RouteData, StageSplit } from '../types'
import type { CheckMeasure } from './check-import'
import { markDemPoints } from './dem-profile'
import { markUnroutedLine } from './check-sides'
import { takeGainChange } from './gain-change'

/** The fields of a stored route that build the app's RouteData (GET /routes/:id, public and shared views) */
export interface StoredRoute {
  id: string
  name: string
  coordinates: [number, number, number][]
  elevationData: ElevationPoint[]
  totalDistance: number
  stages?: StageSplit[] | null
  previousElevationGain?: number | null
  elevationSource?: 'dem' | 'file' | null
  checkSummary?: CheckSummary | null
}

/** The route as the store loads it, with where its heights came from */
export function savedRouteData(route: StoredRoute): RouteData {
  const filled = route.checkSummary?.filled
  return {
    coordinates: route.coordinates.map((c) => [c[0], c[1]] as [number, number]),
    elevationData: route.elevationData,
    totalDistance: route.totalDistance,
    courseName: route.name,
    existingCoursePoints: [],
    stages: route.stages,
    previousGain: takeGainChange(route.id, route.previousElevationGain),
    ...(route.elevationSource ? { elevationSource: route.elevationSource } : {}),
    ...(route.elevationSource === 'dem' && filled ? { elevationFilled: filled } : {}),
  }
}

/**
 * Mark the loaded profile (the store's own array, after loadSavedRoute) the way the file's
 * line was marked when it was opened: terrain heights, and a line we didn't route
 */
export function markSavedHeights(profile: ElevationPoint[], source: RouteData['elevationSource']): void {
  if (!source) return
  if (source === 'dem') markDemPoints(profile)
  markUnroutedLine(profile)
}

/** The Check card's measure for a saved check */
export function measureOfSummary(summary: CheckSummary): CheckMeasure {
  return { source: summary.source, fileGain: summary.fileGain, demFailure: summary.demFailure }
}

/** What a save sends about the heights (backend CreateRouteDto/UpdateRouteDto) */
export interface HeightsToSave {
  elevationSource: 'dem' | 'file' | null
  checkSummary: CheckSummary | null
}

/**
 * The heights fields for the route on screen. Only while the profile on screen is the file's
 * own (routeData's): after an edit or a col detour splice the line is no longer the file's
 * alone, so both go null (the next save clears them). The check summary only while the check
 * on screen belongs to this line
 */
export function heightsToSave(
  s: { routeData: RouteData | null; elevationData: ElevationPoint[]; routeCoords: readonly unknown[] },
  check: { coords: readonly unknown[]; measure: CheckMeasure } | null,
): HeightsToSave {
  const own = !!s.routeData && s.routeData.elevationData === s.elevationData
  if (!own || !s.routeData) return { elevationSource: null, checkSummary: null }
  const elevationSource = s.routeData.elevationSource ?? null
  const checkSummary: CheckSummary | null = check && check.coords === s.routeCoords
    ? {
        source: check.measure.source,
        fileGain: check.measure.fileGain === null ? null : Math.round(check.measure.fileGain),
        demFailure: check.measure.demFailure,
        filled: s.routeData.elevationFilled ?? null,
      }
    : null
  return { elevationSource, checkSummary }
}
