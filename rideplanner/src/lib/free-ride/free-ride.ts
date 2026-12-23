// A free ride's road ahead (the Ride app, ?ff=freeride): straight on from the start through the
// road graph (walk.ts), heights from the terrain tiles (as a file's missing heights are), the
// surface from the ways' tags, as the RouteData the 3D world rides. Slice 1: the whole ride is
// walked before it starts, straight on at every junction with no question asked (founder,
// 2026-10-11: "by default it goes straight, don't ask at every intersection"). Optional turns
// (turns.ts, ?ff=freeturns) re-walk the road ahead from a junction, never blocking: no input is
// straight on (design note project_free_ride_design.md). Its side roads keep real gradients like any world's (road-grade.ts).

import type { ElevationPoint, RouteData, SurfaceSegment, SurfaceType } from '../../types'
import { densifyLine, DEM_STEP_M, measureLine, type TileFetcher } from '../dem-elevation'
import { markDemPoints } from '../dem-profile'
import { haversineDistance } from '../geo'
import { RoadGraph, tileAt } from './road-graph'
import { walkStraight, type Walk } from './walk'
import type { RoadsFetcher } from '@terrae/engine/core'
import { FreeRidePath } from './turns'

/** How far a free ride goes straight on */
export const FREE_RIDE_M = 25_000
/** Shorter than this and there is nothing to ride (a dead-end lane, a one-way trap) */
export const MIN_FREE_RIDE_M = 1_000

export type FreeRideFailure = 'no-road' | 'roads' | 'short' | 'heights'

export type FreeRideResult =
  | { ok: true; data: RouteData; walk: Walk; path: FreeRidePath }
  | { ok: false; reason: FreeRideFailure }

/** One z13 tile of roads; null when it did not load */
export type { RoadsFetcher }

/** The planner's surface class for an OSM surface tag (unknown: the world reads the road class) */
export function surfaceClassOf(tag: string | undefined): SurfaceType {
  if (!tag) return 'unknown'
  const t = tag.toLowerCase()
  if (t === 'asphalt' || t === 'paved' || t === 'chipseal' || t.startsWith('concrete') || t.startsWith('paving_stones') || t === 'bricks') return 'paved'
  if (t === 'sett' || t.startsWith('cobblestone') || t === 'unhewn_cobblestone') return 'cobbles'
  if (t === 'compacted' || t === 'fine_gravel') return 'compacted-gravel'
  if (t === 'gravel' || t === 'pebblestone' || t === 'unpaved') return 'loose-gravel'
  if (t === 'dirt' || t === 'earth' || t === 'ground' || t === 'grass' || t === 'mud' || t === 'sand') return 'unpaved-dirt'
  return 'unknown'
}

/** Surface stretches along the walk (metres), one per run of the same tags */
export function walkSurface(g: RoadGraph, walk: Walk): SurfaceSegment[] {
  const out: SurfaceSegment[] = []
  let d = 0
  for (let i = 1; i < walk.lng.length; i++) {
    const from = d
    d += haversineDistance([walk.lng[i - 1], walk.lat[i - 1]], [walk.lng[i], walk.lat[i]])
    const way = g.ways[walk.ways[i]]
    const info = `highway=${way.k}${way.surface ? ` surface=${way.surface}` : ''}`
    const prev = out[out.length - 1]
    if (prev && prev.surfaceInfo === info) prev.endDistance = d
    else out.push({ startDistance: from, endDistance: d, surface: surfaceClassOf(way.surface), surfaceInfo: info })
  }
  return out
}

/** Straight on from the start for `lengthM`, with heights and surface: the route the world rides */
export async function buildFreeRide(
  start: { lng: number; lat: number },
  { roads, dem, demZoom, lengthM = FREE_RIDE_M, signal, name = '' }: { roads: RoadsFetcher; dem: TileFetcher; demZoom?: number; lengthM?: number; signal?: AbortSignal; name?: string },
): Promise<FreeRideResult> {
  const g = new RoadGraph()
  let failed = false
  const ensure = async (lng: number, lat: number) => {
    const { x, y } = tileAt(lng, lat)
    const tile = await roads(x, y, signal).catch(() => null)
    if (!tile) {
      failed = true
      return false
    }
    g.addTile(tile)
    return true
  }
  const walk = await walkStraight(g, start.lng, start.lat, { lengthM, ensure })
  if (!walk) return { ok: false, reason: failed ? 'roads' : 'no-road' }
  if (walk.lengthM < MIN_FREE_RIDE_M) return { ok: false, reason: walk.ended === 'tiles' ? 'roads' : 'short' }

  const data = await walkRoute(g, walk, { dem, demZoom, signal, name })
  if (!data) return { ok: false, reason: 'heights' }
  return { ok: true, data, walk, path: new FreeRidePath(g, walk, ensure) }
}

/** A walk as the route the world rides: densified for the terrain, its heights, its surface; null when heights failed */
export async function walkRoute(g: RoadGraph, walk: Walk, { dem, demZoom, signal, name = '' }: { dem: TileFetcher; demZoom?: number; signal?: AbortSignal; name?: string }): Promise<RouteData | null> {
  const line = walk.lng.map((lng, i) => [lng, walk.lat[i]] as [number, number])
  const { coords } = densifyLine(line, DEM_STEP_M)
  const heights = await measureLine(coords, dem, { signal, z: demZoom })
  if (!heights.ok) return null
  const elevationData: ElevationPoint[] = []
  let d = 0
  for (let i = 0; i < coords.length; i++) {
    if (i > 0) d += haversineDistance(coords[i - 1], coords[i])
    elevationData.push({ distance: d, elevation: heights.elevations[i], lat: coords[i][1], lng: coords[i][0] })
  }
  // Terrain heights: no steepest-500 m figure is measured on them (lib/dem-profile)
  markDemPoints(elevationData)
  const data: RouteData = {
    coordinates: coords,
    elevationData,
    totalDistance: d,
    courseName: name,
    existingCoursePoints: [],
    surface: walkSurface(g, walk),
    elevationSource: 'dem',
  }
  return data
}
