import * as crypto from 'crypto'
import { POICategoryKey } from '../shared/types'
import { POI_CATEGORIES } from '../shared/constants/poi-categories'
import { calculateRouteBounds } from './route-bounds'

/**
 * Overpass query along the route instead of over its whole bounding box. A diagonal
 * 300 km ride has a bbox of ~100x100 km, full of shops the rider never passes; the
 * corridor is ~1.4 km wide. Cheaper for the public servers, so fewer 504s.
 *
 * Shape: the route is simplified (Douglas-Peucker), densified so no segment is long,
 * then cut into short chunks. Each chunk gets a tag query inside its own small bbox,
 * and the union is filtered with `around:` on the chunk's polyline. Chunks matter:
 * Overpass computes one index range covering a whole `around:` polyline, so a single
 * long line would scan its whole extent again.
 */

/** Overpass-side query timeout, seconds. The client aborts a bit later */
export const OVERPASS_QUERY_TIMEOUT_S = 25
/** Douglas-Peucker tolerance. The query radius grows by it so nothing is missed */
export const SIMPLIFY_TOLERANCE_M = 200
/** Above this, the tolerance doubles until the line fits (very long routes) */
export const MAX_QUERY_POINTS = 800
/** A chunk is at most this long, and has at most CHUNK_MAX_POINTS points */
export const CHUNK_MAX_LENGTH_M = 5000
export const CHUNK_MAX_POINTS = 40
/** Longer routes get longer chunks so the query text stays bounded */
export const MAX_CHUNKS = 150
/** Bump when the query shape changes: old cache keys then stop matching */
const CACHE_KEY_VERSION = 2

type LngLat = [number, number]

const M_PER_DEG_LAT = 110_574
const M_PER_DEG_LNG_EQUATOR = 111_320

/** Distance in metres from p to segment ab, in a local flat frame centred on p */
function segmentDistanceM(p: LngLat, a: LngLat, b: LngLat): number {
  const kx = M_PER_DEG_LNG_EQUATOR * Math.cos((p[1] * Math.PI) / 180)
  const ax = (a[0] - p[0]) * kx,
    ay = (a[1] - p[1]) * M_PER_DEG_LAT
  const bx = (b[0] - p[0]) * kx,
    by = (b[1] - p[1]) * M_PER_DEG_LAT
  const dx = bx - ax,
    dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2))
  return Math.hypot(ax + t * dx, ay + t * dy)
}

/** Flat-earth distance in metres, fine at chunk scale */
export function distanceM(a: LngLat, b: LngLat): number {
  const kx = M_PER_DEG_LNG_EQUATOR * Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)
  return Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * M_PER_DEG_LAT)
}

/**
 * Douglas-Peucker, iterative (routes can have 50k points). Every input point ends up
 * within `toleranceM` of the simplified line. First and last points are kept
 */
export function simplifyRoute(coords: LngLat[], toleranceM: number): LngLat[] {
  if (coords.length <= 2) return coords.slice()
  const keep = new Uint8Array(coords.length)
  keep[0] = 1
  keep[coords.length - 1] = 1
  const stack: [number, number][] = [[0, coords.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    let maxDist = 0
    let index = -1
    for (let i = first + 1; i < last; i++) {
      const d = segmentDistanceM(coords[i], coords[first], coords[last])
      if (d > maxDist) {
        maxDist = d
        index = i
      }
    }
    if (index !== -1 && maxDist > toleranceM) {
      keep[index] = 1
      stack.push([first, index], [index, last])
    }
  }
  return coords.filter((_, i) => keep[i] === 1)
}

/** Adds points so no segment is longer than `maxSegmentM` (keeps chunk bboxes small) */
export function densify(coords: LngLat[], maxSegmentM: number): LngLat[] {
  if (coords.length < 2) return coords.slice()
  const out: LngLat[] = [coords[0]]
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1],
      b = coords[i]
    const steps = Math.ceil(distanceM(a, b) / maxSegmentM)
    for (let s = 1; s < steps; s++) {
      const t = s / steps
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
    }
    out.push(b)
  }
  return out
}

/**
 * Cuts the line into chunks of at most `maxPoints` points and `maxLengthM` metres.
 * Consecutive chunks share their boundary point, so the corridor has no hole
 */
export function chunkRoute(coords: LngLat[], maxPoints: number, maxLengthM: number): LngLat[][] {
  if (coords.length < 2) return coords.length ? [coords.slice()] : []
  const chunks: LngLat[][] = []
  let chunk: LngLat[] = [coords[0]]
  let length = 0
  for (let i = 1; i < coords.length; i++) {
    const step = distanceM(coords[i - 1], coords[i])
    if (chunk.length >= 2 && (chunk.length >= maxPoints || length + step > maxLengthM)) {
      chunks.push(chunk)
      chunk = [coords[i - 1]]
      length = 0
    }
    chunk.push(coords[i])
    length += step
  }
  chunks.push(chunk)
  return chunks
}

function routeLengthM(coords: LngLat[]): number {
  let total = 0
  for (let i = 1; i < coords.length; i++) total += distanceM(coords[i - 1], coords[i])
  return total
}

/** 5 decimals is ~1 m: plenty, and it makes the text (and the cache key) stable */
const round5 = (n: number) => Math.round(n * 1e5) / 1e5

export interface OverpassQueryPlan {
  /** The Overpass QL text, empty when no category has a tag query */
  query: string
  /** Simplified, densified line the query runs along, [lng, lat] */
  line: LngLat[]
  /** Radius sent to Overpass: search radius + simplification tolerance */
  queryRadius: number
  tolerance: number
  chunkCount: number
  cacheKey: string
}

/** Tag statements of the categories, sorted and deduplicated */
function tagQueries(categories: POICategoryKey[]): string[] {
  const set = new Set<string>()
  for (const cat of categories) for (const q of POI_CATEGORIES[cat]?.queries ?? []) set.add(q)
  return [...set].sort()
}

/** Line simplified enough to fit MAX_QUERY_POINTS, and the tolerance it took */
function fitLine(route: LngLat[]): { line: LngLat[]; tolerance: number } {
  let tolerance = SIMPLIFY_TOLERANCE_M
  let line = simplifyRoute(route, tolerance)
  for (let i = 0; i < 8 && line.length > MAX_QUERY_POINTS; i++) {
    tolerance *= 2
    line = simplifyRoute(route, tolerance)
  }
  return { line, tolerance }
}

/**
 * Plans the around-the-route query. Deterministic: the same route, categories and
 * radius always give the same text and cache key
 */
export function buildAroundQuery(route: LngLat[], categories: POICategoryKey[], radiusM: number): OverpassQueryPlan {
  const rounded = route.map(([lng, lat]) => [round5(lng), round5(lat)] as LngLat)
  const { line: simplified, tolerance } = fitLine(rounded)
  const queryRadius = Math.ceil(radiusM + tolerance)
  const totalLength = routeLengthM(simplified)
  const chunkLength = Math.max(CHUNK_MAX_LENGTH_M, Math.ceil(totalLength / MAX_CHUNKS))
  const line = densify(simplified, chunkLength).map(([lng, lat]) => [round5(lng), round5(lat)] as LngLat)
  const chunks = chunkRoute(line, CHUNK_MAX_POINTS, chunkLength)
  const tags = tagQueries(categories)
  const sortedCategories = [...new Set(categories)].sort()

  const cacheKey = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        v: CACHE_KEY_VERSION,
        r: queryRadius,
        categories: sortedCategories,
        line: line.map(([lng, lat]) => `${lng},${lat}`).join(';'),
      }),
    )
    .digest('hex')

  if (tags.length === 0 || chunks.length === 0) {
    return { query: '', line, queryRadius, tolerance, chunkCount: chunks.length, cacheKey }
  }

  const sets: string[] = []
  const filters: string[] = []
  chunks.forEach((chunk, i) => {
    const b = calculateRouteBounds(chunk, queryRadius)
    const bbox = [b.south, b.west, b.north, b.east].map((n) => n.toFixed(5)).join(',')
    sets.push(`(${tags.map((q) => `${q}(${bbox});`).join('')})->.c${i};`)
    // Overpass wants lat,lon pairs
    const coords = chunk.map(([lng, lat]) => `${lat},${lng}`).join(',')
    filters.push(`nwr.c${i}(around:${queryRadius},${coords});`)
  })

  const query = `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_S}];${sets.join('')}(${filters.join('')});out center;`
  return { query, line, queryRadius, tolerance, chunkCount: chunks.length, cacheKey }
}
