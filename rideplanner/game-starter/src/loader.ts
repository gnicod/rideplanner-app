// GL1: when the world is loaded well enough to let the player in. The engine's own ReadyRule lets the game start once the
// plane's first band stands (a few cells and the first horizon); the game then flew into terrain, map data and far view
// still streaming in. This holds the game in 'loading' (the plane stands still, the stream keeps building around and ahead
// of it, as the pose carries the launch speed) until, all at once and for STABLE_MS in a row:
//   - no near cell is queued or building, and a cell is drawn under the points along the heading (the flight's first
//     ~15 s, the stream's lead);
//   - no data tile is being fetched or decoded;
//   - the far rings are built and the horizon has stood;
//   - the shader variants in the scene have compiled.
// The cap (CAP_MS from the page's start) lets the game start anyway: it can never hang. Pure TS (no DOM): the screen reads
// progress() and steps().

import type { WorldLoading, WorldV2DevProbe } from '@terrae/engine'
import type { FlightWorld } from '../flight'

/** The game starts anyway this long after the loader was made, ms */
export const LOAD_CAP_MS = 60000
/** All the conditions must hold this long in a row, ms */
export const LOAD_STABLE_MS = 1500
/** How often the world's loading() is read, ms */
const POLL_MS = 100

export interface LoadStep {
  label: string
  done: boolean
}

export type LoadBy = 'loaded' | 'cap'

export interface LoaderOptions {
  /** The distances along the heading that must have a drawn cell, km */
  aheadKm: readonly number[]
  capMs?: number
  stableMs?: number
}

export class WorldLoader {
  private readonly t0: number
  private readonly capMs: number
  private readonly stableMs: number
  private readonly aheadKm: readonly number[]
  private okSince = -1
  private lastPoll = -Infinity
  private best = 0
  private steps_: LoadStep[] = []
  private by_: LoadBy | null = null
  private doneAt_ = -1
  /** The fraction of the first-load work done, 0..1 (never goes back) */
  value = 0

  private readonly world: () => FlightWorld | null

  constructor(world: () => FlightWorld | null, now: number, o: LoaderOptions) {
    this.world = world
    this.t0 = now
    this.capMs = o.capMs ?? LOAD_CAP_MS
    this.stableMs = o.stableMs ?? LOAD_STABLE_MS
    this.aheadKm = o.aheadKm
  }

  /** Why the game was let in, null while it waits */
  get by(): LoadBy | null {
    return this.by_
  }

  /** Ms from the loader's start to the release, -1 while waiting */
  get loadedMs(): number {
    return this.doneAt_
  }

  steps(): readonly LoadStep[] {
    return this.steps_
  }

  /** Poll the world (every POLL_MS at most) and say whether the game may start. Once true it stays true */
  check(now: number): boolean {
    if (this.by_) return true
    if (now - this.lastPoll < POLL_MS) return false
    this.lastPoll = now
    const fw = this.world()
    if (!fw) return false
    const l = fw.loading()
    const dev = fw.world.dev?.() as WorldV2DevProbe | undefined
    const ahead = dev?.aheadRings ? dev.aheadRings(this.aheadKm) : this.aheadKm.map(() => 0)
    const drawn = ahead.filter((r) => r !== null).length
    this.evaluate(l, drawn, ahead.length)
    const ok = this.steps_.every((s) => s.done)
    if (ok) {
      if (this.okSince < 0) this.okSince = now
    } else this.okSince = -1
    const stable = this.okSince >= 0 ? Math.min(1, (now - this.okSince) / this.stableMs) : 0
    this.value = Math.max(this.value, Math.min(0.99, this.best * 0.9 + stable * 0.1))
    if (ok && stable >= 1) return this.release('loaded', now)
    if (now - this.t0 > this.capMs) return this.release('cap', now)
    return false
  }

  private release(by: LoadBy, now: number): boolean {
    this.by_ = by
    this.doneAt_ = Math.round(now - this.t0)
    this.value = 1
    return true
  }

  private evaluate(l: WorldLoading, drawn: number, aheadN: number): void {
    const near = l.cellsLive + l.cellsBuilding
    const cellsShare = near > 0 ? l.cellsLive / near : 0
    const aheadShare = aheadN > 0 ? drawn / aheadN : 1
    const tilesShare = l.tilesPending === 0 ? 1 : 0.4
    const farShare = (l.horizon ? 0.6 : 0) + (l.farBuilding ? 0 : 0.4)
    const shaderShare = l.shaders === 0 ? 1 : 0.4
    this.steps_ = [
      { label: 'Terrain around the start', done: l.cellsBuilding === 0 && l.cellsLive > 0 },
      { label: 'Ground along the flight path', done: drawn === aheadN },
      { label: 'Map data', done: l.tilesPending === 0 },
      { label: 'Far view and horizon', done: l.horizon && !l.farBuilding },
      { label: 'Shaders', done: l.shaders === 0 },
    ]
    // Cells carry the bar (their share grows as the queue is worked down); the rest are gates with partial credit
    const share = cellsShare * 0.5 + aheadShare * 0.2 + tilesShare * 0.1 + farShare * 0.1 + shaderShare * 0.1
    this.best = Math.max(this.best, share)
  }
}
