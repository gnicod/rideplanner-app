// World v2 blob bake (job J14): the corridor of a route solved once, in one order, and written as one blob per cell.
//
// Phase 1 (solve): every cell of the corridor, as ring 0, goes through the session road network exactly as the cell builder
// feeds it (ensureProfilesSteps: the profiler, the junction solver) with no water filter; the cells are visited in route order.
// Phase 2 (pack): the cells are fetched again (the tile cache makes it cheap), the ground grids and extras of each are asked
// for, and the packer reads the solved network. Nothing here is the client: env.ts stubs the browser, the fetchers read the
// tile cache (a miss is a read-only GET of prod with --fetch).
import './../world-v2-harness/env'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import type { DetailTier } from '@terrae/engine/tooling/shared/detail'
import { localProjection } from '@terrae/engine/tooling/shared/projection'
import { runSync } from '@terrae/engine/tooling/shared/steps'
import { BLOB_VERSION, decodeBlob, encodeBlob, readTable } from '@terrae/engine/tooling/v2/cell-blob'
import { cellBounds, cellKey, cellOf, type CellId } from '@terrae/engine/tooling/v2/cells'
import { RoadNetwork } from '@terrae/engine/tooling/v2/road-network'
import { packCell, routeSatRef, DEM_N } from '@terrae/engine/tooling/v2-scene/blob-pack'
import { FrameCache, unpackCell } from '@terrae/engine/tooling/v2-scene/blob-unpack'
import { browserFetchers } from '@terrae/engine/tooling/v2-scene/cell-data-browser'
import { CellDataStore } from '@terrae/engine/tooling/v2-scene/cell-data'
import { ExtrasData } from '@terrae/engine/tooling/v2-scene/extras-data'
import { GroundData } from '@terrae/engine/tooling/v2-scene/ground-sources'
import { rideEndpoints } from '../../src/config/world-endpoints'
import { gpxPoints } from '../world-v2-harness/gpx'
import { bakeFar, type FarPackStats } from './far-pack'

export { bakeFar, gpxPoints, localProjection }

export interface BakeOpts {
  outDir: string
  tier: DetailTier
  /** Kilometre windows of the route to bake; null = the whole route */
  windows: Array<[number, number]> | null
  /** Chebyshev radius around the route's cells (3 = the R1 ring of the stream) */
  radius: number
  demN?: number
  demMargin?: number
  verbose: boolean
  /** J15: the route as points instead of a GPX file */
  points?: Array<{ lng: number; lat: number; elevation?: number; distance: number }>
  /** J15: bake exactly these cells, in this order (the backend's corridor), instead of computing one; all of them count as R0 */
  cells?: CellId[]
  /** J15: cells that are solved but not packed (already baked and fresh) */
  skip?: (cell: CellId) => boolean
  /** J15: called with every packed blob, before the end-of-bake load check */
  onCell?: (cell: CellId, bytes: Uint8Array, ms: number, done: number, total: number) => void | Promise<void>
  /** J16 phase 2: also pack the z10 far blobs of the parents of the corridor cells and this many z10 rings around them (OUT/10/x/y.bin) */
  far?: number
}

export interface CellStat {
  key: string
  /** Within one cell of the route (what a rider sees as R0 at some point) */
  r0: boolean
  raw: number
  gz: number
  ms: number
  /** Bytes per section id */
  sec: Record<number, number>
}

export interface BakeReport {
  route: string
  cells: CellStat[]
  solveMs: number
  packMs: number
  satRef: [number, number, number, number] | null
  calls: number
  /** J16 phase 2: the far blobs packed */
  far?: FarPackStats[]
}

const SAMPLE_M = 250

function sections(bytes: Uint8Array): Record<number, number> {
  const out: Record<number, number> = {}
  for (const [id, [, len]] of readTable(bytes).table) out[id] = len
  return out
}

/** The cells of the corridor, in the order they are solved */
export function corridor(points: Array<{ lng: number; lat: number; distance: number }>, windows: Array<[number, number]> | null, radius: number, proj: ReturnType<typeof localProjection>): { order: CellId[]; r0: Set<string> } {
  const spans = windows ? windows.map(([a, b]) => [a * 1000, b * 1000] as const) : [[0, points[points.length - 1].distance] as const]
  const order: CellId[] = []
  const seen = new Set<string>()
  const r0 = new Set<string>()
  const add = (c: CellId) => {
    const k = cellKey(c)
    if (seen.has(k)) return
    seen.add(k)
    order.push(c)
  }
  for (const [d0, d1] of spans) {
    let j = 0
    for (let d = d0; d <= d1 + 1e-6; d += SAMPLE_M) {
      while (j + 2 < points.length && points[j + 1].distance < d) j++
      const a = points[j]
      const b = points[Math.min(j + 1, points.length - 1)]
      const t = b.distance > a.distance ? Math.min(1, Math.max(0, (d - a.distance) / (b.distance - a.distance))) : 0
      const [x, z] = proj.toLocal(a.lng + (b.lng - a.lng) * t, a.lat + (b.lat - a.lat) * t)
      const c = cellOf(x, z, proj)
      // The rings of one sample, nearest first, then row by row
      const ring: CellId[] = []
      for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) ring.push({ z: 14, x: c.x + dx, y: c.y + dy })
      ring.sort((p, q) => Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y)) - Math.max(Math.abs(q.x - c.x), Math.abs(q.y - c.y)) || p.y - q.y || p.x - q.x)
      for (const r of ring) {
        add(r)
        if (Math.max(Math.abs(r.x - c.x), Math.abs(r.y - c.y)) <= 1) r0.add(cellKey(r))
      }
    }
  }
  return { order, r0 }
}

export async function bakeRoute(name: string, gpx: string, o: BakeOpts): Promise<BakeReport> {
  const points = o.points ?? gpxPoints(gpx)
  const proj = localProjection(points[0].lng, points[0].lat)
  const { order, r0 } = o.cells ? { order: o.cells, r0: new Set(o.cells.map(cellKey)) } : corridor(points, o.windows, o.radius, proj)
  const net = new RoadNetwork()
  // The bundle bakes the app's env in (bundle.mjs): the API base is the harness one, served by env.ts from the caches
  const endpoints = rideEndpoints()
  const full = browserFetchers(proj, endpoints)
  const T0 = performance.now()

  // Phase 1: solve. The vector tiles are not needed to profile, so they are not fetched
  const solveStore = new CellDataStore(proj, o.tier, { ...full.fetchers, mvt: async () => null }, { network: net })
  let k = 0
  for (const cell of order) {
    const data = await solveStore.ensure(cell, 0)
    runSync(net.ensureProfilesSteps({ dem: data.dem, graph: { ways: data.graph.ways }, bounds: cellBounds(cell, proj) }))
    solveStore.release(cell)
    if (o.verbose && ++k % 20 === 0) console.log(`  ${name}: solved ${k}/${order.length}`)
  }
  solveStore.dispose()
  const solveMs = performance.now() - T0

  // Phase 2: pack
  const T1 = performance.now()
  const store = new CellDataStore(proj, o.tier, full.fetchers, { network: net })
  const ground = new GroundData(proj, { api: endpoints.api })
  const extras = new ExtrasData(proj, { api: endpoints.api })
  await ground.ensureNear(-50, -50, 50, 50)
  const satRef = routeSatRef(ground, points[0].lng, points[0].lat)
  const stats: CellStat[] = []
  const toPack = order.filter((c) => !o.skip?.(c))
  for (const cell of toPack) {
    const t0 = performance.now()
    const b = cellBounds(cell, proj)
    const data = await store.ensure(cell, 0)
    await Promise.all([ground.ensureNear(b.minX, b.minZ, b.maxX, b.maxZ), extras.ensureNear(b.minX - 60, b.minZ - 60, b.maxX + 60, b.maxZ + 60)])
    const content = packCell(data, proj, { demN: o.demN, demMargin: o.demMargin, ground, extras, satRef })
    const bytes = encodeBlob(content)
    // The bake checks its own output: a blob must decode and re-encode to the same bytes
    const again = encodeBlob(decodeBlob(bytes))
    if (again.length !== bytes.length || Buffer.compare(Buffer.from(again), Buffer.from(bytes)) !== 0) throw new Error(`blob ${cellKey(cell)} does not re-encode byte for byte`)
    const dir = join(o.outDir, String(cell.z), String(cell.x))
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${cell.y}.bin`), bytes)
    stats.push({ key: cellKey(cell), r0: r0.has(cellKey(cell)), raw: bytes.length, gz: gzipSync(bytes, { level: 6 }).length, ms: performance.now() - t0, sec: sections(bytes) })
    store.release(cell)
    if (o.onCell) await o.onCell(cell, bytes, stats[stats.length - 1].ms, stats.length, toPack.length)
    if (o.verbose && stats.length % 20 === 0) console.log(`  ${name}: packed ${stats.length}/${toPack.length}`)
  }
  const packMs = performance.now() - T1
  // Load the blobs back the way a client does, in the route's order and in the reverse one: every cell must load into a fresh network
  for (const dir of [toPack, [...toPack].reverse()]) {
    const check = new RoadNetwork()
    const frames = new FrameCache(proj)
    for (const cell of dir) {
      const c = decodeBlob(new Uint8Array(readFileSync(join(o.outDir, String(cell.z), String(cell.x), `${cell.y}.bin`))))
      const u = unpackCell(c, proj, frames, true)
      try {
        check.loadSolved(u.ways, u.solved, u.nodes)
      } catch (e) {
        throw new Error(`blob ${cellKey(cell)} does not load into a fresh network (${dir === toPack ? 'route' : 'reverse'} order): ${e instanceof Error ? e.message : e}`)
      }
    }
  }
  const calls = store.stats().calls
  store.dispose()
  full.dispose()
  mkdirSync(o.outDir, { recursive: true })
  writeFileSync(join(o.outDir, `manifest-${name}.json`), JSON.stringify({ version: BLOB_VERSION, route: name, demN: o.demN || DEM_N, satRef, windows: o.windows, cells: stats.map((s) => s.key) }))
  const far = o.far === undefined ? undefined : await bakeFar(o.outDir, order, o.far)
  return { route: name, cells: stats, solveMs, packMs, satRef, calls, far }
}
