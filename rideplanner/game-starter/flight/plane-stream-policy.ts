// The plane's stream policy (E6): what to build where for a camera in the air with no route. The centre is the camera's
// ground point, the heading the camera's yaw; there is no route to walk, so `ahead` and `routeR1` stay empty, `walk` is
// null (the hold does nothing, stream-hold.ts) and `aheadM` is 90 s of flight. The rings follow the height band:
//   low  (target height <= 300 m): the bike's rings, R0 3x3 with its near detail, R1 out to 3 cells, the far rings;
//   high (above 300 m): no R0 at all (no trees, furniture or life to see from up there), R1 out to 4 cells, the far rings.
// The band is the vehicle's target height over the ground (the pilot's choice), not the eased height over the ground
// under it: the eased height wobbles around its target over every hill, and the plan would flip between the two ring
// sets each time. A climb past the line switches once; a 10 % margin keeps a pilot hovering on the line from flipping it.
// The caps are the route's tier rows (the ledger's numbers do not depend on how the camera moves). look() and restart()
// have nothing to do. One focus object, rewritten in place; the two ring sets are frozen constants: no allocation a frame.
// E7a: the loader's rule is the plane's own first band (plane-band.ts): the cell under the camera and those the first 3 s
// of flight at cruise cross, in this band's ring, plus the far rings' first horizon; 12 s is the last resort. The budget
// ramp reads nearestCold() (the first planned, undrawn band cell along the heading within the ramp's 2.5 km), the dev
// probe lookaheadInfo() and nextCell() (along the heading, not the route).
// ST1: with `predict` the focus carries a lead, PLANE_LEAD_S of flight at the speed now (capped at PLANE_LEAD_MAX_M): the
// stream builds along the path the plane flies first and asks for no R1 cell behind it (cell-plan.ts leadScore).
// GS1: with `r0NearM` the low band's R0 square shrinks to the cells the plane flies over or near: the own cell, the band and
// the neighbours its predicted path passes within PLANE_R0_NEAR_M of; the others are R1. A neighbour's near detail cost a
// second or more of build each, three a cell crossed, and at 600-1100 km/h it starved the cells ahead.

import { cellIndexOf, cellOf } from '@terrae/engine/streaming'
import { BEHIND_COS, HEADING_BIAS, R0_RADIUS, R1_RADIUS } from '@terrae/engine/streaming'
import { capsFor, type TierCaps } from '@terrae/engine/streaming'
import type { DetailTier } from '@terrae/engine'
import type { LocalProjection } from '@terrae/engine/streaming'
import { NEXT_CELL_M, NEXT_CELL_STEP_M, type NextCell, type PolicyLookahead, type StreamFocus, type StreamPolicy, type StreamRings } from '@terrae/engine'
import { RAMP_FAR_M } from '@terrae/engine'
import type { Pose } from '@terrae/engine'
import { cruiseFor } from './free-flight'
import { BandCells, READY_AHEAD_S } from './plane-band'
import { type ReadyCount, type ReadyRule, type ReadyView } from '@terrae/engine'

/** The line between the two bands, m over the ground (at or below it: the low band) */
export const PLANE_READY_TIMEOUT_MS = 12000
export const BAND_LINE_M = 300
/** Once high, the plan goes low again only under BAND_LINE_M * (1 - BAND_MARGIN) */
export const BAND_MARGIN = 0.1
/** The plane's lookahead: this many seconds of flight, m = speed * AHEAD_S */
export const PLANE_AHEAD_S = 90
/** E7a-2: the stream's budget a frame until the band stands (ReadyRule.loadMs: a loading screen, the game draws rarely), ms */
export const PLANE_LOAD_MS = 100
/** ST1: the lead, this many seconds of flight at the speed now */
export const PLANE_LEAD_S = 15
/** ST1: and never past the high band's reach (4 cells of 1.7 km at mid latitudes) */
export const PLANE_LEAD_MAX_M = 6000

/** GS1: in the low band an R0 neighbour is built only when the predicted path passes this close to it, m */
export const PLANE_R0_NEAR_M = 500

/** The low band: the bike's rings */
export const LOW_RINGS: Readonly<StreamRings> = Object.freeze({ r0: R0_RADIUS, r1: R1_RADIUS, headingBias: HEADING_BIAS, behindCos: BEHIND_COS, far: true, nearDetail: true })
/** The high band: R1 only, one ring wider */
export const HIGH_RINGS: Readonly<StreamRings> = Object.freeze({ r0: 0, r1: 4, headingBias: HEADING_BIAS, behindCos: BEHIND_COS, far: true, nearDetail: false })

export interface PlaneStreamOpts {
  proj: LocalProjection
  /** The vehicle's target height over the ground now, m (FreeFlightVehicle.targetAgl) */
  altitude: () => number
  /** The ledger rows, as the route policy's (`?w3ddiet=off`, `?w3dpop=off`) */
  diet: boolean
  pop: boolean
  /** ST1: build along the predicted path (false = `?w3dstream=off`: around the ground point, the old order) */
  predict?: boolean
  /** GS1: the low band's R0 neighbours only near the predicted path (cell-plan r0NearM; absent = `?w3dr0near=off`, all nine) */
  r0NearM?: number
}

/** The band for a target height, given the band in force (the margin only applies on the way down) */
export function bandFor(aglM: number, high: boolean): boolean {
  return high ? aglM > BAND_LINE_M * (1 - BAND_MARGIN) : aglM > BAND_LINE_M
}

export class PlaneStreamPolicy implements StreamPolicy {
  /** No route: the hold and the prefetch read this as "nothing to walk" */
  readonly walk = null
  private readonly f: StreamFocus
  private readonly proj: LocalProjection
  private readonly altitude: () => number
  private readonly diet: boolean
  private readonly pop: boolean
  private readonly predict: boolean
  private high: boolean
  /** The cell (one integer) of the last focus; -1 = none yet */
  private lastCell = -1
  /** The band list's version the stream last took */
  private bandVersion = -1
  /** E7a: the ready list (the band's cells) and the rule over it, made once */
  readonly band: BandCells
  private readonly rule: ReadyRule
  private readonly info: PolicyLookahead = { lookaheadM: 0, aheadCells: 0 }
  /** The low band's rings (LOW_RINGS, or with GS1's r0NearM a frozen copy made once) */
  private readonly low: Readonly<StreamRings>

  constructor(o: PlaneStreamOpts) {
    this.proj = o.proj
    this.altitude = o.altitude
    this.diet = o.diet
    this.pop = o.pop
    this.predict = o.predict ?? false
    this.low = o.r0NearM === undefined ? LOW_RINGS : Object.freeze({ ...LOW_RINGS, r0NearM: o.r0NearM })
    this.high = bandFor(o.altitude(), false)
    this.f = { x: 0, z: 0, heading: 0, ahead: [], routeR1: [], aheadM: 0, leadM: 0, fresh: false, walk: null }
    this.band = new BandCells(o.proj)
    this.rule = { timeoutMs: PLANE_READY_TIMEOUT_MS, horizon: true, loadMs: PLANE_LOAD_MS, count: (view, out) => this.countBand(view, out) }
  }

  /** True while the high band's rings are in force */
  get highBand(): boolean {
    return this.high
  }

  look(_pose: Pose, _ready: boolean): void {
    void _pose
    void _ready
  }

  /** The camera's ground point and yaw; `fresh` on the frame the centre moved into another cell (the empty lists go to the stream then) */
  focus(pose: Pose): StreamFocus {
    const f = this.f
    f.x = pose.pos.x
    f.z = pose.pos.z
    f.heading = pose.heading
    const speed = Number.isFinite(pose.speed) ? Math.max(0, pose.speed) : 0
    f.aheadM = speed * PLANE_AHEAD_S
    f.leadM = this.predict ? Math.min(speed * PLANE_LEAD_S, PLANE_LEAD_MAX_M) : 0
    const ci = cellIndexOf(f.x, f.z, this.proj)
    f.fresh = ci !== this.lastCell
    this.lastCell = ci
    this.high = bandFor(this.altitude(), this.high)
    // E7a-2: the band's cells go to the stream as the cells ahead (right after the own cell, as a route's do), so the
    // stream builds the cells the loader waits on first, not the 3x3 neighbour its heading bias would pick
    this.band.required(f.x, f.z, f.heading, cruiseFor(this.altitude()) * READY_AHEAD_S)
    if (this.band.version !== this.bandVersion) {
      this.bandVersion = this.band.version
      this.band.aheadInto(f.ahead)
      f.fresh = true
    }
    return f
  }

  restart(): void {}

  rings(): StreamRings {
    return this.high ? HIGH_RINGS : this.low
  }

  caps(tier: DetailTier): TierCaps {
    return capsFor(tier, this.diet, this.pop)
  }

  /** The plane's own first band, plus the horizon; the last resort at 12 s */
  readyRule(): ReadyRule {
    return this.rule
  }

  /** The first cold band cell along the heading at the last focus, within the lookahead and the ramp's reach */
  nearestCold(view: ReadyView): number {
    const f = this.f
    return this.band.nearestCold(view, f.x, f.z, f.heading, Math.min(f.aheadM, RAMP_FAR_M), this.high, this.rings().r0)
  }

  lookaheadInfo(): PolicyLookahead {
    this.info.lookaheadM = this.f.aheadM
    this.info.aheadCells = this.band.crossed
    return this.info
  }

  /** The first other cell along the heading within 100 m of (x, z) (a CellId is made then: the dev probe, not the frame) */
  nextCell(x: number, z: number, pose: Pose, out: NextCell): NextCell {
    const own = cellIndexOf(x, z, this.proj)
    const fx = Math.sin(pose.heading)
    const fz = -Math.cos(pose.heading)
    out.cell = null
    out.atM = 0
    for (let m = NEXT_CELL_STEP_M; m <= NEXT_CELL_M; m += NEXT_CELL_STEP_M) {
      if (cellIndexOf(x + fx * m, z + fz * m, this.proj) === own) continue
      out.cell = cellOf(x + fx * m, z + fz * m, this.proj)
      out.atM = m
      break
    }
    return out
  }

  /** The band at the last focus (focus() made the list: the ground point, the heading, 3 s of flight at the target height's cruise) */
  private countBand(view: ReadyView, out: ReadyCount): ReadyCount {
    return this.band.count(view, this.high, this.rings().r0, out)
  }
}
