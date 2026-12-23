// ArcadePlane: a stall-free arcade flight model on the engine's Vehicle contract, and its low-poly body.
//
// The pilot holds a stick (pitch, roll) and a throttle. Roll banks the plane and the bank turns it (yaw rate from the bank
// and the speed, a little stronger than real so a turn feels quick); pitch moves the flight path's angle; with the stick
// let go the wings level and the nose eases back toward the horizon. The throttle sets a target speed between MIN and
// MAX; diving speeds up, climbing slows down, never under MIN_SPEED (no stall, no spin). The plane crashes when its
// belly gets within CRASH_M of the ground (or of water). The pose is the plane's own position, not the eye: the game's
// ChaseRig places the camera behind it.
//
// Pure TS plus three.js for the body; one pose object rewritten in place, no allocation a step.

import * as THREE from 'three'
import { restPose, type Pose, type Vehicle, type VehicleGround, type VehicleInput } from '@terrae/engine'

/** The pilot's controls: pitch -1..1 (+ = nose up), roll -1..1 (+ = bank right), throttle 0..1, boost held */
export interface Stick {
  pitch: number
  roll: number
  throttle: number
  boost?: boolean
}

export const MIN_SPEED = 55
export const MAX_SPEED = 175
/** Roll rate at full stick, rad/s, and the steepest bank, rad */
export const ROLL_RATE = 2.2
export const ROLL_MAX = (72 * Math.PI) / 180
/** Pitch rate at full stick, rad/s, and the steepest climb / dive, rad */
export const PITCH_RATE = 0.9
export const PITCH_MAX = (55 * Math.PI) / 180
/** The bank turns the plane this much harder than a real coordinated turn */
export const TURN_K = 1.6
/** The wings level / the nose returns with these rates when the stick is let go, 1/s */
export const ROLL_LEVEL = 1.6
export const PITCH_LEVEL = 0.35
/** Speed eases to the throttle's with this time constant, s; gravity's share along the path */
export const SPEED_TAU_S = 2.5
export const GRAVITY_K = 0.6
/** Boost: past full throttle to this speed, m/s, with this quicker time constant, s */
export const BOOST_SPEED = MAX_SPEED * 1.8
export const BOOST_TAU_S = 0.6
/** The belly is this far under the pose: closer to the ground than that is a crash, m */
export const CRASH_M = 2.5
/** The highest the plane goes over the ground, m, and how far it may go from the seed, m (the engine's frame) */
export const CEILING_M = 2500
export const RANGE_M = 55_000

const G = 9.81
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

export class ArcadePlane implements Vehicle {
  readonly live: Pose = restPose(0)
  readonly stick: Stick = { pitch: 0, roll: 0, throttle: 0.55 }
  /** Bank, rad (+ = right wing down) */
  roll = 0
  /** The ground (or water) under the plane at the last step, m */
  groundY = 0
  crashed = false
  /** Game seconds stepped (the chase camera's clock) */
  time = 0
  /** The best ground height at a point (the rig context's groundAt); NaN where none is known */
  groundAt: (x: number, z: number) => number = () => Number.NaN

  get agl(): number {
    return this.live.pos.y - this.groundY
  }

  /** Put the plane at a point, level, on a heading (rad, 0 = north, clockwise), at the throttle's speed */
  place(x: number, y: number, z: number, heading: number): void {
    const p = this.live
    p.pos.x = x
    p.pos.y = y
    p.pos.z = z
    p.pitch = 0
    p.speed = MIN_SPEED + (MAX_SPEED - MIN_SPEED) * this.stick.throttle
    this.roll = 0
    this.crashed = false
    this.setHeading(heading)
    const g = this.groundAt(x, z)
    if (Number.isFinite(g)) this.groundY = g
  }

  step(dt: number, _input: VehicleInput, ground: VehicleGround): void {
    void _input
    if (!(dt > 0) || this.crashed) return
    this.time += dt
    const p = this.live
    const s = this.stick
    const rollIn = clamp(Number.isFinite(s.roll) ? s.roll : 0, -1, 1)
    const pitchIn = clamp(Number.isFinite(s.pitch) ? s.pitch : 0, -1, 1)
    const thr = clamp(Number.isFinite(s.throttle) ? s.throttle : 0, 0, 1)
    // Bank, then the nose; both level off when the stick is let go
    if (rollIn !== 0) this.roll = clamp(this.roll + rollIn * ROLL_RATE * dt, -ROLL_MAX, ROLL_MAX)
    else this.roll -= this.roll * (1 - Math.exp(-ROLL_LEVEL * dt))
    if (pitchIn !== 0) p.pitch = clamp(p.pitch + pitchIn * PITCH_RATE * dt, -PITCH_MAX, PITCH_MAX)
    else p.pitch -= p.pitch * (1 - Math.exp(-PITCH_LEVEL * dt))
    // Speed: the throttle's target, gravity along the path, never a stall
    const want = s.boost ? BOOST_SPEED : MIN_SPEED + (MAX_SPEED - MIN_SPEED) * thr
    p.speed += ((want - p.speed) / (s.boost ? BOOST_TAU_S : SPEED_TAU_S) - G * GRAVITY_K * Math.sin(p.pitch)) * dt
    p.speed = clamp(p.speed, MIN_SPEED, BOOST_SPEED)
    // The bank turns the plane
    this.setHeading(p.heading + (TURN_K * G * Math.tan(this.roll) / p.speed) * dt)
    const cp = Math.cos(p.pitch)
    p.pos.x += p.fwd.x * cp * p.speed * dt
    p.pos.z += p.fwd.z * cp * p.speed * dt
    p.pos.y += Math.sin(p.pitch) * p.speed * dt
    // The engine's frame holds 60 km about the seed: the plane stays inside
    const d = Math.hypot(p.pos.x, p.pos.z)
    if (d > RANGE_M) {
      p.pos.x *= RANGE_M / d
      p.pos.z *= RANGE_M / d
    }
    // The ground (or the water over it) under the plane: the crash, and a soft ceiling
    let g = this.groundAt(p.pos.x, p.pos.z)
    const w = ground.waterAt(p.pos.x, p.pos.z)
    if (w !== null && Number.isFinite(w) && !(g >= w)) g = w
    if (Number.isFinite(g)) this.groundY = g
    if (p.pos.y > this.groundY + CEILING_M) p.pos.y = this.groundY + CEILING_M
    if (p.pos.y - this.groundY < CRASH_M) {
      p.pos.y = this.groundY + CRASH_M
      p.speed = 0
      this.crashed = true
    }
  }

  pose(): Pose {
    return this.live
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
}

/** A sculpted gouache aerobatic / bush monoplane, nose along -z, ~10.4 m span (three.js default forward) */
export function planeBody(): THREE.Group {
  const g = new THREE.Group()
  const paint = new THREE.MeshStandardMaterial({ color: 0xd8246f, roughness: 0.52, flatShading: true })
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.58, flatShading: true })
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.38, flatShading: true })
  const glass = new THREE.MeshStandardMaterial({ color: 0x2a3b4e, roughness: 0.25, metalness: 0.15, flatShading: true })
  const metal = new THREE.MeshStandardMaterial({ color: 0xc2c7d0, roughness: 0.42, metalness: 0.25, flatShading: true })
  const part = (
    geo: THREE.BufferGeometry, mat: THREE.Material,
    x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1,
  ) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.rotation.set(rx, ry, rz)
    m.scale.set(sx, sy, sz)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
    return m
  }
  // Tapered faceted fuselage: sculpted engine cowling, cabin mid-section, crimson cheatline & tapering tailcone
  part(new THREE.CylinderGeometry(0.56, 0.68, 1.9, 8), white, 0, 0.02, -2.55, Math.PI / 2, Math.PI / 8, 0, 0.92, 1, 1.04)
  part(new THREE.CylinderGeometry(0.68, 0.64, 2.3, 8), white, 0, 0.04, -0.45, Math.PI / 2, Math.PI / 8, 0, 0.92, 1, 1.06)
  part(new THREE.CylinderGeometry(0.64, 0.22, 3.3, 8), white, 0, 0.1, 2.35, Math.PI / 2, Math.PI / 8, 0, 0.88, 1, 1.02)
  part(new THREE.BoxGeometry(1.26, 0.16, 4.4), paint, 0, 0.08, -0.45)
  part(new THREE.BoxGeometry(0.84, 0.13, 2.8), paint, 0, 0.14, 2.35, 0.02, 0, 0)
  // Cowling intake scoop, sculpted nose spinner & 3-blade pitched propeller
  part(new THREE.CylinderGeometry(0.44, 0.56, 0.55, 8), paint, 0, 0.02, -3.75, -Math.PI / 2, Math.PI / 8, 0, 0.92, 1, 1.02)
  part(new THREE.BoxGeometry(0.46, 0.22, 0.7), dark, 0, -0.42, -3.35)
  part(new THREE.ConeGeometry(0.32, 0.78, 8), paint, 0, 0.02, -4.42, -Math.PI / 2, 0, 0)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.35
    const r = 0.78
    part(new THREE.BoxGeometry(0.16, 1.38, 0.035), dark, Math.cos(a) * r, 0.02 + Math.sin(a) * r, -4.12, 0, 0.22, a - Math.PI / 2)
    part(new THREE.BoxGeometry(0.15, 0.18, 0.038), white, Math.cos(a) * 1.38, 0.02 + Math.sin(a) * 1.38, -4.12, 0, 0.22, a - Math.PI / 2)
  }
  // Teardrop faceted bubble canopy & cockpit roll-bar arch
  part(new THREE.IcosahedronGeometry(0.56, 1), glass, 0, 0.54, -0.85, -0.06, 0, 0, 0.78, 0.68, 2.05)
  part(new THREE.TorusGeometry(0.44, 0.035, 5, 10, Math.PI), dark, 0, 0.52, -0.75, 0, 0, 0)
  // Swept dihedral main wings (cream inboard + bold magenta outer panels + upturned winglets + lift struts)
  for (const s of [-1, 1]) {
    part(new THREE.BoxGeometry(3.5, 0.16, 1.68), white, 1.95 * s, -0.02, -0.62, 0, -0.06 * s, 0.045 * s)
    part(new THREE.BoxGeometry(1.75, 0.13, 1.36), paint, 4.42 * s, 0.1, -0.48, 0, -0.09 * s, 0.055 * s)
    part(new THREE.BoxGeometry(3.2, 0.06, 0.34), paint, 2.05 * s, -0.01, 0.08, 0, -0.06 * s, 0.045 * s)
    part(new THREE.BoxGeometry(0.1, 0.62, 0.88), paint, 5.26 * s, 0.38, -0.34, 0.18, -0.08 * s, -0.22 * s)
    // Wing-to-fuselage bracing strut & streamlined landing gear leg + teardrop wheel pant
    part(new THREE.BoxGeometry(1.85, 0.055, 0.09), metal, 1.35 * s, -0.28, -0.58, 0, -0.04 * s, 0.26 * s)
    part(new THREE.BoxGeometry(0.08, 0.76, 0.14), metal, 0.72 * s, -0.54, -1.35, 0.12, 0, -0.38 * s)
    part(new THREE.IcosahedronGeometry(0.28, 1), paint, 0.96 * s, -0.88, -1.42, 0, 0, 0, 0.62, 0.72, 1.95)
    part(new THREE.CylinderGeometry(0.22, 0.22, 0.14, 10), dark, 0.96 * s, -0.96, -1.42, 0, 0, Math.PI / 2)
  }
  // Swept horizontal tailplane, dorsal fin strake, sculpted vertical stabilizer & rudder + tailwheel
  for (const s of [-1, 1]) {
    part(new THREE.BoxGeometry(1.85, 0.11, 0.95), paint, 0.98 * s, 0.24, 3.55, 0, -0.16 * s, 0.04 * s)
    part(new THREE.BoxGeometry(1.65, 0.08, 0.26), white, 1.02 * s, 0.24, 3.92, 0, -0.14 * s, 0.04 * s)
  }
  part(new THREE.BoxGeometry(0.12, 0.55, 1.7), paint, 0, 0.52, 2.65, 0.28, 0, 0)
  part(new THREE.BoxGeometry(0.14, 1.58, 1.18), paint, 0, 1.02, 3.48, -0.24, 0, 0)
  part(new THREE.BoxGeometry(0.11, 1.42, 0.36), white, 0, 1.0, 4.02, -0.14, 0, 0)
  part(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 8), dark, 0, -0.18, 3.72, 0, 0, Math.PI / 2)
  g.rotation.order = 'YXZ'
  return g
}

/** The body at the plane's pose: yaw, then pitch, then bank */
export function poseBody(body: THREE.Object3D, plane: ArcadePlane): void {
  const p = plane.live
  body.position.set(p.pos.x, p.pos.y, p.pos.z)
  body.rotation.set(p.pitch, -p.heading, -plane.roll, 'YXZ')
}
