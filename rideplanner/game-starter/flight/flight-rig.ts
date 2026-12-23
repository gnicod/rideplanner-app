// A game's own plane and camera on the free flight (E8c). The flight option flies FreeFlightVehicle with the eye at its pose
// (free-flight-adapter.ts); a game that wants its own flight model and its own camera (the plane game starter: an arcade
// plane and a chase camera) hands in a FlightRig instead. The engine then steps the rig's vehicle, streams around its pose
// with the band read from rig.agl(), and puts the camera where rig.aim() says; the stream, the far rings, the loader
// (the band ReadyRule) and the light run as for the free flight. Without a rig nothing changes.
//
// attach() is called once, when the world is built: the scene to add the game's objects to (rings, the plane's body), the
// session frame (the seed is its origin), the ground and the take-off. The camera view is plain numbers (eye, target,
// roll); flightView() checks it, so a NaN from the game never reaches the camera or the stream.
// Pure TS (three.js types only).

import type { Object3D } from 'three'
import type { LocalProjection } from '@terrae/engine/streaming'
import type { GroundQuery } from '@terrae/engine'
import type { Pose, Vec3, Vehicle } from '@terrae/engine'

/** Where the camera is and looks, and its bank about the view axis (rad, + = banks right: the horizon turns counter-clockwise on screen) */
export interface FlightView {
  eye: Vec3
  target: Vec3
  roll: number
  /** The vertical field of view, degrees (a speed kick widens it); absent or not finite: the camera keeps its own */
  fov?: number
}

/** What the rig gets once the world is built */
export interface FlightRigContext {
  /** The scene the game adds its objects to (they draw with the world's light, fog and post passes) */
  scene: Object3D
  /** The session frame: x east, z south, metres from the seed */
  proj: LocalProjection
  /** The ground over the live cells (heightAt is NaN where no cell is live) */
  ground: GroundQuery
  /** The best ground height known at a point: the drawn terrain, else a DEM (live cells, then the far rings' z10); NaN when none */
  groundAt(x: number, z: number): number
  /**
   * Where the flight takes off: the seed's point and heading (rad, 0 = north, clockwise). y is the ground under it, never
   * below sea level (off a coast the seed line's DEM reads the sea floor); the game flies at y + its altitude
   */
  takeOff: { pos: Vec3; heading: number }
}

export interface FlightRig {
  /** The game's vehicle (its pose is the plane's position, not the eye) */
  readonly vehicle: Vehicle
  /** The plane's height over the ground now, m: the stream's band (low <= 300 m: R0 detail; above: R1 only) */
  agl(): number
  /** The camera for this pose, written into `out` (called once a frame, after the step) */
  aim(pose: Pose, out: FlightView): void
  attach?(ctx: FlightRigContext): void
  /**
   * The band stands (E8d): the take-off again, its y now the ground the band brought in (max of it and sea level). Called
   * once, before the first unpaused step, only on a seed take-off (no route drawn); a rig without it keeps attach()'s
   */
  takeOff?(t: { pos: Vec3; heading: number }): void
}

/** A view object to reuse (the adapter makes one) */
export function blankView(): FlightView {
  return { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 1 }, roll: 0 }
}

/** The view is usable: every number finite, the eye not on the target */
export function flightView(v: FlightView): boolean {
  const { eye: e, target: t } = v
  if (![e.x, e.y, e.z, t.x, t.y, t.z, v.roll].every(Number.isFinite)) return false
  return (t.x - e.x) ** 2 + (t.y - e.y) ** 2 + (t.z - e.z) ** 2 > 1e-6
}

/** The ground a rig reads: the live cells' height, else the DEM reader's (NaN when neither knows) */
export function rigGround(heightAt: (x: number, z: number) => number, demAt: (x: number, z: number) => number): (x: number, z: number) => number {
  return (x, z) => {
    const h = heightAt(x, z)
    return Number.isFinite(h) ? h : demAt(x, z)
  }
}
