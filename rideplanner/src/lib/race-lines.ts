// Race lines (rideplanner/races/lines/*.gpx, built by scripts/build-race-line.mjs): the
// organiser's official GPX with our heights, or, for a race with no official GPX, our own line
// routed on a local BRouter through the published towns (a fallback, unpublished by default).
// Pure and Node-safe: the builder, the app handoff (hooks/use-race-handoff.ts) and the tests
// share these, so the race page's figures and the Check card's come from one code path.
//
// URLs the race pages link to (races/links.ts, R1):
//   /?check=race-<key>          the Check card on the bundled line, never re-routed
//   /?race=<key>                the line in the planner as an imported route, 0 routing calls
//   /?race=<key>&fly=finale     the flight, paused at the final 20 km
//   /?race=<key>&fit=1          our line's FIT
// <key> is the slug for the current edition ("il-lombardia") or slug-year for an archive
// ("il-lombardia-2026"), so an archive page never opens next year's line.

import type { ElevationPoint } from '../types'

/**
 * How close a line must pass the published points (m): our routed line is routed through them
 * (Léa's rule 4); an organiser's own route is only sanity-checked against them (her tier B: a
 * classic skirts village centres), so wider
 */
export const MATCH_RADII = {
  routed: { townM: 200, climbM: 100 },
  organiser: { townM: 1000, climbM: 200 },
} as const

/** "Fly the finale" and the page's "final 20 km" */
export const FINALE_M = 20000

/** `?check=race-<key>` */
export const RACE_CHECK_PREFIX = 'race-'
/** `?race=<key>` */
export const RACE_PARAM = 'race'
/** `&fly=finale` */
export const RACE_FLY_VALUE = 'finale'
/** `&fit=1` */
export const RACE_FIT_PARAM = 'fit'

/** A race line's file name in the app: how a check knows it is a race line (also after a login round trip) */
const FILE_PREFIX = 'rideplanner-race-'

export const raceFileName = (lineKey: string) => `${FILE_PREFIX}${lineKey}.gpx`

/** The line key ("il-lombardia-2026") of a race line's file name, or null for any other file */
export function raceKeyOfFile(name: string | undefined): string | null {
  const m = name ? /^rideplanner-race-([a-z0-9-]+-\d{4})\.gpx$/.exec(name) : null
  return m ? m[1] : null
}

/** "il-lombardia-2026" -> { slug: "il-lombardia", year: 2026 } */
export function splitLineKey(lineKey: string): { slug: string; year: number } | null {
  const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)-(\d{4})$/.exec(lineKey)
  return m ? { slug: m[1], year: Number(m[2]) } : null
}

/**
 * The bundled line a page key asks for: an exact slug-year, or for a bare slug the latest
 * year we have. Null when we have no such line (a typo, an old link)
 */
export function resolveRaceKey(key: string, lineKeys: readonly string[]): string | null {
  if (!/^[a-z0-9-]+$/.test(key)) return null
  if (lineKeys.includes(key)) return key
  let best: { k: string; year: number } | null = null
  for (const k of lineKeys) {
    const s = splitLineKey(k)
    if (s && s.slug === key && (!best || s.year > best.year)) best = { k, year: s.year }
  }
  return best?.k ?? null
}

export type RaceAction = 'check' | 'plan' | 'fly' | 'fit'

/** What a planner URL asks of a race line, or null when it asks nothing of one */
export function parseRaceParams(params: URLSearchParams): { key: string; action: RaceAction } | null {
  const check = params.get('check')
  if (check && check.startsWith(RACE_CHECK_PREFIX) && check.length > RACE_CHECK_PREFIX.length) {
    return { key: check.slice(RACE_CHECK_PREFIX.length), action: 'check' }
  }
  const key = params.get(RACE_PARAM)
  if (!key) return null
  if (params.get('fly') === RACE_FLY_VALUE) return { key, action: 'fly' }
  if (params.get(RACE_FIT_PARAM) === '1') return { key, action: 'fit' }
  return { key, action: 'plan' }
}

/** `&km=` */
export const RACE_KM_PARAM = 'km'

/**
 * `/?race=<key>&km=182.4` (a road feature row's "Open in planner at km X", races/
 * road-features-section.ts): the km the map centres on once the line is there; null without
 * a race key or a plain km
 */
export function parseRaceKm(params: URLSearchParams): number | null {
  if (!params.get(RACE_PARAM)) return null
  const v = params.get(RACE_KM_PARAM)
  return v && /^\d{1,4}(\.\d)?$/.test(v) ? Number(v) : null
}

/** The race params gone from a URL's query (the rest kept) */
export function withoutRaceParams(params: URLSearchParams): URLSearchParams {
  const out = new URLSearchParams(params)
  if (out.get('check')?.startsWith(RACE_CHECK_PREFIX)) out.delete('check')
  if (out.has(RACE_PARAM)) {
    out.delete(RACE_PARAM)
    if (out.get('fly') === RACE_FLY_VALUE) out.delete('fly')
    out.delete(RACE_FIT_PARAM)
    out.delete(RACE_KM_PARAM)
  }
  return out
}

/** `/?col=<id>` (the Tour cols page): a curated slug or an OSM col id, nothing else */
export function parseColParam(params: URLSearchParams): string | null {
  const id = params.get('col')
  return id && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id) ? id : null
}

/** "Il Lombardia 2026", 239400 m -> "Il_Lombardia_2026_239km" (the check's FIT stem rule) */
export function raceFitStem(title: string, distanceM: number): string {
  const base = title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return `${base}_${Math.round(distanceM / 1000)}km`
}

// ── Figures (one rounding rule with the Check card)

/** km with one decimal, exactly as the Check card prints it ((distance / 1000).toFixed(1)) */
export const kmOf = (distanceM: number): number => Number((distanceM / 1000).toFixed(1))

const EARTH_R = 6371000

/** Great-circle metres between two [lng, lat] (the same formula as lib/geo haversineDistance) */
export function metresBetween(a: readonly [number, number], b: readonly [number, number]): number {
  const dLat = ((b[1] - a[1]) * Math.PI) / 180
  const dLon = ((b[0] - a[0]) * Math.PI) / 180
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a[1] * Math.PI) / 180) * Math.cos((b[1] * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s))
}

/** Metres from p to the segment a-b (local flat projection: fine at these scales) */
export function metresToSegment(p: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number {
  const k = Math.cos((p[1] * Math.PI) / 180) * 111320
  const ax = (a[0] - p[0]) * k
  const ay = (a[1] - p[1]) * 110540
  const bx = (b[0] - p[0]) * k
  const by = (b[1] - p[1]) * 110540
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0
  return Math.hypot(ax + t * dx, ay + t * dy)
}

/** A backtrack at the line's end is trimmed only up to this long (out and back, m) */
export const END_BACKTRACK_MAX_M = 150
/** The file's last point must sit this close to the road the line rode out on (m) */
export const END_BACKTRACK_OFF_M = 15
/** Shorter tails are noise, left alone (m) */
const END_BACKTRACK_MIN_M = 10

/**
 * The line's end without a terminal backtrack (Léa, RF2 review 2026-10-03): a file that rides
 * past its last point and comes back to it (Il Lombardia's Strava route: 45 m out and back on
 * the Como run-in, read as a 170° bend 60 m before the line) ends where its last point is, on the
 * road it rode out on. The last point is projected onto that road and everything after the
 * projection goes. `keep` = the points kept before the new end, `t` = the new end's fraction of
 * the segment keep-1 -> keep. Null when the end has no such backtrack
 */
export function trimEndBacktrack(coords: readonly [number, number][]): { coords: [number, number][]; keep: number; t: number; tailM: number } | null {
  const n = coords.length
  if (n < 4) return null
  const last = coords[n - 1]
  const k = Math.cos((last[1] * Math.PI) / 180) * 111320
  // Tail length from point i to the end
  let tail = 0
  for (let j = n - 3; j >= 0; j--) {
    tail += metresBetween(coords[j + 1], coords[j + 2])
    if (tail > END_BACKTRACK_MAX_M) return null
    const a = coords[j]
    const b = coords[j + 1]
    const ax = (a[0] - last[0]) * k
    const ay = (a[1] - last[1]) * 110540
    const dx = (b[0] - a[0]) * k
    const dy = (b[1] - a[1]) * 110540
    const len2 = dx * dx + dy * dy
    if (len2 === 0) continue
    const t = -(ax * dx + ay * dy) / len2
    if (t < 0 || t > 1) continue
    if (Math.hypot(ax + t * dx, ay + t * dy) > END_BACKTRACK_OFF_M) continue
    const end: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
    const tailM = metresBetween(end, b) + tail
    if (tailM < END_BACKTRACK_MIN_M) return null
    return { coords: [...coords.slice(0, j + 1).map((c) => [c[0], c[1]] as [number, number]), end], keep: j + 1, t, tailM }
  }
  return null
}

/** The GPX points as the builder writes them (one <trkpt> per line; no DOMParser in Node) */
export function gpxPoints(xml: string): { lat: number; lng: number; ele: number | null }[] {
  const out: { lat: number; lng: number; ele: number | null }[] = []
  const re = /<trkpt lat="([-\d.]+)" lon="([-\d.]+)"><ele>([-\d.]+)<\/ele><\/trkpt>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) out.push({ lat: Number(m[1]), lng: Number(m[2]), ele: Number(m[3]) })
  return out
}

/**
 * The line of an organiser's GPX file, [lng, lat], whatever its layout: track points (every
 * segment, in order) or else route points, attributes in any order, repeated points dropped.
 * The file's own heights are never read: ours come from the Route Check's DEM sampler
 */
export function officialGpxCoords(xml: string): [number, number][] {
  const read = (tag: string) => {
    const out: [number, number][] = []
    const re = new RegExp(`<${tag}\\b([^>]*)>`, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(xml))) {
      const lat = /\blat\s*=\s*["']([-+\d.eE]+)["']/.exec(m[1])
      const lon = /\blon\s*=\s*["']([-+\d.eE]+)["']/.exec(m[1])
      if (!lat || !lon) continue
      const p: [number, number] = [Number(lon[1]), Number(lat[1])]
      if (!Number.isFinite(p[0]) || !Number.isFinite(p[1]) || Math.abs(p[1]) > 90 || Math.abs(p[0]) > 180) continue
      const last = out[out.length - 1]
      if (last && last[0] === p[0] && last[1] === p[1]) continue
      out.push(p)
    }
    return out
  }
  const track = read('trkpt')
  return track.length > 0 ? track : read('rtept')
}

export interface PublishedPoint {
  name: string
  kind: 'start' | 'town' | 'climb' | 'finish'
  lat: number
  lon: number
  via?: boolean
  osm?: string
  osmType?: string
  /**
   * Léa, 2026-10-03: a climb named after a place whose first pass within the radius is not
   * where the line goes through it. 'nearest': the summit is the line's nearest pass within
   * ANCHOR_AHEAD_M after the first one (Giovenzana's hamlet)
   */
  anchor?: 'nearest'
  /** ... and then the highest point of our line within this many metres of that pass (San Fermo) */
  summitWithinM?: number
}

/** How far after the first pass within the radius `anchor: 'nearest'` looks (m) */
export const ANCHOR_AHEAD_M = 5000

/**
 * The line index a matched climb's summit sits at: the match itself, or for a point with
 * `anchor` / `summitWithinM` (above) the nearest pass and then the highest point near it. One
 * rule for the builder and the page = card test
 */
export function climbSummitIndex(
  data: readonly Pick<ElevationPoint, 'lat' | 'lng' | 'distance' | 'elevation'>[],
  match: Pick<PointMatch, 'index' | 'ok'> & { point: Pick<PublishedPoint, 'lat' | 'lon' | 'anchor' | 'summitWithinM'> },
): number {
  if (!match.ok || match.index < 0) return match.index
  let idx = match.index
  const p: [number, number] = [match.point.lon, match.point.lat]
  if (match.point.anchor === 'nearest') {
    const end = data[idx].distance + ANCHOR_AHEAD_M
    let best = metresBetween(p, [data[idx].lng, data[idx].lat])
    for (let i = idx; i < data.length && data[i].distance <= end; i++) {
      const d = metresBetween(p, [data[i].lng, data[i].lat])
      if (d < best) { best = d; idx = i }
    }
  }
  const within = match.point.summitWithinM
  if (within) {
    const at = data[idx].distance
    let top = idx
    for (let i = 0; i < data.length; i++) {
      if (Math.abs(data[i].distance - at) > within) continue
      if (data[i].elevation > data[top].elevation) top = i
    }
    idx = top
  }
  return idx
}

/**
 * A named climb whose OSM node is the summit itself (a pass, saddle or peak): the line must
 * pass within the climb distance (100 m). A climb named after a place (a village at the top,
 * the timetable's "Selvino") only has the place node: it is held to the town distance (200 m)
 * and the review sheet says so
 */
export function isSummitNode(point: Pick<PublishedPoint, 'kind' | 'osmType'>): boolean {
  return point.kind === 'climb' && !(point.osmType ?? '').startsWith('place=')
}

/**
 * Where the line must pass a published point: its OSM node, or for a town with a published
 * road (the timetable's "Lungolario Trento", "sp.41") the point of that road nearest the node,
 * because the node itself can sit off the race road (a square, a dead end, a village centre
 * 1 km off the main road). The review sheet shows both distances
 */
export function checkPoint<P extends PublishedPoint & { roadVia?: { lat: number; lon: number } }>(p: P): P {
  return p.roadVia ? { ...p, lat: p.roadVia.lat, lon: p.roadVia.lon } : p
}

export interface PointMatch<P extends PublishedPoint = PublishedPoint> {
  point: P
  /** Profile index nearest the point where the line passes it; -1 when it doesn't */
  index: number
  /** Metres off the line (the nearest pass in order, else the nearest anywhere) */
  offM: number
  ok: boolean
}

/**
 * Each published point where our line passes it, in published order: the first pass after
 * the previous point's that comes within `townM` (towns, start, finish) or `climbM` (a named
 * climb's summit), at its closest. A point never passed in order fails with its distance to
 * the nearest part of the line
 */
export function matchPublished<P extends PublishedPoint>(
  data: readonly Pick<ElevationPoint, 'lat' | 'lng'>[],
  points: readonly P[],
  { townM, climbM }: { townM: number; climbM: number },
): PointMatch<P>[] {
  const out: PointMatch<P>[] = []
  let from = 0
  const segDist = (p: [number, number], i: number) =>
    i + 1 < data.length ? metresToSegment(p, [data[i].lng, data[i].lat], [data[i + 1].lng, data[i + 1].lat]) : metresBetween(p, [data[i].lng, data[i].lat])
  for (const point of points) {
    const p: [number, number] = [point.lon, point.lat]
    const limit = isSummitNode(point) ? climbM : townM
    let found = -1
    let best = Infinity
    for (let i = from; i < data.length; i++) {
      const d = segDist(p, i)
      if (found < 0) {
        if (d <= limit) { found = i; best = d }
        continue
      }
      if (d > limit) break
      if (d < best) { best = d; found = i }
    }
    if (found >= 0) {
      // The vertex of the closest segment nearer the point
      const index = found + 1 < data.length && metresBetween(p, [data[found + 1].lng, data[found + 1].lat]) < metresBetween(p, [data[found].lng, data[found].lat]) ? found + 1 : found
      out.push({ point, index, offM: best, ok: true })
      from = index
      continue
    }
    let anywhere = Infinity
    for (let i = 0; i < data.length; i++) anywhere = Math.min(anywhere, segDist(p, i))
    out.push({ point, index: -1, offM: anywhere, ok: false })
  }
  return out
}

/** Out-and-back spurs: the line turns round and comes back over itself, longer than `maxM` */
export function findSpurs(coords: readonly [number, number][], maxM: number, toleranceM = 20): { atM: number; lengthM: number }[] {
  const cum = [0]
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + metresBetween(coords[i - 1], coords[i]))
  const out: { atM: number; lengthM: number }[] = []
  for (let m = 1; m < coords.length - 1; m++) {
    let l = 1
    while (m - l >= 0 && m + l < coords.length && metresBetween(coords[m - l], coords[m + l]) <= toleranceM) l++
    if (l < 2) continue
    const lengthM = cum[m] - cum[m - l + 1]
    if (lengthM > maxM) out.push({ atM: cum[m - l + 1], lengthM })
    m += l - 1
  }
  return out
}

/** The page's profile: n points evenly along the line, [km, ele], last km = the line's km */
export function pageProfile(data: readonly Pick<ElevationPoint, 'distance' | 'elevation'>[], n: number): [number, number][] {
  if (data.length === 0) return []
  const total = data[data.length - 1].distance
  const out: [number, number][] = []
  let j = 0
  for (let k = 0; k < n; k++) {
    const d = (total * k) / (n - 1)
    while (j < data.length - 2 && data[j + 1].distance < d) j++
    const a = data[j]
    const b = data[Math.min(j + 1, data.length - 1)]
    const t = b.distance > a.distance ? Math.max(0, Math.min(1, (d - a.distance) / (b.distance - a.distance))) : 0
    out.push([Math.round(d / 10) / 100, Math.round(a.elevation + (b.elevation - a.elevation) * t)])
  }
  out[out.length - 1] = [kmOf(total), Math.round(data[data.length - 1].elevation)]
  return out
}

/** The line with every point kept that is more than `tolM` off the simplified line (Douglas-Peucker) */
export function simplifyLine(coords: readonly [number, number][], tolM: number): [number, number][] {
  return coords.length < 3 ? coords.map(([a, b]) => [a, b]) : douglasPeucker(coords, tolM)
}

function douglasPeucker(coords: readonly [number, number][], tolM: number): [number, number][] {
  const keep = new Uint8Array(coords.length)
  keep[0] = 1
  keep[coords.length - 1] = 1
  const stack: [number, number][] = [[0, coords.length - 1]]
  while (stack.length) {
    const [a, b] = stack.pop() as [number, number]
    let worst = -1
    let worstD = tolM
    for (let i = a + 1; i < b; i++) {
      const d = metresToSegment(coords[i], coords[a], coords[b])
      if (d > worstD) { worstD = d; worst = i }
    }
    if (worst > 0) {
      keep[worst] = 1
      stack.push([a, worst], [worst, b])
    }
  }
  return coords.filter((_, i) => keep[i])
}

/** The page's outline: the line simplified to at most n points, [lon, lat] at 5 decimals */
export function pageOutline(coords: readonly [number, number][], n: number): [number, number][] {
  let tol = 10
  let out = douglasPeucker(coords, tol)
  while (out.length > n) {
    tol *= 1.5
    out = douglasPeucker(coords, tol)
  }
  return out.map(([lng, lat]) => [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5])
}
