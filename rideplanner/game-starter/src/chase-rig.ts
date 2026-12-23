// ChaseRig: the camera behind and above the plane. The eye trails the plane's heading and climb with a short lag (a turn
// swings the plane across the screen, then the camera catches up), banks half as much as the plane, and never goes under
// the ground. After a crash it cuts to a view of the wreck from behind and above. Writes the engine's FlightView (lib/world-engine/flight-rig).

import type { Pose } from '@terrae/engine'
import type { FlightView } from '../flight'
import { MAX_SPEED, BOOST_SPEED, type ArcadePlane } from './arcade-plane'

/** Behind and above the plane, m; the look point this far ahead of it, m */
export const CHASE_BACK_M = 24
export const CHASE_UP_M = 6
export const LOOK_AHEAD_M = 40
/** The eye's yaw and pitch follow the plane's with this time constant, s; the camera banks this share of the plane's bank */
export const CHASE_TAU_S = 0.35
export const BANK_SHARE = 0.45
/** After a crash: the eye this far behind the wreck, m, and this far over it (or the ground there), m */
export const WRECK_BACK_M = 45
export const WRECK_UP_M = 16
/** The eye stays this far over the ground, m */
export const EYE_FLOOR_M = 3
/** Speed feel: past full throttle the view widens from FOV to FOV_FAST (degrees) and the eye drops back up to this much more, m */
export const FOV = 60
export const FOV_FAST = 80
export const BACK_FAST_M = 6
/** The camera shakes this much at boost top speed, m */
export const SHAKE_M = 0.05

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export class ChaseRig {
  private yaw = 0
  private pitch = 0
  private bank = 0
  private t = -1
  /** 0 at full throttle or slower, 1 at boost top speed (eased) */
  private rush = 0
  private readonly plane: ArcadePlane

  constructor(plane: ArcadePlane) {
    this.plane = plane
  }

  /** Snap behind the plane (spawn, respawn) */
  snap(): void {
    this.t = -1
  }

  aim(pose: Pose, out: FlightView): void {
    const plane = this.plane
    const p = pose.pos
    if (plane.crashed && this.t >= 0) {
      // A cut to the wreck from behind and above, level (a dive would leave the eye staring at the ground)
      const ex = p.x - Math.sin(this.yaw) * WRECK_BACK_M
      const ez = p.z + Math.cos(this.yaw) * WRECK_BACK_M
      const g = plane.groundAt(ex, ez)
      out.eye.x = ex
      out.eye.y = Math.max(p.y, Number.isFinite(g) ? g : p.y) + WRECK_UP_M
      out.eye.z = ez
      out.target.x = p.x
      out.target.y = p.y
      out.target.z = p.z
      out.roll = 0
      out.fov = FOV
      this.rush = 0
      return
    }
    const dt = this.t < 0 ? -1 : plane.time - this.t
    this.t = plane.time
    if (dt < 0) {
      this.yaw = pose.heading
      this.pitch = pose.pitch
      this.bank = plane.roll * BANK_SHARE
      this.rush = 0
    } else {
      const k = 1 - Math.exp(-dt / CHASE_TAU_S)
      this.yaw += wrap(pose.heading - this.yaw) * k
      this.pitch += (pose.pitch - this.pitch) * k
      this.bank += (plane.roll * BANK_SHARE - this.bank) * k
      const want = Math.min(1, Math.max(0, (pose.speed - MAX_SPEED) / (BOOST_SPEED - MAX_SPEED)))
      this.rush += (want - this.rush) * (1 - Math.exp(-dt / 0.25))
    }
    const r = this.rush
    const back = CHASE_BACK_M + BACK_FAST_M * r
    const shake = SHAKE_M * r * r
    const sx = Math.sin(plane.time * 9) * shake
    const sy = Math.sin(plane.time * 13 + 1) * shake
    const cp = Math.cos(this.pitch)
    const fx = Math.sin(this.yaw) * cp
    const fy = Math.sin(this.pitch)
    const fz = -Math.cos(this.yaw) * cp
    out.eye.x = p.x - fx * back + sx
    out.eye.y = p.y - fy * back + CHASE_UP_M + sy
    out.eye.z = p.z - fz * back
    const g = plane.groundAt(out.eye.x, out.eye.z)
    if (Number.isFinite(g) && out.eye.y < g + EYE_FLOOR_M) out.eye.y = g + EYE_FLOOR_M
    out.target.x = p.x + fx * LOOK_AHEAD_M
    out.target.y = p.y + fy * LOOK_AHEAD_M + CHASE_UP_M * 0.4
    out.target.z = p.z + fz * LOOK_AHEAD_M
    out.roll = this.bank
    out.fov = FOV + (FOV_FAST - FOV) * r
  }

  /** 0..1: how far past full throttle the plane is now (the speed streaks read it) */
  get speedFeel(): number {
    return this.rush
  }
}
