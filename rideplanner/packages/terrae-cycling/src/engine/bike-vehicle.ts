// The bike (E1): a rider on a route. It owns the rider's physics inputs (weight, CdA, Crr), power -> Newtonian
// integration (shared/ride-speed.ts), surface rolling resistance, automatic corner braking, manual braking, and the
// along-track integration up to the route end. Where that puts the rider in the world is the track follower's job
// (track-follower.ts).
import { ASPHALT_CRR, TrackFollower, idleInput, restPose, type Pose, type Track, type TrackGround, type Vehicle, type VehicleInput } from '@terrae/engine/simulation'
import { buildCornerTable, cornerCapAt, curvatureFromTrack, type CornerTable } from '../shared/corners'
import { DEFAULT_POWER_W, DEFAULT_SPEED_RIDER, MAX_RIDE_SPEED_MS, stepSpeed, type SpeedRider } from '../shared/ride-speed'

/** A full brake takes this much speed off per second (about 0.4 g, a road bike's hard stop) */
export const BRAKE_DECEL_MS2 = 4
/** The speed a ride starts and restarts at (a rolling start, as v1) */
export const START_SPEED_MS = 4

/** The bike's input at the planner's default power (a ride before the trainer or the slider says otherwise) */
export function bikeInput(): VehicleInput {
  return idleInput(DEFAULT_POWER_W)
}

export class BikeVehicle implements Vehicle {
  /** The rider's weight, CdA and Crr on asphalt (the profile on every power reading) */
  rider: SpeedRider = DEFAULT_SPEED_RIDER
  /** True after a step that reached the route end (the speed is 0 then) */
  ended = false
  /** What the last step rode at, before the end stop zeroed the speed: the rig's legs and wheels turn with it */
  readonly ridden = { speed: 0, grade: 0 }
  /**
   * The bike's one pose object (what pose() returns): s and speed always current, the spatial fields as of the last pose().
   * Readers between frames (a seek, a swap, the dev hooks) hold it instead of calling pose() again.
   */
  readonly live: Pose
  /** Reusable rider scratch object per step (avoids per-frame allocations) */
  private readonly onSurface: SpeedRider = { ...DEFAULT_SPEED_RIDER }
  /** Cached corner speed envelope for the current track */
  private corners: CornerTable | null = null
  private cornersTrack: Track | null = null
  private cornersN = -1
  private cornersTotal = -1

  readonly follower: TrackFollower

  constructor(follower: TrackFollower, s: number, speed = START_SPEED_MS) {
    this.follower = follower
    this.live = restPose(s)
    this.live.speed = speed
  }

  step(dt: number, input: VehicleInput, ground: TrackGround): void {
    const p = this.live
    const gr = ground.gradeAt(p.s)
    // The rider's Crr is for asphalt: gravel, cobbles and dirt roll harder by their ratio
    const crrK = ground.crrAt(p.s) / ASPHALT_CRR
    const r = this.rider
    let v: number
    if (input.cruise !== null) {
      v = input.cruise
    } else {
      const cornerCap = this.cornerCap(p.s)
      const vmax = r.vmax !== undefined
        ? Math.min(r.vmax, cornerCap)
        : cornerCap < MAX_RIDE_SPEED_MS - 0.05 ? cornerCap : undefined
      const sr = this.stepRider(crrK, vmax)
      v = stepSpeed(p.speed, input.power, gr, dt, sr)
    }
    if (input.brake > 0) v = Math.max(0, v - input.brake * BRAKE_DECEL_MS2 * dt)
    const total = this.follower.total
    p.s = Math.min(total, p.s + v * dt)
    this.ridden.speed = v
    this.ridden.grade = gr
    this.ended = p.s >= total
    p.speed = this.ended ? 0 : v
  }

  /** The pose at the current s (spatial fields refreshed from the track; the same object every call) */
  pose(): Pose {
    this.follower.place(this.live)
    return this.live
  }

  /** Put the rider at metres m (clamped to the route) */
  seek(m: number): void {
    this.live.s = this.follower.clamp(m)
  }

  setSpeed(v: number): void {
    this.live.speed = v
  }

  private cornerCap(s: number): number {
    const track = this.follower.track
    if (track !== this.cornersTrack || track.n !== this.cornersN || track.total !== this.cornersTotal) {
      this.cornersTrack = track
      this.cornersN = track.n
      this.cornersTotal = track.total
      this.corners = buildCornerTable(track.total, curvatureFromTrack(track, 0, track.total), MAX_RIDE_SPEED_MS)
    }
    return cornerCapAt(this.corners, s, false, 1, MAX_RIDE_SPEED_MS)
  }

  private stepRider(crrK: number, vmax: number | undefined): SpeedRider {
    const r = this.rider
    if (crrK === 1 && vmax === r.vmax) return r
    const o = this.onSurface
    o.weightKg = r.weightKg
    o.cda = r.cda
    o.crr = r.crr * crrK
    o.vmax = vmax
    return o
  }
}
