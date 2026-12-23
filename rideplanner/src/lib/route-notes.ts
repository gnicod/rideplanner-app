import type { Map as MapLibreMap, PointLike } from 'maplibre-gl'
import type { Coordinate, ElevationPoint, POI, POICategoryKey } from '../types'
import { NOTE_CATEGORIES, POI_CATEGORIES } from '../config/constants'

/** Custom POIs are the ones the rider placed by hand (context menu or note form) */
export function isCustomPoi(poi: Pick<POI, 'id'>): boolean {
  return poi.id.startsWith('custom-')
}

/** A route note: a hand-placed danger/feed/sprint/meeting pin, or any POI with note text */
export function isRouteNote(poi: POI): boolean {
  return Boolean(poi.note) || (isCustomPoi(poi) && NOTE_CATEGORIES.includes(poi.category))
}

/** List/popup title of a note: the first words of the text, or the type name */
export function noteTitle(category: POICategoryKey, note: string): string {
  const text = note.replace(/\s+/g, ' ').trim()
  if (!text) return POI_CATEGORIES[category].name
  return text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text
}

// ── Garmin course point name preview ────────────────────────────────────────
// Mirrors backend/src/fit-files/course-point-name.ts, which writes the FIT file.
// Keep both in sync (same tags, same 15-byte budget, same word-boundary rule).

export const FIT_NAME_MAX_BYTES = 15
const NOTE_TAGS: Partial<Record<POICategoryKey, string>> = { danger: '!', feed: 'Feed', sprint: 'Sprint', meeting: 'Meet' }
export const utf8Length = (s: string) => new TextEncoder().encode(s).length

function cleanText(s: string): string {
  let out = ''
  for (const ch of s) {
    const code = ch.codePointAt(0) ?? 0
    out += code < 0x20 || code === 0x7f ? ' ' : ch
  }
  return out.replace(/\s+/g, ' ').trim()
}

function truncateUtf8(s: string, maxBytes: number): string {
  let out = ''
  let used = 0
  for (const ch of s) {
    const n = utf8Length(ch)
    if (used + n > maxBytes) break
    out += ch
    used += n
  }
  return out
}

/** The backend's fitText: cut to the byte budget, on a word boundary when that keeps 60% */
export function fitText(s: string, maxBytes = FIT_NAME_MAX_BYTES): string {
  const text = cleanText(s)
  if (utf8Length(text) <= maxBytes) return text
  const cut = truncateUtf8(text, maxBytes)
  if (text.charAt(cut.length) === ' ') return cut.trimEnd()
  const lastSpace = cut.lastIndexOf(' ')
  if (lastSpace > 0 && utf8Length(cut.slice(0, lastSpace)) >= Math.ceil(maxBytes * 0.6)) {
    return cut.slice(0, lastSpace).trimEnd()
  }
  return cut.trimEnd()
}

/** The course point name the Garmin will show for this POI */
export function garminName(poi: Pick<POI, 'name' | 'category' | 'note'>): string {
  const note = poi.note ? cleanText(poi.note) : ''
  if (!note) return fitText(poi.name || 'POI') || 'POI'
  const tag = NOTE_TAGS[poi.category]
  if (!tag) return fitText(note)
  return `${tag} ${fitText(note, FIT_NAME_MAX_BYTES - utf8Length(tag) - 1)}`
}

/**
 * Snap a clicked position to the nearest profile point, so the note sits on the
 * track (Garmin course points far from the track may not alert) and gets its km.
 */
export function snapToRoute(
  elevationData: ElevationPoint[],
  lat: number,
  lng: number,
): { lat: number; lng: number; distanceAlongRoute: number } | null {
  if (elevationData.length === 0) return null
  const cosLat = Math.cos((lat * Math.PI) / 180)
  let best = 0
  let bestD = Infinity
  for (let i = 0; i < elevationData.length; i++) {
    const dx = (elevationData[i].lng - lng) * cosLat
    const dy = elevationData[i].lat - lat
    const d = dx * dx + dy * dy
    if (d < bestD) { bestD = d; best = i }
  }
  const p = elevationData[best]
  return { lat: p.lat, lng: p.lng, distanceAlongRoute: p.distance }
}

/** A note clicked further than this from the track is refused rather than snapped */
export const NOTE_MAX_OFF_ROUTE_M = 200

const EARTH_M_PER_DEG = 111_320

/** Shortest distance in metres from a point to the route line (profile points joined) */
export function distanceToRouteM(elevationData: ElevationPoint[], lat: number, lng: number): number {
  if (elevationData.length === 0) return Infinity
  // Local equirectangular metres: accurate enough over a few hundred metres
  const cosLat = Math.cos((lat * Math.PI) / 180)
  const toXY = (p: { lat: number; lng: number }) => [(p.lng - lng) * cosLat * EARTH_M_PER_DEG, (p.lat - lat) * EARTH_M_PER_DEG]
  let best = Infinity
  let [ax, ay] = toXY(elevationData[0])
  if (elevationData.length === 1) return Math.hypot(ax, ay)
  for (let i = 1; i < elevationData.length; i++) {
    const [bx, by] = toXY(elevationData[i])
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
    ax = bx
    ay = by
  }
  return best
}

/**
 * Where to insert a new waypoint so the route passes through a point with the least
 * detour: find where the point sits along the current route line, then slot it between
 * the two waypoints that bracket that position. Falls back to the nearest straight
 * waypoint-to-waypoint segment when there is no route line yet.
 */
export function waypointInsertIndex(
  waypoints: Coordinate[],
  routeCoords: [number, number][],
  lat: number,
  lng: number,
): number {
  if (waypoints.length <= 1) return waypoints.length
  const cosLat = Math.cos((lat * Math.PI) / 180)
  const d2 = (aLng: number, aLat: number, bLng: number, bLat: number) => {
    const dx = (aLng - bLng) * cosLat
    const dy = aLat - bLat
    return dx * dx + dy * dy
  }

  if (routeCoords.length >= 2) {
    // Route index of each waypoint, searched forward so loops and out-and-backs resolve in order
    const wpIdx: number[] = []
    let from = 0
    for (const wp of waypoints) {
      let best = from
      let bestD = Infinity
      for (let i = from; i < routeCoords.length; i++) {
        const d = d2(routeCoords[i][0], routeCoords[i][1], wp.lng, wp.lat)
        if (d < bestD) { bestD = d; best = i }
      }
      wpIdx.push(best)
      from = best
    }
    let target = 0
    let targetD = Infinity
    for (let i = 0; i < routeCoords.length; i++) {
      const d = d2(routeCoords[i][0], routeCoords[i][1], lng, lat)
      if (d < targetD) { targetD = d; target = i }
    }
    for (let k = 1; k < waypoints.length; k++) {
      if (target <= wpIdx[k]) return k
    }
    return waypoints.length - 1
  }

  // No route line yet: nearest straight segment between consecutive waypoints
  let insertIdx = 1
  let minD = Infinity
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i]
    const b = waypoints[i + 1]
    const dx = (b.lng - a.lng) * cosLat
    const dy = b.lat - a.lat
    const len2 = dx * dx + dy * dy
    const t = len2 > 0 ? Math.max(0, Math.min(1, (((lng - a.lng) * cosLat) * dx + (lat - a.lat) * dy) / len2)) : 0
    const d = Math.hypot((lng - a.lng) * cosLat - t * dx, lat - a.lat - t * dy)
    if (d < minD) { minD = d; insertIdx = i + 1 }
  }
  return insertIdx
}

const POI_MARKER_LAYERS =['selected-poi-markers', 'poi-markers']

/** Id of the POI marker under a map point, if any (selected markers win) */
export function poiMarkerAt(map: MapLibreMap, point: PointLike): string | null {
  const layers = POI_MARKER_LAYERS.filter((id) => map.getLayer(id))
  if (layers.length === 0) return null
  const hit = map.queryRenderedFeatures(point, { layers })[0]
  const id = hit?.properties?.id
  return typeof id === 'string' ? id : null
}
