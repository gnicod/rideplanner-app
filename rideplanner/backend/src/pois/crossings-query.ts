import * as crypto from 'crypto'
import { chunkRoute, CHUNK_MAX_LENGTH_M, CHUNK_MAX_POINTS, OVERPASS_QUERY_TIMEOUT_S } from './overpass-query'
import { calculateRouteBounds } from './route-bounds'
import { OverpassElement } from './poi-results'
import { bboxKey, type Bbox } from '../landcover/bbox'

/**
 * Marked pedestrian crossings along a route, for the indoor 3D world's zebras (OpenMapTiles
 * has no crossing nodes). Asked through our backend rather than from the rider's browser: the
 * route never goes to a third party with the rider's address, Overpass sees one well-behaved
 * client, and the answer is shared through the 24 h DB cache.
 *
 * The route comes as a Google encoded polyline (precision 5), thinned by the client to one
 * point every 200 m or more (MAX_CROSSING_POINTS at most), so the GET stays short.
 */

type LngLat = [number, number]

/** Crossings this far from the route are asked (the world's corridor) */
export const CROSSING_RADIUS_M = 450
/** Points in the line at most; the client thins longer routes further */
export const MAX_CROSSING_POINTS = 600
/** Encoded polyline length at most (about 4 characters a point) */
export const MAX_CROSSING_LINE_CHARS = 8000
/** The cache rows' category, apart from every POI category (never served as POIs) */
export const CROSSINGS_CACHE_CATEGORY = 'w3d-crossings'
/** Bump when the query shape changes: old cache keys then stop matching */
const CACHE_KEY_VERSION = 1

/** A Google encoded polyline (precision 5) as [lng, lat] points; null when malformed or out of range */
export function decodePolyline(s: string): LngLat[] | null {
  const out: LngLat[] = []
  let i = 0
  let lat = 0
  let lng = 0
  const next = (): number | null => {
    let result = 0
    let shift = 0
    for (;;) {
      if (i >= s.length || shift > 30) return null
      const b = s.charCodeAt(i++) - 63
      if (b < 0 || b > 63) return null
      result |= (b & 0x1f) << shift
      shift += 5
      if (b < 0x20) break
    }
    return result & 1 ? ~(result >> 1) : result >> 1
  }
  while (i < s.length) {
    const dLat = next()
    const dLng = next()
    if (dLat === null || dLng === null) return null
    lat += dLat
    lng += dLng
    const p: LngLat = [lng / 1e5, lat / 1e5]
    if (Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) return null
    out.push(p)
  }
  return out
}

export interface CrossingsQueryPlan {
  query: string
  /** The line the answer is complete for (rounded), stored as the cache row's corridor */
  line: LngLat[]
  cacheKey: string
}

/**
 * One Overpass query for the corridor: per short chunk of the line, the crossing nodes inside
 * the chunk's box, then filtered `around:` the chunk's polyline (as buildAroundQuery: one long
 * `around:` line would make Overpass scan its whole extent)
 */
export function buildCrossingsQuery(route: LngLat[]): CrossingsQueryPlan {
  const round5 = (n: number) => Math.round(n * 1e5) / 1e5
  const line = route.map(([lng, lat]) => [round5(lng), round5(lat)] as LngLat)
  const cacheKey =
    'crossings:' +
    crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          v: CACHE_KEY_VERSION,
          r: CROSSING_RADIUS_M,
          line: line.map(([a, b]) => `${a},${b}`).join(';'),
        }),
      )
      .digest('hex')
  const sets: string[] = []
  const filters: string[] = []
  chunkRoute(line, CHUNK_MAX_POINTS, CHUNK_MAX_LENGTH_M).forEach((chunk, i) => {
    const b = calculateRouteBounds(chunk, CROSSING_RADIUS_M)
    const bbox = [b.south, b.west, b.north, b.east].map((n) => n.toFixed(5)).join(',')
    sets.push(
      `(node["highway"="crossing"]["crossing"~"^(zebra|marked|uncontrolled)$"](${bbox});` +
        `node["highway"="crossing"]["crossing:markings"]["crossing:markings"!="no"](${bbox});)->.c${i};`,
    )
    filters.push(`node.c${i}(around:${CROSSING_RADIUS_M},${chunk.map(([lng, lat]) => `${lat},${lng}`).join(',')});`)
  })
  const query = `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_S}];${sets.join('')}(${filters.join('')});out;`
  return { query, line, cacheKey }
}

/** The crossings inside a box (World v2: one answer per cell tile, shared between riders) */
export function buildCrossingsBoxQuery(box: Bbox): CrossingsQueryPlan {
  const cacheKey = `crossings:box:${CACHE_KEY_VERSION}:${bboxKey(box)}`
  const bb = [box.south, box.west, box.north, box.east].map((n) => n.toFixed(5)).join(',')
  const query =
    `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_S}];(` +
    `node["highway"="crossing"]["crossing"~"^(zebra|marked|uncontrolled)$"](${bb});` +
    `node["highway"="crossing"]["crossing:markings"]["crossing:markings"!="no"](${bb});` +
    ');out;'
  return { query, line: [[box.west, box.south], [box.east, box.north]], cacheKey }
}

/** Only what the zebras read: crossing nodes with their position and crossing tags */
export function slimCrossings(elements: OverpassElement[]): OverpassElement[] {
  const keep = ['highway', 'crossing', 'crossing:markings']
  const out: OverpassElement[] = []
  for (const e of elements) {
    if (e.type !== 'node' || !Number.isFinite(e.lat) || !Number.isFinite(e.lon)) continue
    const tags: Record<string, string> = {}
    for (const k of keep) if (e.tags?.[k] !== undefined) tags[k] = e.tags[k]
    out.push({ type: 'node', id: e.id, lat: e.lat, lon: e.lon, tags })
  }
  return out
}
