// Road gradient audit, run in Node on cached map data (tools/road-gradients.mjs bundles this):
// builds a sample world's road network the way a chunk build does (world-chunk.ts: the track,
// merged passes, our bridges and tunnels, side roads, mouths' ground pads, the terrain
// triangulation that painted roads lie on) and measures the grade of every road as DRAWN:
// painted side roads at the terrain's height (world-chunk sets their track y from the ground
// grid), side-road decks at their own profile, and our route. Roundabout rings and lakes are
// left out (they level small patches only).
// Debug one road: DEBUG_ROAD=<world>:<road id> prints its drawn / target / DEM heights per sample;
// DEBUG_NEAR=<metres along it> also lists the terrain vertices and roads around that sample.

import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { inflateSync } from 'node:zlib'
import type { ElevationPoint } from '../../src/types'
import { localProjection, type LocalProjection } from '@terrae/engine/tooling/shared/projection'
import { buildTrack, straightenStretches, type Track } from '@terrae/engine/tooling/shared/route-track'
import { mergeRepeatedPasses } from '@terrae/engine/tooling/shared/route-legs'
import { DistanceField, RouteIndex } from '@terrae/engine/tooling/shared/route-index'
import { CORRIDOR_HALF_WIDTH_M, GRID_NEAR_M, TriangleGrid, buildTerrainMeshSteps, gridSteps } from '@terrae/engine/tooling/shared/corridor'
import { DEM_FAR_ZOOM, DEM_NEAR_ZOOM, MVT_ZOOM, tilesAlong } from '@terrae/engine/tooling/shared/tiles'
import { densifyLine, DEM_STEP_M, measureLine, sampleHeight, smoothAlong, type TilePixels } from '../../src/lib/dem-elevation'
import { haversineDistance } from '../../src/lib/geo'
import { decodeTile, type DecodedTile } from '@terrae/engine/tooling/shared-scene/mvt-decode'
import { chunkData } from '@terrae/engine/tooling/shared-scene/world-data'
import { routeStretches, type Stretch } from '@terrae/engine/tooling/shared/structures'
import { buildSideRoadsSteps, runOutLines, type SideRoad } from '@terrae/engine/tooling/shared/side-roads'
import { RoadPaint } from '@terrae/engine/tooling/shared/road-paint'
import { groundPadsSteps } from '@terrae/engine/tooling/shared/junction-ground'
import { canonicalS, mergeAt } from '@terrae/engine/tooling/shared/route-legs'
import { roadGroundSteps } from '@terrae/engine/tooling/shared/side-road-ground'
import { runSync } from '@terrae/engine/tooling/shared/steps'
import { gradeStats, windowGrades, ROAD_GRADE_CAP, ROAD_GRADE_WINDOW_M } from '@terrae/engine/tooling/shared/road-grade'
import { quant, registration, type Registration } from './registration'
import { FineCover } from '@terrae/engine/tooling/shared/fine-cover'
import { climbFigures, FINE_LONG_M, reprofileTrack } from '@terrae/engine/tooling/shared/fine-profile'
import { plannedHiresTiles } from '@terrae/engine/tooling/shared-scene/hires-terrain-source'
import { sideOverRoute } from '../../src/lib/world3d/dev-invariants'
import { footprintRects, minAreaRect } from '@terrae/engine/tooling/shared/buildings'
import { CHUNK_M, ChunkOwners, chunkRanges } from '@terrae/engine/tooling/shared/chunk-plan'

const CACHE = process.env.RIDEPLANNER_TILE_CACHE || join(homedir(), '.cache', 'rideplanner-tiles')
const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
const HIRES = 'http://localhost:3000/v1/terrain/{z}/{x}/{y}.png'
const HIRES_ZOOM = 15
const CHUNK_REACH_M = 1900

export interface AuditRoute {
  name: string
  points: ElevationPoint[]
  maxKm?: number
}

export interface AuditOptions {
  offline?: boolean
  /** Fine terrain reach either side of the road (0 = Terrarium only); High tier = 300 */
  hiresReachM?: number
  cap?: number
  window?: number
  /** Terrain density of the detail tier (Low 1, High 1.8, Epic 5) */
  density?: number
  /** Phone build (lean): shorter side-road reach, sparser road ground */
  lean?: boolean
  /** Also measure the world's registration on the real world (registration.ts) */
  registration?: boolean
  log?: (s: string) => void
}

// ---------- tiles from the shared disk cache (the w3d-shots layout), fetched when missing ----------

function cacheFile(url: string): string {
  const u = new URL(url)
  const segs = u.pathname.split('/').filter(Boolean).map((s) => decodeURIComponent(s).replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '_'))
  segs[segs.length - 1] = `${segs[segs.length - 1]}.bin`
  return join(CACHE, u.hostname, ...segs)
}

async function fetchCached(url: string, file: string, offline: boolean): Promise<Buffer | null> {
  if (existsSync(file)) {
    const b = readFileSync(file)
    return b.length ? b : null
  }
  if (offline) return null
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url)
      if (res.status === 404 || res.status === 204) {
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, Buffer.alloc(0))
        return null
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const b = Buffer.from(await res.arrayBuffer())
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, b)
      return b
    } catch {
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)))
    }
  }
  return null
}

/** 8-bit RGB(A) PNG to RGBA (tools/lib/green-share.mjs decodePng, typed) */
function decodePng(buf: Buffer): Uint8ClampedArray {
  let p = 8
  let width = 0
  let height = 0
  let type = 0
  const idat: Buffer[] = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p)
    const kind = buf.toString('ascii', p + 4, p + 8)
    const data = buf.subarray(p + 8, p + 8 + len)
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      type = data[9]
    } else if (kind === 'IDAT') idat.push(data)
    else if (kind === 'IEND') break
    p += 12 + len
  }
  const ch = type === 6 ? 4 : type === 2 ? 3 : 0
  if (!ch) throw new Error(`PNG colour type ${type}`)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * ch
  const out = new Uint8ClampedArray(width * height * 4)
  let prev = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const cur = new Uint8Array(stride)
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0
      const b = prev[i]
      const c = i >= ch ? prev[i - ch] : 0
      let v = line[i]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) {
        const pp = a + b - c
        const pa = Math.abs(pp - a)
        const pb = Math.abs(pp - b)
        const pc = Math.abs(pp - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      cur[i] = v & 255
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      out[o] = cur[x * ch]
      out[o + 1] = cur[x * ch + 1]
      out[o + 2] = cur[x * ch + 2]
      out[o + 3] = ch === 4 ? cur[x * ch + 3] : 255
    }
    prev = cur
  }
  return out
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++])
  }))
}

let mvtTemplate: string | null = null
async function mvtUrl(offline: boolean): Promise<string> {
  if (mvtTemplate) return mvtTemplate
  const b = await fetchCached('https://tiles.openfreemap.org/planet', join(CACHE, 'tiles.openfreemap.org', 'planet.bin'), offline)
  if (!b) throw new Error('no OpenFreeMap TileJSON (cached or live)')
  mvtTemplate = JSON.parse(b.toString('utf8')).tiles[0] as string
  return mvtTemplate
}

// ---------- the world, as a chunk build makes it ----------

export interface RoadReport {
  kind: 'route' | 'side' | 'deck'
  /** Public roads (paved or gravel roads, service, paved tracks) vs trails (paths, unpaved tracks) */
  group: 'road' | 'trail'
  cls: string
  id: number
  length: number
  max: number
  maxAt: number
  /** Where along our route (km) the worst window lies, nearest point */
  routeKm: number
  /** The DEM's own grade over the same window (fine terrain where held), ±10 m smoothed */
  demG: number
  over: number
  /** Worst window over the cap that the DEM does not support (grade > DEM's + 5 points) */
  unsupported: number
}

export interface GroupStats { max: number; p95: number; p99: number; overCap: number; overShare: number; unsupported: number; roads: number }

export interface WorldAudit {
  name: string
  km: number
  roads: RoadReport[]
  windows: number
  /** All drawn side-road windows (painted and decks) of public roads, and of trails */
  side: GroupStats
  trail: GroupStats
  route: { max: number; p99: number; climbM: number; maxY: number; minY: number; planner: { ascent: number; maxGrade: number }; profiled: { ascent: number; maxGrade: number } }
  ms: number
  terrain: { vertices: number; roadPoints: number; heldSamples: number; groundMs: number; earth: { p95: number; p99: number; max: number } }
  reg?: Registration
}

export async function auditWorld(route: AuditRoute, opts: AuditOptions = {}): Promise<WorldAudit> {
  const t0 = Date.now()
  const log = opts.log ?? (() => {})
  const offline = !!opts.offline
  const cap = opts.cap ?? ROAD_GRADE_CAP
  const window = opts.window ?? ROAD_GRADE_WINDOW_M
  const hiresReach = opts.hiresReachM ?? 300
  const pts = route.points
  const proj: LocalProjection = localProjection(pts[0].lng, pts[0].lat)
  const track = buildTrack(pts, proj, route.maxKm ? { maxM: route.maxKm * 1000 } : {})
  if (!track) throw new Error(`${route.name}: no track`)
  const legs = mergeRepeatedPasses(track)
  const index = new RouteIndex(track)
  const field = new DistanceField(track, CORRIDOR_HALF_WIDTH_M + 300)

  // Tiles: the near DEM, the far DEM (fallback), vector tiles, fine terrain near the road
  const near = tilesAlong(track, proj, DEM_NEAR_ZOOM, CHUNK_REACH_M, 100000, 250).tiles
  const far = tilesAlong(track, proj, DEM_FAR_ZOOM, CHUNK_REACH_M, 100000, 2000).tiles
  const mvt = tilesAlong(track, proj, MVT_ZOOM, CHUNK_REACH_M, 100000, 250).tiles
  // The fine tiles a ride loads (hires-terrain-source.ts: every chunk's planned tiles, fine-cover.ts)
  const planned = hiresReach > 0 ? plannedHiresTiles(track, proj, { reachM: hiresReach, maxBytes: Infinity, maxTiles: Infinity, minReliefM: opts.lean ? 30 : 0 }, chunkRanges(track.total)) : new Set<string>()
  const cover = new FineCover(planned, HIRES_ZOOM)
  const fine = [...planned].map((k) => { const [z, x, y] = k.split('/').map(Number); return { z, x, y } })
  const dem = new Map<string, TilePixels>()
  const hires = new Map<string, TilePixels>()
  const decoded: Array<{ tile: DecodedTile }> = []
  const tmpl = await mvtUrl(offline)
  let missing = 0
  await pool([...near, ...far], 6, async (t) => {
    const url = TERRARIUM.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y))
    const b = await fetchCached(url, cacheFile(url), offline)
    if (b) dem.set(`${t.z}/${t.x}/${t.y}`, decodePng(b))
    else missing++
  })
  await pool(fine, 4, async (t) => {
    const url = HIRES.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y))
    const b = await fetchCached(url, join(CACHE, 'hires', `${t.z}_${t.x}_${t.y}.png`), offline)
    if (b && b.length > 100) {
      try {
        hires.set(`${t.z}/${t.x}/${t.y}`, decodePng(b))
      } catch {
        /* not a PNG (an error page): Terrarium there */
      }
    }
  })
  await pool(mvt, 6, async (t) => {
    const url = tmpl.replace('{z}', String(t.z)).replace('{x}', String(t.x)).replace('{y}', String(t.y))
    const b = await fetchCached(url, cacheFile(url), offline)
    if (!b) {
      missing++
      return
    }
    decoded.push({ tile: decodeTile(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, t, proj) })
  })
  log(`${route.name}: ${track.total.toFixed(0)} m, tiles dem ${dem.size} hires ${hires.size}/${fine.length} mvt ${decoded.length}${missing ? `, ${missing} missing` : ''}`)

  // DEM as tile-store.ts: coarse z13 (z10), fine terrain blended in near the road, aligned on the route
  const demTile = (id: string) => dem.get(id)
  const coarse = (x: number, z: number) => {
    const [lng, lat] = proj.toLngLat(x, z)
    return sampleHeight(lng, lat, DEM_NEAR_ZOOM, demTile) ?? sampleHeight(lng, lat, DEM_FAR_ZOOM, demTile)
  }
  const fineRaw = (x: number, z: number) => {
    const [lng, lat] = proj.toLngLat(x, z)
    return sampleHeight(lng, lat, HIRES_ZOOM, (id) => hires.get(id))
  }
  let hiresOffset: number | null = null
  if (hires.size) {
    const diffs: number[] = []
    for (let i = 0; i < track.n && track.s[i] <= 5000; i += 5) {
      const f = fineRaw(track.x[i], track.z[i])
      const c = coarse(track.x[i], track.z[i])
      if (f !== null && c !== null) diffs.push(f - c)
    }
    if (diffs.length >= 20) hiresOffset = diffs.sort((a, b) => a - b)[Math.floor(diffs.length / 2)]
  }
  const fineAt = (x: number, z: number) => {
    const c = fineRaw(x, z)
    if (c === null) return null
    let sum = c * 2
    let n = 2
    for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
      const v = fineRaw(x + dx, z + dz)
      if (v !== null) {
        sum += v
        n++
      }
    }
    return sum / n - (hiresOffset ?? 0)
  }
  const rawDem = (x: number, z: number): number | null => {
    const c = coarse(x, z)
    if (hiresOffset === null) return c
    // REG_COVER=reach: the fine terrain only within 62-95 % of its reach (before 2026-10-12)
    let w: number
    if (process.env.REG_COVER === 'reach') {
      const d = field.at(x, z)
      if (d >= hiresReach * 0.95) return c
      const t = Math.max(0, Math.min(1, (d - hiresReach * 0.62) / (hiresReach * 0.33)))
      w = 1 - t * t * (3 - 2 * t)
    } else {
      const [lng, lat] = proj.toLngLat(x, z)
      w = cover.weight(lng, lat)
      if (w <= 0) return c
    }
    const f = fineAt(x, z)
    if (f === null || !Number.isFinite(f) || Math.abs(f - (c ?? f)) > 400) return c
    if (c === null) return f
    return c + (f - c) * w
  }
  const diffs: number[] = []
  for (let i = 0; i < track.n && track.s[i] <= 5000; i += 10) {
    const h = rawDem(track.x[i], track.z[i])
    if (h !== null) diffs.push(h - (track.y[i] + track.baseAlt))
  }
  const offset = diffs.length ? diffs.sort((a, b) => a - b)[Math.floor(diffs.length / 2)] : 0
  const demAt = (x: number, z: number): number | null => {
    const h = rawDem(x, z)
    return h === null ? null : h - track.baseAlt - offset
  }

  // The ridden profile from the fine ground (fine-profile.ts, as world-chunk.ts does chunk by
  // chunk; REG_PROFILE=planner keeps the planner's)
  const planner = climbFigures(track.s, track.y)
  const plannerY = Float64Array.from(track.y)
  const profileFine = (i: number) => {
    const [lng, lat] = proj.toLngLat(track.x[i], track.z[i])
    if (cover.weight(lng, lat) < 0.999) return null
    const f = fineAt(track.x[i], track.z[i])
    return f === null ? null : f - track.baseAlt - offset
  }
  if (process.env.REG_PROFILE !== 'planner' && process.env.REG_ORDER !== '1' && hiresOffset !== null) {
    // Chunk by chunk, in order, over each chunk's grown ground (world-chunk.ts)
    const pOwners = new ChunkOwners(track, chunkRanges(track.total))
    const fineY = (i: number) => {
      const [lng, lat] = proj.toLngLat(track.x[i], track.z[i])
      if (cover.weight(lng, lat) < 0.999) return null
      const f = process.env.REG_TAPS === 'centre' ? fineRaw(track.x[i], track.z[i]) : fineAt(track.x[i], track.z[i])
      return f === null ? null : f - (process.env.REG_TAPS === 'centre' ? (hiresOffset ?? 0) : 0) - track.baseAlt - offset
    }
    for (let k = 0; k < pOwners.ranges.length; k++) {
      const region = pOwners.region(k, 300)
      reprofileTrack(track, (i) => region.has(track.x[i], track.z[i]), fineY, undefined, Number(process.env.REG_LONG ?? FINE_LONG_M))
    }
  }
  const profiled = climbFigures(track.s, track.y)
  const dbgP = process.env.DEBUG_PROFILE_KM?.split('-').map(Number)
  if (dbgP && process.env.DEBUG_PROFILE === route.name) {
    for (let i = 0; i < track.n; i += 2) {
      if (track.s[i] < dbgP[0] * 1000 || track.s[i] > dbgP[1] * 1000) continue
      const f = fineRaw(track.x[i], track.z[i])
      if (process.env.DEBUG_CROSS) {
        const j = Math.min(track.n - 1, i + 1)
        const tx = track.x[j] - track.x[Math.max(0, i - 1)]
        const tz = track.z[j] - track.z[Math.max(0, i - 1)]
        const L = Math.hypot(tx, tz) || 1
        const row: string[] = []
        for (let o = -12; o <= 12; o += 2) { const v = fineRaw(track.x[i] + (tz / L) * o, track.z[i] - (tx / L) * o); row.push(v === null ? '-' : (v - (hiresOffset ?? 0) - track.baseAlt - offset).toFixed(1)) }
        log(`  cross ${track.s[i].toFixed(0)}: ${row.join(' ')}`)
      }
      log(`  s ${track.s[i].toFixed(0)} planner ${plannerY[i].toFixed(1)} fine ${f === null ? '-' : (f - (hiresOffset ?? 0) - track.baseAlt - offset).toFixed(1)} ridden ${track.y[i].toFixed(1)} coarse ${(coarse(track.x[i], track.z[i])! - track.baseAlt - offset).toFixed(1)}`)
    }
  }
  if (process.env.DEBUG_PROFILE === route.name) {
    const w = windowGrades(track.s, track.y, 25).map((v, k) => ({ ...v, k })).sort((a, b) => Math.abs(b.g) - Math.abs(a.g))
    const seen: number[] = []
    for (const v of w) {
      if (seen.some((q) => Math.abs(q - v.s) < 200)) continue
      seen.push(v.s)
      // How sharply the road turns there (heading change over ±20 m, degrees)
      const i = Math.round(v.s / (track.s[1] - track.s[0]))
      const a = Math.max(0, i - 5)
      const b = Math.min(track.n - 1, i + 5)
      const h0 = Math.atan2(track.z[i] - track.z[a], track.x[i] - track.x[a])
      const h1 = Math.atan2(track.z[b] - track.z[i], track.x[b] - track.x[i])
      let turn = Math.abs(h1 - h0) * 180 / Math.PI
      if (turn > 180) turn = 360 - turn
      log(`  steep km ${(v.s / 1000).toFixed(3)} ${(v.g * 100).toFixed(1)}% turn ${turn.toFixed(0)} deg`)
      if (seen.length >= 8) break
    }
  }
  const data = chunkData(decoded, { proj, demAt, groundAt: () => 0, seaY: -track.baseAlt - offset }, () => true)
  const stretches: Stretch[] = routeStretches(track, index, data.brunnels).filter((st) => st.kind === 'bridge' || st.s1 - st.s0 >= 40)
  straightenStretches(track, stretches)
  const lines = data.roads.concat(runOutLines(track, data.roads, index, undefined, demAt))
  // REG_ORDER=1: profile chunk by chunk with each chunk's side roads built in between (the
  // stream's order): a side road pinned to a route sample a later chunk re-profiles goes stale
  if (process.env.REG_ORDER === '1' && hiresOffset !== null) {
    const ow = new ChunkOwners(track, chunkRanges(track.total))
    const pins: Array<{ i: number; y: number; k: number; cls: string }> = []
    for (let k = 0; k < ow.ranges.length; k++) {
      const region = ow.region(k, 300)
      const want = process.env.REG_WANT === 'box'
        ? (i: number) => region.has(track.x[i], track.z[i]) || (track.x[i] > region.bounds.minX - 1500 && track.x[i] < region.bounds.maxX + 1500 && track.z[i] > region.bounds.minZ - 1500 && track.z[i] < region.bounds.maxZ + 1500)
        : (i: number) => region.has(track.x[i], track.z[i])
      reprofileTrack(track, want, profileFine)
      const b = region.bounds
      const mine = lines.filter((l) => l.points.some(([x, z]) => x > b.minX - 1000 && x < b.maxX + 1000 && z > b.minZ - 1000 && z < b.maxZ + 1000))
      const sk = runSync(buildSideRoadsSteps({ lines: mine, route: track, index, field, demAt, stretches, reach: { major: 700, minor: 400, path: 300 } }))
      for (const r of sk.roads) {
        if (r.bridge) continue
        for (let q = 0; q < r.track.n; q++) {
          const n = index.distanceToLine(r.track.x[q], r.track.z[q], 3)
          if (n.i >= 0 && n.d <= 3) pins.push({ i: n.i, y: r.track.y[q], k, cls: r.cls })
        }
      }
    }
    const stale = pins.map((p) => ({ ...p, by: p.y - track.y[p.i] })).filter((p) => p.by > 0.1).sort((a, b) => b.by - a.by)
    log(`  order check: ${stale.length}/${pins.length} side-road points over our road (> 0.1 m) after later chunks; worst ${stale.slice(0, 6).map((p) => `km ${(track.s[p.i] / 1000).toFixed(2)} ${p.cls} +${p.by.toFixed(1)} m (chunk ${p.k})`).join(', ')}`)
  }
  const side = runSync(buildSideRoadsSteps({ lines, route: track, index, field, demAt, stretches, reach: opts.lean ? { major: 400, minor: 200, path: 160 } : { major: 700, minor: 400, path: 300 } }))
  const decks = side.roads.filter((r) => r.bridge)
  const painted = side.roads.filter((r) => !r.bridge)
  const junctions = side.junctions.map((j) => {
    const c = canonicalS(legs, track, j.s, j.side)
    return { ...j, s: c.s, side: c.side }
  })
  const paint = new RoadPaint(painted, track, index, junctions, legs)
  runSync(paint.shoulderPlanSteps())
  const pads = runSync(groundPadsSteps({ paint, route: track, index, rings: [], bridges: decks, step: 2, legs }))
  const merged = (sAt: number) => mergeAtSafe(legs, track, sAt)
  const [nearStep, farStep] = gridSteps(opts.density ?? 1.8)
  const tg0 = Date.now()
  const rg = runSync(roadGroundSteps({ roads: painted, index, demAt, stride: opts.lean ? 3 : 2, gridStep: (x, z) => (field.at(x, z) > GRID_NEAR_M ? farStep : nearStep) }))
  const groundMs = Date.now() - tg0
  const tm = runSync(buildTerrainMeshSteps({ track, index, field, demAt, density: opts.density ?? 1.8, bridges: decks, pads, roadGround: rg, stretches, skipRow: legs.any ? merged : undefined }))
  const grid = runSync(TriangleGrid.buildSteps(tm.positions, tm.indices))
  if (process.env.DEBUG_VERT) {
    const i = Math.round(Number(process.env.DEBUG_VERT) * 1000 / (track.s[1] - track.s[0]))
    const j = Math.min(track.n - 1, i + 1)
    const tx = track.x[j] - track.x[i - 1]
    const tz = track.z[j] - track.z[i - 1]
    const L = Math.hypot(tx, tz)
    for (let v = 0; v < tm.positions.length / 3; v++) {
      const dx = tm.positions[3 * v] - track.x[i]
      const dz = tm.positions[3 * v + 2] - track.z[i]
      if (Math.hypot(dx, dz) > 16) continue
      const along = (dx * tx + dz * tz) / L
      const across = (dx * tz - dz * tx) / L
      const d = demAt(tm.positions[3 * v], tm.positions[3 * v + 2])
      log(`  vert @${tm.positions[3 * v].toFixed(2)},${tm.positions[3 * v + 2].toFixed(2)} along ${along.toFixed(1)} across ${across.toFixed(1)} y-road ${(tm.positions[3 * v + 1] - track.y[i]).toFixed(1)} dem-road ${d === null ? '-' : (d - track.y[i]).toFixed(1)}`)
    }
  }
  // Painted roads lie on the ground (world-chunk.ts sets their track y from the grid)
  const target = new Map(painted.map((r) => [r.id, Float64Array.from(r.track.y)]))
  // Earthworks: how far the drawn roads' profiles leave the DEM (cuts and fills the banks make up)
  const works: number[] = []
  for (const r of painted) for (let i = 0; i < r.track.n; i += 2) {
    const d = demAt(r.track.x[i], r.track.z[i])
    if (d !== null) works.push(Math.abs(r.track.y[i] - d))
  }
  works.sort((a, b) => a - b)
  const earth = { p95: works[Math.floor(works.length * 0.95)] ?? 0, p99: works[Math.floor(works.length * 0.99)] ?? 0, max: works[works.length - 1] ?? 0 }
  for (const r of painted) for (let i = 0; i < r.track.n; i++) r.track.y[i] = grid.heightAt(r.track.x[i], r.track.z[i]) ?? r.track.y[i]
  const local = (h: number | null) => (h === null ? null : h - track.baseAlt - offset)
  if (process.env.DEBUG_XZ) {
    const [qx, qz] = process.env.DEBUG_XZ.split(',').map(Number)
    for (const b of data.buildings) {
      const r = minAreaRect(b.ring)
      if (!r || Math.hypot(r.cx - qx, r.cz - qz) > 25) continue
      log(`  building @${r.cx.toFixed(0)},${r.cz.toFixed(0)} ${r.w.toFixed(1)}x${r.d.toFixed(1)} ring ${b.ring.length} pieces ${footprintRects(b.ring).length}`)
    }
  }
  // The review tool's "side road above our road" (dev-invariants.ts), on this build
  {
    const inv = sideOverRoute({ track, sideRoads: side.roads } as never)
    log(`  invariant ${inv.name}: ${inv.failed}/${inv.checked}, worst ${inv.worst.slice(0, 6).map((w) => `km ${(w.s / 1000).toFixed(2)} ${w.cls} +${w.by.toFixed(2)}`).join(', ')}`)
  }
  const reg = opts.registration
    ? registration({
      name: route.name, track, index, field, grid, painted, decks, target, stretches, buildings: data.buildings, proj, demAt,
      coarseAt: (x, z) => local(coarse(x, z)),
      farAt: (x, z) => { const [lng, lat] = proj.toLngLat(x, z); return local(sampleHeight(lng, lat, DEM_FAR_ZOOM, demTile)) },
      fineAt: (x, z) => (hiresOffset === null ? null : local(fineAt(x, z))),
      hiresOffset, offset, hiresReachM: hiresReach,
    })
    : undefined
  // Chunk seams: each 5 km chunk's terrain as world-chunk.ts builds it (its grown region, its
  // held road ground), the heights both sides of every ownership join compared (same data both sides)
  if (reg && track.total > CHUNK_M * 1.2) {
    const ranges = chunkRanges(track.total)
    const owners = new ChunkOwners(track, ranges)
    const grids = ranges.map((_, k) => {
      const region = owners.region(k, 300)
      const rgk = runSync(roadGroundSteps({ roads: painted, index, demAt, keep: region.has, stride: opts.lean ? 3 : 2, gridStep: (x, z) => (field.at(x, z) > GRID_NEAR_M ? farStep : nearStep) }))
      const tmk = runSync(buildTerrainMeshSteps({ track, index, field, demAt, density: opts.density ?? 1.8, bridges: decks, pads, roadGround: rgk, stretches, skipRow: legs.any ? merged : undefined, region }))
      const g = tmk.full ? runSync(TriangleGrid.buildSteps(tmk.full.positions, tmk.full.indices)) : null
      // The review tool's invariant per chunk (world-chunk.ts lays the painted roads on its whole grown triangulation)
      if (g) {
        const roads = painted.map((r) => {
          const y = Float64Array.from(target.get(r.id) ?? r.track.y)
          for (let i = 0; i < r.track.n; i++) y[i] = g.heightAt(r.track.x[i], r.track.z[i]) ?? y[i]
          return { ...r, track: { ...r.track, y } }
        })
        const inv = sideOverRoute({ track, sideRoads: roads } as never)
        log(`  chunk ${k} invariant: ${inv.failed}/${inv.checked}, worst ${inv.worst.slice(0, 4).map((w) => `km ${(w.s / 1000).toFixed(2)} ${w.cls} +${w.by.toFixed(2)} (${region.has(...((): [number, number] => { const i = Math.round(w.s / (track.s[1] - track.s[0])); return [track.x[i], track.z[i]] })()) ? 'in' : 'OUT'})`).join(', ')}`)
      }
      return g
    })
    const seam: number[] = []
    const fb = field.bounds
    for (let z = fb.minZ; z <= fb.maxZ; z += 8) {
      for (let x = fb.minX; x <= fb.maxX; x += 8) {
        const a = owners.ownerAt(x, z)
        if (a < 0) continue
        for (const [dx, dz] of [[8, 0], [0, 8]]) {
          const b = owners.ownerAt(x + dx, z + dz)
          if (b < 0 || b === a) continue
          const ha = grids[a]?.heightAt(x + dx / 2, z + dz / 2)
          const hb = grids[b]?.heightAt(x + dx / 2, z + dz / 2)
          if (ha != null && hb != null) seam.push(ha - hb)
        }
      }
    }
    reg.seams = { chunks: ranges.length, step: quant(seam, 0.05) }
  }
  const dbg = process.env.DEBUG_ROAD?.split(':')
  if (dbg && dbg[0] === route.name) {
    const r = side.roads.find((q) => q.id === Number(dbg[1]))
    if (r) {
      const t = r.track
      const tg = target.get(r.id)
      log(`road #${r.id} ${r.cls} startJ ${r.startJ} endJ ${r.endJ} n ${t.n}`)
      for (let i = 0; i < t.n; i++) {
        const rd = index.distanceToLine(t.x[i], t.z[i], 60)
        if (process.env.DEBUG_NEAR && Math.abs(t.s[i] - Number(process.env.DEBUG_NEAR)) < 2) {
          for (let v = 0; v < tm.positions.length / 3; v++) {
            const d = Math.hypot(tm.positions[3 * v] - t.x[i], tm.positions[3 * v + 2] - t.z[i])
            if (d < 14) log(`     vertex ${v} d ${d.toFixed(1)} y ${tm.positions[3 * v + 1].toFixed(2)} at ${tm.positions[3 * v].toFixed(1)},${tm.positions[3 * v + 2].toFixed(1)}`)
          }
          for (const q of side.roads) {
            if (q.id === r.id) continue
            for (let j = 0; j < q.track.n; j++) if (Math.hypot(q.track.x[j] - t.x[i], q.track.z[j] - t.z[i]) < 12) { log(`     near road #${q.id} ${q.cls} bridge ${q.bridge} cov ${q.covered?.[j]} y ${target.get(q.id)?.[j]?.toFixed(2)}`); break }
          }
        }
        log(`  s ${t.s[i].toFixed(1)} drawn ${t.y[i].toFixed(2)} target ${tg?.[i].toFixed(2)} dem ${demAt(t.x[i], t.z[i])?.toFixed(2)} routeD ${rd.i >= 0 ? rd.d.toFixed(1) : '-'} routeY ${rd.i >= 0 ? track.y[rd.i].toFixed(2) : '-'} held ${r.held?.[i] ?? '-'} cov ${r.covered?.[i] ?? '-'}`)
      }
    }
  }

  // ---------- measure ----------
  const roads: RoadReport[] = []
  const demGrade = (t: Track, s0: number) => {
    const raw: number[] = []
    const ss: number[] = []
    for (let i = 0; i < t.n; i++) {
      if (t.s[i] < s0 - 15 || t.s[i] > s0 + window + 15) continue
      const h = rawDem(t.x[i], t.z[i])
      if (h === null) continue
      raw.push(h)
      ss.push(t.s[i])
    }
    if (ss.length < 3) return 0
    const sm = smoothAlong(ss, raw, 10)
    const w = windowGrades(ss, sm, window)
    const hit = w.find((v) => v.s >= s0 - 2) ?? w[0]
    return hit ? hit.g : 0
  }
  const routeKmAt = (x: number, z: number) => {
    const n = index.nearest(x, z, 3000)
    return n.i >= 0 ? track.s[n.i] / 1000 : -1
  }
  const acc = { road: { all: [] as number[], overCap: 0, unsupported: 0, roads: 0 }, trail: { all: [] as number[], overCap: 0, unsupported: 0, roads: 0 } }
  const measure = (r: SideRoad, kind: 'side' | 'deck') => {
    const t = r.track
    const group = r.spec.reach === 'path' || r.spec.look ? 'trail' : 'road'
    const g = acc[group]
    g.roads++
    const st = gradeStats(t.s, t.y, { window, cap })
    for (const v of windowGrades(t.s, t.y, window)) g.all.push(v.g)
    let uns = 0
    for (const o of st.over) {
      const dg = demGrade(t, o.s0)
      if (o.g > Math.max(cap, dg + 0.05)) uns = Math.max(uns, o.g)
    }
    g.overCap += st.over.length
    if (uns > 0) g.unsupported++
    const k = Math.min(t.n - 1, Math.round((st.maxAt / Math.max(1, t.total)) * (t.n - 1)))
    roads.push({ kind, group, cls: r.cls, id: r.id, length: t.total, max: st.max, maxAt: st.maxAt, routeKm: routeKmAt(t.x[k], t.z[k]), demG: demGrade(t, st.maxAt), over: st.over.length, unsupported: uns })
  }
  for (const r of painted) measure(r, 'side')
  for (const r of decks) measure(r, 'deck')
  const rs = gradeStats(track.s, track.y, { window, cap })
  let climb = 0
  let minY = Infinity
  let maxY = -Infinity
  for (let i = 0; i < track.n; i++) {
    if (i > 0 && track.y[i] > track.y[i - 1]) climb += track.y[i] - track.y[i - 1]
    minY = Math.min(minY, track.y[i])
    maxY = Math.max(maxY, track.y[i])
  }
  const stats = (g: typeof acc.road): GroupStats => {
    const all = g.all.sort((a, b) => a - b)
    const q = (p: number) => (all.length ? all[Math.min(all.length - 1, Math.floor(p * all.length))] : 0)
    const overWindows = all.filter((v) => v > cap).length
    return { max: all.length ? all[all.length - 1] : 0, p95: q(0.95), p99: q(0.99), overCap: g.overCap, overShare: all.length ? overWindows / all.length : 0, unsupported: g.unsupported, roads: g.roads }
  }
  return {
    name: route.name,
    km: track.total / 1000,
    roads,
    windows: acc.road.all.length + acc.trail.all.length,
    side: stats(acc.road),
    trail: stats(acc.trail),
    route: { planner, profiled, max: rs.max, p99: rs.p99, climbM: climb, maxY: maxY + track.baseAlt, minY: minY + track.baseAlt },
    ms: Date.now() - t0,
    terrain: { vertices: tm.positions.length / 3, roadPoints: rg.points.length, heldSamples: rg.held, groundMs, earth },
    reg,
  }
}

function mergeAtSafe(legs: ReturnType<typeof mergeRepeatedPasses>, track: Track, s: number): boolean {
  return mergeAt(legs, track, s) >= 0.999
}

// ---------- routes ----------

export function parseGpx(text: string): ElevationPoint[] {
  const out: ElevationPoint[] = []
  // <trkpt ...>...</trkpt> or a bare <trkpt .../> (shared routes carry no heights)
  const re = /<trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const lat = Number(/lat="([^"]+)"/.exec(m[1])?.[1])
    const lng = Number(/lon="([^"]+)"/.exec(m[1])?.[1])
    const ele = Number(/<ele>([^<]+)<\/ele>/.exec(m[2] ?? '')?.[1] ?? NaN)
    if (Number.isFinite(lat) && Number.isFinite(lng)) out.push({ lat, lng, elevation: Number.isFinite(ele) ? ele : NaN, distance: 0 })
  }
  return out
}

export function pointsFromJson(text: string): ElevationPoint[] {
  const j = JSON.parse(text) as { points: Array<[number, number, number]> }
  return j.points.map(([lng, lat, elevation]) => ({ lng, lat, elevation, distance: 0 }))
}

/**
 * A free ride's route from its walked line (GeoJSON LineString, lng/lat): heights from the
 * terrain tiles exactly as lib/free-ride/free-ride.ts buildFreeRide makes them (densifyLine +
 * measureLine, Terrarium z12), from the tile cache
 */
export async function freeRidePoints(text: string, offline = false): Promise<ElevationPoint[]> {
  const g = JSON.parse(text) as { geometry?: { coordinates: Array<[number, number]> }; coordinates?: Array<[number, number]> }
  const line = (g.geometry?.coordinates ?? g.coordinates ?? []).map(([lng, lat]) => [lng, lat] as [number, number])
  const { coords } = densifyLine(line, DEM_STEP_M)
  const heights = await measureLine(coords, async ({ z, x, y }) => {
    const url = TERRARIUM.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y))
    const b = await fetchCached(url, cacheFile(url), offline)
    return b ? decodePng(b) : null
  }, { timeoutMs: 120_000 })
  if (!heights.ok) throw new Error('free ride: no heights')
  const out: ElevationPoint[] = []
  let d = 0
  for (let i = 0; i < coords.length; i++) {
    if (i > 0) d += haversineDistance(coords[i - 1], coords[i])
    out.push({ distance: d, elevation: heights.elevations[i], lat: coords[i][1], lng: coords[i][0] })
  }
  return out
}
export { printRegistration } from './registration'
