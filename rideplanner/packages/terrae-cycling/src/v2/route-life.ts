// World v2 route life (job P5): the rules for what lives on and beside the rider's road, with no three.js so they are tested.
//
//  - CyclistSim: the ambient cyclists on our road. v1's pure rules (lib/world3d/ambient.ts: lanes, MIN_GAP_M, WINDOW_M, counts by
//    detail and season) run on the OVERLAY track, so a rider's y is the drawn road's height (bridge deck, cutting, tube all included:
//    the track y of a tunnel sample is lifted to the ground, see overlay-track.ts `drawn`).
import { CYCLISTS, cyclistCount, spawnCyclists, stepCyclists, type AmbientRider } from '../shared/ambient-riders'
import { laneSide } from '@terrae/engine/simulation'
import { steadySpeed } from '../shared/ride-speed'
import { bendLane } from '@terrae/engine/simulation'
import { gradeAt, tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { Season } from '@terrae/engine/simulation'
import { rng } from '@terrae/engine/streaming'

/** The rider sits this far over the road centre height (rider-rig, v1) */
export const CYCLIST_LIFT_M = 0.07

export interface CyclistPose {
  x: number
  y: number
  z: number
  /** Rotation about y so local +x faces the rider's travel */
  yaw: number
  /** Pitch with the road, radians */
  pitch: number
}

/**
 * Class-aware lateral lane offset (right-hand traffic convention; mirrored by `laneSide()`) for a road of half-width `half`:
 * - Returns `null` on singletrack / narrow cyclepaths (`half < 1.8 m`) so ambient cyclists never crowd a 2.4 m path.
 * - On wide roads that carry oncoming cars (`half >= 3.3 m`), oncoming cyclists ride their outer cycling strip (`-(half - 0.36)`)
 *   so oncoming cars (`[-(0.56 * half + 0.93), -(0.56 * half - 0.93)]`) pass cleanly inside them.
 * - On narrow residential streets (`half < 3 m`), lanes tuck inward (`half - 0.4 m`) away from kerbs and bollards.
 */
export function cyclistLaneForHalf(r: AmbientRider, half = 3): number | null {
  if (half < 1.8) return null
  if (half === 3) return r.lane
  if (r.dir < 0 && half >= 3.3) return Math.max(-4.2, -(half - 0.36))
  if (half < 3) return r.dir > 0 ? Math.min(r.lane, half - 0.4) : Math.max(r.lane, -(half - 0.45))
  return r.lane
}

/** Where a rider is drawn: its lane off the road's centre line (mirrored where traffic keeps left), on the track's own height */
export function cyclistPose(track: Track, r: AmbientRider, out: CyclistPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }, half = 3): CyclistPose {
  const p = trackAt(track, r.s)
  const [tx, tz] = tangentAt(track, r.s, 4)
  const baseLane = cyclistLaneForHalf(r, half) ?? r.lane
  const lane = bendLane(track, r.s, baseLane * laneSide())
  out.x = p.x - tz * lane
  out.y = p.y + CYCLIST_LIFT_M
  out.z = p.z + tx * lane
  out.yaw = Math.atan2(-(tz * r.dir), tx * r.dir)
  out.pitch = Math.atan(gradeAt(track, r.s) * r.dir)
  return out
}

export interface CyclistSimOptions {
  /** The detail tier's life density (1 = Low) */
  scale: number
  season: Season
  /** Route length when the sim starts and where the rider starts (metres along) */
  total: number
  startS: number
  kits: number
}

/** The ambient cyclists' state: v1's spawn and step on the overlay track, a race switch, and the season count */
export class CyclistSim {
  readonly riders: AmbientRider[]
  private readonly scale: number
  private readonly rand: () => number
  private n: number
  private on = true

  constructor(o: CyclistSimOptions) {
    this.scale = o.scale
    this.rand = rng(Math.round(o.total * 3 + 5))
    this.n = cyclistCount(o.scale, o.season)
    this.riders = spawnCyclists(o.total, o.startS, cyclistCount(o.scale, 'summer'), this.rand, o.kits)
    // Winter halves them from the start
    for (let i = this.n; i < this.riders.length; i++) this.riders[i].active = false
  }

  /** Ambient cyclists allowed now (off while a race is on: only racers ride then) */
  setOn(on: boolean): void {
    this.on = on
  }
  isOn(): boolean {
    return this.on
  }
  setSeason(s: Season): void {
    this.n = cyclistCount(this.scale, s)
    for (let i = this.n; i < this.riders.length; i++) this.riders[i].active = false
  }
  /** Riders that may be drawn now */
  allowed(): number {
    return this.on ? this.n : 0
  }
  /** The riders drawn this frame: active, inside the allowed count, none during a race */
  live(): AmbientRider[] {
    return this.on ? this.riders.slice(0, this.n) : []
  }
  step(dt: number, usS: number, usV: number, track: Track): void {
    if (track.n < 2) return
    stepCyclists(this.live(), usS, usV, track.total, dt, steadySpeed, (s) => gradeAt(track, s), this.rand)
  }
  count(): number {
    return this.live().filter((r) => r.active).length
  }
}

/** The most riders any tier draws (the instanced meshes' size) */
export const CYCLISTS_MAX = CYCLISTS.high
