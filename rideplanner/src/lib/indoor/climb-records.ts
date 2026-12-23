import { progressChanged } from '../progress-events'
import type { ClimbMark } from '../../../packages/terrae-cycling/riding'
import type { ElevationPoint } from '../../types'
import { interpolatePoint } from '../stages'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
type Mode = 'trainer' | 'practice'
type TimedClimb = ClimbMark & { key: string }
const STEPS = 20

// Sample the ridden line in order. A reverse pass, another road to the
// same summit or a different rider must never inherit this time.
export function timedClimbs(points: readonly ElevationPoint[], marks: readonly ClimbMark[], scope: string) {
  if (points.length < 2) return []
  return marks.filter(c => c.endS > c.startS && c.startS >= 0 && c.endS <= points.at(-1)!.distance + 1).map(c => {
    let h = 2166136261
    const mix = (x: number) => { h = Math.imul(h ^ x, 16777619) }
    for (const char of scope) mix(char.charCodeAt(0))
    const length = c.endS - c.startS
    mix(Math.round(length))
    for (let i = 0; i <= STEPS; i++) {
      const p = interpolatePoint(points, c.startS + i * length / STEPS)
      mix(Math.round(p.lng * 1e5))
      mix(Math.round(p.lat * 1e5))
    }
    return { ...c, key: 'rideplanner:climb:v1:' + (h >>> 0).toString(36) }
  })
}

export interface ClimbSplit {
  climb: TimedClimb
  left: number
  time: number | null
  ghostM?: number
  best: number | null
  delta: number | null
  finish: boolean
  record: boolean
  persistent: boolean
}

interface Tick {
  m: number
  now: number
  paused: boolean
  enabled: boolean
}

interface Attempt {
  climb: TimedClimb
  splits: number[]
  elapsed: number
  previous: number[] | null
}

// Interpolate the previous best at its recorded 5% stations, preserving
// faster and slower parts of the climb without retaining a full activity.
export function bestDistance(splits: number[], time: number, start: number, end: number) {
  if (time < 0 || time >= splits[STEPS] || splits.length !== STEPS + 1) return undefined
  let i = 1
  while (i < STEPS && splits[i] < time) i++
  const progress = (time - splits[i - 1]) / (splits[i] - splits[i - 1])
  return start + (end - start) * (i - 1 + progress) / STEPS
}

/** Seconds of active ride time at each 5% station. */
export class ClimbRecords {
  private last?: Tick
  private attempt?: Attempt
  private result?: { until: number; split: ClimbSplit }
  private bests = new Map<string, number[] | null>()
  private persistent: boolean
  private readonly storage: StorageLike | null
  private readonly mode: Mode

  private readonly suffix: string

  constructor(storage: StorageLike | null, mode: Mode, owner?: string) {
    this.suffix = owner ? ':' + encodeURIComponent(owner) : ''
    this.storage = storage
    this.mode = mode
    this.persistent = !!storage
  }

  private read(key: string, refresh = false) {
    const cached = this.bests.get(key)
    if (!refresh && cached !== undefined) return cached
    let best = cached ?? null
    try {
      const data: unknown = JSON.parse(this.storage?.getItem(key + ':' + this.mode + this.suffix) ?? 'null')
      if (Array.isArray(data) && data.length === STEPS + 1 && data[0] === 0 &&
          data.every((v, i) => Number.isFinite(v) && (!i || v > data[i - 1])) &&
          (!best || data[STEPS] < best[STEPS])) best = data
    } catch (error: unknown) {
      if (!(error instanceof SyntaxError)) this.persistent = false
    }
    this.bests.set(key, best)
    return best
  }

  sample(climbs: TimedClimb[], tick: Tick): ClimbSplit | null {
    const prev = this.last
    this.last = tick
    const { m, now } = tick
    const dt = prev ? (now - prev.now) / 1000 : 0
    const dm = prev ? m - prev.m : 0
    // Reject seeks, reversals, accelerated previews and background gaps.
    const valid = prev && tick.enabled && prev.enabled && dm >= 0 && dt >= 0 &&
      (prev.paused ? dm === 0 : dt <= 4 && dm <= Math.min(120, dt * 45 + 3))
    if (!valid) {
      this.attempt = undefined
      this.result = undefined
    }
    if (!tick.enabled) return null
    const previousClimb = this.attempt?.climb
    if (previousClimb && !climbs.some(c => c.key === previousClimb.key && c.startS === previousClimb.startS)) this.attempt = undefined
    const active = this.attempt
    if (active && prev && !prev.paused) {
      const { climb, splits } = active
      while (splits.length <= STEPS) {
        const station = climb.startS + (climb.endS - climb.startS) * splits.length / STEPS
        if (station > m || dm <= 0) break
        splits.push(active.elapsed + dt * (station - prev.m) / dm)
      }
      active.elapsed += dt
      if (splits.length === STEPS + 1) {
        const time = splits[STEPS]
        const best = this.read(climb.key, true)?.[STEPS] ?? null
        const record = best === null || time < best
        if (record) {
          this.bests.set(climb.key, splits)
          try {
            this.storage?.setItem(climb.key + ':' + this.mode + this.suffix, JSON.stringify(splits))
            progressChanged()
          } catch { this.persistent = false }
        }
        const split = { climb, time, best, record, finish: true, delta: best === null ? null : time - best,
          left: 0, persistent: this.persistent }
        this.result = { until: now + 12000, split }
        this.attempt = undefined
      }
    }
    const current = climbs.find(c => m >= c.startS && m < c.endS)
    if (!this.attempt && current && (m === current.startS || (valid && !prev.paused && prev.m <= current.startS && dt > 0))) {
      const elapsed = dm > 0 ? dt * (m - current.startS) / dm : 0
      const splits = [0]
      const fraction = (m - current.startS) / (current.endS - current.startS)
      while (splits.length <= fraction * STEPS) splits.push(elapsed * splits.length / (fraction * STEPS))
      this.attempt = { climb: current, elapsed, splits, previous: this.read(current.key) }
      this.result = undefined
    }
    if (this.result && now < this.result.until) return this.result.split
    const run = this.attempt
    const climb = run?.climb ?? climbs.find(c => c.startS > m && c.startS <= m + 120)
    if (!climb) return null
    const best = run?.previous ?? this.read(climb.key)
    const i = (run?.splits.length ?? 1) - 1
    const ghostM = run && best ? bestDistance(best, run.elapsed, climb.startS, climb.endS) : undefined
    return { climb, ghostM, left: run ? climb.endS - m : climb.startS - m, time: run?.elapsed ?? null,
      best: best?.[STEPS] ?? null, delta: run && best && i > 0 ? run.splits[i] - best[i] : null,
      finish: false, record: false, persistent: this.persistent }
  }
}
