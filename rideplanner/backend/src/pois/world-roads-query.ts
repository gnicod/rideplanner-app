import { OVERPASS_QUERY_TIMEOUT_S } from './overpass-query'

/**
 * The road graph for the Ride app's free ride (the rider picks a start and rides any road):
 * every bikeable road of one z13 tile (about 3.4 km at 45° N), with OSM node ids so the client
 * joins tiles and finds junctions exactly. One Overpass query per tile through our backend (the
 * same mirrors as /world/extras), cached 30 days in overpass_cache; the answer is compact.
 */

/** Tiles are asked at this zoom only (one cache key per tile) */
export const ROADS_ZOOM = 13
export const ROADS_CACHE_CATEGORY = 'w3d-roads'
export const ROADS_TTL_S = 30 * 24 * 3600
/** Bump when the query or the answer's shape changes: old cache keys then stop matching */
const CACHE_KEY_VERSION = 2

/** Roads a bike rides on: no motorways, no service roads (driveways, car parks), no footpaths */
export const HIGHWAYS = [
  'trunk',
  'trunk_link',
  'primary',
  'primary_link',
  'secondary',
  'secondary_link',
  'tertiary',
  'tertiary_link',
  'unclassified',
  'residential',
  'living_street',
  'road',
  'cycleway',
  'track',
]

export interface RoadsQueryPlan {
  query: string
  cacheKey: string
  /** The tile's outline, stored as the cache row's area */
  line: [number, number][]
}

/** The tile's bounds in degrees */
export function tileBounds(
  z: number,
  x: number,
  y: number,
): { west: number; south: number; east: number; north: number } {
  const n = 2 ** z
  const lng = (tx: number) => (tx / n) * 360 - 180
  const lat = (ty: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) * 180) / Math.PI
  return { west: lng(x), east: lng(x + 1), north: lat(y), south: lat(y + 1) }
}

export function buildRoadsQuery(x: number, y: number): RoadsQueryPlan {
  const b = tileBounds(ROADS_ZOOM, x, y)
  const bbox = [b.south, b.west, b.north, b.east].map((v) => v.toFixed(6)).join(',')
  const hw = `["highway"~"^(${HIGHWAYS.join('|')})$"]["area"!="yes"]["motorroad"!="yes"]`
  // Private or no access is out unless bikes are let through; bicycle=no is always out
  const open = `way${hw}["access"!~"^(private|no)$"]["bicycle"!~"^(no|dismount|private)$"](${bbox});`
  const bikes = `way${hw}["bicycle"~"^(yes|designated|permissive)$"](${bbox});`
  const query = `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_S}][maxsize:268435456];(${open}${bikes});out body geom qt;`
  const line: [number, number][] = [
    [b.west, b.south],
    [b.east, b.south],
    [b.east, b.north],
    [b.west, b.north],
    [b.west, b.south],
  ]
  return { query, cacheKey: `w3d-roads:v${CACHE_KEY_VERSION}:${ROADS_ZOOM}/${x}/${y}`, line }
}

/** One road of the answer: node indexes into `ids`/`c`, and what the free ride reads */
export interface RoadWay {
  id: number
  /** Indexes into the answer's node arrays, in way order */
  n: number[]
  /** highway=* */
  k: string
  name?: string
  ref?: string
  surface?: string
  /** For a bike: 1 forward only, -1 backward only (absent: both ways) */
  ow?: 1 | -1
  /** Part of a roundabout */
  rb?: 1
  /** bridge=* (not 'no'): the way is a bridge, straight between its end nodes */
  br?: 1
  /** tunnel=* (not 'no', building_passage included): the way is a tunnel */
  tu?: 1
  /** layer=* when it parses as a number (vertical order at crossings) */
  layer?: number
}

export interface RoadsGraph {
  z: number
  x: number
  y: number
  /** OSM node ids */
  ids: number[]
  /** Node positions, flat [lng, lat, lng, lat, ...] in micro-degrees (integers) */
  c: number[]
  ways: RoadWay[]
}

interface WayElement {
  type: string
  id: number
  nodes?: number[]
  geometry?: Array<{ lat: number; lon: number } | null>
  tags?: Record<string, string>
}

/** The one-way rule for a bike from the way's tags */
export function bikeOneway(t: Record<string, string>): 1 | -1 | undefined {
  if (t['oneway:bicycle'] === 'no') return undefined
  if (
    /^opposite/.test(t.cycleway ?? '') ||
    /^opposite/.test(t['cycleway:left'] ?? '') ||
    /^opposite/.test(t['cycleway:right'] ?? '')
  )
    return undefined
  const o = t.oneway
  if (o === '-1' || o === 'reverse') return -1
  if (o === 'yes' || o === 'true' || o === '1') return 1
  if (o === 'no') return undefined
  if (t.junction === 'roundabout' || t.junction === 'circular') return 1
  return undefined
}

/** Overpass ways -> the compact graph; ways without matching nodes and geometry are dropped */
export function slimRoads(x: number, y: number, elements: WayElement[]): RoadsGraph {
  const ids: number[] = []
  const c: number[] = []
  const index = new Map<number, number>()
  const ways: RoadWay[] = []
  const seen = new Set<number>()
  for (const e of elements) {
    if (e.type !== 'way' || seen.has(e.id)) continue
    const nodes = e.nodes
    const geom = e.geometry
    const t = e.tags ?? {}
    if (!nodes || !geom || nodes.length < 2 || nodes.length !== geom.length || !t.highway) continue
    if (geom.some((g) => !g)) continue
    seen.add(e.id)
    const n: number[] = []
    nodes.forEach((id, i) => {
      let k = index.get(id)
      if (k === undefined) {
        k = ids.length
        index.set(id, k)
        ids.push(id)
        const g = geom[i] as { lat: number; lon: number }
        c.push(Math.round(g.lon * 1e6), Math.round(g.lat * 1e6))
      }
      n.push(k)
    })
    const way: RoadWay = { id: e.id, n, k: t.highway }
    if (t.name) way.name = t.name
    if (t.ref) way.ref = t.ref
    if (t.surface) way.surface = t.surface
    const ow = bikeOneway(t)
    if (ow) way.ow = ow
    if (t.junction === 'roundabout' || t.junction === 'circular') way.rb = 1
    if (t.bridge && t.bridge !== 'no') way.br = 1
    if ((t.tunnel && t.tunnel !== 'no') || t.tunnel === 'building_passage') way.tu = 1
    if (t.layer !== undefined && t.layer.trim() !== '' && Number.isFinite(Number(t.layer))) {
      way.layer = Number(t.layer)
    }
    ways.push(way)
  }
  return { z: ROADS_ZOOM, x, y, ids, c, ways }
}
