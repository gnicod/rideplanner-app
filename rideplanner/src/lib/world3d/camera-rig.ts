// Camera rig helpers shared by the world's scripted cameras (the TV shots in tv-shots.ts, the
// opening's aerial swoop): easing, a lens sized to a frame, and terrain clearance (a minimum
// height over the ground and a clear line of sight to the subject, by sampling the height grid).
// Pure: a height function in, numbers out; nothing here knows about three.js.

import type { Vec3 } from '@terrae/engine/environment'

/** Ground height at (x, z), metres (world-scene's groundY: the live chunk's grid, the DEM, the road) */
export type HeightAt = (x: number, z: number) => number

/** Ease in and out, cubic: a move that starts and stops without a jolt */
export function easeInOut(x: number): number {
  const k = Math.min(1, Math.max(0, x))
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
}

/** Ease out, cubic: fast first, settling at the end (a blend back to the rider) */
export function easeOut(x: number): number {
  const k = Math.min(1, Math.max(0, x))
  return 1 - Math.pow(1 - k, 3)
}

export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k

export function lerpVec(a: Vec3, b: Vec3, k: number): Vec3 {
  return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k) }
}

/** Frame-rate independent smoothing factor: the share of the way to go this frame at `rate` per second */
export const damp = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)

/**
 * The vertical field of view (degrees) that shows `frameM` metres across the screen's shorter
 * side at `distM` (a long lens for a helicopter 300 m out, wide for a moto 7 m away)
 */
export function fovForFrame(distM: number, frameM: number, aspect: number, minDeg = 3, maxDeg = 75): number {
  // Portrait: the width is the short side, so the vertical frame is taller by 1/aspect
  const vertical = aspect < 1 ? frameM / Math.max(0.2, aspect) : frameM
  const deg = (2 * Math.atan(vertical / 2 / Math.max(1, distM)) * 180) / Math.PI
  return Math.min(maxDeg, Math.max(minDeg, deg))
}

/** Lift a camera height to at least `clearM` over the ground under it */
export function clearHeight(heightAt: HeightAt, x: number, y: number, z: number, clearM: number): number {
  return Math.max(y, heightAt(x, z) + clearM)
}

/**
 * Whether the terrain hides `to` from `from`: the sight line sampled `samples` times, blocked where
 * it passes less than `marginM` over the ground. The last `skipEndM` metres before the subject are
 * not sampled (the rider's own road and verge)
 */
export function sightBlocked(heightAt: HeightAt, from: Vec3, to: Vec3, { samples = 24, marginM = 1.5, skipEndM = 6 } = {}): boolean {
  const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)
  if (len < 1e-3) return false
  const end = Math.max(0, 1 - skipEndM / len)
  for (let i = 1; i <= samples; i++) {
    const t = (i / (samples + 1)) * end
    const x = from.x + (to.x - from.x) * t
    const y = from.y + (to.y - from.y) * t
    const z = from.z + (to.z - from.z) * t
    if (y < heightAt(x, z) + marginM) return true
  }
  return false
}

/**
 * The lowest height (from `pos.y` up, in `stepM` steps, at most `maxLiftM` higher) from which the
 * terrain no longer hides the subject; null when even that cannot see it
 */
export function liftForSight(heightAt: HeightAt, pos: Vec3, target: Vec3, { stepM = 15, maxLiftM = 180, samples = 24, marginM = 1.5 } = {}): number | null {
  for (let lift = 0; lift <= maxLiftM; lift += stepM) {
    const p = { x: pos.x, y: pos.y + lift, z: pos.z }
    if (!sightBlocked(heightAt, p, target, { samples, marginM })) return p.y
  }
  return null
}

/** The Earth's curve as the eye sees it (radius with the usual 0.87 refraction share): the drop at `d` metres */
const curveDrop = (d: number) => (d * d * 0.87) / (2 * 6371000)

/**
 * The skyline's elevation (radians, + over the camera's level) looking from `cam` along the
 * level direction (ux, uz): the highest terrain from `fromM` out to `toM`, with the Earth's curve
 * (the horizon ring and the far layer are curved the same way). `heightAt` returns null off the
 * height data (that ground is not counted)
 */
export function skylineAngle(cam: Vec3, ux: number, uz: number, fromM: number, heightAt: (x: number, z: number) => number | null, toM = 60000): number {
  let best = -curveDrop(toM) / toM
  for (let d = Math.max(30, fromM); d <= toM; d *= 1.07) {
    const h = heightAt(cam.x + ux * d, cam.z + uz * d)
    if (h === null) continue
    const a = Math.atan2(h - curveDrop(d) - cam.y, d)
    if (a > best) best = a
  }
  return best
}

/**
 * The look pitch (radians, + up) and the vertical lens (degrees) that put a subject seen at
 * elevation `subjectEl` at `ySubject` and the skyline at elevation `skyEl` at `ySky`, both in
 * half-heights from the frame's centre (+ up): a helicopter's oblique wide, the sky in the top of the frame
 */
export function frameSkyline(subjectEl: number, skyEl: number, ySubject = -0.42, ySky = 0.55): { pitch: number; fov: number } {
  const sky = Math.max(skyEl, subjectEl + 0.01)
  // tan(el - pitch) / T = y for both: one pitch makes the two lenses agree (bisection: g falls as the pitch rises)
  let lo = subjectEl
  let hi = sky
  for (let i = 0; i < 40; i++) {
    const p = (lo + hi) / 2
    const g = Math.tan(sky - p) / ySky - Math.tan(subjectEl - p) / ySubject
    if (g > 0) lo = p
    else hi = p
  }
  const pitch = (lo + hi) / 2
  return { pitch, fov: (2 * Math.atan(Math.tan(sky - pitch) / ySky) * 180) / Math.PI }
}
