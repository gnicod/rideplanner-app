// Frame-to-frame smoothing for the flyover camera (pure, no MapLibre).
//
// lib/flyover-camera says where the camera should be at a distance. Two things in that
// answer can move by a step from one frame to the next: the zoom (the clearance rule zooms
// out the moment a ridge comes under the camera) and the terrain height the map reads at
// the centre (a DEM tile loading, or a sharper one replacing a coarse one). Drawn as is,
// both read as jumps. Here they follow their target with a critically damped spring: no
// overshoot, no step, and the 150 m clearance is never given up (the spring is clamped to
// what the clearance needs, and the zoom drop is started ahead of the ridge).

import { offsetPoint } from './flyover-camera'

export interface Spring {
  value: number
  velocity: number
}

/** The zoom eases out (a ridge ahead) in about a second and back in over two or three */
export const ZOOM_OUT_SMOOTH_S = 0.4
export const ZOOM_IN_SMOOTH_S = 1
/** The zoom drop starts this many seconds of flight before the ridge, so it is eased, not cut */
export const ZOOM_LOOK_AHEAD_S = 1.5
const ZOOM_LOOK_AHEAD_MAX_M = 3000
/** Samples of the stretch ahead for the zoom the clearance will need */
export const ZOOM_LOOK_AHEAD_SAMPLES = 4
/** Terrain height and the centre's distance ahead of the rider: a short ease over tile pops */
export const GROUND_SMOOTH_S = 0.2

export function springAt(value: number): Spring {
  return { value, velocity: 0 }
}

/**
 * One step of a critically damped spring towards `target` (Game Programming Gems 4, 1.10):
 * reaches it in about 2.5 × smoothTime, never overshoots a fixed target. dt in seconds
 */
export function smoothDamp(s: Spring, target: number, smoothTime: number, dt: number): Spring {
  if (!(dt > 0)) return s
  const omega = 2 / Math.max(1e-4, smoothTime)
  const x = omega * dt
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x)
  const change = s.value - target
  const temp = (s.velocity + omega * change) * dt
  let velocity = (s.velocity - omega * temp) * exp
  let value = target + (change + temp) * exp
  // No overshoot past the target
  if ((target - s.value > 0) === (value > target)) {
    value = target
    velocity = 0
  }
  return { value, velocity }
}

/** How far ahead (metres) to look for a ridge: 1.5 s of flight at the current pace */
export function zoomLookAheadM(metersPerSecond: number, rate: number): number {
  const m = metersPerSecond * rate * ZOOM_LOOK_AHEAD_S
  return Number.isFinite(m) ? Math.max(0, Math.min(ZOOM_LOOK_AHEAD_MAX_M, m)) : 0
}

/**
 * The lowest zoom the clearance needs from here to `aheadM` further on (never past the
 * end). `zoomAt(d)` is the clearance zoom at a distance (cameraAt(...).zoom)
 */
export function zoomNeededAhead(zoomAt: (d: number) => number, distanceM: number, aheadM: number, endM: number, samples = ZOOM_LOOK_AHEAD_SAMPLES): number {
  let z = zoomAt(distanceM)
  const to = Math.min(endM, distanceM + Math.max(0, aheadM))
  if (to <= distanceM) return z
  for (let k = 1; k <= samples; k++) z = Math.min(z, zoomAt(distanceM + ((to - distanceM) * k) / samples))
  return z
}

/**
 * The shown zoom after one frame: eases towards `target` (out faster than in) and never
 * above `ceiling`, the clearance zoom right here (150 m over the ground is a rule, the ease
 * gives way to it)
 */
export function followZoom(s: Spring, target: number, ceiling: number, dt: number): Spring {
  const next = smoothDamp(s, target, target < s.value ? ZOOM_OUT_SMOOTH_S : ZOOM_IN_SMOOTH_S, dt)
  if (next.value > ceiling) return { value: ceiling, velocity: Math.min(0, next.velocity) }
  return next
}

/**
 * The centre height after one frame: eases over a tile pop, but never so far below the
 * raw height that the camera comes closer to the ground than the clearance allows.
 * `slackM` = how much higher than needed the raw camera is (altitude - ground - clearance)
 */
export function followGround(s: Spring, raw: number, slackM: number, dt: number): Spring {
  const next = smoothDamp(s, raw, GROUND_SMOOTH_S, dt)
  const floor = raw - Math.max(0, slackM)
  if (next.value < floor) return { value: floor, velocity: Math.max(0, next.velocity) }
  return next
}

export interface SmoothedCamera {
  zoom: Spring
  ground: Spring
  ahead: Spring
}

export function smoothedCameraAt(zoom: number, ground: number, ahead: number): SmoothedCamera {
  return { zoom: springAt(zoom), ground: springAt(ground), ahead: springAt(ahead) }
}

/** The drawn centre: the camera's anchor moved the smoothed distance ahead along the bearing */
export function centerFrom(anchor: [number, number], bearingDeg: number, aheadM: number): [number, number] {
  return offsetPoint(anchor[0], anchor[1], bearingDeg, aheadM)
}
