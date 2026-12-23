// Road features ("la palette", council 22, RF1): facts about the road along a race line, each
// with its source, in km order. Never a judgement: no score, no ranking, no danger word, no
// risk colour (binding rule). Two sources only:
// - OpenStreetMap, from ONE cached Overpass query along the line (scripts/build-race-line.mjs
//   --road-features): islands, refuges, roundabouts, bumps, chicanes, level crossings, tunnels,
//   bridges, surface and road class changes, each with its OSM id and edit date;
// - our own line and DEM heights: bends and bends after a descent.
// Pure and Node-safe: the builder runs it offline per race line, the race page (races/render.ts)
// and later the Check card, roadbook and FIT (RF2) read the same bundled JSON
// (races/features/<key>.json). The km are the Check card's own distances on the committed GPX
// (race-line-route), so the page equals the card to the metre (road-features.test.ts).
//
// Thresholds are named constants here, starting values set by the CTO (council 22 ruling 6).
// Léa tunes them on Il Lombardia; tuning a constant needs no council round, a new type does.

/** Bend: heading change at least this over one of the windows below (degrees) */
export const BEND_MIN_DEG = 45
/**
 * The windows a bend's heading change is measured over (m, along the line). Council 22 says 60-100 m;
 * the starting value is the tight end: over 100 m a 45° change is a sweep of radius ≈130 m (Il Lombardia:
 * 538 bends at 60/80/100 m, 467 at 60 m). Léa tunes it
 */
export const BEND_WINDOWS_M: readonly number[] = [60]
/** Bend after a descent: the stretch before the bend at least this long (Léa 2026-10-03: 300 m, the San Fermo descents) ... (m) */
export const DESCENT_MIN_M = 300
/** ... averaging this or steeper downhill (percent, negative) */
export const DESCENT_MAX_PCT = -5
/** Road change: a highway class drop of at least this many levels (CLASS_RANK) */
export const CLASS_DROP_MIN = 2
/** A road class, lane count or surface counts only once it holds this long (m): no junction blips */
export const STABLE_RUN_M = 200
/** Bridges shorter than this, as we ride them, are not listed (Léa 2026-10-03: nobody briefs a 30 m culvert) (m) */
export const BRIDGE_MIN_M = 100
/** Tunnels shorter than this we ride, with no lighting tag, are not listed (underpasses) (m) */
export const TUNNEL_UNLIT_MIN_M = 50
/** Bumps closer than this to the previous one are one row: "3 over 180 m" (m) */
export const BUMP_GROUP_M = 300
/** Nodes of one type this close along the line are one spot, one row (a crossing mapped per track) (m) */
export const NODE_DEDUPE_M = 30
const NODE_TYPES = new Set<string>(['island', 'refuge', 'miniRoundabout', 'levelCrossing', 'chicane'])
/** A node counts as on our road within this distance of the line (m) */
export const NODE_MAX_M = 12
/** A line sample matches an OSM way within this distance ... (m) */
export const WAY_MATCH_M = 15
/** ... running within this angle of our heading (degrees, either direction) */
export const WAY_MATCH_DEG = 35
/** Line samples for way matching and coverage, every (m) */
export const SAMPLE_M = 20
/** An unmatched stretch at least this long is a coverage gap: "Not mapped here" (m) */
export const GAP_MIN_M = 200
/** A mapped stretch with no feature at least this long reads "No features mapped from km X to Y" (m) */
export const EMPTY_MIN_M = 10000
/** A straight line segment longer than this, off the OSM roads, is too sparse for bends (m) */
export const SPARSE_M = 100
/** No bend within this distance of a roundabout (its entry and exit curves) (m) */
export const ROUNDABOUT_BEND_SKIP_M = 40
/** Photo: Mapillary approach window, before the feature (m) */
export const PHOTO_MIN_M = 80
export const PHOTO_MAX_M = 200
/** ... the preferred band inside it (newest wins), else the one nearest PHOTO_TARGET_M */
export const PHOTO_PREFER_MIN_M = 100
export const PHOTO_PREFER_MAX_M = 150
export const PHOTO_TARGET_M = 120
/** ... camera heading within this of our travel heading (degrees). Never a wrong-direction photo */
export const PHOTO_HEADING_DEG = 30
/** ... and the camera within this of our line (m) */
export const PHOTO_LINE_M = 15
/** Street View viewpoint: this far before the feature (m) */
export const STREET_VIEW_BEFORE_M = 120
/** Finish run-in and summit blocks (m) */
export const FINISH_BLOCK_M = 3000
export const SUMMIT_BLOCK_M = 1000

export type RoadFeatureType =
  | 'island'
  | 'refuge'
  | 'roundabout'
  | 'miniRoundabout'
  | 'roadChange'
  | 'bend'
  | 'bendAfterDescent'
  | 'bump'
  | 'chicane'
  | 'levelCrossing'
  | 'tunnel'
  | 'bridge'
  | 'surfaceChange'

export const ROAD_FEATURE_TYPES: RoadFeatureType[] = ['island', 'refuge', 'roundabout', 'miniRoundabout', 'roadChange', 'bend', 'bendAfterDescent', 'bump', 'chicane', 'levelCrossing', 'tunnel', 'bridge', 'surfaceChange']

export type RoadClass = 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'unclassified' | 'residential' | 'service' | 'track' | 'cycleway' | 'unknown'
export type SurfaceKind = 'asphalt' | 'concrete' | 'cobbles' | 'compacted' | 'gravel' | 'unpaved' | 'unknown'

/** One side of a road change: unknown fields are null and read "unknown" in place */
export interface RoadSide {
  cls: RoadClass
  /** Lanes in our direction */
  lanes: number | null
  /** m */
  width: number | null
}

export type RoadFeatureFacts =
  | { type: 'island' | 'refuge' | 'chicane' | 'miniRoundabout' }
  | { type: 'bump'; n: number; overM: number }
  | { type: 'roundabout'; exit: number | null; diameterM: number | null }
  | { type: 'roadChange'; from: RoadSide; to: RoadSide }
  | { type: 'bend'; angle: number; dir: 'left' | 'right'; radiusM: number }
  | { type: 'bendAfterDescent'; angle: number; dir: 'left' | 'right'; radiusM: number; descentKm: number; gradePct: number }
  /** tram: the rails are a tram or light rail line (Léa: the Nembro crossing is the TEB tram) */
  | { type: 'levelCrossing'; barrier: boolean | null; tracks: number | null; tram?: boolean }
  | { type: 'tunnel' | 'bridge'; lengthM: number; lit: boolean | null }
  | { type: 'surfaceChange'; from: SurfaceKind; to: SurfaceKind }

export type RoadFeatureSource =
  /** `osm` = "node/123" or "way/45"; `tag` = the tag that fired; `edited` = YYYY-MM of its last edit */
  | { kind: 'osm'; osm: string; tag: string; edited: string | null }
  /** Our line: a point every `stepM` metres */
  | { kind: 'line'; stepM: number }
  /** Our line and its heights */
  | { kind: 'lineDem'; dem: string }

/** A Mapillary approach photo: ids and metadata only, never the image */
export interface RoadPhoto {
  provider: 'mapillary'
  id: string
  /** YYYY-MM */
  taken: string
  author: string
  /** Camera compass, degrees */
  compass: number
  /** Metres before the feature, along our line (the caption prints this real distance) */
  beforeM: number
}

export interface RoadFeature {
  type: RoadFeatureType
  /** Metres from the start on the Check card's distances */
  atM: number
  /** Proof of atM: the line segment index and the fraction along it */
  i: number
  t: number
  lat: number
  lng: number
  /** Our travel heading at the feature, degrees */
  heading: number
  facts: RoadFeatureFacts
  source: RoadFeatureSource
  /** Why it fired, for Léa's review sheet (never on a page) */
  why: string
  /** Google Street View viewpoint (STREET_VIEW_BEFORE_M before, our heading): a link-out only */
  view: { lat: number; lng: number; heading: number }
  /** undefined: no lookup ran (no token); null: looked, no photo from this direction */
  photo?: RoadPhoto | null
}

export interface RoadStretch {
  fromM: number
  toM: number
}

export interface RoadFeatureSet {
  /** "il-lombardia-2026" */
  key: string
  /** Line length on the card's distances (m) */
  totalM: number
  /** Line length outside the coverage gaps (m) */
  knownM: number
  /** "Not mapped here": no OSM road under our line */
  gaps: RoadStretch[]
  /** "No features mapped from km X to Y" */
  empty: RoadStretch[]
  /** "Line too sparse to measure bends here" */
  sparse: RoadStretch[]
  /** Our line's point spacing, for srcLine (m) */
  stepM: number
  /** The elevation source name, for srcLineDem */
  dem: string
  features: RoadFeature[]
  /** The finish run-in block's facts */
  finish: { avgPct: number; lastKmPct: number; turns: number; widthM: number | null }
  /**
   * Summit last-km blocks: our summit km and DEM height, the last km's average and steepest
   * 500 m (the page prints those only for a listed side)
   */
  summits: { name: string; atM: number; eleM: number; avgPct?: number; max500Pct?: number }[]
  /** Photos: whether a Mapillary lookup ran at build */
  photos: { looked: boolean }
  /** Overpass data timestamp */
  osmBase: string | null
}

// ── input

export interface LinePoint {
  lng: number
  lat: number
  elevation: number
  /** Metres from the start (the Check card's distance) */
  distance: number
}

export interface OsmNode {
  type: 'node'
  id: number
  lat: number
  lon: number
  tags?: Record<string, string>
  timestamp?: string
}

export interface OsmWay {
  type: 'way'
  id: number
  nodes?: number[]
  geometry?: { lat: number; lon: number }[]
  tags?: Record<string, string>
  timestamp?: string
}

export type OsmElement = OsmNode | OsmWay

export interface MapillaryImage {
  id: string
  lng: number
  lat: number
  compass: number
  /** epoch ms */
  capturedAt: number
  creator: string
}

// ── geometry

const RAD = Math.PI / 180
const KX = 111320
const KY = 110540

/** Great-circle metres (the card's haversine) */
export function metres(a: readonly [number, number], b: readonly [number, number]): number {
  const dLat = (b[1] - a[1]) * RAD
  const dLon = (b[0] - a[0]) * RAD
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLon / 2) ** 2
  return 2 * 6371000 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s))
}

/** Compass bearing a -> b, degrees 0..360 */
export function bearing(a: readonly [number, number], b: readonly [number, number]): number {
  const k = Math.cos(((a[1] + b[1]) / 2) * RAD)
  const deg = Math.atan2((b[0] - a[0]) * k, b[1] - a[1]) / RAD
  return (deg + 360) % 360
}

/** Signed b - a in -180..180 (positive = clockwise = to the right) */
export function turnDeg(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180
}

const angleOff = (a: number, b: number) => Math.abs(turnDeg(a, b))

interface Projected {
  x: number
  y: number
}

/** A line with lookups by distance */
class Line {
  readonly pts: LinePoint[]
  readonly k: number
  readonly lat0: number
  constructor(pts: LinePoint[]) {
    this.pts = pts
    this.lat0 = pts.reduce((s, p) => s + p.lat, 0) / Math.max(1, pts.length)
    this.k = Math.cos(this.lat0 * RAD) * KX
  }
  get total() {
    return this.pts.length ? this.pts[this.pts.length - 1].distance : 0
  }
  xy(lng: number, lat: number): Projected {
    return { x: lng * this.k, y: lat * KY }
  }
  /** Segment index and fraction at distance m */
  locate(m: number): { i: number; t: number } {
    const p = this.pts
    if (m <= 0) return { i: 0, t: 0 }
    if (m >= this.total) return { i: Math.max(0, p.length - 2), t: 1 }
    let lo = 0
    let hi = p.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (p[mid].distance <= m) lo = mid
      else hi = mid
    }
    const span = p[hi].distance - p[lo].distance
    return { i: lo, t: span > 0 ? (m - p[lo].distance) / span : 0 }
  }
  at(m: number): { lng: number; lat: number; ele: number } {
    const { i, t } = this.locate(m)
    const a = this.pts[i]
    const b = this.pts[Math.min(i + 1, this.pts.length - 1)]
    return { lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t, ele: a.elevation + (b.elevation - a.elevation) * t }
  }
  /** Heading at m, over +-half metres */
  heading(m: number, half = 10): number {
    const a = this.at(Math.max(0, m - half))
    const b = this.at(Math.min(this.total, m + half))
    return bearing([a.lng, a.lat], [b.lng, b.lat])
  }
}

/** Spatial grid of segments (projected metres) */
class Grid<T> {
  private cells = new Map<string, { a: Projected; b: Projected; item: T }[]>()
  private size: number
  // No parameter property: Node strips the types of this file as it is (erasable syntax only)
  constructor(size: number) {
    this.size = size
  }
  add(a: Projected, b: Projected, item: T) {
    const x0 = Math.floor(Math.min(a.x, b.x) / this.size)
    const x1 = Math.floor(Math.max(a.x, b.x) / this.size)
    const y0 = Math.floor(Math.min(a.y, b.y) / this.size)
    const y1 = Math.floor(Math.max(a.y, b.y) / this.size)
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const key = `${x},${y}`
        let list = this.cells.get(key)
        if (!list) this.cells.set(key, (list = []))
        list.push({ a, b, item })
      }
  }
  near(p: Projected): { a: Projected; b: Projected; item: T }[] {
    const cx = Math.floor(p.x / this.size)
    const cy = Math.floor(p.y / this.size)
    const out: { a: Projected; b: Projected; item: T }[] = []
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) out.push(...(this.cells.get(`${x},${y}`) ?? []))
    return out
  }
}

/** Distance from p to segment ab and the fraction along it */
function toSegment(p: Projected, a: Projected, b: Projected): { d: number; t: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return { d: Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y), t }
}

/** Where a point sits on the line: distance along it and metres off it; null beyond maxOff */
function project(line: Line, grid: Grid<number>, lng: number, lat: number, maxOff: number): { m: number; off: number } | null {
  const p = line.xy(lng, lat)
  let best: { m: number; off: number } | null = null
  for (const c of grid.near(p)) {
    const { d, t } = toSegment(p, c.a, c.b)
    if (d > maxOff) continue
    const i = c.item
    const m = line.pts[i].distance + t * (line.pts[i + 1].distance - line.pts[i].distance)
    if (!best || d < best.off) best = { m, off: d }
  }
  return best
}

function lineGrid(line: Line): Grid<number> {
  const g = new Grid<number>(50)
  for (let i = 0; i + 1 < line.pts.length; i++) g.add(line.xy(line.pts[i].lng, line.pts[i].lat), line.xy(line.pts[i + 1].lng, line.pts[i + 1].lat), i)
  return g
}

// ── tags

const CLASS_OF: Record<string, RoadClass> = {
  trunk: 'trunk', trunk_link: 'trunk',
  primary: 'primary', primary_link: 'primary',
  secondary: 'secondary', secondary_link: 'secondary',
  tertiary: 'tertiary', tertiary_link: 'tertiary',
  unclassified: 'unclassified',
  residential: 'residential', living_street: 'residential',
  service: 'service',
  track: 'track',
  cycleway: 'cycleway',
}

/** Levels for the class-drop rule (residential = unclassified) */
export const CLASS_RANK: Record<RoadClass, number | null> = {
  trunk: 7, primary: 6, secondary: 5, tertiary: 4, unclassified: 3, residential: 3, service: 2, track: 1, cycleway: 1, unknown: null,
}

export const roadClassOf = (tags: Record<string, string> = {}): RoadClass => CLASS_OF[tags.highway ?? ''] ?? 'unknown'

const SURFACE_OF: Record<string, SurfaceKind> = {
  asphalt: 'asphalt', paved: 'asphalt', chipseal: 'asphalt',
  concrete: 'concrete', 'concrete:plates': 'concrete', 'concrete:lanes': 'concrete',
  sett: 'cobbles', cobblestone: 'cobbles', unhewn_cobblestone: 'cobbles', paving_stones: 'cobbles', 'cobblestone:flattened': 'cobbles',
  compacted: 'compacted', fine_gravel: 'compacted',
  gravel: 'gravel', pebblestone: 'gravel',
  unpaved: 'unpaved', dirt: 'unpaved', ground: 'unpaved', earth: 'unpaved', grass: 'unpaved', mud: 'unpaved', sand: 'unpaved',
}

export const surfaceOf = (tags: Record<string, string> = {}): SurfaceKind => SURFACE_OF[tags.surface ?? ''] ?? 'unknown'

/** "3.5", "3,5 m", "4 m" -> 3.5; anything else null */
export function parseWidth(v: string | undefined): number | null {
  if (!v) return null
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(m)?\s*$/.exec(v)
  if (!m) return null
  const n = Number(m[1].replace(',', '.'))
  return Number.isFinite(n) && n > 0 && n < 60 ? n : null
}

/** Lanes in our direction: a one-way's lanes, lanes:forward/backward, or half a two-way's even lanes */
export function lanesOurWay(tags: Record<string, string> = {}, forward: boolean): number | null {
  const n = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : null)
  const oneway = tags.oneway === 'yes' || tags.oneway === '1' || tags.oneway === '-1' || tags.junction === 'roundabout'
  if (oneway) return n(tags.lanes)
  const dir = n(forward ? tags['lanes:forward'] : tags['lanes:backward'])
  if (dir !== null) return dir
  const all = n(tags.lanes)
  return all !== null && all % 2 === 0 ? all / 2 : all === 1 ? 1 : null
}

const isRoundabout = (tags: Record<string, string> = {}) => tags.junction === 'roundabout' || tags.junction === 'circular'
const isTunnel = (tags: Record<string, string> = {}) => !!tags.tunnel && tags.tunnel !== 'no' && tags.tunnel !== 'culvert'
const isBridge = (tags: Record<string, string> = {}) => !!tags.bridge && tags.bridge !== 'no'
const litOf = (tags: Record<string, string> = {}): boolean | null => (tags.lit === 'yes' ? true : tags.lit === 'no' ? false : null)
const NOT_A_ROAD = /^(footway|path|cycleway|steps|pedestrian|bridleway|corridor|proposed|construction|platform|elevator)$/

const editedOf = (ts: string | undefined) => (ts && /^\d{4}-\d{2}/.test(ts) ? ts.slice(0, 7) : null)

// ── way matching

interface Sample {
  m: number
  lng: number
  lat: number
  heading: number
  /** Index into ways, -1 unmatched */
  way: number
  /** The way runs our direction (its node order) */
  forward: boolean
}

function sampleLine(line: Line, ways: OsmWay[]): Sample[] {
  const grid = new Grid<{ w: number; seg: number }>(40)
  ways.forEach((w, wi) => {
    const g = w.geometry ?? []
    for (let s = 0; s + 1 < g.length; s++) grid.add(line.xy(g[s].lon, g[s].lat), line.xy(g[s + 1].lon, g[s + 1].lat), { w: wi, seg: s })
  })
  const out: Sample[] = []
  for (let m = SAMPLE_M / 2; m < line.total; m += SAMPLE_M) {
    const p = line.at(m)
    const h = line.heading(m)
    const xy = line.xy(p.lng, p.lat)
    let best: { d: number; w: number; forward: boolean } | null = null
    for (const c of grid.near(xy)) {
      const { d } = toSegment(xy, c.a, c.b)
      if (d > WAY_MATCH_M) continue
      const g = ways[c.item.w].geometry!
      const wh = bearing([g[c.item.seg].lon, g[c.item.seg].lat], [g[c.item.seg + 1].lon, g[c.item.seg + 1].lat])
      const off = angleOff(h, wh)
      const forward = off <= WAY_MATCH_DEG
      if (!forward && off < 180 - WAY_MATCH_DEG) continue
      // A road over a footway; then the nearer
      const road = !NOT_A_ROAD.test(ways[c.item.w].tags?.highway ?? '')
      const score = d - (road ? 5 : 0)
      if (!best || score < best.d) best = { d: score, w: c.item.w, forward }
    }
    out.push({ m, lng: p.lng, lat: p.lat, heading: h, way: best ? best.w : -1, forward: best ? best.forward : true })
  }
  return out
}

/** Runs of consecutive samples with the same key (null keys break runs) */
function runs<K>(samples: Sample[], key: (s: Sample) => K | null): { key: K; from: number; to: number }[] {
  const out: { key: K; from: number; to: number }[] = []
  for (let i = 0; i < samples.length; i++) {
    const k = key(samples[i])
    if (k === null) continue
    const last = out[out.length - 1]
    if (last && last.to === i - 1 && last.key === k) last.to = i
    else out.push({ key: k, from: i, to: i })
  }
  return out
}

const runFromM = (samples: Sample[], i: number) => Math.max(0, samples[i].m - SAMPLE_M / 2)
const runToM = (samples: Sample[], i: number, total: number) => Math.min(total, samples[i].m + SAMPLE_M / 2)

/** Coverage gaps: unmatched stretches of at least GAP_MIN_M */
export function coverageGaps(samples: Sample[], total: number): RoadStretch[] {
  return runs(samples, (s) => (s.way < 0 ? 'gap' : null))
    .map((r) => ({ fromM: runFromM(samples, r.from), toM: runToM(samples, r.to, total) }))
    .filter((g) => g.toM - g.fromM >= GAP_MIN_M)
}

// ── features

interface Ctx {
  line: Line
  lgrid: Grid<number>
  samples: Sample[]
  ways: OsmWay[]
  wayById: Map<number, OsmWay>
  nodes: OsmNode[]
  stepM: number
  dem: string
  bendMinDeg: number
  bendWindowsM: readonly number[]
  /** The line with its DEM heights before tunnel/bridge flattening: the descent test reads these */
  rawLine: Line
}

function feature(ctx: Ctx, atM: number, facts: RoadFeatureFacts, source: RoadFeatureSource, why: string): RoadFeature {
  const { line } = ctx
  const m = Math.round(atM)
  const { i, t } = line.locate(m)
  const p = line.at(m)
  const viewM = Math.max(0, m - STREET_VIEW_BEFORE_M)
  const v = line.at(viewM)
  return {
    type: facts.type,
    atM: m,
    i,
    t: Number(t.toFixed(6)),
    lat: Number(p.lat.toFixed(6)),
    lng: Number(p.lng.toFixed(6)),
    heading: Math.round(line.heading(m)),
    facts,
    source,
    why,
    view: { lat: Number(v.lat.toFixed(4)), lng: Number(v.lng.toFixed(4)), heading: Math.round(line.heading(viewM, 20)) },
  }
}

const osmSource = (el: OsmElement, tag: string): RoadFeatureSource => ({ kind: 'osm', osm: `${el.type}/${el.id}`, tag, edited: editedOf(el.timestamp) })

/** Islands, refuges, bumps, chicanes, mini roundabouts, level crossings: OSM nodes on our road */
function nodeFeatures(ctx: Ctx): RoadFeature[] {
  const out: RoadFeature[] = []
  const bumps: { m: number; node: OsmNode; tag: string }[] = []
  const seen = new Set<number>()
  for (const n of ctx.nodes) {
    if (seen.has(n.id)) continue
    seen.add(n.id)
    const tags = n.tags ?? {}
    const on = project(ctx.line, ctx.lgrid, n.lon, n.lat, NODE_MAX_M)
    if (!on) continue
    const off = `${Math.round(on.off)} m off our line`
    const tc = tags.traffic_calming
    if (tc === 'island') out.push(feature(ctx, on.m, { type: 'island' }, osmSource(n, 'traffic_calming=island'), `node tagged traffic_calming=island, ${off}`))
    else if (tags['crossing:island'] === 'yes') out.push(feature(ctx, on.m, { type: 'refuge' }, osmSource(n, 'crossing:island=yes'), `crossing node with crossing:island=yes, ${off}`))
    else if (tc === 'chicane') out.push(feature(ctx, on.m, { type: 'chicane' }, osmSource(n, 'traffic_calming=chicane'), `node tagged traffic_calming=chicane, ${off}`))
    else if (tc && /^(bump|hump|table|cushion|mini_bumps)$/.test(tc)) bumps.push({ m: on.m, node: n, tag: `traffic_calming=${tc}` })
    if (tags.highway === 'mini_roundabout') out.push(feature(ctx, on.m, { type: 'miniRoundabout' }, osmSource(n, 'highway=mini_roundabout'), `node tagged highway=mini_roundabout, ${off}`))
    if (tags.railway === 'level_crossing') {
      const b = tags['crossing:barrier']
      const barrier = b ? b !== 'no' : null
      const rails = ctx.ways.filter((w) => w.tags?.railway && w.nodes?.includes(n.id))
      const tagged = rails.map((w) => Number(w.tags?.tracks)).find((v) => Number.isInteger(v) && v > 0)
      const tracks = tagged ?? (rails.length > 0 ? rails.length : null)
      const tram = rails.some((w) => /^(tram|light_rail)$/.test(w.tags?.railway ?? ''))
      out.push(feature(ctx, on.m, { type: 'levelCrossing', barrier, tracks, ...(tram ? { tram } : {}) }, osmSource(n, 'railway=level_crossing'), `node tagged railway=level_crossing, ${off}; crossing:barrier=${b ?? '(none)'}; ${rails.length} railway way(s) through it (${rails.map((w) => `railway=${w.tags?.railway}`).join(', ') || 'none in the data'})${tagged ? `, tracks=${tagged}` : ''}`))
    }
  }
  bumps.sort((a, b) => a.m - b.m)
  for (let i = 0; i < bumps.length; ) {
    let j = i
    while (j + 1 < bumps.length && bumps[j + 1].m - bumps[j].m <= BUMP_GROUP_M) j++
    const group = bumps.slice(i, j + 1)
    const overM = Math.round(group[group.length - 1].m - group[0].m)
    out.push(feature(ctx, group[0].m, { type: 'bump', n: group.length, overM }, osmSource(group[0].node, group[0].tag), `${group.length} traffic_calming node(s) within ${BUMP_GROUP_M} m of each other: ${group.map((g) => `node/${g.node.id} ${g.tag}`).join(', ')}`))
    i = j + 1
  }
  return out
}

/** The ring of roundabout ways sharing nodes with `start`, its nodes in driving order */
function roundaboutRing(ctx: Ctx, start: OsmWay): { order: number[]; coords: Map<number, [number, number]>; ids: Set<number> } {
  const ringWays = ctx.ways.filter((w) => isRoundabout(w.tags))
  const ids = new Set<number>([start.id])
  let grew = true
  while (grew) {
    grew = false
    for (const w of ringWays) {
      if (ids.has(w.id)) continue
      const nodes = new Set(w.nodes ?? [])
      if ([...ids].some((id) => (ctx.wayById.get(id)?.nodes ?? []).some((n) => nodes.has(n)))) {
        ids.add(w.id)
        grew = true
      }
    }
  }
  const next = new Map<number, number>()
  const coords = new Map<number, [number, number]>()
  for (const id of ids) {
    const w = ctx.wayById.get(id)!
    const nodes = w.nodes ?? []
    const g = w.geometry ?? []
    nodes.forEach((n, k) => {
      if (g[k]) coords.set(n, [g[k].lon, g[k].lat])
      if (k + 1 < nodes.length) next.set(n, nodes[k + 1])
    })
  }
  const first = start.nodes?.[0]
  const order: number[] = []
  if (first !== undefined) {
    let n: number | undefined = first
    while (n !== undefined && !order.includes(n) && order.length < 500) {
      order.push(n)
      n = next.get(n)
    }
  }
  return { order, coords, ids }
}

/** Roundabouts (entry, exit number, diameter), tunnels, bridges, surface and road changes */
function wayFeatures(ctx: Ctx): RoadFeature[] {
  const { samples, ways, line } = ctx
  const total = line.total
  const out: RoadFeature[] = []
  const byNode = new Map<number, OsmWay[]>()
  for (const w of ways) for (const n of w.nodes ?? []) {
    const list = byNode.get(n)
    if (list) list.push(w)
    else byNode.set(n, [w])
  }

  // Roundabouts: one row at the entry. Runs on the same ring a few samples apart (a sample that
  // matched an arm) are one passage
  const ringRuns: { from: number; to: number; ring: ReturnType<typeof roundaboutRing>; w: OsmWay }[] = []
  for (const r of runs(samples, (s) => (s.way >= 0 && isRoundabout(ways[s.way].tags) ? 'r' : null))) {
    const w = ways[samples[r.from].way]
    const last = ringRuns[ringRuns.length - 1]
    if (last && r.from - last.to <= 5 && last.ring.ids.has(w.id)) {
      last.to = r.to
      continue
    }
    ringRuns.push({ from: r.from, to: r.to, ring: roundaboutRing(ctx, w), w })
  }
  for (const r of ringRuns) {
    const w = r.w
    const { order, coords, ids } = r.ring
    const pts = [...coords.values()]
    let diameter = 0
    for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) diameter = Math.max(diameter, metres(pts[a], pts[b]))
    // Junction nodes: ring nodes with a road arm. We join the ring at the junction nearest the
    // line just before it (an arm we can come in by) and leave it at the one nearest just after
    const armsAt = new Map<number, OsmWay[]>()
    for (const n of coords.keys()) {
      const arms = (byNode.get(n) ?? []).filter((a) => !ids.has(a.id) && a.tags?.highway && !NOT_A_ROAD.test(a.tags.highway))
      if (arms.length) armsAt.set(n, arms)
    }
    const oneway = (a: OsmWay, node: number, out: boolean) => {
      const ow = a.tags?.oneway
      const ns = a.nodes ?? []
      if (ow === 'yes' || ow === '1') return out ? ns[0] === node : ns[ns.length - 1] === node
      if (ow === '-1') return out ? ns[ns.length - 1] === node : ns[0] === node
      return true
    }
    const canLeave = (node: number) => (armsAt.get(node) ?? []).some((a) => oneway(a, node, true))
    const canEnter = (node: number) => (armsAt.get(node) ?? []).some((a) => oneway(a, node, false))
    const nearestJunction = (s: Sample, ok: (n: number) => boolean) => {
      let best: { n: number; d: number } | null = null
      for (const n of armsAt.keys()) {
        if (!ok(n)) continue
        const d = metres(coords.get(n)!, [s.lng, s.lat])
        if (!best || d < best.d) best = { n, d }
      }
      return best && best.d <= 60 ? best.n : null
    }
    const entry = nearestJunction(samples[Math.max(0, r.from - 1)], canEnter)
    const exitNode = nearestJunction(samples[Math.min(samples.length - 1, r.to + 1)], canLeave)
    let exit: number | null = null
    if (order.length > 2 && entry !== null && exitNode !== null && entry !== exitNode && order.includes(entry) && order.includes(exitNode)) {
      const from = order.indexOf(entry)
      let n = 0
      for (let k = 1; k <= order.length; k++) {
        const node = order[(from + k) % order.length]
        if (canLeave(node)) n++
        if (node === exitNode) {
          exit = n
          break
        }
      }
    }
    const atM = runFromM(samples, r.from)
    out.push(feature(ctx, atM, { type: 'roundabout', exit, diameterM: diameter > 0 ? Math.round(diameter / 5) * 5 : null }, osmSource(w, `junction=${w.tags?.junction}`), `our line runs on a junction=${w.tags?.junction} way (${ids.size} ring way(s), ${coords.size} nodes) for ${Math.round(runToM(samples, r.to, total) - atM)} m; exit ${exit ?? `not counted (entry junction ${entry ?? 'not found'}, exit junction ${exitNode ?? 'not found'} within 60 m of our line, ring of ${order.length} nodes)`}; widest node pair ${Math.round(diameter)} m`))
  }

  // Tunnels and bridges: the length we ride (Léa: a 610 m bridge way we are on for 20 m is a
  // 20 m bridge for us)
  for (const sp of structureRuns(line, ctx.lgrid, samples, ways)) {
    const { kind, w } = sp
    const lengthM = Math.round(sp.toM - sp.fromM)
    if (kind === 'bridge' && lengthM < BRIDGE_MIN_M) continue
    if (kind === 'tunnel' && lengthM < TUNNEL_UNLIT_MIN_M && litOf(w.tags) === null) continue
    out.push(feature(ctx, sp.fromM, { type: kind, lengthM: Math.max(10, Math.round(lengthM / 10) * 10), lit: litOf(w.tags) }, osmSource(w, `${kind}=${w.tags?.[kind]}`), `our line rides ${lengthM} m on way/${w.id} tagged ${kind}=${w.tags?.[kind]} (the way is ${Math.round(sp.wayM)} m long as mapped; lit=${w.tags?.lit ?? 'not tagged'})`))
  }

  // Stable runs of a key: runs shorter than STABLE_RUN_M are junction blips and are skipped
  const stable = <K>(key: (s: Sample) => K | null) => runs(samples, key).filter((r) => runToM(samples, r.to, total) - runFromM(samples, r.from) >= STABLE_RUN_M)

  // Surface change: between two stable known surfaces
  const surf = stable((s) => {
    if (s.way < 0) return null
    const k = surfaceOf(ways[s.way].tags)
    return k === 'unknown' ? null : k
  })
  for (let k = 1; k < surf.length; k++) {
    if (surf[k].key === surf[k - 1].key) continue
    const w = ways[samples[surf[k].from].way]
    out.push(feature(ctx, runFromM(samples, surf[k].from), { type: 'surfaceChange', from: surf[k - 1].key, to: surf[k].key }, osmSource(w, `surface=${w.tags?.surface}`), `surface ${surf[k - 1].key} for ${Math.round(runToM(samples, surf[k - 1].to, total) - runFromM(samples, surf[k - 1].from))} m, then ${surf[k].key} (way/${w.id} surface=${w.tags?.surface}) for ${Math.round(runToM(samples, surf[k].to, total) - runFromM(samples, surf[k].from))} m`))
  }

  // Road change: a class drop of CLASS_DROP_MIN levels or more, or one lane fewer, between stable runs
  const side = (s: Sample): RoadSide => {
    const tags = ways[s.way].tags ?? {}
    return { cls: roadClassOf(tags), lanes: lanesOurWay(tags, s.forward), width: parseWidth(tags.width ?? tags['width:carriageway']) }
  }
  const roads = stable((s) => {
    if (s.way < 0) return null
    const tags = ways[s.way].tags ?? {}
    if (isRoundabout(tags) || (NOT_A_ROAD.test(tags.highway ?? '') && tags.highway !== 'cycleway')) return null
    const sd = side(s)
    return `${sd.cls}|${sd.lanes ?? '?'}`
  })
  for (let k = 1; k < roads.length; k++) {
    const a = samples[roads[k - 1].to]
    const b = samples[roads[k].from]
    const from = side(a)
    const to = side(b)
    const ra = CLASS_RANK[from.cls]
    const rb = CLASS_RANK[to.cls]
    const drop = ra !== null && rb !== null ? ra - rb : null
    const laneDrop = from.lanes !== null && to.lanes !== null && to.lanes < from.lanes && (drop === null || drop >= 0)
    if (!(drop !== null && drop >= CLASS_DROP_MIN) && !laneDrop) continue
    const wb = ways[b.way]
    const why = drop !== null && drop >= CLASS_DROP_MIN
      ? `highway=${ways[a.way].tags?.highway} (level ${ra}) for ${Math.round(runToM(samples, roads[k - 1].to, total) - runFromM(samples, roads[k - 1].from))} m, then highway=${wb.tags?.highway} (level ${rb}) on way/${wb.id}: a drop of ${drop} levels`
      : `lanes our way ${from.lanes} -> ${to.lanes} (way/${ways[a.way].id} lanes=${ways[a.way].tags?.lanes ?? '-'} -> way/${wb.id} lanes=${wb.tags?.lanes ?? '-'})`
    out.push(feature(ctx, runFromM(samples, roads[k].from), { type: 'roadChange', from, to }, osmSource(wb, `highway=${wb.tags?.highway}`), why))
  }
  return out
}

/** Straight segments longer than SPARSE_M that sit off the OSM roads: bends can't be measured there */
export function sparseStretches(line: Line, samples: Sample[]): RoadStretch[] {
  const out: RoadStretch[] = []
  const pts = line.pts
  // Straight runs: consecutive segments with (almost) the same bearing (the builder's densified chords)
  let start = 0
  const flush = (end: number) => {
    const fromM = pts[start].distance
    const toM = pts[end].distance
    if (toM - fromM <= SPARSE_M) return
    const inside = samples.filter((s) => s.m >= fromM && s.m <= toM)
    const unmatched = inside.filter((s) => s.way < 0).length
    if (inside.length > 0 && unmatched / inside.length >= 0.5) {
      const last = out[out.length - 1]
      if (last && fromM - last.toM < 500) last.toM = toM
      else out.push({ fromM, toM })
    }
  }
  for (let i = 1; i + 1 < pts.length; i++) {
    const h1 = bearing([pts[i - 1].lng, pts[i - 1].lat], [pts[i].lng, pts[i].lat])
    const h2 = bearing([pts[i].lng, pts[i].lat], [pts[i + 1].lng, pts[i + 1].lat])
    if (angleOff(h1, h2) > 1) {
      flush(i)
      start = i
    }
  }
  if (pts.length > 1) flush(pts.length - 1)
  return out.map((s) => ({ fromM: Math.round(s.fromM), toM: Math.round(s.toM) }))
}

/** The longest stretch ending at `m` that averages DESCENT_MAX_PCT or steeper (null under DESCENT_MIN_M) */
export function descentBefore(line: Line, m: number): { lengthM: number; gradePct: number } | null {
  const ele = (x: number) => line.at(x).ele
  const window = (end: number) => ((ele(end) - ele(end - DESCENT_MIN_M)) / DESCENT_MIN_M) * 100
  if (m < DESCENT_MIN_M || window(m) > DESCENT_MAX_PCT) return null
  // The descent goes back as long as every 500 m of it averages DESCENT_MAX_PCT or steeper: its
  // real length and grade, not a stretch stretched until it averages exactly the threshold
  let start = m - DESCENT_MIN_M
  while (start - 100 >= 0 && m - start < 30000 && window(start - 100 + DESCENT_MIN_M) <= DESCENT_MAX_PCT) start -= 100
  const len = m - start
  return { lengthM: len, gradePct: Number((((ele(m) - ele(start)) / len) * 100).toFixed(1)) }
}

/** Bends: a heading change of BEND_MIN_DEG or more over a 60-100 m window of our line */
function bendFeatures(ctx: Ctx, skip: RoadStretch[]): RoadFeature[] {
  const { line } = ctx
  const total = line.total
  const STEP = 10
  const inSkip = (m: number) => skip.some((s) => m >= s.fromM && m <= s.toM)
  // Heading every STEP metres, and the turn integrated along the line (a hairpin is 180°, never
  // a sign flip between +180 and -180)
  const n = Math.floor(total / STEP)
  const turned = [0]
  let prev = line.heading(0)
  for (let k = 1; k <= n; k++) {
    const h = line.heading(k * STEP)
    turned.push(turned[k - 1] + turnDeg(prev, h))
    prev = h
  }
  const cand: { m: number; turn: number; w: number }[] = []
  for (let m = 60; m <= total - 60; m += STEP) {
    if (inSkip(m)) continue
    let best: { turn: number; w: number } | null = null
    for (const w of ctx.bendWindowsM) {
      if (m - w / 2 < 10 || m + w / 2 > total - 10) continue
      const a = Math.round((m - w / 2) / STEP)
      const b = Math.round((m + w / 2) / STEP)
      if (b > n) continue
      const turn = turned[b] - turned[a]
      if (Math.abs(turn) >= ctx.bendMinDeg && (!best || Math.abs(turn) > Math.abs(best.turn) + 0.5)) best = { turn, w }
    }
    if (best) cand.push({ m, ...best })
  }
  const out: RoadFeature[] = []
  for (let i = 0; i < cand.length; ) {
    let j = i
    // One bend: consecutive positions turning the same way
    while (j + 1 < cand.length && cand[j + 1].m - cand[j].m <= 2 * STEP && Math.sign(cand[j + 1].turn) === Math.sign(cand[i].turn)) j++
    const group = cand.slice(i, j + 1)
    const apex = group.reduce((a, b) => (Math.abs(b.turn) > Math.abs(a.turn) ? b : a))
    // The whole bend: the turn from half a window before its first position to half a window
    // after its last (a long curve is one bend of its full angle, not its steepest 60 m)
    const w0 = Math.min(...ctx.bendWindowsM)
    const a = Math.max(0, Math.round((group[0].m - w0 / 2) / STEP))
    const b = Math.min(n, Math.round((group[group.length - 1].m + w0 / 2) / STEP))
    const whole = Math.abs(turned[b] - turned[a]) >= Math.abs(apex.turn) ? turned[b] - turned[a] : apex.turn
    const spanM = Math.abs(whole) === Math.abs(apex.turn) && whole === apex.turn ? apex.w : (b - a) * STEP
    const angle = Math.round(Math.abs(whole) / 5) * 5
    const radiusM = Math.max(5, Math.round(spanM / (Math.abs(whole) * RAD) / 5) * 5)
    const dir = whole > 0 ? 'right' : 'left'
    const descent = descentBefore(ctx.rawLine, apex.m)
    const base = `heading change ${Math.round(Math.abs(whole))}° ${dir} over ${spanM} m of line (steepest ${apex.w} m window: ${Math.round(Math.abs(apex.turn))}°; radius ≈ length / angle = ${radiusM} m)`
    if (descent) {
      out.push(feature(ctx, apex.m, { type: 'bendAfterDescent', angle, dir, radiusM, descentKm: Number((descent.lengthM / 1000).toFixed(1)), gradePct: descent.gradePct }, { kind: 'lineDem', dem: ctx.dem }, `${base}; the ${descent.lengthM} m before it average ${descent.gradePct}% on our DEM heights (≤ ${DESCENT_MAX_PCT}% over ≥ ${DESCENT_MIN_M} m)`))
    } else {
      out.push(feature(ctx, apex.m, { type: 'bend', angle, dir, radiusM }, { kind: 'line', stepM: ctx.stepM }, base))
    }
    i = j + 1
  }
  return out
}

/** A tunnel or bridge stretch of our line: the part of the OSM way we ride */
interface StructureRun {
  kind: 'tunnel' | 'bridge'
  w: OsmWay
  fromM: number
  toM: number
  wayM: number
}

/**
 * Where our line rides tunnel and bridge ways: from the 20 m samples, refined by the way's own
 * vertices projected onto the line (portal to portal for a way we ride end to end), never longer
 * than the way
 */
function structureRuns(line: Line, lgrid: Grid<number>, samples: Sample[], ways: OsmWay[]): StructureRun[] {
  const out: StructureRun[] = []
  const total = line.total
  for (const kind of ['tunnel', 'bridge'] as const) {
    const test = kind === 'tunnel' ? isTunnel : isBridge
    for (const r of runs(samples, (s) => (s.way >= 0 && test(ways[s.way].tags) ? s.way : null))) {
      const w = ways[r.key]
      const g = w.geometry ?? []
      let wayM = 0
      for (let k = 1; k < g.length; k++) wayM += metres([g[k - 1].lon, g[k - 1].lat], [g[k].lon, g[k].lat])
      const runFrom = runFromM(samples, r.from)
      const runTo = runToM(samples, r.to, total)
      // The way's vertices on our line, inside the run (a sample either side)
      const on = g
        .map((c) => project(line, lgrid, c.lon, c.lat, WAY_MATCH_M))
        .filter((x): x is { m: number; off: number } => !!x && x.m >= runFrom - SAMPLE_M && x.m <= runTo + SAMPLE_M)
        .map((x) => x.m)
      let fromM = runFrom + SAMPLE_M / 2
      let toM = runTo - SAMPLE_M / 2
      if (on.length >= 2 && Math.max(...on) - Math.min(...on) > toM - fromM) {
        fromM = Math.min(...on)
        toM = Math.max(...on)
      }
      if (toM - fromM < SAMPLE_M) {
        const mid = (runFrom + runTo) / 2
        fromM = mid - SAMPLE_M / 2
        toM = mid + SAMPLE_M / 2
      }
      if (wayM > 0 && toM - fromM > wayM) {
        const mid = (fromM + toM) / 2
        fromM = mid - wayM / 2
        toM = mid + wayM / 2
      }
      out.push({ kind, w, fromM: Math.max(0, fromM), toM: Math.min(total, toM), wayM })
    }
  }
  return out.sort((a, b) => a.fromM - b.fromM)
}

/** Tunnel and bridge stretches of a line (for flattening the DEM over them): one rule with the rows */
export function structureSpans(points: LinePoint[], elements: OsmElement[]): { kind: 'tunnel' | 'bridge'; fromM: number; toM: number; osm: string }[] {
  const line = new Line(points)
  const roadWays = elements.filter((e): e is OsmWay => e.type === 'way' && (e.geometry?.length ?? 0) > 1 && !!e.tags?.highway)
  const samples = sampleLine(line, roadWays)
  return structureRuns(line, lineGrid(line), samples, roadWays).map((r) => ({ kind: r.kind, fromM: Math.round(r.fromM), toM: Math.round(r.toM), osm: `way/${r.w.id}` }))
}

/**
 * The DEM reads the mountain over a tunnel and the valley under a bridge. Léa, 2026-10-03:
 * interpolate the heights linearly across each stretch, this far beyond each end (m). Tunnels:
 * 150 m, the DEM's along-road average, so the portals themselves carry the mountain. Bridges:
 * 30 m only, because the road really comes down to a bridge and climbs out of the valley: a wide
 * pad cuts real climbing (150 m on the 71 Lombardia bridges took 438 m off the D+)
 */
export const FLATTEN_PAD_M: Record<'tunnel' | 'bridge', number> = { tunnel: 150, bridge: 30 }

export function flattenElevations(points: readonly { distance: number; elevation: number }[], spans: readonly { fromM: number; toM: number; kind?: 'tunnel' | 'bridge' }[], pads: Record<'tunnel' | 'bridge', number> = FLATTEN_PAD_M): number[] {
  const ele = points.map((p) => p.elevation)
  const total = points.length ? points[points.length - 1].distance : 0
  const at = (m: number) => {
    const i = points.findIndex((p) => p.distance >= m)
    if (i <= 0) return ele[Math.max(0, i)]
    const a = points[i - 1]
    const b = points[i]
    const t = (m - a.distance) / Math.max(1e-9, b.distance - a.distance)
    return ele[i - 1] + (ele[i] - ele[i - 1]) * t
  }
  for (const s of spans) {
    const padM = pads[s.kind ?? 'tunnel']
    const a = Math.max(0, s.fromM - padM)
    const b = Math.min(total, s.toM + padM)
    if (b <= a) continue
    const ea = at(a)
    const eb = at(b)
    points.forEach((p, i) => {
      if (p.distance > a && p.distance < b) ele[i] = ea + ((eb - ea) * (p.distance - a)) / (b - a)
    })
  }
  return ele
}

// ── photos

/**
 * The approach photo for a feature: Mapillary images within PHOTO_LINE_M of our line, 80-200 m
 * before the feature, camera within 30° of our travel heading. The newest in 100-150 m, else the
 * one nearest 120 m. Null when none: never a wrong-direction photo
 */
export function selectApproachPhoto(points: LinePoint[], atM: number, images: MapillaryImage[]): RoadPhoto | null {
  const line = new Line(points)
  const grid = lineGrid(line)
  const ok: { img: MapillaryImage; beforeM: number }[] = []
  for (const img of images) {
    const on = project(line, grid, img.lng, img.lat, PHOTO_LINE_M)
    if (!on) continue
    const beforeM = atM - on.m
    if (beforeM < PHOTO_MIN_M || beforeM > PHOTO_MAX_M) continue
    if (angleOff(img.compass, line.heading(on.m, 20)) > PHOTO_HEADING_DEG) continue
    ok.push({ img, beforeM })
  }
  const preferred = ok.filter((c) => c.beforeM >= PHOTO_PREFER_MIN_M && c.beforeM <= PHOTO_PREFER_MAX_M).sort((a, b) => b.img.capturedAt - a.img.capturedAt)
  const pick = preferred[0] ?? ok.sort((a, b) => Math.abs(a.beforeM - PHOTO_TARGET_M) - Math.abs(b.beforeM - PHOTO_TARGET_M) || b.img.capturedAt - a.img.capturedAt)[0]
  if (!pick) return null
  return {
    provider: 'mapillary',
    id: pick.img.id,
    taken: new Date(pick.img.capturedAt).toISOString().slice(0, 7),
    author: pick.img.creator,
    compass: Math.round(pick.img.compass),
    beforeM: Math.round(pick.beforeM / 10) * 10,
  }
}

/** The bbox ([w, s, e, n]) a feature's approach photos are searched in */
export function approachBbox(points: LinePoint[], atM: number): [number, number, number, number] {
  const line = new Line(points)
  let w = Infinity
  let s = Infinity
  let e = -Infinity
  let n = -Infinity
  for (let m = Math.max(0, atM - PHOTO_MAX_M - 10); m <= Math.max(0, atM - PHOTO_MIN_M + 10); m += 10) {
    const p = line.at(m)
    w = Math.min(w, p.lng)
    e = Math.max(e, p.lng)
    s = Math.min(s, p.lat)
    n = Math.max(n, p.lat)
  }
  const pad = 0.0003
  return [w - pad, s - pad, e + pad, n + pad]
}

// ── the set

export interface BuildInput {
  key: string
  points: LinePoint[]
  elements: OsmElement[]
  /** Summits on the page (name + km), for the last-km blocks */
  climbs: { name: string; km: number }[]
  /** Our line's point spacing (srcLine) */
  stepM: number
  dem: string
  osmBase?: string | null
  /** Léa's tuning runs (scripts): override the bend constants without editing them */
  tuning?: { bendMinDeg?: number; bendWindowsM?: readonly number[] }
  /**
   * The DEM heights before the builder flattened tunnels and bridges, one per point (Léa review 3:
   * the 150 m tunnel pad flattens the road just after the San Fermo summits, so the descent test
   * must read the heights as measured). Absent: the points' own heights
   */
  rawElevations?: readonly number[]
}

/** Every road feature of a line, in km order, with the honest states */
export function buildRoadFeatures(input: BuildInput): RoadFeatureSet {
  const line = new Line(input.points)
  const ways = input.elements.filter((e): e is OsmWay => e.type === 'way' && (e.geometry?.length ?? 0) > 1)
  const nodes = input.elements.filter((e): e is OsmNode => e.type === 'node')
  const roadWays = ways.filter((w) => w.tags?.highway)
  const samples = sampleLine(line, roadWays)
  const ctx: Ctx = { line, lgrid: lineGrid(line), samples, ways: [...roadWays, ...ways.filter((w) => !w.tags?.highway)], wayById: new Map(ways.map((w) => [w.id, w])), nodes, stepM: input.stepM, dem: input.dem, bendMinDeg: input.tuning?.bendMinDeg ?? BEND_MIN_DEG, bendWindowsM: input.tuning?.bendWindowsM ?? BEND_WINDOWS_M, rawLine: input.rawElevations && input.rawElevations.length === input.points.length ? new Line(input.points.map((p, i) => ({ ...p, elevation: input.rawElevations![i] }))) : line }
  // samples index roadWays; ctx.ways starts with them in the same order
  const total = line.total
  const gaps = coverageGaps(samples, total).map((g) => ({ fromM: Math.round(g.fromM), toM: Math.round(g.toM) }))
  const sparse = sparseStretches(line, samples)
  const way = wayFeatures(ctx)
  const roundabouts = way.filter((f) => f.type === 'roundabout').map((f) => {
    const run = samples.filter((s) => s.way >= 0 && isRoundabout(roadWays[s.way].tags) && Math.abs(s.m - f.atM) < 400)
    const to = run.length ? run[run.length - 1].m : f.atM
    return { fromM: f.atM - ROUNDABOUT_BEND_SKIP_M, toM: to + ROUNDABOUT_BEND_SKIP_M }
  })
  const bends = bendFeatures(ctx, [...sparse, ...roundabouts])
  const sorted = [...nodeFeatures(ctx), ...way, ...bends].sort((a, b) => a.atM - b.atM || ROAD_FEATURE_TYPES.indexOf(a.type) - ROAD_FEATURE_TYPES.indexOf(b.type))
  // One spot, one row: OSM often maps a level crossing or an island once per track or carriageway
  const features = sorted.filter((f, k) => !(NODE_TYPES.has(f.type) && sorted.slice(Math.max(0, k - 6), k).some((g) => g.type === f.type && f.atM - g.atM <= NODE_DEDUPE_M)))

  // Mapped but empty: known stretches with no feature for EMPTY_MIN_M or more
  const empty: RoadStretch[] = []
  const edges = [0, ...features.map((f) => f.atM), total]
  for (let k = 0; k + 1 < edges.length; k++) {
    let from = edges[k]
    const to = edges[k + 1]
    // Cut out the gaps (those read "Not mapped here")
    for (const g of [...gaps.filter((g) => g.toM > from && g.fromM < to), { fromM: to, toM: to }]) {
      if (g.fromM - from >= EMPTY_MIN_M) empty.push({ fromM: Math.round(from), toM: Math.round(g.fromM) })
      from = Math.max(from, g.toM)
    }
  }

  const ele = (m: number) => line.at(m).ele
  const fin = Math.max(0, total - FINISH_BLOCK_M)
  const lastSample = [...samples].reverse().find((s) => s.way >= 0 && s.m > total - 100)
  const finishWidth = lastSample ? parseWidth(roadWays[lastSample.way].tags?.width) : null
  const turns = features.filter((f) => (f.type === 'bend' || f.type === 'bendAfterDescent') && f.atM >= fin).length

  return {
    key: input.key,
    totalM: Math.round(total),
    knownM: Math.round(total - gaps.reduce((s, g) => s + (g.toM - g.fromM), 0)),
    gaps,
    empty,
    sparse,
    stepM: input.stepM,
    dem: input.dem,
    features,
    finish: {
      avgPct: Number((((ele(total) - ele(fin)) / Math.max(1, total - fin)) * 100).toFixed(1)),
      lastKmPct: Number((((ele(total) - ele(Math.max(0, total - 1000))) / Math.min(1000, Math.max(1, total))) * 100).toFixed(1)),
      turns,
      widthM: finishWidth,
    },
    summits: input.climbs.map((c) => {
      const top = Math.min(total, c.km * 1000)
      const foot = Math.max(0, top - SUMMIT_BLOCK_M)
      let max500 = -Infinity
      for (let m = foot; m + 500 <= top + 0.01; m += 10) max500 = Math.max(max500, ((ele(m + 500) - ele(m)) / 500) * 100)
      return {
        name: c.name,
        atM: Math.round(top),
        eleM: Math.round(ele(top)),
        avgPct: Number((((ele(top) - ele(foot)) / Math.max(1, top - foot)) * 100).toFixed(1)),
        ...(Number.isFinite(max500) ? { max500Pct: Number(max500.toFixed(1)) } : {}),
      }
    }),
    photos: { looked: false },
    osmBase: input.osmBase ?? null,
  }
}

/**
 * Plain bends listed outside the summit last-km and finish blocks start at this angle (degrees).
 * Inside the blocks every bend from BEND_MIN_DEG is listed.
 * Why: Il Lombardia has 467 bends of 45° or more (plus 118 after a descent), a list no one briefs
 * from and far over the 25 KB page budget. Léa set 150° (2026-10-03: a 20 m radius at 155-175° is a hairpin) and pays for it with
 * bridges under 100 m and unlit-unknown tunnels under 50 m. The features file and her sheet keep them all
 */
export const BEND_LIST_MIN_DEG = 150

/** Bends this sharp in the first km after a summit are listed (Léa review 3: the San Fermo descents) */
export const SUMMIT_DESCENT_LIST_M = 1000

/** In the first SUMMIT_DESCENT_LIST_M after a summit */
export function afterSummit(set: Pick<RoadFeatureSet, 'summits'>, atM: number): boolean {
  return set.summits.some((s) => atM > s.atM && atM <= s.atM + SUMMIT_DESCENT_LIST_M)
}

/** Inside a summit's last km or the finish run-in */
export function inBlock(set: Pick<RoadFeatureSet, 'summits' | 'totalM'>, atM: number): boolean {
  return atM >= set.totalM - FINISH_BLOCK_M || set.summits.some((s) => atM >= s.atM - SUMMIT_BLOCK_M && atM <= s.atM)
}

/** Bends after a descent listed outside the blocks start at this angle (degrees): a right angle or sharper */
export const DESCENT_BEND_LIST_MIN_DEG = 90

/** The list a page, card, roadbook or FIT shows: one rule for all of them (RF2 reads this too) */
export function listedFeatures(
  set: Pick<RoadFeatureSet, 'features' | 'summits' | 'totalM'>,
  { bend = BEND_LIST_MIN_DEG, descentBend = DESCENT_BEND_LIST_MIN_DEG }: { bend?: number; descentBend?: number } = {},
): RoadFeature[] {
  return set.features.filter((f) => {
    if (f.facts.type !== 'bend' && f.facts.type !== 'bendAfterDescent') return true
    if (inBlock(set, f.atM)) return true
    if (afterSummit(set, f.atM) && f.facts.angle >= descentBend) return true
    return f.facts.angle >= (f.facts.type === 'bend' ? bend : descentBend)
  })
}

/** Counts by type (review sheet, report) */
export function countByType(set: Pick<RoadFeatureSet, 'features'>): Record<RoadFeatureType, number> {
  const out = Object.fromEntries(ROAD_FEATURE_TYPES.map((t) => [t, 0])) as Record<RoadFeatureType, number>
  for (const f of set.features) out[f.type]++
  return out
}

/** Bbox chunks of the line for the Overpass query: about this much line each (m) */
export const QUERY_CHUNK_M = 1500
/** ... padded by (m): wider than WAY_MATCH_M and NODE_MAX_M */
export const QUERY_PAD_M = 30

/** Small boxes along the line (s,w,n,e strings): a bbox lookup is fast where `around` a long line is not */
export function lineBoxes(points: readonly [number, number][]): string[] {
  const out: string[] = []
  let box: [number, number, number, number] | null = null
  let len = 0
  const flush = () => {
    if (!box) return
    const lat = (box[1] + box[3]) / 2
    const dLat = QUERY_PAD_M / KY
    const dLng = QUERY_PAD_M / (KX * Math.cos(lat * RAD))
    out.push(`${(box[1] - dLat).toFixed(5)},${(box[0] - dLng).toFixed(5)},${(box[3] + dLat).toFixed(5)},${(box[2] + dLng).toFixed(5)}`)
  }
  for (let i = 0; i < points.length; i++) {
    const [lng, lat] = points[i]
    if (i > 0) len += metres(points[i - 1], points[i])
    if (!box) box = [lng, lat, lng, lat]
    else box = [Math.min(box[0], lng), Math.min(box[1], lat), Math.max(box[2], lng), Math.max(box[3], lat)]
    if (len >= QUERY_CHUNK_M && i + 1 < points.length) {
      flush()
      box = [lng, lat, lng, lat]
      len = 0
    }
  }
  flush()
  return out
}

/** The Overpass query for a line: ways and the feature nodes along it, in ONE request */
export function overpassQuery(points: readonly [number, number][]): string {
  const boxes = lineBoxes(points)
  const each = (el: string, filter: string) => boxes.map((b) => `${el}${filter}(${b});`).join('')
  return [
    '[out:json][timeout:900];',
    `(${each('way', '["highway"]')})->.w;`,
    `(${each('node', '["traffic_calming"]')}${each('node', '["crossing:island"="yes"]')}${each('node', '["railway"="level_crossing"]')}${each('node', '["highway"="mini_roundabout"]')})->.n;`,
    'way.w["junction"~"^(roundabout|circular)$"]->.r;',
    'node(w.r)->.rn;',
    'way(bn.rn)["highway"]->.arms;',
    'node.n["railway"="level_crossing"]->.lc;',
    'way(bn.lc)["railway"]->.rails;',
    '(.w;.arms;.rails;);out meta geom;',
    '.n out meta;',
  ].join('\n')
}

/**
 * The set on its line once the line's end lost a backtrack (race-lines trimEndBacktrack; RF2
 * review 2026-10-03): `points` is the trimmed line, the same as before up to its new end. The
 * features past the new end go, the stretches are clipped, each feature's segment proof is read
 * again, and the finish block is measured again on the trimmed line (gradients, turns over 45°).
 * Its width stays: the last road is the one the line rode out on. No Overpass call
 */
export function trimRoadFeatureSet(set: RoadFeatureSet, points: LinePoint[]): RoadFeatureSet {
  const line = new Line(points)
  const total = line.total
  const totalM = Math.round(total)
  const clip = (list: RoadStretch[]) => list.filter((s) => s.fromM < totalM).map((s) => ({ fromM: s.fromM, toM: Math.min(s.toM, totalM) })).filter((s) => s.toM > s.fromM)
  const gaps = clip(set.gaps)
  // Only a feature on the shortened last segment needs its proof read again
  const lastSeg = points.length - 2
  const features = set.features.filter((f) => f.atM <= total).map((f) => {
    if (f.i < lastSeg) return f
    const { i, t } = line.locate(f.atM)
    return { ...f, i, t: Number(t.toFixed(6)) }
  })
  const ele = (m: number) => line.at(m).ele
  const fin = Math.max(0, total - FINISH_BLOCK_M)
  return {
    ...set,
    // osmBase, photos, stepM, dem: unchanged
    totalM,
    knownM: Math.round(total - gaps.reduce((s, g) => s + (g.toM - g.fromM), 0)),
    gaps,
    empty: clip(set.empty),
    sparse: clip(set.sparse),
    features,
    finish: {
      avgPct: Number((((ele(total) - ele(fin)) / Math.max(1, total - fin)) * 100).toFixed(1)),
      lastKmPct: Number((((ele(total) - ele(Math.max(0, total - 1000))) / Math.min(1000, Math.max(1, total))) * 100).toFixed(1)),
      turns: features.filter((f) => (f.type === 'bend' || f.type === 'bendAfterDescent') && f.atM >= fin).length,
      widthM: set.finish.widthM,
    },
    summits: set.summits.filter((s) => s.atM <= totalM),
  }
}

export { Line as RoadLine }
