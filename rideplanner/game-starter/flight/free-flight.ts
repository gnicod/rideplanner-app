// Free flight (E6): the engine's second Vehicle. No track and no physics: the input is a yaw rate, a ground speed and a
// climb, and the vehicle flies itself forward at a height above the ground it reads under it. The ground is the live
// cells' (GroundQuery.heightAt: the drawn terrain, else their DEM), else the DEM of a cell the stream holds data for
// (`demAt`), else the last height that was good: a plane over a hole keeps its height instead of diving into it. The
// height follows the ground with a ~2 s time constant (a ridge lifts the plane over a second or two, not in one frame)
// and never goes below 30 m over it. The speed defaults from the height: 40 m/s at 300 m, 120 m/s at 1500 m, so the
// ground moves across the screen at about the same angular rate. The position is held within 60 km of the session
// origin (the session frame's float precision and the far rings' DEM reach); `clamped` says so while it holds.
//
// The pose is the camera's: pos is the eye, heading the yaw, pitch the look pitch (nose-up positive), fwd from the
// heading, s = 0 and grade = 0 (off any track). One pose object, rewritten in place: a step allocates nothing.
// Pure TS, no three.js.

import type { Pose, Vehicle, VehicleGround, VehicleInput } from '@terrae/engine'
import { restPose } from '@terrae/engine'

/** Fastest yaw, rad/s (steer = 1) */
export const YAW_RATE_MAX = (45 * Math.PI) / 180
/** The height above the ground follows its target with this time constant, s */
export const ALT_TAU_S = 2
/** Never lower than this over the ground, m */
export const MIN_AGL_M = 30
/** Highest target height over the ground, m */
export const MAX_AGL_M = 6000
/** Climb rate at climb = 1, m/s (the target height moves by this much a second) */
export const CLIMB_RATE_MS = 60
/** The default ground speed: SPEED_LO at ALT_LO, SPEED_HI at ALT_HI, linear between, held outside */
export const ALT_LO_M = 300
export const ALT_HI_M = 1500
export const SPEED_LO_MS = 40
export const SPEED_HI_MS = 120
/** The speed reaches its target with this time constant, s */
export const SPEED_TAU_S = 1
/** Deceleration at brake = 1, m/s² */
export const FLY_BRAKE_MS2 = 40
/** The position stays within this distance of the session origin, m */
export const CLAMP_M = 60_000
/** The look pitch is held between these, rad (down is negative) */
export const PITCH_MIN = (-80 * Math.PI) / 180
export const PITCH_MAX = (30 * Math.PI) / 180

/** The default look pitch: 12 degrees down (the ground ahead in the lower half, the horizon in the upper third) */
export const DEFAULT_PITCH = (-12 * Math.PI) / 180

/** The flight's input: the bike's fields plus a climb and the look pitch */
export interface FlightInput extends VehicleInput {
  /** -1 .. 1: the target height falls / rises at up to CLIMB_RATE_MS */
  climb: number
  /** The look pitch, rad (nose-up positive), held to PITCH_MIN .. PITCH_MAX */
  pitchLook: number
}

/** A flight input that flies straight and level at the default speed, looking a little down */
export function flightInput(pitchLook = DEFAULT_PITCH): FlightInput {
  return { power: 0, brake: 0, steer: 0, cruise: null, climb: 0, pitchLook }
}

/** The default ground speed at a height over the ground, m/s */
export function cruiseFor(aglM: number): number {
  const t = (aglM - ALT_LO_M) / (ALT_HI_M - ALT_LO_M)
  const k = t < 0 ? 0 : t > 1 ? 1 : t
  return SPEED_LO_MS + (SPEED_HI_MS - SPEED_LO_MS) * k
}

export interface FreeFlightOpts {
  /** The target height over the ground, m (the ?w3dfly value) */
  altitudeM: number
  /** The DEM of the cells the stream holds data for (NaN where it holds none): the second source of the ground */
  demAt?: (x: number, z: number) => number
  /** Where the clamp's circle is centred (the session origin: 0, 0) */
  originX?: number
  originZ?: number
  /** The ground height to start from before any ground was read, m */
  groundY?: number
}

export class FreeFlightVehicle implements Vehicle {
  /** The one pose (pose() returns it) */
  readonly live: Pose = restPose(0)
  /** The target height over the ground, m (climb moves it) */
  targetAgl: number
  /** The ground under the vehicle as of the last step (the last good one over a hole), m */
  groundY: number
  /** True while the 60 km clamp holds the position */
  clamped = false
  /** Where the last ground height came from: 2 = live cells, 1 = the DEM, 0 = the last good one */
  groundSrc: 0 | 1 | 2 = 0
  private readonly demAt: ((x: number, z: number) => number) | null
  private readonly ox: number
  private readonly oz: number

  constructor(o: FreeFlightOpts) {
    this.targetAgl = clampAgl(o.altitudeM)
    this.demAt = o.demAt ?? null
    this.ox = o.originX ?? 0
    this.oz = o.originZ ?? 0
    this.groundY = Number.isFinite(o.groundY) ? (o.groundY as number) : 0
    const p = this.live
    p.pos.y = this.groundY + this.targetAgl
    p.pitch = DEFAULT_PITCH
    p.speed = cruiseFor(this.targetAgl)
    this.setHeading(0)
  }

  /** The height over the ground now, m */
  get agl(): number {
    return this.live.pos.y - this.groundY
  }

  /** Take-off: put the vehicle at (x, z) on this heading, at the target height over `groundY` (no easing) */
  place(x: number, z: number, heading: number, groundY: number): void {
    const p = this.live
    p.pos.x = x
    p.pos.z = z
    if (Number.isFinite(groundY)) this.groundY = groundY
    p.pos.y = this.groundY + this.targetAgl
    p.speed = cruiseFor(this.targetAgl)
    this.setHeading(heading)
    this.clampPos()
  }

  step(dt: number, input: VehicleInput, ground: VehicleGround): void {
    const p = this.live
    if (!(dt > 0)) return
    const fi = input as Partial<FlightInput>
    // Yaw
    const steer = clamp1(input.steer)
    this.setHeading(p.heading + steer * YAW_RATE_MAX * dt)
    // Pitch: the look the input holds
    const pl = fi.pitchLook
    if (typeof pl === 'number' && Number.isFinite(pl)) p.pitch = pl < PITCH_MIN ? PITCH_MIN : pl > PITCH_MAX ? PITCH_MAX : pl
    // Climb moves the target height
    const climb = typeof fi.climb === 'number' ? clamp1(fi.climb) : 0
    if (climb !== 0) this.targetAgl = clampAgl(this.targetAgl + climb * CLIMB_RATE_MS * dt)
    // Speed: the brake slows to a stop, else the speed eases to the cruise (the input's, or the height's default)
    const brake = input.brake > 0 ? Math.min(1, input.brake) : 0
    if (brake > 0) p.speed = Math.max(0, p.speed - FLY_BRAKE_MS2 * brake * dt)
    else {
      const want = input.cruise !== null && Number.isFinite(input.cruise) ? Math.max(0, input.cruise) : cruiseFor(this.targetAgl)
      p.speed += (want - p.speed) * (1 - Math.exp(-dt / SPEED_TAU_S))
    }
    // Move along the heading, then hold within the clamp circle
    p.pos.x += p.fwd.x * p.speed * dt
    p.pos.z += p.fwd.z * p.speed * dt
    this.clampPos()
    // The ground under the new position, the height eased to the target over it, the floor
    this.readGround(ground, p.pos.x, p.pos.z)
    const want = this.groundY + this.targetAgl
    p.pos.y += (want - p.pos.y) * (1 - Math.exp(-dt / ALT_TAU_S))
    const floor = this.groundY + MIN_AGL_M
    if (p.pos.y < floor) p.pos.y = floor
  }

  pose(): Pose {
    return this.live
  }

  private readGround(ground: VehicleGround, x: number, z: number): void {
    const h = ground.heightAt(x, z)
    if (Number.isFinite(h)) {
      this.groundY = h
      this.groundSrc = 2
      return
    }
    const d = this.demAt ? this.demAt(x, z) : NaN
    if (Number.isFinite(d)) {
      this.groundY = d
      this.groundSrc = 1
      return
    }
    this.groundSrc = 0
  }

  private setHeading(h: number): void {
    const p = this.live
    const tau = 2 * Math.PI
    p.heading = ((h % tau) + tau) % tau
    p.fwd.x = Math.sin(p.heading)
    p.fwd.z = -Math.cos(p.heading)
    p.grade = 0
    p.s = 0
  }

  private clampPos(): void {
    const p = this.live
    const dx = p.pos.x - this.ox
    const dz = p.pos.z - this.oz
    const d = Math.hypot(dx, dz)
    this.clamped = d > CLAMP_M
    if (!this.clamped) return
    const k = CLAMP_M / d
    p.pos.x = this.ox + dx * k
    p.pos.z = this.oz + dz * k
  }
}

function clamp1(v: number): number {
  return !Number.isFinite(v) ? 0 : v < -1 ? -1 : v > 1 ? 1 : v
}

function clampAgl(m: number): number {
  return !Number.isFinite(m) ? ALT_LO_M : m < MIN_AGL_M ? MIN_AGL_M : m > MAX_AGL_M ? MAX_AGL_M : m
}
