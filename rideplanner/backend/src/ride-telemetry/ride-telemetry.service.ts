import { createHash } from 'crypto'
import { BadRequestException, Injectable, Logger, NotFoundException, PayloadTooLargeException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { LessThan, Repository } from 'typeorm'
import { RideTelemetryBatch, TelemetryMark } from './entities/ride-telemetry-batch.entity'
import { MAX_BODY_BYTES, RideTelemetryDto } from './dto/ride-telemetry.dto'
import { METRICS } from '../metrics/metrics'

export const RETENTION_DAYS = 30
const RETENTION_CHECK_MS = 60 * 60 * 1000

/** Prometheus label values: a closed list, anything else counts as `other` (no unbounded labels) */
const EVENT_TYPES = [
  'cell-late',
  'hold',
  'quality-step',
  'load',
  'error',
  'context-lost',
  'visibility',
  'finish',
  'mark',
]

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** First 8 hex chars of sha256(sub): enough to group one rider's lines, no way back to the account */
export function userHash(sub: string): string {
  return createHash('sha256').update(sub).digest('hex').slice(0, 8)
}

/**
 * Ride telemetry (RT1): what the phone saw while the rider rode, readable afterwards from the
 * pod logs (one grep-able line per batch, per event, per mark), Prometheus (counters, a p95
 * gauge) and Postgres (GET /ride-telemetry/recent). Owner only, retention 30 days
 */
@Injectable()
export class RideTelemetryService {
  private readonly logger = new Logger('RideTelemetry')
  private lastRetentionAt = 0

  constructor(
    @InjectRepository(RideTelemetryBatch)
    private readonly repo: Repository<RideTelemetryBatch>,
  ) {}

  /** The one line per batch: `[ride-telemetry] user=… ride=… v=… world=… n=… ev=type:count,… p95=… tris=… late=…` */
  batchLine(userSub: string, dto: RideTelemetryDto): string {
    const counts = new Map<string, number>()
    for (const e of dto.events) counts.set(String(e.type), (counts.get(String(e.type)) ?? 0) + 1)
    if (dto.marks?.length) counts.set('mark', (counts.get('mark') ?? 0) + dto.marks.length)
    const ev = [...counts].map(([k, n]) => `${k}:${n}`).join(',') || '-'
    const p95s = dto.samples.map((s) => num(s.frameP95)).filter((v): v is number => v !== null)
    const tris = dto.samples.map((s) => num(s.drawnTris)).filter((v): v is number => v !== null)
    const p95 = p95s.length ? Math.round(Math.max(...p95s) * 10) / 10 : '-'
    const late = counts.get('cell-late') ?? 0
    return (
      `[ride-telemetry] user=${userHash(userSub)} ride=${dto.rideKey} v=${dto.appVersion} world=${dto.world} ` +
      `n=${dto.samples.length} ev=${ev} p95=${p95} tris=${tris.length ? Math.max(...tris) : '-'} late=${late}`
    )
  }

  async create(userSub: string, dto: RideTelemetryDto): Promise<{ id: string; marks: string[] }> {
    if (Buffer.byteLength(JSON.stringify(dto)) > MAX_BODY_BYTES) throw new PayloadTooLargeException()
    if (dto.events.some((e) => typeof e.type !== 'string' || e.type.length === 0 || e.type.length > 32)) {
      throw new BadRequestException('every event needs a type of 1 to 32 characters')
    }
    const marks: TelemetryMark[] = (dto.marks ?? []).map((m) => ({
      t: m.t,
      note: m.note,
      samples: m.samples,
      ...(m.jpegBase64 ? { jpegBase64: m.jpegBase64 } : {}),
    }))
    const row = await this.repo.save(
      this.repo.create({
        userSub,
        rideKey: dto.rideKey,
        appVersion: dto.appVersion,
        device: dto.device,
        world: dto.world,
        samples: dto.samples,
        events: dto.events,
        marks,
      }),
    )

    this.logger.log(this.batchLine(userSub, dto))
    const who = userHash(userSub)
    for (const e of dto.events) {
      this.logger.log(
        `[ride-telemetry:event] ${JSON.stringify({ user: who, ride: dto.rideKey, world: dto.world, ...e })}`,
      )
    }
    const markIds = marks.map((_, i) => `${row.id}-${i}`)
    marks.forEach((m, i) => {
      const last = m.samples[m.samples.length - 1] ?? {}
      this.logger.log(
        `[ride-telemetry:mark] ${JSON.stringify({
          user: who,
          ride: dto.rideKey,
          world: dto.world,
          id: markIds[i],
          t: m.t,
          note: m.note,
          jpegBytes: m.jpegBase64 ? Math.floor((m.jpegBase64.length * 3) / 4) : 0,
          last,
        })}`,
      )
    })

    METRICS.rideTelemetryBatches.inc({ world: dto.world })
    for (const e of dto.events)
      METRICS.rideTelemetryEvents.inc({ type: EVENT_TYPES.includes(String(e.type)) ? String(e.type) : 'other' })
    if (marks.length) METRICS.rideTelemetryEvents.inc({ type: 'mark' }, marks.length)
    const lastP95 = [...dto.samples]
      .reverse()
      .map((s) => num(s.frameP95))
      .find((v) => v !== null)
    if (lastP95 !== undefined && lastP95 !== null) METRICS.rideTelemetryFrameP95.set({ world: dto.world }, lastP95)

    void this.purgeOld()
    return { id: row.id, marks: markIds }
  }

  /** The rider's own latest batches, without the images (a mark only says how big its image is) */
  async recent(userSub: string, limit = 20) {
    const take = Math.min(Math.max(Math.floor(limit) || 20, 1), 100)
    const rows = await this.repo.find({ where: { userSub }, order: { createdAt: 'DESC' }, take })
    return rows.map((r) => ({
      id: r.id,
      rideKey: r.rideKey,
      appVersion: r.appVersion,
      device: r.device,
      world: r.world,
      createdAt: r.createdAt,
      samples: r.samples,
      events: r.events,
      marks: r.marks.map((m, i) => ({
        id: `${r.id}-${i}`,
        t: m.t,
        note: m.note,
        samples: m.samples,
        jpegBytes: m.jpegBase64 ? Math.floor((m.jpegBase64.length * 3) / 4) : 0,
      })),
    }))
  }

  /** `<batch uuid>-<index>`: a mark of someone else's batch is a 404, like a missing one */
  async markJpeg(userSub: string, markId: string): Promise<Buffer> {
    const m = /^([0-9a-f-]{36})-(\d{1,2})$/i.exec(markId)
    if (!m) throw new NotFoundException()
    const row = await this.repo.findOne({ where: { id: m[1], userSub } })
    const b64 = row?.marks?.[Number(m[2])]?.jpegBase64
    if (!b64) throw new NotFoundException()
    return Buffer.from(b64, 'base64')
  }

  /** No scheduler in this backend: at most once an hour per pod, after an insert */
  async purgeOld(now = Date.now()): Promise<void> {
    if (now - this.lastRetentionAt < RETENTION_CHECK_MS) return
    this.lastRetentionAt = now
    try {
      await this.repo.delete({ createdAt: LessThan(new Date(now - RETENTION_DAYS * 86_400_000)) })
    } catch (e) {
      this.logger.warn(`retention failed: ${(e as Error).message}`)
    }
  }
}
