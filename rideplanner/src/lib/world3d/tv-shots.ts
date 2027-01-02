// The TV shots' cameras (tv-director.ts picks them, world-scene.ts runs them): where each shot
// puts the camera and what it looks at, second by second, framed like a broadcast (the rider on
// a third, lead room ahead), with a lens sized to a frame. Then the clearance: never under the
// ground, and the aerial shots climb until the terrain no longer hides the rider. Also what the
// road ahead offers (for the director) and the race's groups (the helicopter frames the group
// the rider is in, or the break). Pure: no three.js.

import type { MotoMotion } from './moto-motion'
import type { Pose } from '../../../packages/terrae-cycling'
import type { Vec3 } from '@terrae/engine/environment'
import { clearHeight, easeInOut, fovForFrame, frameSkyline, lerp, liftForSight, sightBlocked, type HeightAt } from './camera-rig'
import { gradeAt, tangentAt, trackAt, type Track } from '@terrae/engine/routes'
import type { SceneAhead, ShotKind } from './tv-director'
import { RACER_DRAW_M, type RaceGroupPosition, type RaceRacerPosition } from './ghost-riders'

export type { Pose } from '../../../packages/terrae-cycling'

// Same shoulder offset, lens and tyre clearance as the Sakura Lakeside chase.
export const CLOSE_CHASE = { back: 4.8, right: .87, up: 1.72, clearance: 1.05, fov: 46 } as const
export const chaseAimHeight = (distance: number) => .8 + distance * .164

// Stay with the same rider while the group reshuffles within a shot.
export function raceCameraRider(racers: readonly RaceRacerPosition[], groupId: number | undefined, centre: number, spread: number, previous?: number) {
  let nearest: RaceRacerPosition | undefined
  let best = Infinity
  for (const r of racers) {
    if (groupId !== undefined && r.raceGroup?.id !== groupId) continue
    const distance = Math.abs(r.distanceM - centre)
    if (distance > spread / 2 + 0.1) continue
    if (r.id === previous) return r
    if (distance < best) {
      best = distance
      nearest = r
    }
  }
  return nearest
}

export function trackingYaw(previous: number | undefined, angle: number, dt: number, moto: boolean) {
  if (previous === undefined) return angle
  const delta = angle - previous
  const turn = Math.atan2(Math.sin(delta), Math.cos(delta))
  return previous + turn * -Math.expm1(-dt / (moto ? 0.1 : 0.35))
}

export interface ShotPlan {
  /** Follow from behind for the entire scoring-line shot. */
  moto?: 'front' | 'side' | 'solo' | 'climb' | 'rear'
  motion?: MotoMotion
  finishAnchor?: Vec3
  followMoto?: boolean
  /** Stay above the wheels behind the player for the rest of this shot. */
  playerFocus?: boolean
  kind: ShotKind
  /** +1 right of travel, -1 left (helicopter side, drone drift, moto lane) */
  side: 1 | -1
  /** The orbit's scenic focus (null: the orbit turns round the rider) */
  anchor: Vec3 | null
  /** Orbit: start azimuth round the subject, radians (atan2 of z, x) */
  a0: number
  /** 0..1, per-shot variety (distance, height) */
  seed: number
  /** Helicopters: the spot the planner chose for the backdrop (tv-camera.ts); without one, beside the road on `side` */
  heli?: HeliSpot
}

export interface PoseInput {
  /** 0..1 through the hold */
  k: number
  /** Seconds since the shot started */
  tSec: number
  /** Who is framed: the rider, or a race group's centre */
  subject: Vec3
  /** Heading there, unit (x east, z south), smoothed */
  dir: readonly [number, number]
  /** Canvas width / height */
  aspect: number
  /** Reduced motion: the framing holds still (no drift, no zoom, no orbit) */
  still: boolean
  /** A race group's length to fit in the frame, metres */
  spreadM?: number
  grade?: number
  chaseSlope?: number
  /** Distance from the race start, independent of the current shot clock. */
  raceMetres?: number
}

/** Minimum height over the ground under the camera, by shot */
export const CLEAR_M: Record<ShotKind, number> = { 'heli-track': 40, 'heli-orbit': 50, 'drone-reveal': 2.5, roadside: 1.2, moto: 0.7 }
/** Shots that may climb for a clear view (the others are dropped when the terrain hides the rider) */
export const AERIAL: ReadonlySet<ShotKind> = new Set<ShotKind>(['heli-track', 'heli-orbit', 'drone-reveal'])
/** How far out each shot's camera can be from the rider, metres (the helicopters may sit off the built corridor, over the far layer) */
export const REACH_M: Record<ShotKind, number> = { 'heli-track': 900, 'heli-orbit': 900, 'drone-reveal': 90, roadside: 120, moto: 12 }

const frac = (x: number) => x - Math.floor(x)

/** The right of travel for heading (dx, dz): x east, z south (ambient.ts lanes) */
const rightOf = (dir: readonly [number, number]): [number, number] => [-dir[1], dir[0]]

/**
 * A helicopter's spot, chosen by the planner (tv-camera.ts) for its backdrop: the direction from
 * the subject to the helicopter, its level distance and height over the subject, and the
 * skyline's elevation seen from it at the start, middle and end of the shot (radians)
 */
export interface HeliSpot {
  az: number
  dist: number
  up: number
  sky: readonly [number, number, number]
}

/**
 * Broadcast helicopter geometry: oblique and far out, never overhead. The depression (the angle
 * down to the rider) is 10-14°, a degree lower on portrait phones, which also sit a little farther
 * out. Distance, metres out on the ground; height over the rider; depression, radians
 */
export function heliGeometry(kind: 'heli-track' | 'heli-orbit', seed: number, aspect: number): { dist: number; up: number; dep: number } {
  const portrait = aspect < 1
  const dist = (kind === 'heli-track' ? lerp(330, 430, seed) : lerp(420, 540, seed)) * (portrait ? 1.1 : 1)
  const depDeg = (kind === 'heli-track' ? lerp(10, 13, frac(seed * 7)) : lerp(11, 14, frac(seed * 5))) - (portrait ? 1 : 0)
  const dep = (depDeg * Math.PI) / 180
  return { dist, up: dist * Math.tan(dep), dep }
}

/** A spot for a plan without one (tests, a pose before planning): right or left of travel, a flat skyline */
function defaultSpot(p: ShotPlan, i: PoseInput): HeliSpot {
  const kind = p.kind === 'heli-orbit' ? 'heli-orbit' : 'heli-track'
  const g = heliGeometry(kind, p.seed, i.aspect)
  const [rx, rz] = rightOf(i.dir)
  const az = kind === 'heli-orbit' ? p.a0 : Math.atan2(rz * p.side, rx * p.side)
  return { az, dist: g.dist, up: g.up, sky: [0, 0, 0] }
}

/** The skyline's elevation at k through the shot (between the planner's three readings) */
const skyAt = (s: HeliSpot, k: number) => (k < 0.5 ? lerp(s.sky[0], s.sky[1], k * 2) : lerp(s.sky[1], s.sky[2], (k - 0.5) * 2))

/** The rider's place in the wide frame (half-heights from the centre, + up) and the skyline's: lower third, the skyline about a fifth down */
export const WIDE_RIDER_Y = -0.42
export const WIDE_SKY_Y = 0.55

/**
 * Aim a helicopter at `pos`: the wide frame puts the skyline in the top of the frame and the
 * subject on the lower third (frameSkyline); `push` (0..1) goes on the long lens to a tight frame
 * of `tightM` metres with the subject just under the centre. Lead room: the look turns a third
 * of the half-width toward where the subject is going
 */
function aimHeli(pos: Vec3, S: Vec3, sky: number, push: number, tightM: number, i: PoseInput): Pose {
  const hx = S.x - pos.x
  const hz = S.z - pos.z
  const hd = Math.hypot(hx, hz) || 1
  const fx = hx / hd
  const fz = hz / hd
  const el = Math.atan2(S.y + 0.9 - pos.y, hd)
  const wide = frameSkyline(el, sky, WIDE_RIDER_Y, WIDE_SKY_Y)
  const tW = Math.tan((wide.fov * Math.PI) / 360)
  const d3 = Math.hypot(hd, pos.y - S.y)
  const tT = Math.min(tW, tightM / 2 / d3)
  const t = Math.exp(lerp(Math.log(tW), Math.log(tT), push))
  const y = lerp(WIDE_RIDER_Y, -0.12, push)
  const pitch = el - Math.atan(y * t)
  // Lead room: how much of the travel crosses the screen (right = (-fz, fx)), the look turned that way
  const across = -i.dir[0] * fz + i.dir[1] * fx
  const yaw = Math.atan((Math.max(0.2, i.aspect) * t) / 3) * across
  const cx = fx * Math.cos(yaw) - fz * Math.sin(yaw)
  const cz = fz * Math.cos(yaw) + fx * Math.sin(yaw)
  const L = 200
  const look = { x: pos.x + cx * Math.cos(pitch) * L, y: pos.y + Math.sin(pitch) * L, z: pos.z + cz * Math.cos(pitch) * L }
  return { pos, look, fov: Math.min(50, (2 * Math.atan(t) * 180) / Math.PI), near: 10 }
}

/**
 * The tracking helicopter: off to the side the planner chose, moving with the rider and drifting
 * slowly along. A wide on the place first (the valley, the peaks, the sky in the top of the frame,
 * the rider small on the lower third), then a slow push in on the long lens to the rider at about
 * a seventh of the frame height (a race group always fits)
 */
function heliTrack(p: ShotPlan, i: PoseInput): Pose {
  const S = i.subject
  const h = p.heli ?? defaultSpot(p, i)
  const along = i.still ? 0 : lerp(-0.06, 0.06, i.k) * h.dist
  const pos = { x: S.x + Math.cos(h.az) * h.dist + i.dir[0] * along, y: S.y + h.up, z: S.z + Math.sin(h.az) * h.dist + i.dir[1] * along }
  const push = i.still ? 0 : easeInOut((i.k - 0.45) / 0.4)
  const tight = Math.max(13, i.spreadM ? (i.spreadM * 1.3 + 12) / Math.max(0.2, i.aspect) : 0)
  return aimHeli(pos, S, skyAt(h, i.still ? 0 : i.k), push, tight, i)
}

/** The orbit's turn, radians a second (about 30° over a hold) */
export const ORBIT_RATE = 0.04

/** Where the orbit is at `tSec` round the subject (the planner checks the spots it passes) */
export const orbitAz = (p: ShotPlan, az: number, tSec: number, still: boolean) => az + (still ? 0 : ORBIT_RATE * p.side * tSec)

/** The orbit: turns slowly round the rider on the wide (the place, its lake and peaks), then pushes in at the end */
function heliOrbit(p: ShotPlan, i: PoseInput): Pose {
  const S = i.subject
  const h = p.heli ?? defaultSpot(p, i)
  const a = orbitAz(p, h.az, i.tSec, i.still)
  const pos = { x: S.x + Math.cos(a) * h.dist, y: S.y + h.up, z: S.z + Math.sin(a) * h.dist }
  const push = i.still ? 0 : easeInOut((i.k - 0.72) / 0.28)
  return aimHeli(pos, S, skyAt(h, i.still ? 0 : i.k), push, Math.max(30, (i.spreadM ?? 0) * 1.3 + 20), i)
}

/** A helicopter view as the planner reads it (tv-camera.ts planHeli) */
export interface HeliView {
  /** The skyline's elevation from the helicopter, radians (+ over its level: peaks) */
  sky: number
  /** The wide frame's vertical lens, degrees, and the distance to the rider, metres */
  fov: number
  distM: number
  /** Water samples along the view (a lake or the sea between the helicopter and 4 km past the rider) */
  water: number
  /** The climb the spot needed over its angle down, metres */
  liftM: number
}

/**
 * How good a helicopter view is: peaks standing over the skyline (0 flat, 1.5 at 6° and more), water
 * in the view (up to 1.75: a lake under the peaks is the postcard), the rider not lost in the wide (1.5 at a fortieth of the frame height,
 * less as it shrinks), less a little for each metre of climb. Higher is better
 */
export function heliViewScore(v: HeliView): number {
  const relief = Math.max(0, Math.min(1.5, (v.sky * 180) / Math.PI / 4))
  const share = 1.8 / (2 * Math.max(1, v.distM) * Math.tan((v.fov * Math.PI) / 360))
  return relief + Math.min(5, v.water) * 0.35 + Math.min(1.5, share * 60) - v.liftM * 0.02
}

function droneReveal(p: ShotPlan, i: PoseInput): Pose {
  const S = i.subject
  const [rx, rz] = rightOf(i.dir)
  const e = i.still ? 0.6 : easeInOut(i.k)
  // Low behind the rider, rising and pulling back: the valley ahead opens over the rider's head,
  // the look lifting toward the horizon (9° down at the end: the sky in the top of the frame, the
  // rider on the lower third), never down on the road like a map
  const back = lerp(8, 70, e)
  const up = lerp(2.5, 32, e)
  const lat = p.side * lerp(0.8, 4, e)
  const pos = { x: S.x - i.dir[0] * back + rx * lat, y: S.y + up, z: S.z - i.dir[1] * back + rz * lat }
  const ahead = lerp(10, 260, e)
  const lookY = lerp(S.y + 1, pos.y - (back + ahead) * Math.tan((9 * Math.PI) / 180), e)
  return { pos, look: { x: S.x + i.dir[0] * ahead, y: lookY, z: S.z + i.dir[1] * ahead }, fov: lerp(52, 62, e), near: 0.3 }
}

function moto(p: ShotPlan, i: PoseInput): Pose {
  const S = i.subject
  const [rx, rz] = rightOf(i.dir)
  // Ahead and to the side, a little low, swaying gently on the moto
  const sway = i.still ? 0 : 0.25 * Math.sin(i.tSec * 0.7 + p.seed * 6)
  const lat = p.side * 2.4 + sway
  const pos = { x: S.x + i.dir[0] * 7 + rx * lat, y: S.y + 1, z: S.z + i.dir[1] * 7 + rz * lat }
  return { pos, look: { x: S.x + i.dir[0] * 0.6, y: S.y + 1.05, z: S.z + i.dir[1] * 0.6 }, fov: 46, near: 0.3 }
}

/** The shot's camera at `i` (before clearance) */
export function shotPose(p: ShotPlan, i: PoseInput): Pose {
  switch (p.kind) {
    case 'heli-track': return heliTrack(p, i)
    case 'heli-orbit': return heliOrbit(p, i)
    case 'drone-reveal': return droneReveal(p, i)
    case 'roadside': // Legacy shot requests now use the moving moto.
    case 'moto': return moto(p, i)
  }
}

/**
 * The pose made safe: at least CLEAR_M over the ground; an aerial shot climbs (up to 200 m) until
 * the terrain no longer hides the subject's head, a ground shot is dropped (null) when it does
 */
export function clearPose(kind: ShotKind, pose: Pose, subject: Vec3, heightAt: HeightAt): Pose | null {
  const y = clearHeight(heightAt, pose.pos.x, pose.pos.y, pose.pos.z, CLEAR_M[kind])
  const head = { x: subject.x, y: subject.y + 1.2, z: subject.z }
  const pos = { x: pose.pos.x, y, z: pose.pos.z }
  // The sight line's margin over the ground: wide from the air, a hand's width for the low cameras
  const marginM = kind === 'heli-track' || kind === 'heli-orbit' ? 4 : 0.4
  if (AERIAL.has(kind)) {
    const ly = liftForSight(heightAt, pos, head, { maxLiftM: kind === 'drone-reveal' ? 60 : 200, marginM })
    if (ly === null) return null
    pos.y = ly
  } else if (sightBlocked(heightAt, pos, head, { marginM })) return null
  // A climb moves the camera away: the lens follows, so the frame round the rider holds
  const before = Math.hypot(pose.pos.x - subject.x, pose.pos.y - subject.y, pose.pos.z - subject.z)
  const after = Math.hypot(pos.x - subject.x, pos.y - subject.y, pos.z - subject.z)
  const fov = after > before + 0.5 ? (2 * Math.atan((Math.tan((pose.fov * Math.PI) / 360) * before) / after) * 180) / Math.PI : pose.fov
  return { ...pose, pos, fov }
}

export interface AheadInput {
  track: Track
  /** The rider, metres along */
  s: number
  /** Hairpin apexes, summits and town entries, metres along (sorted or not) */
  hairpinS: readonly number[]
  summitS: readonly number[]
  townS: readonly number[]
  bridges: ReadonlyArray<{ s0: number; s1: number }>
  /** A lake or the sea at (x, z) */
  waterAt: (x: number, z: number) => boolean
  heightAt: HeightAt
}

/** What the road ahead offers the director (hairpins, a summit, water, a village, a bridge, the view) */
export function sceneAhead(o: AheadInput): SceneAhead {
  const { track, s } = o
  const hairpins = o.hairpinS.filter((h) => h > s && h <= s + 1500).length
  const top = o.summitS.filter((t) => t >= s && t <= s + 1000).sort((a, b) => a - b)[0]
  const village = o.townS.some((t) => t >= s - 200 && t <= s + 1000)
  const bridge = o.bridges.some((b) => b.s1 >= s && b.s0 <= s + 600)
  let water = false
  for (let d = 100; d <= 1000 && !water; d += 150) {
    const ss = Math.min(track.total, s + d)
    const c = trackAt(track, ss)
    const [tx, tz] = tangentAt(track, ss, 8)
    for (const off of [-300, -120, 120, 300]) {
      if (o.waterAt(c.x - tz * off, c.z + tx * off)) {
        water = true
        break
      }
    }
  }
  const r = trackAt(track, s)
  let around = 0
  for (let a = 0; a < 8; a++) around += o.heightAt(r.x + Math.cos((a * Math.PI) / 4) * 800, r.z + Math.sin((a * Math.PI) / 4) * 800)
  return { hairpins, summitM: top === undefined ? null : top - s, water, village, bridge, viewM: Math.max(0, r.y - around / 8), grade: gradeAt(track, s) }
}

/** A tunnel or gallery overlaps [s - 10, s + reachM]: no shot (the camera would be in the hill or the roof) */
export function coveredAhead(s: number, reachM: number, covers: ReadonlyArray<{ s0: number; s1: number }>): boolean {
  return covers.some((c) => c.s1 >= s - 10 && c.s0 <= s + reachM)
}

export interface Group {
  /** Back and front of the group, metres along */
  s0: number
  s1: number
  n: number
}

/** Riders into groups: a gap over `gapM` splits them (front group first) */
export function groupsOf(distances: readonly number[], gapM = 15): Group[] {
  const d = [...distances].sort((a, b) => b - a)
  const out: Group[] = []
  for (const x of d) {
    const g = out[out.length - 1]
    if (g && g.s0 - x <= gapM) {
      g.s0 = x
      g.n++
    } else out.push({ s0: x, s1: x, n: 1 })
  }
  return out
}

/** The group the rider is in (the rider counted), and the front group when it is a different one */
export function raceGroups(racers: readonly number[], usS: number, gapM = 15): { ours: Group; front: Group | null } {
  const all = groupsOf([...racers, usS], gapM)
  const ours = all.find((g) => usS >= g.s0 && usS <= g.s1) ?? { s0: usS, s1: usS, n: 1 }
  return { ours, front: all[0] && all[0] !== ours ? all[0] : null }
}

export interface RaceGroupShot {
  id: number
  label: RaceGroupPosition['label']
  /** Back and front of the visible group, metres along; the player is included in their group. */
  s0: number
  s1: number
  /** Visible riders, including the player when they belong to this group. */
  n: number
  gapToPlayerS: number
}

/**
 * A simulated race group that can be framed now. Only drawn racers count, except the player,
 * who is included in their own group even when no AI team-mate is inside the draw window.
 */
export function raceGroupShot(racers: readonly RaceRacerPosition[], usS: number, pick: (group: RaceGroupPosition) => boolean): RaceGroupShot | null {
  const members = racers.filter((r) => r.raceGroup && pick(r.raceGroup))
  const meta = members[0]?.raceGroup
  if (!meta) return null
  const distances = members
    .filter((r) => r.distanceM - usS >= -RACER_DRAW_M.behind && r.distanceM - usS <= RACER_DRAW_M.ahead)
    .map((r) => r.distanceM)
  if (meta.isPlayer) distances.push(usS)
  if (!distances.length) return null
  return {
    id: meta.id,
    label: meta.label,
    s0: Math.min(...distances),
    s1: Math.max(...distances),
    n: distances.length,
    gapToPlayerS: meta.gapToPlayerS,
  }
}

/** A gap in seconds as a TV caption: +0:45, +1:12 */
export function gapCaption(gapS: number): string {
  const s = Math.max(0, Math.round(gapS))
  return `+${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** In a race, stay close to the course and aim at a real rider, even when the
 * pack stretches out. The moving shots share the same target after clearance. */
export function raceTrackingPose(plan: ShotPlan, i: PoseInput, heightAt: HeightAt): Pose {
  const { subject: s, dir: [tx, tz] } = i
  const k = i.still ? 0.5 : easeInOut(i.k)
  const side = plan.side
  const moto = plan.kind === 'moto'
  if (moto && plan.finishAnchor) {
    const pos = plan.finishAnchor
    const look = { ...s, y: s.y + 1 }
    return { pos, look, fov: fovForFrame(Math.hypot(pos.x - s.x, pos.z - s.z), 6, i.aspect, 15, 75), near: .3 }
  }
  if (moto && plan.playerFocus) {
    // Look over the wheel behind the player. Keep both tyres above the
    // bottom graphics and leave room in front to see the sprint line.
    const back = 4.8, across = .68 * side
    const x = s.x - tx * back - tz * across
    const z = s.z - tz * back + tx * across
    const up = Math.max(2.85, 1.34 + (i.chaseSlope ?? 0) * back)
    const y = Math.max(s.y + up - (i.grade ?? 0) * back, heightAt(x, z) + 2.1)
    const look = { x: s.x, y: s.y + 1.15, z: s.z }
    return { pos: { x, y, z }, look, fov: i.aspect > 1.2 ? 48 : 54, near: .3 }
  }
  if (moto && plan.moto && !plan.followMoto) {
    const offset = (along: number, across: number, up: number) => ({
      x: s.x + tx * along - tz * side * across,
      y: s.y + up,
      z: s.z + tz * along + tx * side * across,
    })
    const motion = i.still ? undefined : plan.motion
    const t = i.still ? 0 : i.tSec
    const lean = motion?.lean ?? 0
    const lag = motion?.lag ?? 0
    const pan = motion?.pan ?? 0
    // Move the lens along a different line for each take. Lean shifts the
    // operator into the bend while the stabilised horizon stays level.
    const rear = plan.moto === 'rear'
    const climb = plan.moto === 'climb'
    const alongside = plan.moto === 'side'
    const solo = plan.moto === 'solo'
    const along = rear ? -6 - 3 * k : solo ? 4.5 + 4.5 * k : alongside ? -2.6 + 5 * k : (climb ? 3.8 : 6) * (1 - k)
    const across = rear ? 2.1 : solo ? 2.8 : alongside ? 4.7 : lerp(3.2, 4.3, k)
    const height = rear ? 1.85 : climb ? 0.98 : alongside ? 1.45 : 1.16
    const pos = offset(along + lag, across + side * lean + 0.09 * Math.sin(t * 1.3),
      height + 0.022 * Math.sin(t * 5.2) - 0.22 * lean * lean)
    pos.y = Math.max(pos.y, heightAt(pos.x, pos.z) + CLEAR_M.moto)
    const look = offset((rear ? 1 : 0) + pan + lag * 0.2, 0, 0.96)
    const distance = Math.hypot(pos.x - s.x, pos.z - s.z)
    const frame = (climb ? 2.9 : alongside ? 4.6 : 3.8) + Math.abs(pan) * 1.4
    return { pos, look, fov: fovForFrame(distance, frame, i.aspect, 24, 76), near: 0.3 }
  }
  if (moto && i.aspect > 1.2) {
    const { right, up, clearance, fov } = CLOSE_CHASE
    // See over the packed grid, then settle over the shoulder. A new cut
    // must not replay the opening move halfway through a race.
    const progress = i.still ? 1 : Math.max(0, Math.min(1, ((i.raceMetres ?? 40) - 16) / 24))
    const start = 1 - progress * progress * (3 - 2 * progress)
    const back = CLOSE_CHASE.back + 2.4 * start
    const x = s.x - tx * back - tz * right
    const z = s.z - tz * back + tx * right
    const y = Math.max(s.y + up + 3.2 * start - Math.max(0, i.grade ?? 0) * back, heightAt(x, z) + clearance)
    const look = { x: s.x, y: s.y + lerp(chaseAimHeight(Math.hypot(back, right)), 1.15, start), z: s.z }
    return { pos: { x, y, z }, look, fov, near: .3 }
  }
  if (moto && plan.followMoto) {
    // Look past the player's shoulder so the road, arch and sprinting riders
    // stay visible above the player's back.
    const x = s.x - tx * 6 - tz * side * 0.9
    const z = s.z - tz * 6 + tx * side * 0.9
    const pos = { x, y: Math.max(s.y + 2.8, heightAt(x, z) + 2), z }
    const look = { x: s.x + tx * 2.5, y: s.y + 1.25, z: s.z + tz * 2.5 }
    return { pos, look, fov: fovForFrame(6, 5.2, i.aspect, 40, 70), near: 0.3 }
  }
  const drone = plan.kind === 'drone-reveal'
  const orbit = plan.kind === 'heli-orbit'
  // Track from a front quarter into a side view, keeping the rider
  // centred while the background moves. Widen for a stretched bunch.
  const span = Math.max(0, Math.min(34, i.spreadM ?? 0) - 7)
  const sweep = lerp(0.42, 1.16, k)
  const radius = 15 + span * .32
  const along = moto ? 7 : drone ? -lerp(8, 17, k) : orbit ? lerp(-12, 12, k) : Math.cos(sweep) * radius
  const lateral = side * (moto ? 1.65 : drone ? 1.2 : orbit ? 10 : Math.sin(sweep) * radius)
  const up = moto ? 2.45 : drone ? lerp(4, 9, k) : orbit ? 19 : 13 + span * .21
  const x = s.x + tx * along - tz * lateral
  const z = s.z + tz * along + tx * lateral
  const pos = { x, y: Math.max(s.y + up, heightAt(x, z) + (moto ? 2 : 4)), z }
  const look = { x: s.x, y: s.y + 1, z: s.z }
  const distance = Math.hypot(pos.x - s.x, pos.y - look.y, pos.z - s.z)
  const frame = moto ? 5.2 : drone ? lerp(7, 13, k) : 15 + span * .49
  return { pos, look, fov: fovForFrame(distance, frame, i.aspect, 20, 64), near: 0.3 }
}
