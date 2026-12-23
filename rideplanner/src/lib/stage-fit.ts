// Per-day FIT courses for a route split into days (stages): each day gets its own slice of
// the line and its own course points, re-based to the day's km so a device that resets its
// counter every morning agrees with them. Pure helpers, no React or store: the export
// (POST /routes/export/fit, [lng, lat, ele]) stays the one writer.

import type { ElevationPoint, POI } from '../types'
import { haversineDistance } from './geo'
import { gainBetween } from './stages'
import { safeFileStem } from './team-pack'

/** Longest route name in a day file name, before `_D1_62km.fit` (a device list cuts long ones) */
export const DAY_FILE_STEM_MAX = 40

export interface DayRange {
  startM: number
  endM: number
}

export interface DayCourse {
  /** 1-based */
  day: number
  startM: number
  endM: number
  /** [lng, lat] or [lng, lat, ele], from the day's start to its end */
  coordinates: number[][]
  /** Course points of this day, distanceAlongRoute re-based to the day (0 = its start), in route order */
  pois: POI[]
  /** Name written in the FIT course ("Tour du Vercors D2") */
  courseName: string
  /** `Tour du Vercors_D2_62km.fit` */
  fileName: string
  /**
   * The day's D+ (m): the route's cumulative climbing between the day's ends, the figure the
   * Days list and the roadbook print. Sent as the FIT lap total: recomputed on the slice, the
   * dead band would restart and land a few metres off. Absent without a profile
   */
  ascent?: number
}

/**
 * Distance of every coordinate along the route, on the elevation profile's scale (the one
 * the day splits and the course points use). The profile's own distances when it lines up
 * point for point with the line; otherwise the line's haversine length, stretched to the
 * profile's total so the ends agree
 */
export function coordDistances(
  coords: readonly number[][],
  profile: readonly { distance: number }[],
): number[] {
  if (profile.length === coords.length && coords.length > 0) return profile.map((p) => p.distance)
  const out: number[] = coords.length > 0 ? [0] : []
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1]
    const b = coords[i]
    out.push(out[i - 1] + haversineDistance([a[0], a[1]], [b[0], b[1]]))
  }
  const own = out[out.length - 1] ?? 0
  const total = profile.length > 0 ? profile[profile.length - 1].distance : own
  if (own > 0 && total > 0 && total !== own) {
    const k = total / own
    return out.map((d) => d * k)
  }
  return out
}

/** The point at a distance, interpolated between the two coordinates around it (elevation too when both have one) */
function pointAt(coords: readonly number[][], dists: readonly number[], d: number): number[] {
  const last = coords.length - 1
  if (d <= dists[0]) return [...coords[0]]
  if (d >= dists[last]) return [...coords[last]]
  let lo = 0
  let hi = last
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (dists[mid] <= d) lo = mid
    else hi = mid
  }
  const a = coords[lo]
  const b = coords[hi]
  const span = dists[hi] - dists[lo]
  const t = span > 0 ? (d - dists[lo]) / span : 0
  const p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
  if (typeof a[2] === 'number' && typeof b[2] === 'number') p.push(a[2] + t * (b[2] - a[2]))
  return p
}

/**
 * The line between two distances: an interpolated first point, every coordinate strictly
 * inside, an interpolated last point. Two consecutive days share their overnight point
 * (the last of day N is the first of day N + 1)
 */
export function sliceCoords(coords: readonly number[][], dists: readonly number[], startM: number, endM: number): number[][] {
  if (coords.length < 2 || endM <= startM) return []
  const out = [pointAt(coords, dists, startM)]
  for (let i = 0; i < coords.length; i++) {
    if (dists[i] > startM && dists[i] < endM) out.push([...coords[i]])
  }
  out.push(pointAt(coords, dists, endM))
  return out
}

/**
 * Which day (0-based) a route distance belongs to. A point exactly on a day end starts the
 * next day (km 0 of day N + 1), the same rule as the day clocks (clockAtOnDays): the rider
 * reaches it at the end of day N but reads it with the next morning's plan. The finish
 * belongs to the last day
 */
export function dayIndexAt(days: readonly DayRange[], distance: number): number {
  let i = 0
  while (i < days.length - 1 && days[i].endM <= distance) i++
  return i
}

/** The course points of day `index`, re-based to its start (clamped to the day), in route order */
export function dayPois(pois: readonly POI[], days: readonly DayRange[], index: number): POI[] {
  const day = days[index]
  if (!day) return []
  const length = day.endM - day.startM
  return pois
    .filter((p) => Number.isFinite(p.distanceAlongRoute) && dayIndexAt(days, p.distanceAlongRoute) === index)
    .map((p) => ({ ...p, distanceAlongRoute: Math.min(length, Math.max(0, p.distanceAlongRoute - day.startM)) }))
    .sort((a, b) => a.distanceAlongRoute - b.distanceAlongRoute)
}

/**
 * The route name part of a day file: accents stripped ("Étape" -> "Etape": some devices and
 * USB file systems mangle them), made safe for every file system, at most 40 characters
 */
export function dayNameStem(routeName: string): string {
  const plain = routeName.normalize('NFD').replace(/\p{M}+/gu, '')
  return safeFileStem(plain, DAY_FILE_STEM_MAX) || 'Route'
}

/**
 * `Tour du Vercors_D2_62km`: the one name of a day, for its FIT file and its roadbook PDF
 * (the print's document title, which Chrome offers as the PDF name). The day number is
 * padded to the day count's width so a folder sorts D01..D12 in order, then the day's km
 */
export function dayFileStem(routeName: string, day: number, totalDays: number, distanceM: number): string {
  const width = String(Math.max(1, totalDays)).length
  return `${dayNameStem(routeName)}_D${String(day).padStart(width, '0')}_${Math.round(distanceM / 1000)}km`
}

/** `Tour du Vercors_D2_62km.fit` */
export function dayFileName(routeName: string, day: number, totalDays: number, distanceM: number): string {
  return `${dayFileStem(routeName, day, totalDays, distanceM)}.fit`
}

/** `Tour du Vercors_3days.zip` */
export function daysZipName(routeName: string, totalDays: number): string {
  return `${dayNameStem(routeName)}_${totalDays}days.zip`
}

/**
 * One course per day: the line sliced at the day ends, the course points of the day
 * re-based to its km, a course name and a file name. `coords` should already carry the
 * elevation (coordsWithElevation); `profile` is the elevation profile the days were cut on
 */
export function buildDayCourses(
  coords: readonly number[][],
  profile: readonly ElevationPoint[],
  days: readonly DayRange[],
  pois: readonly POI[],
  routeName: string,
): DayCourse[] {
  if (coords.length < 2 || days.length === 0) return []
  const dists = coordDistances(coords, profile)
  const name = routeName.trim() || 'Route'
  return days.map((d, i) => ({
    day: i + 1,
    startM: d.startM,
    endM: d.endM,
    coordinates: sliceCoords(coords, dists, d.startM, d.endM),
    pois: dayPois(pois, days, i),
    courseName: `${name} D${i + 1}`,
    fileName: dayFileName(name, i + 1, days.length, d.endM - d.startM),
    ...(profile.length > 1 ? { ascent: gainBetween(profile, d.startM, d.endM) } : {}),
  }))
}

/** POST /routes/export/fit body of one course: `totals` = the D+ it shows, when it has one */
export interface FitRequest {
  coordinates: number[][]
  selectedPois: POI[]
  name: string
  totals?: { ascent: number }
}

/** The export request of one day: the one path for a day's FIT, the day zip and the recon pack */
export function dayFitRequest(c: DayCourse): FitRequest {
  return {
    coordinates: c.coordinates,
    selectedPois: c.pois,
    name: c.courseName,
    ...(c.ascent !== undefined ? { totals: { ascent: c.ascent } } : {}),
  }
}
