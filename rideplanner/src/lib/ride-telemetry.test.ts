import { describe, expect, it } from 'vitest'
import {
  FrameRing,
  LateTracker,
  TelemetryCollector,
  buildSample,
  errorEvent,
  telemetryEnabled,
  MAX_ERRORS_PER_RIDE,
  MAX_QUEUED_BATCHES,
  type TelemetrySample,
  type WorldReading,
} from './ride-telemetry'
import { captureSize, CaptureQueue } from '@terrae/engine/capture-canvas'

const meta = { rideKey: 'k', appVersion: 'v', device: 'ua', world: 'v2' as const }
const cells = (over: Partial<NonNullable<WorldReading['cells']>> = {}) => ({ own: '14/1/1', ownRing: 0, ahead: '14/1/2', aheadRing: 0, aheadM: 60, queued: 2, ...over })
const reading = (over: Partial<WorldReading> = {}): WorldReading => ({
  s: 1234.4,
  kph: 31.26,
  cells: cells(),
  stats: { live: 25, building: 3, lastBuildMs: 41.234, tickMs: { max: 7.77 } },
  render: { drawnTris: 900000, calls: 410, heapMb: 120.5, post: 'high' },
  tier: 'high',
  post: 'high',
  world: 'v2',
  ...over,
})
const sample = (t: number): TelemetrySample => buildSample(t, reading(), { p50: 16.6, p95: 20, max: 40 })

describe('frame ring', () => {
  it('gives p50, p95 and the longest gap, then starts over', () => {
    const r = new FrameRing()
    for (let i = 0; i < 99; i++) r.push(16)
    r.push(120)
    const s = r.take()
    expect(s).toMatchObject({ p50: 16, max: 120, n: 100 })
    expect(s.p95).toBe(16)
    expect(r.take().n).toBe(0)
  })

  it('ignores junk and keeps the newest when full', () => {
    const r = new FrameRing(3)
    ;[NaN, -1, 0, 1, 2, 3, 4].forEach((v) => r.push(v))
    expect(r.take().n).toBe(3)
  })
})

describe('buildSample', () => {
  it('rounds and carries every field the server logs read', () => {
    const s = sample(5.04)
    expect(s).toMatchObject({ t: 5, s: 1234, kph: 31.3, cell: '14/1/1', ownRing: 0, aheadCell: '14/1/2', aheadRing: 0, aheadM: 60, live: 25, queue: 2, building: 3, lastBuildMs: 41.2, maxTickMs: 7.8, frameP95: 20, drawnTris: 900000, calls: 410, heapMb: 120.5, tier: 'high', post: 'high', world: 'v2' })
  })

  it('has nulls, not zeros, where v1 knows nothing', () => {
    const s = buildSample(1, reading({ cells: null, stats: { live: 9, building: null, lastBuildMs: null, tickMs: { max: 3 } }, render: { tris: 5, calls: 6, heapMb: 0 }, world: 'v1' }), { p50: 1, p95: 2, max: 3 })
    expect(s).toMatchObject({ cell: null, ownRing: null, aheadM: null, building: null, lastBuildMs: null, drawnTris: 5, heapMb: null })
  })
})

describe('cell-late', () => {
  it('reports how long the rider own cell took to go live', () => {
    const l = new LateTracker()
    expect(l.update(0, cells({ ownRing: null }), 10)).toEqual([])
    expect(l.update(1000, cells({ ownRing: 1 }), 11)).toEqual([])
    const e = l.update(2500, cells({ ownRing: 0 }), 12.5)
    expect(e).toHaveLength(1)
    expect(e[0]).toMatchObject({ type: 'cell-late', cells: ['14/1/1'], role: 'own', distanceM: 0, liveAfterMs: 2500 })
  })

  it('watches the next cell only within 100 m and reports the closest distance', () => {
    const l = new LateTracker()
    expect(l.update(0, cells({ aheadRing: 2, aheadM: 140 }), 1)).toEqual([])
    l.update(1000, cells({ aheadRing: 2, aheadM: 90 }), 2)
    l.update(2000, cells({ aheadRing: 2, aheadM: 40 }), 3)
    const e = l.update(3000, cells({ aheadRing: 0, aheadM: 20 }), 4)
    expect(e[0]).toMatchObject({ role: 'ahead', cells: ['14/1/2'], distanceM: 40, liveAfterMs: 2000 })
  })

  it('reports a cell the rider reached or passed before it went live, with no live time', () => {
    const l = new LateTracker()
    l.update(0, cells({ ahead: '14/1/2', aheadRing: null, aheadM: 50 }), 1)
    const e = l.update(1000, cells({ own: '14/1/2', ownRing: null, ahead: '14/1/3', aheadRing: 0, aheadM: 70 }), 2)
    expect(e).toEqual([])
    const e2 = l.update(2000, cells({ own: '14/1/3', ownRing: 0, ahead: null, aheadRing: null, aheadM: 0 }), 3)
    expect(e2).toHaveLength(1)
    expect(e2[0]).toMatchObject({ cells: ['14/1/2'], liveAfterMs: null })
  })

  it('reports what is still not live when the ride ends', () => {
    const l = new LateTracker()
    l.update(0, cells({ ownRing: null }), 1)
    expect(l.finish(4000, 5)[0]).toMatchObject({ cells: ['14/1/1'], liveAfterMs: null, waitedMs: 4000 })
  })
})

describe('collector', () => {
  it('cuts batches at the server caps', () => {
    const c = new TelemetryCollector(meta)
    for (let i = 0; i < 130; i++) c.addSample(sample(i * 5))
    for (let i = 0; i < 70; i++) c.addEvent({ type: 'load', t: i })
    c.seal()
    expect(c.queue.map((b) => b.samples.length)).toEqual([60, 60, 10])
    expect(c.queue.map((b) => b.events.length)).toEqual([50, 20, 0])
    expect(c.pending).toBe(false)
  })

  it('keeps 50 batches at most and drops the oldest', () => {
    const c = new TelemetryCollector(meta)
    for (let i = 0; i < MAX_QUEUED_BATCHES + 5; i++) {
      c.addSample(sample(i))
      c.seal()
    }
    expect(c.queue).toHaveLength(MAX_QUEUED_BATCHES)
    expect(c.queue[0].samples[0].t).toBe(5)
    expect(c.dropped).toBe(5)
  })

  it('takes 20 errors per ride', () => {
    const c = new TelemetryCollector(meta)
    for (let i = 0; i < 30; i++) c.addEvent(errorEvent(i, `boom ${i}`, 'Error: x\n    at foo (a.js:1:1)'))
    c.addEvent({ type: 'load', t: 1 })
    c.seal()
    expect(c.queue[0].events.filter((e) => e.type === 'error')).toHaveLength(MAX_ERRORS_PER_RIDE)
    expect(c.queue[0].events.at(-1)?.type).toBe('load')
  })

  it('a mark carries the last 30 s of samples, the note and the picture', () => {
    const c = new TelemetryCollector(meta)
    for (let i = 1; i <= 10; i++) c.addSample(sample(i * 5))
    c.addMark(50, 'black box', 'QUJD')
    c.seal()
    const m = c.queue[0].marks[0]
    expect(m.note).toBe('black box')
    expect(m.jpegBase64).toBe('QUJD')
    expect(m.samples.map((s) => s.t)).toEqual([20, 25, 30, 35, 40, 45, 50])
  })

  it('a 30 s batch of six samples with a few events is a few KB', () => {
    const c = new TelemetryCollector({ ...meta, device: 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36' })
    for (let i = 1; i <= 6; i++) c.addSample(sample(i * 5))
    c.addEvent({ type: 'cell-late', t: 3, cells: ['14/8511/6012'], role: 'own', distanceM: 0, liveAfterMs: 2300 })
    c.seal()
    expect(JSON.stringify(c.queue[0]).length).toBeLessThan(4000)
  })
})

describe('telemetry switch', () => {
  it('follows the rider choice, else World v2', () => {
    expect(telemetryEnabled(null, true)).toBe(true)
    expect(telemetryEnabled(null, false)).toBe(false)
    expect(telemetryEnabled('off', true)).toBe(false)
    expect(telemetryEnabled('on', false)).toBe(true)
  })
})

describe('capture', () => {
  it('scales to 480 wide, never up', () => {
    expect(captureSize(1920, 1080)).toEqual({ w: 480, h: 270 })
    expect(captureSize(300, 600)).toEqual({ w: 300, h: 600 })
    expect(captureSize(0, 10)).toEqual({ w: 0, h: 0 })
  })

  it('waits for a frame, and clear() lets nobody wait for ever', async () => {
    const q = new CaptureQueue()
    const p = q.request()
    expect(q.pending).toBe(true)
    q.clear()
    expect(await p).toBeNull()
    expect(q.pending).toBe(false)
  })
})
