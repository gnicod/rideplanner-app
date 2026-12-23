import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, stat, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common'
import { InjectQueue } from '@nestjs/bull'
import { METRICS } from '../metrics/metrics'
import { RoutesService } from '../routes/routes.service'
import { cellId, corridorCells, thinTrack, trackLength, type Cell, type TrackPoint } from './corridor'
import type { BakeRequestDto } from './world-cells.dto'
import {
  BAKE_MS_LIST,
  BLOB_VERSION,
  CORRIDOR_RADIUS,
  type BakeJobData,
  type BakeProgress,
  type CellIndexEntry,
  cellFile,
  indexKey,
  MAX_CORRIDOR_CELLS,
  MAX_TRACK_KM,
  MAX_TRACK_POINTS,
  WORLD_BAKE_JOB,
  WORLD_BAKE_QUEUE,
  WORLD_CELLS_REDIS,
} from './world-cells.constants'

/** The few Redis calls the module makes (ioredis satisfies it, the specs fake it) */
export interface CellsRedis {
  get(key: string): Promise<string | null>
  mget(...keys: string[]): Promise<Array<string | null>>
  exists(key: string): Promise<number>
  rpop(key: string): Promise<string | null>
}

/** The few queue calls the module makes (a Bull Queue satisfies it) */
export interface BakeJob {
  id: string | number
  data: BakeJobData
  failedReason?: string
  progress(): unknown
  getState(): Promise<string>
  remove(): Promise<void>
}
export interface BakeQueue {
  getJob(id: string): Promise<BakeJob | null>
  add(name: string, data: BakeJobData, opts: Record<string, unknown>): Promise<BakeJob>
  getWorkers(): Promise<unknown[]>
}

export type CellState = 'baked' | 'pending'
export interface PlannedCell extends Cell {
  state: CellState
}
export interface BakePlan {
  jobId: string
  /** The corridor in route order */
  cells: PlannedCell[]
}
export type BakeState = 'queued' | 'running' | 'done' | 'failed'
export interface BakeStatus {
  jobId: string
  state: BakeState
  done: number
  total: number
  msPerCell: number | null
  errors: string[]
}
export interface ServedCell {
  gz: Buffer
  etag: string
  bakedAt: number
}

type Auth0User = { auth0Id: string; email?: string; name?: string }

export const NO_WORKER_ERROR = 'no bake worker'
const SWEEP_MS = 10 * 60_000
/** A file this young may be a worker's write whose index entry is not there yet */
const SWEEP_GRACE_MS = 10 * 60_000
const DRAIN_MS = 15_000
const DRAIN_MAX = 1000

export const worldCellsDir = () => process.env.WORLD_CELLS_DIR || '/tmp/world-cells'

/** A corridor key: the ordered R0 cell ids and the blob version, hashed */
export function corridorKey(cells: readonly Cell[], version = BLOB_VERSION): string {
  return createHash('sha256')
    .update(`${cells.map(cellId).join(',')}|v${version}`)
    .digest('hex')
    .slice(0, 24)
}

@Injectable()
export class WorldCellsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorldCellsService.name)
  private timers: NodeJS.Timeout[] = []

  constructor(
    @Inject(WORLD_CELLS_REDIS) private readonly redis: CellsRedis,
    @InjectQueue(WORLD_BAKE_QUEUE) private readonly q: BakeQueue,
    private readonly routes: RoutesService,
  ) {}

  /** The disk cache (a spec points it at a temp dir) */
  dir = worldCellsDir()

  onModuleInit() {
    void mkdir(this.dir, { recursive: true }).catch(() => undefined)
    // Sweeper, bake-time drain: only in the API process, never in a spec
    this.timers = [
      setInterval(() => void this.sweep(), SWEEP_MS),
      setInterval(() => void this.drainBakeTimes(), DRAIN_MS),
    ]
    for (const t of this.timers) t.unref()
    setTimeout(() => void this.sweep(), 30_000).unref()
  }

  onModuleDestroy() {
    for (const t of this.timers) clearInterval(t)
  }

  /** The track a request names, thinned to what the bake takes */
  async trackOf(user: Auth0User, dto: BakeRequestDto): Promise<TrackPoint[]> {
    let track: TrackPoint[]
    if (dto.routeId) {
      const route = await this.routes.findOne(dto.routeId, user)
      track = (route.coordinates ?? []).map((c) => [c[0], c[1], c[2]] as TrackPoint)
    } else {
      track = dto.track ?? []
    }
    if (track.length < 2) throw new BadRequestException('the track needs at least 2 points')
    if (trackLength(track) > MAX_TRACK_KM * 1000)
      throw new BadRequestException(`the track is longer than ${MAX_TRACK_KM} km`)
    return thinTrack(track, MAX_TRACK_POINTS)
  }

  /** The corridor, which cells are baked, and the job (new, or the one already there) */
  async plan(user: Auth0User, dto: BakeRequestDto): Promise<BakePlan> {
    const track = await this.trackOf(user, dto)
    const cells = corridorCells(track, CORRIDOR_RADIUS)
    if (cells.length > MAX_CORRIDOR_CELLS)
      throw new BadRequestException(`the corridor has more than ${MAX_CORRIDOR_CELLS} cells`)
    const jobId = corridorKey(cells)
    const baked = await this.bakedSet(cells)
    const planned = cells.map((c) => ({ ...c, state: (baked.has(cellId(c)) ? 'baked' : 'pending') as CellState }))
    // Everything baked: nothing to do, and the cells say so
    if (baked.size < cells.length) {
      await this.ensureJob({
        key: jobId,
        version: BLOB_VERSION,
        track: track.map((p) => [p[0], p[1], p[2] ?? 0] as [number, number, number]),
        cells: cells.map((c) => ({ z: c.z, x: c.x, y: c.y })),
        radius: CORRIDOR_RADIUS,
      })
    }
    return { jobId, cells: planned }
  }

  /** A running, queued or done job is reused; a failed one, or a done one whose cells expired, is replaced */
  private async ensureJob(data: BakeJobData): Promise<void> {
    const old = await this.q.getJob(data.key)
    if (old) {
      const state = await old.getState()
      if (state === 'active' || state === 'waiting' || state === 'delayed' || state === 'paused') return
      await old.remove().catch(() => undefined)
    }
    await this.q.add(WORLD_BAKE_JOB, data, { jobId: data.key, attempts: 1, removeOnComplete: 500, removeOnFail: 100 })
  }

  private async bakedSet(cells: readonly Cell[]): Promise<Set<string>> {
    const out = new Set<string>()
    if (!cells.length) return out
    const found = await this.redis.mget(...cells.map((c) => indexKey(c.z, c.x, c.y)))
    found.forEach((v, i) => {
      if (v) out.add(cellId(cells[i]))
    })
    return out
  }

  async status(jobId: string): Promise<BakeStatus> {
    const job = await this.q.getJob(jobId)
    if (!job) throw new NotFoundException('no such bake job')
    const total = job.data.cells.length
    const done = (await this.bakedSet(job.data.cells)).size
    const progress = (typeof job.progress() === 'object' && job.progress() ? job.progress() : {}) as BakeProgress
    const errors = [...(progress.errors ?? [])]
    const raw = await job.getState()
    let state: BakeState
    if (raw === 'active') state = 'running'
    else if (raw === 'completed') {
      state = done >= total ? 'done' : 'failed'
      if (state === 'failed') errors.push('some baked cells have expired')
    } else if (raw === 'failed') {
      state = 'failed'
      if (job.failedReason) errors.push(job.failedReason)
    } else {
      // Waiting with nobody to take it: say so instead of leaving the client polling for ever
      state = 'queued'
      if ((await this.q.getWorkers().catch(() => [{}])).length === 0) {
        state = 'failed'
        errors.push(NO_WORKER_ERROR)
      }
    }
    return { jobId, state, done, total, msPerCell: progress.msPerCell ?? null, errors }
  }

  /** The gzip bytes of a baked cell, or null (never bakes) */
  async cell(z: number, x: number, y: number): Promise<ServedCell | null> {
    const raw = await this.redis.get(indexKey(z, x, y))
    if (!raw) return this.miss()
    let entry: CellIndexEntry
    try {
      entry = JSON.parse(raw) as CellIndexEntry
    } catch {
      return this.miss()
    }
    try {
      const gz = await readFile(join(this.dir, cellFile(z, x, y)))
      METRICS.worldCellsServed.inc({ result: 'hit' })
      return { gz, etag: `"w${BLOB_VERSION}-${entry.bytes}-${entry.bakedAt}"`, bakedAt: entry.bakedAt }
    } catch {
      return this.miss()
    }
  }

  private miss(): null {
    METRICS.worldCellsServed.inc({ result: 'miss' })
    return null
  }

  /** Deletes the files whose index entry expired, and sets the bytes gauge */
  async sweep(now = Date.now()): Promise<{ removed: number; bytes: number }> {
    let removed = 0
    let bytes = 0
    try {
      for (const v of await readdir(this.dir).catch(() => [] as string[])) {
        const m = /^v(\d+)$/.exec(v)
        if (!m) continue
        for (const z of await readdir(join(this.dir, v))) {
          for (const x of await readdir(join(this.dir, v, z))) {
            for (const f of await readdir(join(this.dir, v, z, x))) {
              const fm = /^(\d+)\.bin\.gz$/.exec(f)
              if (!fm) continue
              const path = join(this.dir, v, z, x, f)
              const st = await stat(path).catch(() => null)
              if (!st) continue
              const alive = await this.redis.exists(indexKey(Number(z), Number(x), Number(fm[1]), Number(m[1])))
              if (!alive && now - st.mtimeMs > SWEEP_GRACE_MS) {
                await unlink(path).catch(() => undefined)
                removed++
              } else bytes += st.size
            }
          }
        }
      }
      METRICS.worldCellsBytes.set(bytes)
    } catch (err) {
      this.logger.warn(`sweep failed: ${(err as Error).message}`)
    }
    return { removed, bytes }
  }

  /** The worker pushes the ms of each baked cell to a Redis list (its own registry is not scraped) */
  async drainBakeTimes(): Promise<number> {
    let n = 0
    try {
      for (; n < DRAIN_MAX; n++) {
        const v = await this.redis.rpop(BAKE_MS_LIST)
        if (v === null) break
        const ms = Number(v)
        if (Number.isFinite(ms) && ms >= 0) METRICS.worldCellsBake.observe(ms / 1000)
      }
    } catch (err) {
      this.logger.warn(`bake-time drain failed: ${(err as Error).message}`)
    }
    return n
  }
}
