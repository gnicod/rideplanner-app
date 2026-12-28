import { PedalStroke, descentFov, previewDistance, surfaceMotion } from '../shared/rider-motion'
import { aimChase, CHASE_BACK_M, CHASE_UP_M, chaseFov } from '@terrae/engine/scene-kit'
// World v2 rider rig (job J7): the rider figure, the cameras and the look-around, copied from the v1 world
// (world-scene.ts placeRider / updateCamera) so the two worlds ride the same. It reads the OVERLAY track
// (the road network's heights), never the DEM under the rider.
//
//   chase  5.1 m behind and 2.18 m up (more on a climb), framed through the rider, smoothed (k = 1 - exp(-3.2 dt))
//   drone  120 m behind, 75 m up, looking 60 m ahead
//   look   a drag orbits the normal view around the rider (camera-look.ts), the normal view's smoothing
//          carries on underneath
// The camera follows the drawn terrain, falling back to the cell DEM: the chase camera never sinks below it.
// E1: the rig draws the bike's Pose (lib/world-engine): the figure stands at pose.pos on the body's forward and pitch, the
// camera reads pose.s / speed / grade; nothing here allocates per frame.
import * as THREE from 'three'
import { RIDER_LANE_M, laneSide } from '@terrae/engine/simulation'
import { idleLook, isLooking, lookDrag, lookTick, lookZoom, orbit, type LookState } from '@terrae/engine/simulation'
import { bendLane } from '@terrae/engine/simulation'
import { BIKE_FRONT_WHEEL_M, BIKE_REAR_WHEEL_M, riderSurfaceY, visualPitchAt, type Track } from '@terrae/engine/simulation'
import { tangentInto, type Dir2, type Pose } from '@terrae/engine'
import { makeToon } from '@terrae/engine/scene-kit'
import { makeRider, type Rider, type RiderKit } from '../shared-scene/rider'

/** The ride camera: behind the rider, or the drone above (E8g: was in world-scene.ts, which re-exports it) */
import type { CameraMode } from '@terrae/engine/contracts'
export type { CameraMode } from '@terrae/engine/contracts'

/** The rider sits this far over the road centre height (v1) */
const RIDER_LIFT_M = 0.07
/** Chase camera: behind and above the rider */
/** The camera keeps this far over the ground under it */
const GROUND_CLEAR_M = 1.8
const LOOK_GROUND_CLEAR_M = 1.2
/** Shortest chase boom when a bank behind the rider would lift the camera (m) */
const MIN_CHASE_BACK_M = 2.0

/** The ground under (x, z): the live cell DEM, -Infinity when no cell holds it */
export type GroundY = (x: number, z: number) => number

export class RiderRig {
  readonly rider: Rider
  cam: CameraMode = 'chase'
  crank = 0
  wheel = 0
  readonly stroke = new PedalStroke()
  private lean = 0
  private lookState: LookState = idleLook()
  private camInit = false
  private readonly lastRider = new THREE.Vector3()
  private readonly camPos = new THREE.Vector3()
  private readonly camLook = new THREE.Vector3()
  private readonly want = new THREE.Vector3()
  private readonly wantLook = new THREE.Vector3()
  private readonly lookPos = new THREE.Vector3()
  private readonly lookTarget = new THREE.Vector3()
  /** The camera's direction along the track (scratch) */
  private readonly aim: Dir2 = { x: 0, z: 0 }
  private readonly leanA: Dir2 = { x: 0, z: 0 }
  private readonly leanB: Dir2 = { x: 0, z: 0 }
  readonly reducedMotion = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  private readonly groundY: GroundY
  private readonly drawnY: GroundY
  private readonly roadY?: (x: number, z: number, expected: number) => number

  constructor(scene: THREE.Scene, groundY: GroundY, seg = 1, drawnY: GroundY = groundY, kit?: RiderKit, roadY?: (x: number, z: number, expected: number) => number) {
    this.drawnY = drawnY
    this.roadY = roadY
    this.groundY = groundY
    this.rider = makeRider(makeToon(), seg, kit)
    scene.add(this.rider.group)
  }

  get group(): THREE.Group {
    return this.rider.group
  }

  get looking(): boolean {
    return isLooking(this.lookState)
  }

  get lookPitch(): number {
    return this.lookState.pitch
  }

  get currentLean(): number {
    return this.lean
  }

  setCamera(mode: CameraMode): void {
    this.cam = mode
    this.camInit = false
  }

  look(dxPx: number, dyPx: number): void {
    this.lookState = lookDrag(this.lookState, dxPx, dyPx, performance.now())
  }

  zoom(factor: number): void {
    this.lookState = lookZoom(this.lookState, factor, performance.now())
  }

  /** The camera snaps to its target at the next update (a seek, a restart, a swap past the rider) */
  snap(): void {
    this.camInit = false
  }

  /** The legs and wheels turn with the speed, grade and out-of-the-saddle effort */
  spin(sdt: number, v: number, grade: number, power = 180): void {
    this.crank -= this.stroke.advance(sdt, v, grade, power, this.rider.tt)
    if (!this.reducedMotion && !this.rider.tt) this.crank = this.stroke.coastTurn(this.crank, sdt, v)
    this.wheel -= (v * sdt) / 0.335
  }

  /** The rider on its lane of the road at the pose, leaning into bends and swaying when standing */
  place(pose: Pose, track?: Track, dt = 0, roadHalf = 3, inTube = false): void {
    const p = pose.pos
    const tx = pose.fwd.x
    const tz = pose.fwd.z
    const v = pose.speed
    const s = pose.s
    const baseLane = roadHalf < 2.6 ? Math.min(RIDER_LANE_M, Math.max(0.35, roadHalf * 0.45)) : RIDER_LANE_M
    let lane = track ? bendLane(track, s, baseLane * laneSide()) : baseLane * laneSide()
    let wantLean = 0
    if (track) {
      tangentInto(track, s - 6, 4, this.leanA)
      tangentInto(track, s + 6, 4, this.leanB)
      const turn = Math.atan2(this.leanA.x * this.leanB.z - this.leanA.z * this.leanB.x, this.leanA.x * this.leanB.x + this.leanA.z * this.leanB.z) / 12
      // On the inside of a tight bend the lane narrows faster than
      // the four-metre route samples show. Ease inward before the apex.
      if (turn * lane > 0) lane *= 1 - .65 * Math.min(1, Math.max(0, (Math.abs(turn) - .02) / .04))
      if (v > 1) wantLean = Math.max(-0.42, Math.min(0.42, Math.atan((v * v * turn) / 9.81)))
    }
    if (dt > 0) this.lean += (wantLean - this.lean) * Math.min(1, dt * 6)
    else this.lean = wantLean
    this.stroke.lean = this.lean
    const sway = !this.reducedMotion && !this.rider.tt ? this.stroke.rock(this.crank) : 0
    const rx = p.x - tz * lane
    const rz = p.z + tx * lane
    let pitch = track && track.n >= 2 ? visualPitchAt(track, s) : pose.pitch
    let ry = track && track.n >= 2 ? riderSurfaceY(track, s, pitch, RIDER_LIFT_M) : p.y + RIDER_LIFT_M
    // Check both wheels against the rendered terrain where a junction
    // transitions between resolutions. An unrelated deck above a tunnel
    // must not lift the rider. The camera has its own clearance.
    const cos = Math.cos(pitch), sin = Math.sin(pitch)
    const base = ry
    let rear = NaN, front = NaN, centre = NaN
    let floorY = -Infinity
    for (let i = -1; i <= 1; i++) {
      const offset = i < 0 ? -BIKE_REAR_WHEEL_M : i > 0 ? BIKE_FRONT_WHEEL_M : 0
      const x = rx + offset * cos * tx, z = rz + offset * cos * tz
      // The pavement is a separate mesh above the carved ground. Sample
      // the deck under each tyre without applying the crown lift twice.
      const deck = this.roadY?.(x, z, base + offset * sin) ?? NaN
      if (i < 0) rear = deck
      else if (i > 0) front = deck
      else centre = deck
      if (Number.isFinite(deck)) ry = Math.max(ry, deck + .015 - offset * sin)
      // The terrain heightfield includes the hill above a tunnel opening.
      if (inTube) continue
      const drawn = this.drawnY(x, z)
      const floor = Number.isFinite(drawn) ? drawn : this.groundY(x, z)
      const height = floor + RIDER_LIFT_M - offset * sin
      if (height - base < .45) floorY = Math.max(floorY, height)
    }
    // The inside and outside lanes can have a different grade from
    // the centreline. Fit both tyres to their deck without changing
    // the physics pose. Keep the track estimate when a cell is missing.
    if (track && Number.isFinite(rear) && Number.isFinite(front)) {
      const axle = BIKE_FRONT_WHEEL_M + BIKE_REAR_WHEEL_M
      const slope = (front - rear) / axle
      const tilt = Math.max(-.25, Math.min(.25, slope))
      pitch = Math.asin(tilt)
      ry = Math.max(rear + BIKE_REAR_WHEEL_M * tilt, front - BIKE_FRONT_WHEEL_M * tilt,
        Number.isFinite(centre) ? centre : -Infinity) + .015
    }
    ry = Math.max(ry, floorY)
    this.rider.group.position.set(rx, ry, rz)
    this.rider.group.rotation.set(this.lean + sway, Math.atan2(-tz, tx), pitch, 'YZX')
    this.rider.pose(this.crank, this.wheel, this.stroke.standing, undefined, v, this.reducedMotion ? undefined : this.stroke)
  }

  // Road cuts can sit many metres below the uncarved DEM. Use the same
  // triangles as the wheels, including when reduced motion is enabled.
  private terrain(x: number, z: number): number {
    const y = this.drawnY(x, z)
    return Number.isFinite(y) ? y : this.groundY(x, z)
  }

  // Resolve *after* damping. A clear target does not guarantee a clear eye
  // as the boom swings across the bank. Retain the correction in camPos so
  // the normal damping extends the boom again on exit.
  private clearBank(rider: THREE.Vector3): void {
    const eye = this.camPos
    const floor = this.terrain(eye.x, eye.z) + GROUND_CLEAR_M
    if (eye.y >= floor) return
    const dx = eye.x - rider.x, dz = eye.z - rider.z
    const distance = Math.hypot(dx, dz)
    if (this.cam !== 'chase' || distance <= MIN_CHASE_BACK_M) {
      eye.y = floor
      return
    }
    let near = MIN_CHASE_BACK_M / distance
    let far = 1
    const minY = this.terrain(rider.x + dx * near, rider.z + dz * near) + GROUND_CLEAR_M
    if (minY > eye.y) {
      eye.y = minY
    } else {
      // Keep the longest safe boom to within about five centimetres.
      for (let i = 0; i < 6; i++) {
        const t = (near + far) / 2
        if (this.terrain(rider.x + dx * t, rider.z + dz * t) + GROUND_CLEAR_M > eye.y) far = t
        else near = t
      }
    }
    eye.x = rider.x + dx * near
    eye.z = rider.z + dz * near
  }

  /**
   * Aim the camera (after place) at the pose this frame along `track`. inTube (P4): the rider is in a drawn tunnel tube (or
   * just behind its mouth), the hill over it is no floor for the camera
   */
  updateCamera(camera: THREE.PerspectiveCamera, pose: Pose, track: Track, dt: number, inTube: boolean, surface = 0): void {
    const R = this.rider.group.position
    const s = pose.s
    if (this.cam === 'chase') {
      const { x: tx, z: tz } = tangentInto(track, s + (this.reducedMotion || inTube ? 4 : previewDistance(pose.speed, this.lean)), 10, this.aim)
      const gr = Math.max(0, pose.grade)
      const up = CHASE_UP_M + gr * 6 + (this.reducedMotion || inTube ? 0 : surfaceMotion(surface, s, pose.speed))
      this.want.set(R.x - tx * CHASE_BACK_M, R.y + up, R.z - tz * CHASE_BACK_M)
    } else {
      const { x: dx, z: dz } = tangentInto(track, s, 60, this.aim)
      this.want.set(R.x - dx * 120 - dz * 30, R.y + 75, R.z - dz * 120 + dx * 30)
      this.wantLook.set(R.x + dx * 60, R.y, R.z + dz * 60)
    }
    const k = this.camInit ? 1 - Math.exp(-dt * 3.2) : 1
    // Damp the boom, not the distance travelled. At accelerated playback a
    // world-space lerp leaves the eye inside the hill long after the rider
    // has cleared the portal and the engine's 8 m tunnel guard has ended.
    if (this.camInit && this.cam === 'chase') {
      this.camPos.sub(this.lastRider).add(R)
    }
    this.lastRider.copy(R)
    this.camInit = true
    this.camPos.lerp(this.want, k)
    if (!inTube) this.clearBank(R)
    const extra = this.reducedMotion || inTube ? 0 : descentFov(pose.speed, pose.grade) + this.stroke.surge
    const fov = this.cam === 'chase' ? chaseFov(pose.speed) + extra : 58 + Math.max(0, Math.min(1, (pose.speed * 3.6 - 20) / 25)) * 8
    if (this.cam === 'chase') aimChase(this.camPos, R, fov, this.camLook)
    else this.camLook.lerp(this.wantLook, k)
    // Free look: orbit the normal view around the rider, kept apart from camPos so the normal view's smoothing
    // carries on underneath and the way back has nothing to undo
    this.lookState = lookTick(this.lookState, performance.now(), this.reducedMotion)
    let outPos = this.camPos
    let outLook = this.camLook
    if (isLooking(this.lookState)) {
      const hy = R.y + 1.2
      const o = orbit({ x: R.x, y: hy, z: R.z }, this.camPos, this.camLook, this.lookState)
      this.lookPos.set(o.pos.x, o.pos.y, o.pos.z)
      this.lookTarget.set(o.look.x, o.look.y, o.look.z)
      if (!inTube) this.lookPos.y = Math.max(this.lookPos.y, this.terrain(this.lookPos.x, this.lookPos.z) + LOOK_GROUND_CLEAR_M)
      outPos = this.lookPos
      outLook = this.lookTarget
    }
    camera.position.copy(outPos)
    camera.lookAt(outLook)
    if (!this.reducedMotion && !inTube && this.cam === 'chase' && !isLooking(this.lookState)) {
      camera.rotateZ(this.stroke.bank(s, pose.speed))
    }
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * 0.05
      camera.updateProjectionMatrix()
    }
  }

  cameraProbe() {
    const wheel = (offset: number) => new THREE.Vector3(offset, 0, 0)
      .applyQuaternion(this.group.quaternion).add(this.group.position).toArray()
    return {
      requested: this.want.toArray(), target: this.camLook.toArray(),
      front: wheel(BIKE_FRONT_WHEEL_M), rear: wheel(-BIKE_REAR_WHEEL_M),
    }
  }

  dispose(): void {
    this.rider.group.removeFromParent()
    this.rider.dispose()
  }
}
