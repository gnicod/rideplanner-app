import type { CoursePoint, RouteData } from '../types'
import { haversineDistance } from './geo'
import type { FileStart } from './fit-parser'
import { NO_ELEVATION_M, resolveHeights, type FileElevation } from './import-elevation'

function num(el: Element | null, attr: string): number | null {
  if (!el) return null
  const v = el.getAttribute(attr)
  if (v == null) return null
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : null
}

/** The point's <ele>, or null when it has none: a missing height is missing, never 0 m */
function ele(pt: Element): number | null {
  const e = pt.getElementsByTagName('ele')[0]
  const v = e ? parseFloat(e.textContent ?? '') : NaN
  return Number.isFinite(v) ? v : null
}

function text(parent: Element | Document, tag: string): string | null {
  const el = parent.getElementsByTagName(tag)[0]
  const t = el?.textContent?.trim()
  return t || null
}

export interface GpxPoint {
  lat: number
  lng: number
  /** The point's own height, null without <ele> */
  ele: number | null
}

/**
 * The line and its profile from the file's points. The heights are the file's own, with
 * short gaps bridged (lib/import-elevation). Without usable heights the profile keeps its
 * distances with the flat placeholder and says why: never a 0 m line read as heights
 */
export function trackFromPoints(
  track: readonly GpxPoint[],
): Pick<RouteData, 'coordinates' | 'elevationData' | 'totalDistance'> & FileElevation {
  const coordinates: [number, number][] = []
  const distances: number[] = []
  let cumulativeDistance = 0
  let lastCoord: [number, number] | null = null
  for (const { lat, lng } of track) {
    coordinates.push([lng, lat])
    if (lastCoord) cumulativeDistance += haversineDistance(lastCoord, [lng, lat])
    lastCoord = [lng, lat]
    distances.push(cumulativeDistance)
  }
  const { elevations, missing } = resolveHeights(distances, track.map((p) => p.ele))
  const elevationData = track.map(({ lat, lng }, i) => ({
    distance: distances[i],
    elevation: elevations ? elevations[i] : NO_ELEVATION_M,
    lat,
    lng,
  }))
  return {
    coordinates,
    elevationData,
    totalDistance: cumulativeDistance,
    hasElevation: elevations !== null,
    ...(missing ? { elevationMissing: missing } : {}),
  }
}

/** Parse a GPX XML string into the app's RouteData shape. */
export function parseGpxFile(xml: string): RouteData & FileStart & FileElevation {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('Invalid GPX file')
  }
  const gpx = doc.getElementsByTagName('gpx')[0]
  if (!gpx) throw new Error('Not a GPX file')

  // Track points are preferred; fall back to route points
  let points = Array.from(doc.getElementsByTagName('trkpt'))
  if (points.length === 0) points = Array.from(doc.getElementsByTagName('rtept'))
  if (points.length === 0) throw new Error('GPX file contains no track or route points')

  const track: GpxPoint[] = []
  for (const pt of points) {
    const lat = num(pt, 'lat')
    const lng = num(pt, 'lon')
    if (lat == null || lng == null) continue
    track.push({ lat, lng, ele: ele(pt) })
  }
  const { coordinates, elevationData, totalDistance, hasElevation, elevationMissing } = trackFromPoints(track)

  if (coordinates.length === 0) throw new Error('GPX file contains no valid coordinates')

  // Standalone waypoints become course points
  const existingCoursePoints: CoursePoint[] = Array.from(doc.getElementsByTagName('wpt'))
    .map((wpt) => {
      const lat = num(wpt, 'lat')
      const lng = num(wpt, 'lon')
      if (lat == null || lng == null) return null
      return {
        lat,
        lng,
        name: text(wpt, 'name') ?? 'Waypoint',
        type: text(wpt, 'type') ?? '',
      }
    })
    .filter((cp): cp is CoursePoint => cp !== null)

  const courseName =
    text(gpx, 'name') ?? // metadata/trk/rte name (first match wins)
    'Imported Route'

  // metadata/time comes first in a GPX, else the first point's time
  const time = Date.parse(text(doc, 'time') ?? '')

  return {
    coordinates,
    elevationData,
    totalDistance,
    hasElevation,
    ...(elevationMissing ? { elevationMissing } : {}),
    courseName,
    existingCoursePoints,
    startTime: Number.isFinite(time) ? time : null,
  }
}
