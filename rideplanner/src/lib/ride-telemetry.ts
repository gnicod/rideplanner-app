// Ride telemetry (RT1): what the world is doing while a rider rides, sent to the backend so the
// problem can be investigated afterwards without a screenshot (black rectangles, a rider inside a
// cell that is not built yet, a forest of two trees). The pure parts live here and are tested; the
// hook (components/world3d/use-ride-telemetry.ts) feeds them from the world handle and sends them.
// The server side is backend/src/ride-telemetry/, read with the section "Reading ride telemetry"
// of backend/README.md.

export const SAMPLE_EVERY_MS = 5000
export const FLUSH_EVERY_MS = 30000
/** A cell on the route this close ahead counts for the cell-late check */
export const LATE_AHEAD_M = 100
/** Batches kept while offline (the oldest are dropped) */
export const MAX_QUEUED_BATCHES = 50
/** Server caps (backend/src/ride-telemetry/dto/ride-telemetry.dto.ts) */
export const MAX_SAMPLES_PER_BATCH = 60
export const MAX_EVENTS_PER_BATCH = 50
export const MAX_MARKS_PER_BATCH = 10
export const MARK_WINDOW_S = 30
export const MAX_ERRORS_PER_RIDE = 20
/** cell-late events per ride (a stuck stream would repeat them every second) */
export const MAX_LATE_PER_RIDE = 40

export const MARK_NOTES = ['black box', 'inside terrain', 'missing trees', 'other'] as const
export type MarkNote = (typeof MARK_NOTES)[number]

export interface TelemetrySample {
  /** Seconds since the ride started */
  t: number
  /** Metres along the route */
  s: number
  kph: number
  cell: string | null
  ownRing: number | null
  aheadCell: string | null
  aheadRing: number | null
  aheadM: number | null
  /** Cells drawn, cells not finished (building, revealing, queued), cells waiting in the queue */
  live: number | null
  queue: number | null
  building: number | null
  lastBuildMs: number | null
  maxTickMs: number | null
  frameP50: number
  frameP95: number
  maxGapMs: number
  drawnTris: number | null
  calls: number | null
  heapMb: number | null
  tier: string
  post: string | null
  world: 'v1' | 'v2'
}

export type TelemetryEvent = { type: string; t: number } & Record<string, unknown>

export interface TelemetryMark {
  t: number
  note: string
  samples: TelemetrySample[]
  jpegBase64?: string
}

export interface TelemetryBatch {
  rideKey: string
  appVersion: string
  device: string
  world: 'v1' | 'v2'
  samples: TelemetrySample[]
  events: TelemetryEvent[]
  marks: TelemetryMark[]
}

const round = (v: number, d = 1) => {
  const k = 10 ** d
  return Math.round(v * k) / k
}

/** Frame times (ms between two animation frames) of the last sample window */
export class FrameRing {
  private buf: number[] = []
  private readonly cap: number

  constructor(cap = 1200) {
    this.cap = cap
  }

  push(ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) return
    if (this.buf.length >= this.cap) this.buf.shift()
    this.buf.push(ms)
  }

  /** p50, p95 and the longest gap, then starts the window over */
  take(): { p50: number; p95: number; max: number; n: number } {
    const a = [...this.buf].sort((x, y) => x - y)
    this.buf = []
    if (!a.length) return { p50: 0, p95: 0, max: 0, n: 0 }
    const at = (q: number) => a[Math.min(a.length - 1, Math.floor(q * a.length))]
    return { p50: round(at(0.5)), p95: round(at(0.95)), max: round(a[a.length - 1]), n: a.length }
  }
}

/** What the world handle gives for one sample (every field optional: v1 has no cells) */
export interface WorldReading {
  s: number
  kph: number
  cells?: { own: string; ownRing: number | null; ahead: string | null; aheadRing: number | null; aheadM: number; queued?: number } | null
  stats?: { live: number; building: number | null; lastBuildMs: number | null; tickMs: { max: number } } | null
  render?: { drawnTris?: number; tris?: number; calls: number; heapMb: number; post?: string } | null
  tier: string
  post?: string | null
  world: 'v1' | 'v2'
}

export function buildSample(tSeconds: number, r: WorldReading, frames: { p50: number; p95: number; max: number }): TelemetrySample {
  const rr = r.render
  return {
    t: round(tSeconds),
    s: Math.round(r.s),
    kph: round(r.kph),
    cell: r.cells?.own ?? null,
    ownRing: r.cells ? r.cells.ownRing : null,
    aheadCell: r.cells?.ahead ?? null,
    aheadRing: r.cells ? r.cells.aheadRing : null,
    aheadM: r.cells && r.cells.ahead ? r.cells.aheadM : null,
    live: r.stats ? r.stats.live : null,
    queue: r.cells?.queued ?? null,
    building: r.stats ? r.stats.building : null,
    lastBuildMs: r.stats && r.stats.lastBuildMs !== null ? round(r.stats.lastBuildMs) : null,
    maxTickMs: r.stats ? round(r.stats.tickMs.max) : null,
    frameP50: frames.p50,
    frameP95: frames.p95,
    maxGapMs: frames.max,
    drawnTris: rr ? (rr.drawnTris ?? rr.tris ?? null) : null,
    calls: rr ? rr.calls : null,
    heapMb: rr && rr.heapMb > 0 ? rr.heapMb : null,
    tier: r.tier,
    post: r.post ?? rr?.post ?? null,
    world: r.world,
  }
}

interface LateOpen {
  since: number
  distanceM: number
  role: 'own' | 'ahead'
}

/**
 * cell-late: the rider's own cell, or the route's next cell within 100 m, is not drawn at R0
 * (ring 0). One event when it goes live (liveAfterMs) or when it stops mattering still not live
 * (liveAfterMs null: the rider rode past it, or into it). Call update() about once a second
 */
export class LateTracker {
  private open = new Map<string, LateOpen>()
  private emitted = 0

  update(nowMs: number, c: NonNullable<WorldReading['cells']>, tSeconds: number): TelemetryEvent[] {
    const out: TelemetryEvent[] = []
    const relevant = new Map<string, { ring: number | null; distanceM: number; role: 'own' | 'ahead' }>()
    relevant.set(c.own, { ring: c.ownRing, distanceM: 0, role: 'own' })
    if (c.ahead && c.aheadM <= LATE_AHEAD_M && !relevant.has(c.ahead)) relevant.set(c.ahead, { ring: c.aheadRing, distanceM: c.aheadM, role: 'ahead' })
    for (const [key, o] of relevant) {
      const late = o.ring !== 0
      const was = this.open.get(key)
      if (late && !was) this.open.set(key, { since: nowMs, distanceM: o.distanceM, role: o.role })
      else if (late && was) {
        was.distanceM = Math.min(was.distanceM, o.distanceM)
        if (o.role === 'own') was.role = 'own'
      } else if (!late && was) {
        this.open.delete(key)
        this.emit(out, tSeconds, key, was, nowMs - was.since)
      }
    }
    for (const [key, was] of [...this.open]) {
      if (relevant.has(key)) continue
      this.open.delete(key)
      this.emit(out, tSeconds, key, was, null)
    }
    return out
  }

  /** The ride ended with cells still not live */
  finish(nowMs: number, tSeconds: number): TelemetryEvent[] {
    const out: TelemetryEvent[] = []
    for (const [key, was] of this.open) this.emit(out, tSeconds, key, was, null, nowMs - was.since)
    this.open.clear()
    return out
  }

  private emit(out: TelemetryEvent[], t: number, key: string, o: LateOpen, liveAfterMs: number | null, waitedMs?: number): void {
    if (this.emitted >= MAX_LATE_PER_RIDE) return
    this.emitted++
    out.push({ type: 'cell-late', t: round(t), cells: [key], role: o.role, distanceM: Math.round(o.distanceM), liveAfterMs: liveAfterMs === null ? null : Math.round(liveAfterMs), ...(waitedMs !== undefined ? { waitedMs: Math.round(waitedMs) } : {}) })
  }
}

/** `{ message, stack }` of an error: the message and the first stack line, both short */
export function errorEvent(t: number, message: unknown, stack?: unknown): TelemetryEvent {
  const firstLine = typeof stack === 'string' ? (stack.split('\n').map((l) => l.trim()).find((l) => l.startsWith('at ') || l.includes('@')) ?? '') : ''
  return { type: 'error', t: round(t), message: String(message ?? '').slice(0, 200), at: firstLine.slice(0, 200) }
}

/**
 * Everything collected, cut into batches the server accepts. Samples, events and marks wait
 * here; seal() moves them into the send queue (at most 50 batches, the oldest dropped)
 */
export class TelemetryCollector {
  readonly queue: TelemetryBatch[] = []
  private samples: TelemetrySample[] = []
  private events: TelemetryEvent[] = []
  private marks: TelemetryMark[] = []
  /** Recent samples kept for the marks, whatever has been sealed already */
  private recent: TelemetrySample[] = []
  private errors = 0
  dropped = 0
  private readonly meta: { rideKey: string; appVersion: string; device: string; world: 'v1' | 'v2' }
  private readonly maxQueued: number

  constructor(meta: { rideKey: string; appVersion: string; device: string; world: 'v1' | 'v2' }, maxQueued = MAX_QUEUED_BATCHES) {
    this.meta = meta
    this.maxQueued = maxQueued
  }

  addSample(s: TelemetrySample): void {
    this.samples.push(s)
    this.recent.push(s)
    if (this.recent.length > MARK_WINDOW_S / (SAMPLE_EVERY_MS / 1000) + 2) this.recent.shift()
  }

  addEvent(e: TelemetryEvent): void {
    if (e.type === 'error') {
      if (this.errors >= MAX_ERRORS_PER_RIDE) return
      this.errors++
    }
    this.events.push(e)
  }

  addMark(t: number, note: string, jpegBase64?: string): void {
    const from = t - MARK_WINDOW_S
    const samples = this.recent.filter((s) => s.t >= from && s.t <= t + 0.001).slice(-12)
    this.marks.push({ t: round(t), note: note.slice(0, 32), samples, ...(jpegBase64 ? { jpegBase64 } : {}) })
  }

  get pending(): boolean {
    return this.samples.length + this.events.length + this.marks.length > 0
  }

  /** Cut what waits into batches (60 samples, 50 events, 10 marks each) and queue them */
  seal(): void {
    while (this.pending) {
      this.queue.push({
        ...this.meta,
        samples: this.samples.splice(0, MAX_SAMPLES_PER_BATCH),
        events: this.events.splice(0, MAX_EVENTS_PER_BATCH),
        marks: this.marks.splice(0, MAX_MARKS_PER_BATCH),
      })
    }
    while (this.queue.length > this.maxQueued) {
      this.queue.shift()
      this.dropped++
    }
  }
}

/** Where the rider's choice lives: 'on' / 'off'; unset follows the original V2 beta opt-in */
export const TELEMETRY_STORAGE_KEY = 'fp-ride-telemetry'

export function telemetryEnabled(stored: string | null, betaOptIn: boolean): boolean {
  if (stored === 'off') return false
  if (stored === 'on') return true
  return betaOptIn
}

/** Blob to the base64 the server stores (no data: prefix) */
export async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(s)
}

/** The rider's choice on this device (localStorage; blocked storage reads as the default) */
export function readTelemetryOn(betaOptIn: boolean): boolean {
  try {
    return telemetryEnabled(window.localStorage.getItem(TELEMETRY_STORAGE_KEY), betaOptIn)
  } catch {
    return betaOptIn
  }
}

export function writeTelemetryOn(on: boolean): boolean {
  try {
    window.localStorage.setItem(TELEMETRY_STORAGE_KEY, on ? 'on' : 'off')
    return true
  } catch {
    return false
  }
}
