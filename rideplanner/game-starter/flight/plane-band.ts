// The plane's band cells (E7a): which cells a camera in the air needs drawn, and in which ring, before it may fly, and the
// loader's count over them (plane-stream-policy.ts exposes it as its ReadyRule). The plane has no route and no rider's 3x3
// to wait for; it waits for its OWN first band: the cell under the camera's ground point and the cells the first
// READY_AHEAD_S seconds of flight at cruise cross along the heading, in the ring the height selects (high band: drawn in any
// ring, it has no R0; low band: R0 within the R0 radius of the own cell, R1 beyond), plus the far rings' first horizon.
// `total` = those cells + 1 (the horizon), so `fly x/N` moves cell by cell.
// The budget ramp's side (E7a job 2): nearestCold() walks the heading out to the ramp's reach and returns the metres to the
// first cell the band needs, the stream has planned (queued or building) and has not drawn: the plane's "nearest cold route
// cell", so the stream takes the E5 ramp budget as a ride's does when a cold cell nears.
//
// The cells are read as cellIndexOf integers (math, no object); a key string is made once per cell index and kept in a small
// cache, so a frame allocates nothing while the plane stays over cells it has seen. Pure TS, no three.js.

import { cellFromKey, cellIndexOf, cellIndexX, cellIndexY, cellKeyOfIndex, type CellId } from '@terrae/engine/streaming'
import type { Ring } from '@terrae/engine/streaming'
import type { LocalProjection } from '@terrae/engine/streaming'
import type { ReadyCount, ReadyView } from '@terrae/engine'

/** The plane waits for the cells its first this-many seconds of flight cross, s */
export const READY_AHEAD_S = 3
/** The heading is sampled every this many metres for those cells, m */
export const READY_STEP_M = 20
/** The most cells the ready list holds (the own cell first) */
export const BAND_CELLS_MAX = 8
/** The key cache is dropped past this many cells (a long flight) */
const KEY_CACHE_MAX = 512
/** nearestCold() samples the heading every this many metres */
export const COLD_STEP_M = 100

export class BandCells {
  private readonly proj: LocalProjection
  /** The ready list: cell integers and keys, [0 .. n), the own cell first */
  private readonly idx = new Float64Array(BAND_CELLS_MAX)
  private readonly keys: string[] = []
  private n = 0
  private readonly keyCache = new Map<number, string>()
  /** The cells nearestCold() crossed (to the first cold one, or the reach), the dev probe's aheadCells */
  crossed = 0
  /** E7a-2: bumped when required() gives another list than the last call (the stream's queue takes it then) */
  version = 0

  constructor(proj: LocalProjection) {
    this.proj = proj
  }

  /** The cells in the ready list now */
  get size(): number {
    return this.n
  }

  /** The key of a cell integer, made once */
  keyOf(i: number): string {
    let k = this.keyCache.get(i)
    if (k === undefined) {
      if (this.keyCache.size >= KEY_CACHE_MAX) this.keyCache.clear()
      k = cellKeyOfIndex(i)
      this.keyCache.set(i, k)
    }
    return k
  }

  /** The cell integer under (x, z) */
  indexAt(x: number, z: number): number {
    return cellIndexOf(x, z, this.proj)
  }

  /** The ready list for a ground point, a heading (rad, 0 = north, clockwise) and a reach (m): the own cell, then the crossed */
  required(x: number, z: number, heading: number, reachM: number): number {
    const fx = Math.sin(heading)
    const fz = -Math.cos(heading)
    let n = 0
    let last = -1
    let changed = false
    for (let d = 0; n < BAND_CELLS_MAX; d += READY_STEP_M) {
      const at = d < reachM ? d : reachM
      const i = cellIndexOf(x + fx * at, z + fz * at, this.proj)
      if (i !== last) {
        let seen = false
        for (let k = 0; k < n && !seen; k++) seen = this.idx[k] === i
        if (!seen) {
          if (n >= this.n || this.idx[n] !== i) changed = true
          this.idx[n] = i
          this.keys[n] = this.keyOf(i)
          n++
        }
        last = i
      }
      if (at >= reachM) break
    }
    if (changed || n !== this.n) this.version++
    this.n = n
    return n
  }

  /** The ready list without the own cell, as CellIds into `out` (made when the list changed, not a frame) */
  aheadInto(out: CellId[]): CellId[] {
    out.length = 0
    for (let k = 1; k < this.n; k++) out.push(cellFromKey(this.keys[k]))
    return out
  }

  /** Metres to the first cell along the heading within `reachM` that the band needs, the stream plans and is not drawn; Infinity = none */
  nearestCold(view: ReadyView, x: number, z: number, heading: number, reachM: number, high: boolean, r0: number): number {
    const fx = Math.sin(heading)
    const fz = -Math.cos(heading)
    const own = cellIndexOf(x, z, this.proj)
    let last = -1
    let n = 0
    for (let d = 0; d <= reachM; d += COLD_STEP_M) {
      const i = d === 0 ? own : cellIndexOf(x + fx * d, z + fz * d, this.proj)
      if (i === last) continue
      last = i
      n++
      const k = this.keyOf(i)
      const ring = view.ringOfKey(k)
      if ((ring === null || ring > needRing(i, own, high, r0)) && view.planned(i, k)) {
        this.crossed = n
        return d === 0 ? 0 : d - COLD_STEP_M
      }
    }
    this.crossed = n
    return Infinity
  }

  /** The loader's count over the ready list (call required() first) and the horizon, into `out` */
  count(view: ReadyView, high: boolean, r0: number, out: ReadyCount): ReadyCount {
    const own = this.idx[0]
    let done = 0
    for (let k = 0; k < this.n; k++) {
      const ring = view.ringOfKey(this.keys[k])
      if (ring !== null && ring <= needRing(this.idx[k], own, high, r0)) done++
    }
    const horizon = view.horizon()
    out.done = done + (horizon ? 1 : 0)
    out.total = this.n + 1
    out.any = this.n > 0 && view.ringOfKey(this.keys[0]) !== null
    return out
  }
}

/** The ring a cell must be drawn in (or better: R0 < R1) for the band: any ring high up; low, R0 within `r0` cells of the own cell */
export function needRing(i: number, own: number, high: boolean, r0: number): Ring {
  if (high || r0 <= 0) return 1
  const d = Math.max(Math.abs(cellIndexX(i) - cellIndexX(own)), Math.abs(cellIndexY(i) - cellIndexY(own)))
  return d <= r0 ? 0 : 1
}
