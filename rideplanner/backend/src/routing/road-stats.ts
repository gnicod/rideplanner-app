/**
 * Road-class summary of a BRouter route, from its `properties.messages` table.
 *
 * BRouter's GeoJSON carries one message row per stretch of identical way tags: the
 * first row is a header (Longitude, Latitude, Elevation, Distance, ..., WayTags, ...),
 * then `Distance` is the length of that stretch in metres and `WayTags` holds tags like
 * `highway=primary surface=asphalt`. Columns are found by header name, not position.
 */

import { classifySurface, type SurfaceSegment, type SurfaceTags } from '../surface/surface-class'

export type RoadClass = 'trunk' | 'primary' | 'secondary' | 'other'

export interface RoadStats {
  /** Km on trunk + primary roads (N-roads and big D-roads in France) */
  mainKm: number
  /** Km covered by the messages, the base of the percentage */
  totalKm: number
  /** Km per class */
  byClass: Record<RoadClass, number>
}

/** Highway tag value to our class. Motorways (should not happen on a bike) count as trunk */
function classOf(highway: string | undefined): RoadClass {
  if (!highway) return 'other'
  const base = highway.replace(/_link$/, '')
  if (base === 'motorway' || base === 'trunk') return 'trunk'
  if (base === 'primary') return 'primary'
  if (base === 'secondary') return 'secondary'
  return 'other'
}

function tagValue(wayTags: unknown, key: string): string | undefined {
  if (typeof wayTags !== 'string') return undefined
  const match = new RegExp(`(?:^|\\s)${key}=(\\S+)`).exec(wayTags)
  return match?.[1]
}

const highwayTag = (wayTags: unknown) => tagValue(wayTags, 'highway')

const round2 = (km: number) => Math.round(km * 100) / 100

/**
 * Sum the message distances per highway class. Null when there is no usable message
 * table (another BRouter version, or no header), so the client hides the stat
 */
export function roadStatsFromMessages(messages: unknown): RoadStats | null {
  if (!Array.isArray(messages) || messages.length < 2) return null
  const rows: unknown[] = messages
  const header: unknown = rows[0]
  if (!Array.isArray(header)) return null
  const distanceCol = header.indexOf('Distance')
  const tagsCol = header.indexOf('WayTags')
  if (distanceCol < 0 || tagsCol < 0) return null

  const metres: Record<RoadClass, number> = { trunk: 0, primary: 0, secondary: 0, other: 0 }
  for (let i = 1; i < rows.length; i++) {
    const row: unknown = rows[i]
    if (!Array.isArray(row)) continue
    const distance = Number(row[distanceCol])
    if (!Number.isFinite(distance) || distance <= 0) continue
    metres[classOf(highwayTag(row[tagsCol]))] += distance
  }

  const total = metres.trunk + metres.primary + metres.secondary + metres.other
  if (total <= 0) return null
  return {
    mainKm: round2((metres.trunk + metres.primary) / 1000),
    totalKm: round2(total / 1000),
    byClass: {
      trunk: round2(metres.trunk / 1000),
      primary: round2(metres.primary / 1000),
      secondary: round2(metres.secondary / 1000),
      other: round2(metres.other / 1000),
    },
  }
}

/** A stretch of one road class along the route, in metres from the start */
export interface RoadClassSegment {
  startDistance: number
  endDistance: number
  roadClass: RoadClass
}

/**
 * Road-class stretches along a BRouter route, from the messages table, in route order.
 * Neighbours of the same class merge, and the stretches are scaled to `totalDistance` (our
 * haversine length) like the surface ones, so the client can cut and splice them by
 * distance (a col detour's Apply) and still sum the same km as a fresh route. Null
 * without a usable table
 */
export function roadClassesFromMessages(messages: unknown, totalDistance: number): RoadClassSegment[] | null {
  if (!Array.isArray(messages) || messages.length < 2) return null
  const rows: unknown[] = messages
  const header: unknown = rows[0]
  if (!Array.isArray(header)) return null
  const distanceCol = header.indexOf('Distance')
  const tagsCol = header.indexOf('WayTags')
  if (distanceCol < 0 || tagsCol < 0) return null

  const segments: RoadClassSegment[] = []
  let at = 0
  for (let i = 1; i < rows.length; i++) {
    const row: unknown = rows[i]
    if (!Array.isArray(row)) continue
    const distance = Number(row[distanceCol])
    if (!Number.isFinite(distance) || distance <= 0) continue
    const roadClass = classOf(highwayTag(row[tagsCol]))
    const last = segments[segments.length - 1]
    if (last && last.roadClass === roadClass) last.endDistance = at + distance
    else segments.push({ startDistance: at, endDistance: at + distance, roadClass })
    at += distance
  }
  if (at <= 0 || segments.length === 0) return null

  const scale = totalDistance > 0 ? totalDistance / at : 1
  return segments.map((s) => ({
    ...s,
    startDistance: Math.round(s.startDistance * scale),
    endDistance: Math.round(s.endDistance * scale),
  }))
}

/** Unknown stretches shorter than this (a crossing, an untagged bridge) join the stretch before */
const MIN_UNKNOWN_M = 50

/**
 * Surface stretches along a BRouter route, from the same messages table: each row's
 * `surface` / `tracktype` / `highway` tags are classified (surface/surface-class.ts) and
 * neighbours of the same class merged. Rows are in route order and their distances add
 * up to BRouter's track length; they are scaled to `totalDistance` (our haversine length)
 * so the stretches line up with the profile. Null without a usable table
 */
export function surfaceFromMessages(messages: unknown, totalDistance: number): SurfaceSegment[] | null {
  if (!Array.isArray(messages) || messages.length < 2) return null
  const rows: unknown[] = messages
  const header: unknown = rows[0]
  if (!Array.isArray(header)) return null
  const distanceCol = header.indexOf('Distance')
  const tagsCol = header.indexOf('WayTags')
  if (distanceCol < 0 || tagsCol < 0) return null

  const segments: SurfaceSegment[] = []
  let at = 0
  for (let i = 1; i < rows.length; i++) {
    const row: unknown = rows[i]
    if (!Array.isArray(row)) continue
    const distance = Number(row[distanceCol])
    if (!Number.isFinite(distance) || distance <= 0) continue
    const tags: SurfaceTags = {
      surface: tagValue(row[tagsCol], 'surface'),
      tracktype: tagValue(row[tagsCol], 'tracktype'),
      highway: tagValue(row[tagsCol], 'highway'),
    }
    const { surface, info } = classifySurface(tags)
    const last = segments[segments.length - 1]
    const absorb = last && (last.surface === surface || (surface === 'unknown' && distance < MIN_UNKNOWN_M))
    if (absorb) last.endDistance = at + distance
    else segments.push({ startDistance: at, endDistance: at + distance, surface, surfaceInfo: info })
    at += distance
  }
  if (at <= 0 || segments.length === 0) return null

  const scale = totalDistance > 0 ? totalDistance / at : 1
  return segments.map((s) => ({
    ...s,
    startDistance: Math.round(s.startDistance * scale),
    endDistance: Math.round(s.endDistance * scale),
  }))
}
