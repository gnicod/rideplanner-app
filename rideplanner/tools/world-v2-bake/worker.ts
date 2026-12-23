// World v2 bake worker (job J15 step 2): a Bull consumer on the `world-bake` queue that bakes the corridor the backend planned
// (job.data.cells, in route order) with bakeRoute, gzips each blob, publishes it where the API serves it and indexes it in Redis.
// The contract (queue, disk layout, index key, progress shape) is backend/src/world-cells/world-cells.constants.ts.
//
//   node dist-bake/bake-worker.mjs                              the worker: REDIS_URL, BAKE_API_URL, WORLD_CELLS_DIR, BAKE_CACHE_DIR
//   node dist-bake/bake-worker.mjs --once <route|file.gpx> [--out DIR] [--plain] [--radius N] [--window kmA-kmB] [--cache DIR] [--dem DIR] [--fetch | --api URL]
//                                                               no Bull, no Redis: corridor from the GPX, blobs under DIR/v2/14/x/y.bin.gz
//                                                               (--plain also keeps DIR/14/x/y.bin, what the harness's --blobs reads)
import './worker-env'
import '../world-v2-harness/env'
import { mkdirSync, existsSync, rmSync } from 'node:fs'
import { rename, writeFile, unlink } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { cellKey, type CellId } from '@terrae/engine/tooling/v2/cells'
import { corridorCells, thinTrack, haversine, type TrackPoint } from '../../backend/src/world-cells/corridor'
import { BAKE_MS_LIST, BLOB_VERSION, CELL_ZOOM, CORRIDOR_RADIUS, INDEX_TTL_S, MAX_TRACK_POINTS, WORLD_BAKE_JOB, WORLD_BAKE_QUEUE, cellFile, indexKey, type BakeJobData, type BakeProgress, type CellIndexEntry } from '../../backend/src/world-cells/world-cells.constants'
import { gpxPoints } from '../world-v2-harness/gpx'
import { ROUTES } from '../world-v2-harness/routes.mjs'
import { BAKE_CACHE } from './worker-env'
import { bakeRoute } from './bake-core'

const args = process.argv.slice(2)
const flag = (k: string): string | undefined => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : undefined
}
const log = (s: string) => console.log(`${new Date().toISOString()} ${s}`)
const CELLS_DIR = resolve(process.env.WORLD_CELLS_DIR || '/tmp/world-cells')
const TIER = 'low'

/** Writes next to the target under a temp name, then renames: a reader never sees half a file */
async function writeAtomic(file: string, bytes: Uint8Array): Promise<void> {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}`
  await writeFile(tmp, bytes)
  await rename(tmp, file)
}

function pointsOf(track: readonly TrackPoint[]) {
  let d = 0
  return track.map((p, i) => {
    if (i) d += haversine(track[i - 1], p)
    return { lng: p[0], lat: p[1], elevation: p[2] ?? 0, distance: d }
  })
}

interface Sink {
  /** True when the cell needs no bake */
  fresh(c: CellId): Promise<boolean>
  /** Publishes one baked cell (the file first, then the index) */
  publish(c: CellId, bytes: Uint8Array, ms: number): Promise<void>
  /** Takes back what a failed bake published */
  retract(c: CellId): Promise<void>
}

interface RunResult {
  packed: number
  skipped: number
  wallS: number
}

/** The bake of one corridor, shared by the queue job and --once */
async function runCorridor(name: string, track: TrackPoint[], cells: CellId[], sink: Sink, tmp: string, progress: (p: BakeProgress) => void, radius = CORRIDOR_RADIUS): Promise<RunResult> {
  const t0 = performance.now()
  const fresh = new Set<string>()
  for (const c of cells) if (await sink.fresh(c)) fresh.add(cellKey(c))
  const total = cells.length
  if (fresh.size === total) {
    progress({ done: total, total })
    log(`job ${name}: ${total} cells already baked`)
    return { packed: 0, skipped: total, wallS: 0 }
  }
  const published: CellId[] = []
  let firstAt = 0
  let solveShare = 0
  const errors: string[] = []
  try {
    await bakeRoute(name, '', {
      outDir: tmp,
      tier: TIER,
      windows: null,
      radius,
      demN: 256,
      verbose: false,
      points: pointsOf(track),
      cells,
      skip: (c) => fresh.has(cellKey(c)),
      onCell: async (c, bytes, ms, done, packTotal) => {
        if (!firstAt) {
          firstAt = performance.now() - ms
          solveShare = (firstAt - t0) / packTotal
        }
        const cellMs = ms + solveShare
        await sink.publish(c, bytes, cellMs)
        published.push(c)
        progress({ done: fresh.size + done, total, msPerCell: Math.round((performance.now() - t0) / done), errors })
        log(`cell ${cellKey(c)} ${(bytes.length / 1024).toFixed(0)} kB raw, pack ${ms.toFixed(0)} ms, ${(cellMs / 1000).toFixed(2)} s with solve (${fresh.size + done}/${total})`)
      },
    })
  } catch (e) {
    for (const c of published) await sink.retract(c).catch(() => undefined)
    throw e
  }
  const wallS = (performance.now() - t0) / 1000
  return { packed: published.length, skipped: fresh.size, wallS }
}

// ---------- --once: no Bull, no Redis ----------
async function once(): Promise<void> {
  const what = flag('--once')
  if (!what) throw new Error('usage: --once <route|file.gpx> [--out DIR] [--plain] [--radius N] [--window kmA-kmB]')
  const r = (ROUTES as Record<string, { gpx: string }>)[what]
  const gpx = r ? resolve(r.gpx) : resolve(what)
  const name = r ? what : gpx.replace(/^.*\//, '').replace(/\.gpx$/i, '')
  const out = resolve(flag('--out') ?? join(process.cwd(), 'world-cells-out'))
  // The route as the backend holds it (the first point is the projection origin and the satellite reference, so a window must not move it)
  const track = thinTrack(gpxPoints(gpx).map((p) => [p.lng, p.lat, p.elevation] as [number, number, number]), MAX_TRACK_POINTS)
  // --window kmA-kmB bakes only that stretch's cells (a proof, as the bake tool's windows); --radius N is for proofs too
  // (the harness streams a ring of 3 around the rider); the queue always bakes R0 = 1
  const win = flag('--window')?.split('-').map(Number)
  const radius = Number(flag('--radius') ?? CORRIDOR_RADIUS)
  const stretch = win ? pointsOf(track).filter((p) => p.distance >= win[0] * 1000 && p.distance <= win[1] * 1000).map((p) => [p.lng, p.lat, p.elevation] as [number, number, number]) : track
  const cells = corridorCells(stretch, radius) as CellId[]
  const plain = args.includes('--plain')
  const tmp = plain ? out : join(out, '.plain')
  log(`once ${name}: ${track.length} points, ${cells.length} cells -> ${out}/v${BLOB_VERSION}/${CELL_ZOOM}`)
  const sink: Sink = {
    fresh: async () => false,
    publish: async (c, bytes) => writeAtomic(join(out, cellFile(c.z, c.x, c.y)), gzipSync(bytes, { level: 6 })),
    retract: async (c) => unlink(join(out, cellFile(c.z, c.x, c.y))),
  }
  const res = await runCorridor(name, track, cells, sink, tmp, () => undefined, radius)
  if (!plain) rmSync(tmp, { recursive: true, force: true })
  log(`once ${name}: ${res.packed} cells, wall ${res.wallS.toFixed(1)} s, ${((res.wallS / Math.max(1, res.packed)) * 1000).toFixed(0)} ms per cell`)
}

// ---------- the Bull consumer ----------
interface BullJob {
  id?: string | number
  data: BakeJobData
  progress(p: BakeProgress): Promise<void>
}
interface RedisLike {
  get(k: string): Promise<string | null>
  set(k: string, v: string, mode: 'EX', ttl: number): Promise<unknown>
  del(k: string): Promise<unknown>
  lpush(k: string, v: string): Promise<unknown>
  ltrim(k: string, a: number, b: number): Promise<unknown>
  quit(): Promise<unknown>
}

function bullRedis(url: string) {
  const u = new URL(url)
  return {
    host: u.hostname,
    port: Number(u.port) || 6379,
    ...(u.password ? { password: decodeURIComponent(u.password) } : {}),
    ...(u.pathname.length > 1 ? { db: Number(u.pathname.slice(1)) || 0 } : {}),
  }
}

async function consume(): Promise<void> {
  const url = process.env.REDIS_URL || 'redis://localhost:6379'
  // Loaded here, not at the top: --once needs neither package (the image installs both, the repo's node_modules has neither)
  const Bull = (await import('bull')).default as unknown as new (name: string, o: unknown) => { process(name: string, n: number, fn: (j: BullJob) => Promise<unknown>): void; on(e: string, f: (...a: unknown[]) => void): void; close(): Promise<void> }
  const IORedis = (await import('ioredis')).default as unknown as new (url: string, o?: unknown) => RedisLike & { on(e: string, f: (...a: unknown[]) => void): void }
  const redis = new IORedis(url, { maxRetriesPerRequest: 2 })
  redis.on('error', (e) => log(`redis: ${(e as Error).message}`))
  const queue = new Bull(WORLD_BAKE_QUEUE, { prefix: 'bull', redis: bullRedis(url) })
  const sink: Sink = {
    fresh: async (c) => {
      const raw = await redis.get(indexKey(c.z, c.x, c.y))
      if (!raw) return false
      try {
        const e = JSON.parse(raw) as CellIndexEntry
        return existsSync(join(CELLS_DIR, e.file))
      } catch {
        return false
      }
    },
    publish: async (c, bytes, ms) => {
      const gz = gzipSync(bytes, { level: 6 })
      const file = cellFile(c.z, c.x, c.y)
      await writeAtomic(join(CELLS_DIR, file), gz)
      const entry: CellIndexEntry = { file, bakedAt: Date.now(), bytes: gz.length }
      await redis.set(indexKey(c.z, c.x, c.y), JSON.stringify(entry), 'EX', INDEX_TTL_S)
      await redis.lpush(BAKE_MS_LIST, String(Math.round(ms)))
      await redis.ltrim(BAKE_MS_LIST, 0, 9999)
    },
    retract: async (c) => {
      await redis.del(indexKey(c.z, c.x, c.y))
      await unlink(join(CELLS_DIR, cellFile(c.z, c.x, c.y)))
    },
  }
  queue.process(WORLD_BAKE_JOB, 1, async (job) => {
    const d = job.data
    const t = performance.now()
    // Tile answers are cached for the job only (phase 2 re-reads phase 1); the DEM tiles never change and stay
    rmSync(BAKE_CACHE, { recursive: true, force: true })
    mkdirSync(BAKE_CACHE, { recursive: true })
    const tmp = join(CELLS_DIR, '.work', String(d.key))
    rmSync(tmp, { recursive: true, force: true })
    mkdirSync(tmp, { recursive: true })
    let last: BakeProgress = { done: 0, total: d.cells.length, errors: [] }
    const progress = (p: BakeProgress) => {
      last = p
      void job.progress(p).catch(() => undefined)
    }
    try {
      if (d.version !== BLOB_VERSION) throw new Error(`blob version ${d.version}, this worker bakes ${BLOB_VERSION}`)
      const res = await runCorridor(d.key, d.track, d.cells.map((c) => ({ z: c.z, x: c.x, y: c.y })), sink, tmp, progress)
      const wall = (performance.now() - t) / 1000
      log(`job ${d.key}: ${d.cells.length} cells (${res.packed} baked, ${res.skipped} fresh), wall ${wall.toFixed(1)} s, ${((wall / Math.max(1, res.packed)) * 1000).toFixed(0)} ms per baked cell`)
      return { cells: d.cells.length, baked: res.packed, wallS: wall }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      await job.progress({ ...last, errors: [...(last.errors ?? []), msg] }).catch(() => undefined)
      log(`job ${d.key}: FAILED ${msg}`)
      throw e
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
  queue.on('failed', (job, err) => log(`failed ${(job as BullJob).id}: ${(err as Error).message}`))
  log(`world-bake worker up: queue ${WORLD_BAKE_QUEUE}, cells in ${CELLS_DIR}, api ${process.env.BAKE_API_URL || 'http://backend:3000/v1'}, cache ${BAKE_CACHE}`)
  const stop = async () => {
    log('stopping')
    await queue.close().catch(() => undefined)
    await redis.quit().catch(() => undefined)
    process.exit(0)
  }
  process.on('SIGTERM', () => void stop())
  process.on('SIGINT', () => void stop())
}

const main = args.includes('--once') ? once().then(() => process.exit(0)) : consume()
main.catch((e) => {
  console.error(e instanceof Error ? e.stack : e)
  process.exit(1)
})
