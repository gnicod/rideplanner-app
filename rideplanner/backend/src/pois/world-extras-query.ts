import * as crypto from 'crypto'
import { chunkRoute, CHUNK_MAX_LENGTH_M, CHUNK_MAX_POINTS, OVERPASS_QUERY_TIMEOUT_S } from './overpass-query'
import { calculateRouteBounds } from './route-bounds'
import { bboxKey, type Bbox } from '../landcover/bbox'

/**
 * OSM features the 3D world needs and the vector tiles lack (the realism roadmap's Y1): field
 * boundaries, power lines and pylons, wind turbines, towers and masts, memorials and wayside
 * crosses, fountains, tree rows, km stones, marinas and piers, aerialways, named saddles, dams...
 * One Overpass query per route corridor through our backend (like /pois/crossings), cached 30
 * days in overpass_cache; the answer is compact typed features.
 */

type LngLat = [number, number]

/** Small things matter near the road; tall ones are seen from far */
export const EXTRAS_NEAR_M = 250
export const EXTRAS_FAR_M = 1500
export const EXTRAS_CACHE_CATEGORY = 'w3d-extras'
export const EXTRAS_TTL_S = 30 * 24 * 3600
/** Features answered at most (a bocage route has thousands of hedges) */
export const MAX_EXTRAS = 40_000
/** Line length per request at most, km (one query must finish within Overpass' 25 s) */
export const EXTRAS_MAX_LINE_KM = 35
// v2: village fountains, wells, lavoirs and shrines mapped as AREAS (a closed way) are asked for
// too, and come back as points (centre + size); v1 answers had only nodes (Etrepigney's fountains)
const CACHE_KEY_VERSION = 3

/** Overpass selectors (tag filters), near the road */
export const NEAR = [
  'way["barrier"~"^(hedge|wall|fence|retaining_wall|guard_rail|city_wall)$"]',
  'way["natural"="tree_row"]',
  'node["historic"~"^(memorial|wayside_cross|wayside_shrine|monument)$"]',
  'way["historic"~"^(memorial|monument|wayside_cross|wayside_shrine)$"]',
  'node["amenity"~"^(fountain|drinking_water|washing_place|lavoir)$"]',
  'way["amenity"~"^(fountain|washing_place|lavoir)$"]',
  'node["man_made"="water_well"]',
  'way["man_made"="water_well"]',
  'node["highway"="milestone"]',
  'node["man_made"~"^(cross|water_tower)$"]',
  'way["man_made"~"^(cross|water_tower)$"]',
  'way["man_made"~"^(snow_fence|snow_net)$"]',
  'way["place"="square"]',
  'way["leisure"="track"]["sport"="cycling"]',
  'way["tunnel"="avalanche_protector"]',
  'node["power"="pole"]',
  'way["power"="minor_line"]',
]
/** ... and far from it */
export const FAR = [
  'way["power"="line"]',
  'node["power"="tower"]',
  'node["generator:source"="wind"]',
  'node["man_made"~"^(tower|mast|observatory|lighthouse|headframe|mineshaft)$"]',
  'way["man_made"~"^(pier|breakwater|spoil_heap)$"]',
  'way["waterway"~"^(dam|weir)$"]',
  'way["natural"="cliff"]',
  'node["natural"~"^(peak|saddle)$"]["name"]',
  'way["leisure"~"^(marina|slipway)$"]',
  'node["leisure"~"^(marina|slipway)$"]',
  'way["aerialway"]',
  'way["piste:type"]',
  'way["landuse"="winter_sports"]',
  'node["sport"="free_flying"]',
  'way["sport"="free_flying"]',
]

export interface ExtrasQueryPlan {
  query: string
  line: LngLat[]
  cacheKey: string
}

/**
 * One query for the corridor: per short chunk of the line, the near and far selectors in the
 * chunk's boxes, then kept `around:` the chunk (as the crossings query does)
 */
export function buildExtrasQuery(route: LngLat[]): ExtrasQueryPlan {
  const round5 = (n: number) => Math.round(n * 1e5) / 1e5
  const line = route.map(([lng, lat]) => [round5(lng), round5(lat)] as LngLat)
  const cacheKey =
    'w3d-extras:' +
    crypto
      .createHash('sha256')
      .update(
        JSON.stringify({
          v: CACHE_KEY_VERSION,
          n: EXTRAS_NEAR_M,
          f: EXTRAS_FAR_M,
          line: line.map(([a, b]) => `${a},${b}`).join(';'),
        }),
      )
      .digest('hex')
  const sets: string[] = []
  const filters: string[] = []
  chunkRoute(line, CHUNK_MAX_POINTS, CHUNK_MAX_LENGTH_M).forEach((chunk, i) => {
    const poly = chunk.map(([lng, lat]) => `${lat},${lng}`).join(',')
    for (const [name, sel, r] of [
      ['n', NEAR, EXTRAS_NEAR_M],
      ['f', FAR, EXTRAS_FAR_M],
    ] as const) {
      const b = calculateRouteBounds(chunk, r)
      const bbox = [b.south, b.west, b.north, b.east].map((v) => v.toFixed(5)).join(',')
      sets.push(`(${sel.map((s) => `${s}(${bbox});`).join('')})->.${name}${i};`)
      filters.push(`nwr.${name}${i}(around:${r},${poly});`)
    }
  })
  const query = `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_S}][maxsize:268435456];${sets.join('')}(${filters.join('')});out tags geom qt;`
  return { query, line, cacheKey }
}

/** The same features inside a box, near and far selectors alike (World v2: one answer per cell tile, no corridor to filter by) */
export function buildExtrasBoxQuery(box: Bbox): ExtrasQueryPlan {
  const cacheKey = `w3d-extras:box:${CACHE_KEY_VERSION}:${bboxKey(box)}`
  const bb = [box.south, box.west, box.north, box.east].map((v) => v.toFixed(5)).join(',')
  const sets = [...NEAR, ...FAR].map((s) => `${s}(${bb});`).join('')
  const query = `[out:json][timeout:${OVERPASS_QUERY_TIMEOUT_S}][maxsize:268435456];(${sets});out tags geom qt;`
  return {
    query,
    line: [
      [box.west, box.south],
      [box.east, box.north],
    ],
    cacheKey,
  }
}

/** Feature kinds, one short code each */
export type ExtraKind =
  | 'hedge'
  | 'wall'
  | 'fence'
  | 'retaining_wall'
  | 'guard_rail'
  | 'city_wall'
  | 'tree_row'
  | 'memorial'
  | 'wayside_cross'
  | 'wayside_shrine'
  | 'monument'
  | 'fountain'
  | 'drinking_water'
  | 'water_well'
  | 'lavoir'
  | 'milestone'
  | 'cross'
  | 'water_tower'
  | 'snow_fence'
  | 'snow_net'
  | 'square'
  | 'cycling_track'
  | 'avalanche_gallery'
  | 'power_pole'
  | 'minor_line'
  | 'power_line'
  | 'power_tower'
  | 'wind_turbine'
  | 'tower'
  | 'mast'
  | 'observatory'
  | 'lighthouse'
  | 'headframe'
  | 'pier'
  | 'breakwater'
  | 'spoil_heap'
  | 'dam'
  | 'weir'
  | 'cliff'
  | 'peak'
  | 'saddle'
  | 'marina'
  | 'slipway'
  | 'aerialway'
  | 'piste'
  | 'winter_sports'
  | 'free_flying'

/** The kind of an element from its tags, null when it is none of ours */
export function extraKind(t: Record<string, string>): ExtraKind | null {
  const b = t.barrier
  if (
    b === 'hedge' ||
    b === 'wall' ||
    b === 'fence' ||
    b === 'retaining_wall' ||
    b === 'guard_rail' ||
    b === 'city_wall'
  )
    return b
  if (t.natural === 'tree_row') return 'tree_row'
  const h = t.historic
  if (h === 'memorial' || h === 'wayside_cross' || h === 'wayside_shrine' || h === 'monument') return h
  if (t.amenity === 'fountain' || t.amenity === 'drinking_water') return t.amenity
  if (t.amenity === 'washing_place' || t.amenity === 'lavoir') return 'lavoir'
  if (t.man_made === 'water_well') return 'water_well'
  if (t.highway === 'milestone') return 'milestone'
  if (t.tunnel === 'avalanche_protector') return 'avalanche_gallery'
  if (t.power === 'pole') return 'power_pole'
  if (t.power === 'minor_line') return 'minor_line'
  if (t.power === 'line') return 'power_line'
  if (t.power === 'tower') return 'power_tower'
  if (t['generator:source'] === 'wind') return 'wind_turbine'
  const m = t.man_made
  if (
    m === 'cross' ||
    m === 'water_tower' ||
    m === 'snow_fence' ||
    m === 'snow_net' ||
    m === 'tower' ||
    m === 'mast' ||
    m === 'observatory' ||
    m === 'lighthouse' ||
    m === 'pier' ||
    m === 'breakwater' ||
    m === 'spoil_heap'
  )
    return m
  if (m === 'headframe' || m === 'mineshaft') return 'headframe'
  if (t.waterway === 'dam' || t.waterway === 'weir') return t.waterway
  if (t.natural === 'cliff') return 'cliff'
  if (t.natural === 'peak' || t.natural === 'saddle') return t.natural
  if (t.leisure === 'marina' || t.leisure === 'slipway') return t.leisure
  if (t.leisure === 'track' && t.sport === 'cycling') return 'cycling_track'
  if (t.place === 'square') return 'square'
  if (t.aerialway) return 'aerialway'
  if (t['piste:type']) return 'piste'
  if (t.landuse === 'winter_sports') return 'winter_sports'
  if (t.sport === 'free_flying') return 'free_flying'
  return null
}

/** Tags worth keeping per feature (heights, names, kinds of memorial or tower...) */
export const KEEP = [
  'name',
  'height',
  'ele',
  'voltage',
  'memorial',
  'tower:type',
  'aerialway',
  'piste:type',
  'summit:cross',
  'width',
  'material',
  'colour',
  'tower:construction',
  'location',
]

export interface ExtraFeature {
  /** Kind */
  k: ExtraKind
  /** OSM id: n123 / w456 */
  id: string
  /** A point [lng, lat], or a line / closed ring of points, rounded to 1e-6 */
  p?: LngLat
  l?: LngLat[]
  /** The kept tags, when any */
  t?: Record<string, string>
}

export interface Element {
  type: string
  id: number
  lat?: number
  lon?: number
  geometry?: Array<{ lat: number; lon: number } | null>
  tags?: Record<string, string>
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6

/** Douglas-Peucker in local metres */
export function simplify(pts: LngLat[], tolM: number): LngLat[] {
  if (pts.length <= 2) return pts
  const kx = 111_320 * Math.cos((pts[0][1] * Math.PI) / 180)
  const ky = 111_320
  const keep = new Uint8Array(pts.length)
  keep[0] = 1
  keep[pts.length - 1] = 1
  const stack: Array<[number, number]> = [[0, pts.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const ax = pts[a][0] * kx
    const ay = pts[a][1] * ky
    const dx = pts[b][0] * kx - ax
    const dy = pts[b][1] * ky - ay
    const l2 = dx * dx + dy * dy
    let worst = -1
    let wd = 0
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] * kx - ax
      const py = pts[i][1] * ky - ay
      const t = l2 > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0
      const d = Math.hypot(px - t * dx, py - t * dy)
      if (d > wd) {
        wd = d
        worst = i
      }
    }
    if (worst > 0 && wd > tolM) {
      keep[worst] = 1
      stack.push([a, worst], [worst, b])
    }
  }
  return pts.filter((_, i) => keep[i])
}

/**
 * Kinds that are things standing at a spot, whether OSM maps them as a node or draws them as an
 * area (a fountain basin, a lavoir, a chapel-sized shrine, a monument): from a way they come
 * back as a point at the centre of the outline plus its size (tag `size`, metres)
 */
export const POINT_KINDS: ReadonlySet<ExtraKind> = new Set<ExtraKind>([
  'memorial',
  'wayside_cross',
  'wayside_shrine',
  'monument',
  'fountain',
  'drinking_water',
  'water_well',
  'lavoir',
  'cross',
  'water_tower',
])

/** Centre and longest side (metres) of an outline's bounding box */
export function outlineCentre(pts: LngLat[]): { p: LngLat; size: number } {
  let w = Infinity
  let e = -Infinity
  let s = Infinity
  let n = -Infinity
  for (const [x, y] of pts) {
    w = Math.min(w, x)
    e = Math.max(e, x)
    s = Math.min(s, y)
    n = Math.max(n, y)
  }
  const lat = (s + n) / 2
  return {
    p: [round6((w + e) / 2), round6(lat)],
    size: Math.round(Math.max((e - w) * 111_320 * Math.cos((lat * Math.PI) / 180), (n - s) * 111_320) * 10) / 10,
  }
}

/** Overpass elements → compact typed features (lines simplified to 1 m) */
export function slimExtras(elements: Element[]): ExtraFeature[] {
  const out: ExtraFeature[] = []
  for (const e of elements) {
    const tags = e.tags ?? {}
    const k = extraKind(tags)
    if (!k) continue
    const f: ExtraFeature = { k, id: `${e.type[0]}${e.id}` }
    let sizeTag: number | null = null
    if (e.type === 'node') {
      if (!Number.isFinite(e.lat) || !Number.isFinite(e.lon)) continue
      f.p = [round6(e.lon!), round6(e.lat!)]
    } else if (e.type === 'way') {
      const pts = (e.geometry ?? [])
        .filter((g): g is { lat: number; lon: number } => !!g)
        .map((g) => [round6(g.lon), round6(g.lat)] as LngLat)
      if (pts.length < 2) continue
      if (POINT_KINDS.has(k)) {
        const c = outlineCentre(pts)
        f.p = c.p
        sizeTag = c.size
      } else f.l = simplify(pts, 1)
    } else continue
    const kept: Record<string, string> = {}
    for (const key of KEEP) if (tags[key] !== undefined) kept[key] = tags[key]
    if (sizeTag !== null) kept.size = String(sizeTag)
    if (Object.keys(kept).length) f.t = kept
    out.push(f)
    if (out.length >= MAX_EXTRAS) break
  }
  return out
}
