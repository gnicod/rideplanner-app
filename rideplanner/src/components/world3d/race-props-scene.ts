import { podiumShot } from './podium-camera'
import { podiumConfetti } from './podium-confetti'
import { podiumMotion, type PodiumJoint } from './podium-motion'
import { podiumKit, podiumRider, type PodiumKit } from './podium-rider'
import { paintInstance } from '../../../packages/terrae-worlds/instance-updates'
import type { StageGuest as Guest, StageStands } from '../../../packages/terrae-worlds'
import { windowRaceStructure } from './race-structure'
// Race mode's props in the 3D world (race-mode-plan.md §3–4), drawn from lib/race/props.ts
// (raceProps: a pure race state → props state). This file: the moto ardoisier, a race motorbike
// with its rider and the pillion holding up the slate with the gaps in chalk, riding beside the
// group it times (two draws: the bike and riders, with the wheels turned in the vertex shader;
// the slate face and the plates, one canvas texture). The finish: the arch over our road with
// its ARRIVÉE banner, the chequered line, barriers and a crowd along the last 200 m, and the
// flamme rouge 1 km out (built once per race). The podium once the race is over:
// three steps past the line with the top three in their team kits holding flowers (two draws);
// the world's camera orbits it (podiumFocus) with the free-look drag. Low-poly toon, vertex colours.

import { finishCamera } from '../../lib/world3d/finish-camera'
import type { Caller } from '../../lib/audio/supporter-call'
import type { SlateWords } from '../../../packages/terrae-cycling'
import * as THREE from 'three'
import { laneSide, orbit } from '@terrae/engine/environment'
import type { LineProp, PodiumStep, RaceProps } from '../../lib/race/props'
import { slateText } from '../../lib/race/props'
import { RAINBOW, NATIONAL_KITS, championBase, kitNation, type Nation, type Jersey } from '../../../packages/terrae-cycling/jerseys'
import { gradeAt, tangentAt, trackAt, type Track } from '@terrae/engine/routes'
import { tintWhiteOnly, type makeToon, roadProfileY } from '@terrae/engine/scene'

export type { SlateWords, RacePropsProvider } from '../../../packages/terrae-cycling'

type Toon = ReturnType<typeof makeToon>
const C = (h: string) => new THREE.Color(h)

// ---------- the moto ----------

const MOTO = {
  white: C('#f3f2ee'), blue: C('#1f4fa8'), yellow: C('#f2c21b'), dark: C('#23262c'), engine: C('#4a4e56'),
  tyre: C('#1b1c20'), rim: C('#5a5f68'), spoke: C('#d9dce2'), disc: C('#a9adb5'), silver: C('#c9ccd2'),
  screen: C('#9fb4c4'), seat: C('#1d1e22'), jacket: C('#2a3550'), vest: C('#ff7a1a'), glove: C('#202226'),
  helmetA: C('#f4f4f2'), tail: C('#d01818'), lamp: C('#fff6d8'), helmetB: C('#1f4fa8'), visor: C('#1a2230'), skin: C('#e0ae8c'), wood: C('#9a6b3c'),
}
const WHEEL_R = 0.32
const FRONT_X = 0.72
const REAR_X = -0.68
/** Slate board: its middle in the moto's frame (facing back, -x), half sizes */
const BOARD = { x: -0.92, y: 1.92, hw: 0.46, hh: 0.3 }

const boxCorners = new THREE.BoxGeometry().toNonIndexed().attributes.position.array

/** One geometry from primitives: positions, colours, and per vertex the wheel it turns with */
class Kit {
  private readonly corner = new THREE.Vector3()
  p: number[] = []
  c: number[] = []
  /** Wheel centre (x, y, z) and 1 for wheel vertices, 0 otherwise */
  private w: number[] = []
  /** Applied after each part's own matrix (a posed body part), null: none */
  xf: THREE.Matrix4 | null = null
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, col: THREE.Color, wheel?: [number, number, number]): this {
    // Allocate the optional wheel stream only on the motorbike.
    if (wheel && !this.w.length) this.w = new Array(this.p.length / 3 * 4).fill(0)
    const g = geo.index ? geo.toNonIndexed() : geo
    g.applyMatrix4(m)
    if (this.xf) g.applyMatrix4(this.xf)
    const pa = g.attributes.position.array
    for (let i = 0; i < pa.length; i += 3) {
      this.p.push(pa[i], pa[i + 1], pa[i + 2])
      this.c.push(col.r, col.g, col.b)
      if (wheel) this.w.push(wheel[0], wheel[1], wheel[2], 1)
      else if (this.w.length) this.w.push(0, 0, 0, 0)
    }
    if (g !== geo) g.dispose()
    geo.dispose()
    return this
  }
  // Hundreds of barrier tubes and panels are built together on approach.
  // Emit the same flat face order without constructing UVs, indices or
  // normals for each box. The combined mesh computes its normals once.
  solidBox(w: number, h: number, d: number, matrix: THREE.Matrix4, col: THREE.Color) {
    if (this.xf) return this.add(new THREE.BoxGeometry(w, h, d), matrix, col)
    const p = this.corner
    for (let i = 0; i < boxCorners.length; i += 3) {
      p.set(Math.fround(w * boxCorners[i]), Math.fround(h * boxCorners[i + 1]), Math.fround(d * boxCorners[i + 2]))
      p.applyMatrix4(matrix)
      this.p.push(p.x, p.y, p.z)
      this.c.push(col.r, col.g, col.b)
      if (this.w.length) this.w.push(0, 0, 0, 0)
    }
    return this
  }
  /** A box between two points (its long axis), `w` wide (z) and `t` thick */
  bar(a: THREE.Vector3, b: THREE.Vector3, w: number, t: number, col: THREE.Color): this {
    const d = new THREE.Vector3().subVectors(b, a)
    const len = d.length()
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize())
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
    return this.solidBox(len, t, w, m, col)
  }
  box(x: number, y: number, z: number, sx: number, sy: number, sz: number, col: THREE.Color, rotZ = 0): this {
    const m = new THREE.Matrix4().makeRotationZ(rotZ).setPosition(x, y, z)
    return this.solidBox(sx, sy, sz, m, col)
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    if (this.w.length) g.setAttribute('aWheel', new THREE.Float32BufferAttribute(this.w, 4))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/**
 * Pulled over for the time check: the pillion turns about their hips towards the road and holds
 * the slate up a little higher, facing the riders passing from behind. Pose 1: pulled over on
 * the left verge (right-hand traffic: the road on the right); pose 2: its mirror, on the right
 * verge where traffic keeps left
 */
export type MotoPose = 0 | 1 | 2
const PILLION_TURN = 1.0
function pillionPose(pose: MotoPose): THREE.Matrix4 | null {
  if (!pose) return null
  const pivot = v(-0.55, 0, 0)
  return new THREE.Matrix4().makeTranslation(pivot.x, 0.12, pivot.z).multiply(new THREE.Matrix4().makeRotationY(pose === 1 ? PILLION_TURN : -PILLION_TURN)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, 0, -pivot.z))
}

/**
 * The race motorbike (faces +x, wheels on y = 0), its rider and the pillion facing back with the
 * board's frame. Pose 1 (stopped on the verge): the rider's left foot down on the ground, the
 * pillion turned to the road with the slate up. Same parts in the same order: pose 1 is the
 * morph target of pose 0
 */
export function motoGeometry(pose: MotoPose = 0, seg = 1, marshal = false): THREE.BufferGeometry {
  // Segment counts times `seg` (Epic: the high-poly moto)
  const n = (k: number) => Math.max(3, Math.round(k * seg))
  const k = new Kit()
  const zAxis = new THREE.Matrix4().makeRotationX(Math.PI / 2)
  for (const wx of [FRONT_X, REAR_X]) {
    const centre: [number, number, number] = [wx, WHEEL_R, 0]
    const at = (dz = 0) => new THREE.Matrix4().copy(zAxis).setPosition(wx, WHEEL_R, dz)
    k.add(new THREE.CylinderGeometry(WHEEL_R, WHEEL_R, 0.13, n(14)), at(), MOTO.tyre, centre)
    k.add(new THREE.CylinderGeometry(WHEEL_R * 0.72, WHEEL_R * 0.72, 0.14, n(14)), at(), MOTO.rim, centre)
    // Three spokes each side (they show the wheel turning) and the brake disc
    for (const side of [-1, 1]) {
      for (let s = 0; s < 3; s++) {
        const m = new THREE.Matrix4().makeRotationZ((s * Math.PI) / 3).setPosition(wx, WHEEL_R, side * 0.073)
        k.add(new THREE.BoxGeometry(WHEEL_R * 1.4, 0.035, 0.01), m, MOTO.spoke, centre)
      }
    }
    k.add(new THREE.CylinderGeometry(0.13, 0.13, 0.16, n(10)), at(), MOTO.disc, centre)
  }
  // Fork up to the steering head, swing arm back to the rear axle
  for (const side of [-1, 1]) k.bar(v(FRONT_X, WHEEL_R, side * 0.1), v(0.5, 0.98, side * 0.09), 0.05, 0.05, MOTO.silver)
  for (const side of [-1, 1]) k.bar(v(REAR_X, WHEEL_R, side * 0.1), v(-0.1, 0.45, side * 0.12), 0.05, 0.07, MOTO.dark)
  // Engine and exhaust
  k.box(0.08, 0.52, 0, 0.62, 0.36, 0.34, MOTO.engine)
  k.add(new THREE.CylinderGeometry(0.06, 0.07, 0.42, n(8)), new THREE.Matrix4().makeRotationZ(Math.PI / 2 - 0.45).setPosition(-0.42, 0.62, 0.2), MOTO.silver)
  // Fairing: the nose and its flanks in white with the blue stripe, the screen above
  k.box(0.62, 0.86, 0, 0.42, 0.42, 0.5, MOTO.white, -0.35)
  k.box(0.36, 0.7, 0, 0.36, 0.34, 0.54, MOTO.white)
  k.box(0.5, 0.76, 0, 0.5, 0.07, 0.56, MOTO.blue, -0.2)
  k.box(0.7, 1.13, 0, 0.06, 0.26, 0.38, MOTO.screen, -0.5)
  // Tank, seat (long, two up), tail
  k.box(0.18, 0.98, 0, 0.42, 0.18, 0.4, MOTO.blue)
  k.box(-0.38, 0.92, 0, 0.66, 0.08, 0.32, MOTO.seat)
  k.box(-0.76, 0.86, 0, 0.32, 0.16, 0.28, MOTO.white, 0.12)
  // Rear mudguard, tail light, headlight
  k.box(-0.74, 0.7, 0, 0.3, 0.05, 0.16, MOTO.dark, 0.5)
  k.box(-0.93, 0.86, 0, 0.03, 0.06, 0.14, MOTO.tail)
  k.box(0.86, 0.88, 0, 0.04, 0.1, 0.18, MOTO.lamp, -0.35)
  // Handlebars and mirrors
  k.box(0.5, 1.07, 0, 0.05, 0.04, 0.72, MOTO.dark)
  for (const side of [-1, 1]) k.box(0.52, 1.2, side * 0.33, 0.03, 0.08, 0.1, MOTO.dark)
  // The rider: legs to the pegs (stopped: the left foot down on the ground), leaning on the bars, white helmet
  for (const side of [-1, 1]) {
    // The foot on the verge side goes down: the left (pose 1) or the right (pose 2)
    const down = (pose === 1 && side < 0) || (pose === 2 && side > 0)
    const knee = down ? v(0.12, 0.66, side * 0.36) : v(0.14, 0.88, side * 0.22)
    const foot = down ? v(0.06, 0.08, side * 0.46) : v(-0.02, 0.45, side * 0.2)
    k.bar(v(-0.12, 0.98, side * 0.17), knee, 0.13, 0.13, MOTO.jacket)
    k.bar(knee, foot, 0.1, 0.1, MOTO.jacket)
    k.box(foot.x + 0.04, foot.y - 0.03, foot.z, 0.2, 0.07, 0.09, MOTO.dark)
    k.bar(v(0.02, 1.42, side * 0.2), v(0.47, 1.08, side * 0.3), 0.08, 0.08, MOTO.jacket)
    k.box(0.49, 1.08, side * 0.31, 0.08, 0.08, 0.08, MOTO.glove)
  }
  k.bar(v(-0.14, 1.0, 0), v(0.08, 1.46, 0), 0.38, 0.26, MOTO.jacket)
  k.add(new THREE.SphereGeometry(0.15, n(10), n(8)), new THREE.Matrix4().setPosition(0.14, 1.6, 0), MOTO.helmetA)
  k.box(0.26, 1.6, 0, 0.06, 0.08, 0.2, MOTO.visor)
  if (marshal) {
    k.box(-0.74, 1.08, 0, 0.46, 0.32, 0.58, MOTO.vest)
    return k.geometry()
  }
  // The pillion, sitting backwards, in a high-vis vest, holding the board up for the riders behind
  k.xf = pillionPose(pose)
  for (const side of [-1, 1]) {
    k.bar(v(-0.52, 0.99, side * 0.17), v(-0.8, 0.92, side * 0.22), 0.13, 0.13, MOTO.jacket)
    k.bar(v(-0.8, 0.92, side * 0.22), v(-0.66, 0.52, side * 0.2), 0.1, 0.1, MOTO.jacket)
    k.bar(v(-0.58, 1.45, side * 0.2), v(BOARD.x + 0.08, BOARD.y - 0.05, side * (BOARD.hw - 0.04)), 0.08, 0.08, MOTO.vest)
  }
  k.bar(v(-0.52, 1.0, 0), v(-0.58, 1.48, 0), 0.38, 0.26, MOTO.vest)
  k.add(new THREE.SphereGeometry(0.15, n(10), n(8)), new THREE.Matrix4().setPosition(-0.6, 1.63, 0), MOTO.helmetB)
  k.box(-0.72, 1.63, 0, 0.06, 0.08, 0.2, MOTO.visor)
  // The board's wooden frame (its slate face is the textured mesh)
  k.box(BOARD.x + 0.02, BOARD.y, 0, 0.03, BOARD.hh * 2 + 0.06, BOARD.hw * 2 + 0.06, MOTO.wood)
  k.xf = null
  return k.geometry()
}

/** The moto in its riding pose with the two stopped poses as morph targets (0: left verge, 1: right verge) */
export function posedMotoGeometry(seg = 1): THREE.BufferGeometry {
  const g = motoGeometry(0, seg)
  g.morphAttributes.position = ([1, 2] as const).map((pose) => motoGeometry(pose, seg).attributes.position as THREE.BufferAttribute)
  return g
}

/** Canvas layout: the slate (512 × 320) above, the "ARDOISE" plate (256 × 64) below it */
const CANVAS_W = 512
const CANVAS_H = 384
const SLATE_H = 320

/** The slate face and the two plates (front and rear), UV-mapped on the canvas */
function boardGeometry(pose: MotoPose = 0): THREE.BufferGeometry {
  const pil = pillionPose(pose)
  const p: number[] = []
  const uv: number[] = []
  // A quad facing `nx` (+1: +x, -1: -x) at x, spanning z0..z1 (as seen from the front) and y0..y1, showing canvas pixels u0..u1, v0..v1 (top-down)
  const quad = (x: number, nx: 1 | -1, zl: number, zr: number, y0: number, y1: number, u0: number, u1: number, v0: number, v1: number) => {
    // Seen from +x, left is +z; from -x, left is -z
    const za = nx > 0 ? zl : -zl
    const zb = nx > 0 ? -zr : zr
    const U = (u: number) => u / CANVAS_W
    const V = (vv: number) => 1 - vv / CANVAS_H
    const a = [x, y0, za, U(u0), V(v1)]
    const b = [x, y0, zb, U(u1), V(v1)]
    const c = [x, y1, zb, U(u1), V(v0)]
    const d = [x, y1, za, U(u0), V(v0)]
    const tri = (q: number[][]) => q.forEach((t) => { p.push(t[0], t[1], t[2]); uv.push(t[3], t[4]) })
    // Counter-clockwise as the viewer sees it, from either side
    tri([a, b, c, a, c, d])
  }
  quad(BOARD.x - 0.002, -1, BOARD.hw, BOARD.hw, BOARD.y - BOARD.hh, BOARD.y + BOARD.hh, 0, CANVAS_W, 0, SLATE_H)
  // The slate turns with the pillion (pose 1)
  if (pil) {
    const t = new THREE.Vector3()
    for (let i = 0; i < 18; i += 3) {
      t.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(pil)
      p[i] = t.x
      p[i + 1] = t.y
      p[i + 2] = t.z
    }
  }
  // Plates: on the nose and under the tail
  quad(0.87, 1, 0.14, 0.14, 0.62, 0.72, 0, 256, SLATE_H, CANVAS_H)
  quad(-0.93, -1, 0.13, 0.13, 0.66, 0.76, 0, 256, SLATE_H, CANVAS_H)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  g.computeBoundingSphere()
  if (!pose) g.morphAttributes.position = [boardGeometry(1).attributes.position as THREE.BufferAttribute, boardGeometry(2).attributes.position as THREE.BufferAttribute]
  return g
}

/** Chalk on a slate: the lines, sized to fit; and the yellow "ARDOISE" plate */
export function drawSlate(ctx: CanvasRenderingContext2D, lines: readonly string[]): void {
  ctx.fillStyle = '#26302f'
  ctx.fillRect(0, 0, CANVAS_W, SLATE_H)
  // Old chalk, wiped
  ctx.fillStyle = 'rgba(235, 238, 230, 0.06)'
  for (let i = 0; i < 9; i++) ctx.fillRect(30 + ((i * 53) % 420), 40 + ((i * 71) % 230), 90, 14)
  const n = Math.max(1, lines.length)
  const font = (px: number) => `bold ${px}px "Comic Sans MS", "Chalkboard SE", "Segoe Print", cursive`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // One size for every line: the largest that fits the longest
  let size = Math.min(78, Math.floor((SLATE_H - 40) / n) - 10)
  ctx.font = font(size)
  while (size > 20 && lines.some((l) => ctx.measureText(l).width > CANVAS_W - 40)) {
    size -= 3
    ctx.font = font(size)
  }
  lines.forEach((line, i) => {
    const y = SLATE_H / 2 + (i - (n - 1) / 2) * (size + 14)
    // Chalk: a soft pass, then the stroke
    ctx.fillStyle = 'rgba(240, 242, 232, 0.35)'
    ctx.fillText(line, CANVAS_W / 2 + 2, y + 2)
    ctx.fillStyle = '#f1f2ea'
    ctx.fillText(line, CANVAS_W / 2, y)
  })
  ctx.fillStyle = '#f2c21b'
  ctx.fillRect(0, SLATE_H, 256, CANVAS_H - SLATE_H)
  ctx.fillStyle = '#1b1c20'
  ctx.font = 'bold 44px sans-serif'
  ctx.fillText('ARDOISE', 128, SLATE_H + 33)
  // The rest: plain (unused)
  ctx.fillStyle = '#26302f'
  ctx.fillRect(256, SLATE_H, 256, CANVAS_H - SLATE_H)
}

/** Seconds for the moto to settle on a new spot (it drops back or pulls ahead to its group) */
const MOTO_SETTLE_S = 2.5
/** Fastest it closes on its spot, m/s faster or slower than the group */
const MOTO_CLOSE_MS = 12
/** It enters this far ahead of its spot and drops back; leaves by pulling this far ahead */
const MOTO_ENTER_M = 70
const MOTO_GONE_M = 160
/** Resting on the left foot when stopped, radians (negative: towards the left of travel) */
const STOP_TILT = -0.11
/** Drawn up to this far from the camera */
const MOTO_DRAW_M = 900

export interface MotoState {
  on: boolean
  leaving: boolean
  /** Metres ahead of (positive) or behind its spot */
  off: number
  /** Its spot, and how fast that spot moves */
  target: number
  speed: number
  lane: number
}

/**
 * The moto's next state: it closes on its spot (the group's head + 8 m) easing over
 * MOTO_SETTLE_S, never more than MOTO_CLOSE_MS faster or slower than the group; it enters
 * MOTO_ENTER_M ahead and drops back, and leaves by pulling ahead. `still`: straight to its spot
 */
export function stepMoto(st: MotoState, spot: { distanceM: number; lane: number } | null, dt: number, still: boolean): MotoState {
  const s = { ...st }
  if (spot) {
    if (!s.on || s.leaving) {
      if (!s.on) {
        s.off = still ? 0 : MOTO_ENTER_M
        s.target = spot.distanceM
        s.lane = spot.lane
      } else s.off += s.target - spot.distanceM
      s.on = true
      s.leaving = false
    } else {
      // A new group: keep the moto where it is, its offset takes up the jump
      if (Math.abs(spot.distanceM - s.target) > 30) s.off += s.target - spot.distanceM
    }
    if (dt > 0) s.speed += ((spot.distanceM - s.target) / dt - s.speed) * Math.min(1, dt * 2)
    s.target = spot.distanceM
    s.lane += (spot.lane - s.lane) * Math.min(1, dt * 1.5)
    if (still) s.off = 0
    else {
      const want = s.off * Math.exp(-dt / MOTO_SETTLE_S)
      const step = Math.max(-MOTO_CLOSE_MS * dt, Math.min(MOTO_CLOSE_MS * dt, want - s.off))
      s.off += step
    }
  } else if (s.on) {
    s.leaving = true
    s.target += s.speed * dt
    s.off += (still ? MOTO_GONE_M : MOTO_CLOSE_MS * dt)
    if (s.off >= MOTO_GONE_M) {
      s.on = false
      s.leaving = false
    }
  }
  return s
}

// ---------- the finish ----------

const FIN = {
  arch: C('#1f4fa8'), archDark: C('#183c80'), base: C('#2a2d33'), pole: C('#c9ccd2'), red: C('#d3121b'),
  barrier: C('#b9bec6'), panels: [C('#f2c21b'), C('#f4f4f2'), C('#1f4fa8'), C('#e8641b')],
  skin: [C('#e0ae8c'), C('#c98e6b'), C('#8d5a3f'), C('#f1c7a5')],
  shirts: [C('#d0102a'), C('#1f56b8'), C('#f2b705'), C('#f4f4f2'), C('#3f8f5a'), C('#e8641b'), C('#7a3fa0'), C('#2a2d33'), C('#f2c21b'), C('#5fb3d9')],
  legs: [C('#2b3b5c'), C('#3a3d44'), C('#6b5b45'), C('#20232a')],
}
/** The barriers line the last stretch, this long, on the shoulders */
export const BARRIER_M = 200
const BARRIER_LANE = 3.75
const BARRIER_LEN = 2.2
/** The arch's feet stand this far from our centre line (beyond the shoulders), its beam this high */
const ARCH_HALF = 4.7
const ARCH_H = 5.6
/**
 * Static banner atlas: ARRIVÉE (1024 × 160); the chequers (256 × 96) and the step numbers;
 * SPRINT and KOM banners (512 × 96 each); the climb categories HC, 1-4 (96 × 96 cells)
 */
const ATLAS_W = 1024
const RAIL_Y = 512
const ATLAS_H = RAIL_Y + 96
const LINE_Y = 256
const CAT_Y = 352
const CATEGORIES = ['HC', '1', '2', '3', '4']
/** A time trial's check banner (POINTAGE, 512 × 96 right of the categories) and its numbers (64 × 64 cells under them) */
const CHECK_X = 512
const NUM_Y = 448
const CHECK_NUMS = 8

/** A pseudo-random 0..1 from an integer (stable crowd) */
const hash = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

// Change the sign only once the rider has crossed the line. The same
// physical banner is visible from both carriageways on all three passes.
export function lapsToGo(finishM: number, lapM?: number, riderM = 0) {
  return lapM ? Math.max(0, Math.min(2, Math.floor((finishM - riderM + 1) / lapM))) : 0
}

function summitTile(giro: boolean) {
  return giro ? [16, LINE_Y] : [544, 160]
}

export function drawBannerAtlas(ctx: CanvasRenderingContext2D, giro = false, art?: StageStands['art'], laps = 0): void {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // Four rail panels share the existing race atlas and mip chain.
  // Leave the outer texels clear of lettering at grazing camera angles.
  const night = giro ? '#511035' : '#102642'
  const bright = giro ? '#ff8cb4' : '#ffcc21'
  for (let tile = 0; tile < 4; tile++) {
    const x = tile * 256
    ctx.fillStyle = [bright, night, '#fff9ee', night][tile]
    ctx.fillRect(x, RAIL_Y, 256, 96)
    ctx.fillStyle = tile === 0 || tile === 2 ? night : bright
    if (tile === 2 && art) {
      // The regional silk is printed beside the road and on both uprights.
      ctx.fillStyle = night
      ctx.fillRect(x, RAIL_Y, 256, 96)
      ctx.fillStyle = '#fff9ee'
      ctx.fillRect(x + 54, RAIL_Y + 5, 148, 86)
      art.flag(ctx, x + 58, RAIL_Y + 9, 140, 78)
      for (const edge of [x + 18, x + 226]) {
        ctx.fillStyle = bright
        ctx.fillRect(edge, RAIL_Y + 8, 12, 80)
      }
    } else if (tile === 1 && art?.profile) {
      // Print the stage silhouette and its finish flag into the existing tile.
      ctx.beginPath()
      ctx.moveTo(x + 14, RAIL_Y + 81)
      art.profile.forEach((v, i, a) => ctx.lineTo(x + 14 + i * 207 / (a.length - 1), RAIL_Y + 66 - 51 * v))
      ctx.lineTo(x + 221, RAIL_Y + 81)
      ctx.fill()
      ctx.fillStyle = '#fff9ee'
      ctx.fillRect(x + 222, RAIL_Y + 12, 4, 69)
      for (let i = 0; i < 9; i += 2) {
        ctx.fillRect(x + 226 + (i % 3) * 6, RAIL_Y + 12 + Math.floor(i / 3) * 6, 6, 6)
      }
    } else if (tile === 0 || tile === 3) {
      ctx.font = 'italic 900 51px sans-serif'
      const message = tile === 0 ? (giro ? 'FORZA!' : 'ALLEZ !') : art?.name ?? (giro ? 'ITALIA' : 'RÉGIONS')
      ctx.fillText(message, x + 128, RAIL_Y + 51, 218)
    } else {
      for (let i = 0; i < 4; i++) {
        const base = x + 16 + i * 54
        ctx.fillStyle = i === 1 ? bright : tile === 1 ? '#fff9ee' : night
        ctx.beginPath()
        ctx.moveTo(base, RAIL_Y + 77)
        ctx.lineTo(base + 28, RAIL_Y + 19)
        ctx.lineTo(base + 59, RAIL_Y + 19)
        ctx.lineTo(base + 31, RAIL_Y + 77)
        ctx.fill()
      }
    }
  }
  ctx.fillStyle = night
  ctx.fillRect(0, 0, ATLAS_W, 160)
  ctx.fillStyle = bright
  ctx.fillRect(0, 0, ATLAS_W, 9)
  ctx.fillRect(0, 151, ATLAS_W, 9)
  if (art) {
    // Match the townspeople's colours to the finish. Keep the text clear of
    // the atlas edges and leave uninterrupted space for long place names.
    ctx.fillStyle = '#fff9ee'
    ctx.fillRect(22, 23, 181, 114)
    art.flag(ctx, 28, 29, 169, 102)
    ctx.font = 'italic 900 78px sans-serif'
    ctx.fillStyle = '#fff9ee'
    ctx.fillText(laps === 2 ? '2 TOURS' : laps === 1 ? 'DERNIER TOUR' : giro ? 'ARRIVO' : 'ARRIVÉE', 407, 86, 340)
    ctx.fillStyle = bright
    ctx.fillRect(597, 32, 7, 96)
    ctx.font = 'italic 900 88px sans-serif'
    ctx.fillText(art.name, 802, 86, 362)
  } else {
    for (const sign of [-1, 1]) {
      const edge = sign === 1 ? 0 : ATLAS_W
      for (let i = 0; i < 3; i++) {
        const x = edge + sign * (42 + i * 54)
        ctx.fillStyle = i === 2 ? '#fff9ee' : bright
        ctx.beginPath()
        ctx.moveTo(x, 32)
        ctx.lineTo(x + sign * 36, 32)
        ctx.lineTo(x + sign * 72, 80)
        ctx.lineTo(x + sign * 36, 128)
        ctx.lineTo(x, 128)
        ctx.lineTo(x + sign * 36, 80)
        ctx.fill()
      }
    }
    ctx.fillStyle = '#ffffff'
    ctx.font = 'italic 900 106px sans-serif'
    ctx.fillText(giro ? 'ARRIVO' : 'ARRIVÉE', ATLAS_W / 2, 84)
  }
  // Chequers, 8 × 3
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#111111' : '#f4f4f2'
    ctx.fillRect(i * 32, 160 + j * 32, 32, 32)
  }
  ctx.fillStyle = '#f4f4f2'
  ctx.fillRect(256, 160, ATLAS_W - 256, 96)
  // The podium's step numbers, 96 × 96 cells from x = 256
  ctx.fillStyle = '#1f4fa8'
  ctx.font = 'bold 84px sans-serif'
  for (let i = 0; i < 3; i++) ctx.fillText(String(i + 1), 256 + i * 96 + 48, 160 + 52)
  // The spare strip beside the podium numbers holds the Giro banner.
  for (const [x, y, width, colour] of [[0, LINE_Y, 512, '#068444'], [544, 160, 480, '#b52480']] as const) {
    ctx.fillStyle = colour
    ctx.fillRect(x, y, width, 96)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x, y, width, 6)
    ctx.fillRect(x, y + 90, width, 6)
    ctx.font = 'italic 900 68px sans-serif'
    ctx.fillText('SPRINT', x + width / 2, y + 51)
  }
  // Only one sprint palette is used per race. The other rectangle
  // holds a mountain plate without touching the time trial artwork.
  if (art?.altitude) {
    const [x, y] = summitTile(giro)
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = '#fffdf1'
    ctx.fillRect(0, 0, 480, 96)
    ctx.fillStyle = '#173d5e'
    ctx.fillRect(4, 4, 472, 88)
    ctx.fillStyle = '#fffdf1'
    ctx.fillRect(8, 8, 464, 80)
    ctx.fillStyle = '#20517a'
    ctx.fillRect(11, 11, 153, 74)
    ctx.fillStyle = '#fffdf1'
    ctx.beginPath()
    for (const [px, py] of [[15, 85], [59, 39], [76, 57], [101, 19], [160, 85]]) ctx.lineTo(px, py)
    ctx.fill()
    ctx.fillStyle = '#152730'
    ctx.font = '900 76px sans-serif'
    ctx.fillText(art.altitude + ' m', 317, 52, 276)
    ctx.restore()
  }
  ctx.fillStyle = '#172730'
  ctx.fillRect(512, NUM_Y, 512, 64)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 43px sans-serif'
  for (const [i, metres] of [300, 150, 50].entries()) ctx.fillText(metres + ' m', 596 + 168 * i, NUM_Y + 34, 157)
  // KOM: red polka dots on white, the word in red on a white plate
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(512, LINE_Y, 512, 96)
  ctx.fillStyle = '#e23a4e'
  for (let i = 0; i < 16; i++) for (let j = 0; j < 3; j++) {
    ctx.beginPath()
    ctx.arc(512 + 16 + i * 32 + (j % 2) * 16, LINE_Y + 16 + j * 32, 9, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(512 + 150, LINE_Y + 14, 212, 68)
  ctx.fillStyle = '#c8102e'
  ctx.font = 'bold 60px sans-serif'
  ctx.fillText('KOM', 768, LINE_Y + 50)
  // Categories: red on white with dots round the edge
  CATEGORIES.forEach((c, i) => {
    const x = i * 96
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x, CAT_Y, 96, 96)
    ctx.fillStyle = '#e23a4e'
    for (const [dx, dy] of [[12, 12], [84, 12], [12, 84], [84, 84]]) {
      ctx.beginPath()
      ctx.arc(x + dx, CAT_Y + dy, 8, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#c8102e'
    ctx.font = `bold ${c.length > 1 ? 52 : 70}px sans-serif`
    ctx.fillText(c, x + 48, CAT_Y + 52)
  })
  // The 32 × 96 gutter between the last KOM category and the time
  // check holds the last-kilometre label, turned upright on the beam.
  ctx.save()
  ctx.translate(CHECK_X, CAT_Y)
  ctx.rotate(Math.PI / 2)
  ctx.fillStyle = '#cf102b'
  ctx.fillRect(0, 0, 96, 32)
  ctx.fillStyle = '#fffdf1'
  ctx.font = 'italic 900 26px sans-serif'
  ctx.fillText('1 km', 48, 17, 78)
  ctx.restore()
  // POINTAGE (the time check): white on near-black, red bands, a stopwatch at the left
  ctx.fillStyle = '#1b1d22'
  ctx.fillRect(CHECK_X, CAT_Y, 512, 96)
  ctx.fillStyle = '#d3121b'
  ctx.fillRect(CHECK_X, CAT_Y, 512, 8)
  ctx.fillRect(CHECK_X, CAT_Y + 88, 512, 8)
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 6
  ctx.beginPath()
  ctx.arc(CHECK_X + 56, CAT_Y + 52, 24, 0, Math.PI * 2)
  ctx.moveTo(CHECK_X + 56, CAT_Y + 52)
  ctx.lineTo(CHECK_X + 56, CAT_Y + 36)
  ctx.moveTo(CHECK_X + 50, CAT_Y + 22)
  ctx.lineTo(CHECK_X + 62, CAT_Y + 22)
  ctx.stroke()
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 60px sans-serif'
  ctx.fillText(giro ? 'INTERTEMPO' : 'POINTAGE', CHECK_X + 290, CAT_Y + 52, 382)
  // The check numbers: white on red
  for (let i = 0; i < CHECK_NUMS; i++) {
    ctx.fillStyle = '#d3121b'
    ctx.fillRect(i * 64, NUM_Y, 64, 64)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 50px sans-serif'
    ctx.fillText(String(i + 1), i * 64 + 32, NUM_Y + 35)
  }
}

// ---------- intermediate sprint and KOM lines ----------

export interface LineGeometry {
  solid: THREE.BufferGeometry
  textured: THREE.BufferGeometry
  centre: THREE.Vector3
}

/** A gantry's line: a sprint, a KOM (its category), or a time trial's check (`category`: its number) */
export type GantryLine = Omit<LineProp, 'kind'> & { kind: LineProp['kind'] | 'check' }

// Keep the same seeded admissions, clothing and spaces at each rail.
// Other race renderers still use the self-contained geometry below.
function guest(at: number, side: number, height: number, shirt: THREE.Color, id: number): Guest {
  return { at, side, height, shirt, clap: hash(id + 23) < .38, turn: .18 + .65 * hash(id + 27) }
}

/** A gantry over our road at a sprint, KOM or time-check line: two poles, the bar, the banner on both faces (the KOM with its category, the check with its number) */
export function lineGeometry(
  track: Track, line: GantryLine,
  groundY: (x: number, z: number) => number, giro = false, flags?: readonly string[],
  guests?: Guest[],
): LineGeometry {
  const k = new Kit()
  const tp: number[] = []
  const tuv: number[] = []
  const sAt = Math.max(0, Math.min(track.total, line.atM))
  const p = trackAt(track, sAt)
  const [tx, tz] = tangentAt(track, sAt, 4)
  const rx = -tz
  const rz = tx
  const W = (along: number, l: number, y: number) => v(p.x + tx * along + rx * l, y, p.z + tz * along + rz * l)
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0: number, v0: number, u1: number, v1: number) => {
    const U = (u: number) => u / ATLAS_W
    const V = (vv: number) => 1 - vv / ATLAS_H
    for (const [q, uu, vv] of [[a, U(u0), V(v1)], [b, U(u1), V(v1)], [c, U(u1), V(v0)], [a, U(u0), V(v1)], [c, U(u1), V(v0)], [d, U(u0), V(v0)]] as Array<[THREE.Vector3, number, number]>) {
      tp.push(q.x, q.y, q.z)
      tuv.push(uu, vv)
    }
  }
  const y = p.y
  for (const side of [-1, 1]) {
    const foot = W(0, side * ARCH_HALF, 0)
    const g = Math.min(y, groundY(foot.x, foot.z))
    const h = y + 5.7 - g
    k.add(new THREE.CylinderGeometry(0.1, 0.12, h + 0.6, 6), new THREE.Matrix4().setPosition(foot.x, g + h / 2 - 0.3, foot.z), FIN.pole)
  }
  const bar = new THREE.Matrix4().makeBasis(v(tx, 0, tz), v(0, 1, 0), v(rx, 0, rz)).setPosition(p.x, y + 5.7, p.z)
  k.solidBox(0.1, 0.1, ARCH_HALF * 2, bar, FIN.pole)
  // The banner's backing board
  const board = new THREE.Matrix4().makeBasis(v(tx, 0, tz), v(0, 1, 0), v(rx, 0, rz)).setPosition(p.x, y + 5.05, p.z)
  k.solidBox(0.06, 1.1, 6.4, board, FIN.pole)
  const kom = line.kind === 'kom'
  const check = line.kind === 'check'
  const num = check ? Math.max(1, Math.min(CHECK_NUMS, Number(line.category) || 1)) - 1 : -1
  const cat = kom ? CATEGORIES.indexOf(String(line.category ?? '').toUpperCase()) : check ? num : -1
  const wide = cat >= 0 ? 2.4 : 3.1
  const [u0, u1] = check ? [CHECK_X, CHECK_X + 512] : kom ? [512, 1024] : giro ? [544, 1024] : [0, 512]
  const bannerY = check ? CAT_Y : !kom && giro ? 160 : LINE_Y
  for (const face of [-1, 1]) {
    // Facing the riders coming in (-t) and the other way; the viewer's left is the road's left (-r) from the front
    const o = face * 0.035
    const L = (l: number) => (face < 0 ? l : -l)
    const left = cat >= 0 ? -3.1 : -wide
    quad(W(o, L(left), y + 4.55), W(o, L(left + wide * 2), y + 4.55), W(o, L(left + wide * 2), y + 5.55), W(o, L(left), y + 5.55), u0, bannerY, u1, bannerY + 96)
    if (check) quad(W(o, L(2.0), y + 4.55), W(o, L(3.1), y + 4.55), W(o, L(3.1), y + 5.55), W(o, L(2.0), y + 5.55), num * 64, NUM_Y, num * 64 + 64, NUM_Y + 64)
    else if (cat >= 0) quad(W(o, L(2.0), y + 4.55), W(o, L(3.1), y + 4.55), W(o, L(3.1), y + 5.55), W(o, L(2.0), y + 5.55), cat * 96, CAT_Y, cat * 96 + 96, CAT_Y + 96)
  }
  if (line.kind === 'sprint' || check) {
    // All along-road details use their own road frame. A single tangent
    // would cut the inside of a bend or float on rolling approaches.
    const ink = C(check ? '#293747' : giro ? '#b52480' : '#068444')
    const stripe = C(check ? '#f1543e' : giro ? '#ff9bc5' : '#b9eb46')
    const white = C('#fffbee')
    const flag = flags?.map(C) ?? [ink, white, stripe]
    const dark = C('#192a39')
    const frame = (s: number) => {
      const centre = trackAt(track, s)
      const [x, z] = tangentAt(track, s, 3)
      const point = (a: number, d: number, h: number) =>
        v(centre.x + x * a - z * d, centre.y + h, centre.z + z * a + x * d)
      const basis = new THREE.Matrix4().makeBasis(v(x, 0, z), v(0, 1, 0), v(-z, 0, x))
      const box = (a: number, d: number, h: number, w: number, l: number, t: number, c: THREE.Color, lean = 0) => {
        k.solidBox(
          w, t, l,
          basis
            .clone()
            .multiply(new THREE.Matrix4().makeRotationZ(lean))
            .setPosition(point(a, d, h)),
          c,
        )
      }
      return { point, box }
    }
    const gate = frame(sAt)
    // The timing stripe follows the road crown and the exact scoring station.
    for (let i = 0; i < 16; i++) {
      const l0 = (i - 8) * 0.4,
        l1 = l0 + 0.4
      const end = (l: number, a: number) => gate.point(a, l, roadProfileY(l, 3.25) + 0.028 + a * gradeAt(track, sAt))
      for (const [a, b, col] of [
        [-0.31, -0.08, white],
        [-0.08, 0.08, dark],
        [0.08, 0.31, white],
      ] as const) {
        const A = end(l0, a),
          B = end(l1, a),
          D = end(l0, b),
          E = end(l1, b)
        for (const pt of [A, B, E, A, E, D]) {
          k.p.push(pt.x, pt.y, pt.z)
          k.c.push(col.r, col.g, col.b)
        }
      }
    }
    for (const side of [-1, 1]) {
      const d = side * 4.32
      gate.box(0, d, 2.38, 0.8, 0.67, 5.63, ink)
      gate.box(0, d, 0.29, 1.14, 0.91, 0.95, dark)
      gate.box(0, d, 4.91, 0.92, 0.79, 1.41, ink)
      for (const y of [1, 1.33, 4.18, 5.66]) gate.box(0, d, y, 0.93, 0.8, 0.14, stripe)
      gate.box(0, side * 3.59, 5.04, 0.55, 0.92, 1.16, ink)
      for (const y of [4.78, 5.05, 5.32]) gate.box(-0.292, side * 3.6, y, 0.061, 0.55, 0.088, white)
      // Twin camera pods and the diagonal metal braces above the beam.
      gate.box(0, d, 6.12, 0.52, 0.47, 0.44, dark)
      gate.box(-0.26, d, 6.12, 0.14, 0.24, 0.21, white)
    }
    gate.box(0, 0, 4.445, 0.59, 9.33, 0.12, dark)
    for (const y of [5.66, 6.09]) gate.box(0, 0, y, 0.32, 9.58, 0.096, white)
    for (let i = 0; i < 18; i++)
      k.bar(
        gate.point(0, -4.59 + 0.51 * i, i % 2 ? 5.67 : 6.08),
        gate.point(0, -4.08 + 0.51 * i, i % 2 ? 6.08 : 5.67),
        0.076,
        0.071,
        FIN.pole,
      )
    if (!check)
      for (const [i, dist] of [300, 150, 50].entries()) {
        if (sAt - dist < 4) continue
        const { box, point } = frame(sAt - dist)
        for (const side of [-1, 1]) {
          const d = side * 4.24
          box(0, d, 0.92, 0.125, 0.129, 2.6, FIN.pole)
          box(0, d, 2.23, 0.14, 1.83, 1.06, ink)
          box(0, d, 2.84, 0.16, 1.84, 0.17, stripe)
          const x = 512 + 168 * i
          quad(
            point(-0.08, d - 0.84, 1.89),
            point(-0.08, d + 0.84, 1.89),
            point(-0.08, d + 0.84, 2.57),
            point(-0.08, d - 0.84, 2.57),
            x + 1,
            449,
            x + 167,
            511,
          )
        }
      }
    // Rail banners and spectators. Keep the 6.5 m carriageway clear.
    for (let i = check ? -9 : -29; i <= 6; i++) {
      const s = sAt + i * 2.56
      if (s < 2 || s > track.total - 2) continue
      const { box, point } = frame(s)
      const pitch = Math.atan(gradeAt(track, s))
      for (const side of [-1, 1]) {
        const d = side * 3.59
        box(0, d, 0.56, 2.53, 0.1, 0.79, i % 4 === 0 ? white : ink, pitch)
        box(0, d, 0.96, 2.57, 0.14, 0.1, i % 4 === 0 ? ink : stripe, pitch)
        box(1.21, d, 0.38 + 1.21 * Math.sin(pitch), 0.082, 0.15, 1.18, FIN.pole)
        if (i === 0) continue
        if (i % 6 === -3 && i !== -21) {
          const l = side * 4.07
          box(0, l, 1.87, 0.079, 0.09, 4.38, dark)
          box(0.23, l, 2.87, 0.55, 0.091, 2.24, ink)
          box(0.23, l, 3.83, 0.56, 0.11, 0.21, stripe)
          box(0.23, l, 2.05, 0.56, 0.11, 0.18, white)
        }
        for (const sign of [-1, 1]) {
          const id = i * 43 + side * 7 + sign * 3 + sAt
          if (hash(id) < 0.1 + 0.012 * Math.abs(i)) continue
          const a = sign * (0.47 + 0.28 * hash(id + 1)),
            l = side * (4.05 + 0.31 * hash(id + 3))
          const h = 0.92 + 0.18 * hash(id + 12)
          const cloth = hash(id + 5) < 0.3 ? ink : FIN.shirts[Math.floor(hash(id + 6) * FIN.shirts.length)]
          const skin = FIN.skin[Math.floor(hash(id + 16) * FIN.skin.length)]
          const y0 = a * Math.sin(pitch) - 0.075
          if (guests) guests.push(guest(s + a, l, h, cloth, id))
          else {
            box(a, l, y0 + 0.39 * h, 0.28, 0.24, 0.86 * h, FIN.legs[Math.floor(hash(id + 11) * FIN.legs.length)])
            box(a, l, y0 + 1.12 * h, 0.43, 0.26, 0.65 * h, cloth)
            k.add(new THREE.OctahedronGeometry(0.165, 0), new THREE.Matrix4().setPosition(point(a, l, y0 + 1.58 * h)), skin)
            if (hash(id + 21) > 0.46) box(a, l, y0 + 1.71 * h, 0.33, 0.32, 0.109, cloth)
            for (const j of [-1, 1]) {
              const top = y0 + (hash(id + j) > 0.42 ? 1.83 : 1.04) * h
              k.bar(point(a + j * 0.18, l, y0 + 1.28 * h), point(a + j * 0.34, l - side * 0.19, top), 0.095, 0.108, skin)
            }
          }
          if (sign === 1 && i % 5 === -1 && i !== -21) {
            // Plant the short flags beside the rail instead of ending the
            // shaft in midair at the crowd's waist. Keep each folded stripe
            // in the double-sided gantry mesh, with the same 36 triangles.
            const foot = a + .31
            const bank = l - side * .14
            const base = point(foot, bank, 0)
            const low = Math.min(groundY(base.x, base.z) - base.y, y0) - .16
            const high = 3.03 + .38 * hash(id + 17) + y0
            const tilt = .24 * (hash(id + 11) - .5)
            k.bar(point(foot, bank, low), point(foot + tilt, bank, high), .044, .044, FIN.pole)
            const slack = hash(id + 23)
            const fabric = (u: number, v: number) => {
              const phase = 8.6 * u + 2.1 * v + id
              const y = high - .068 - .71 * v - u * (.09 + .24 * slack + .06 * Math.sin(phase))
              const edge = foot + tilt * (y - low) / (high - low)
              return point(
                edge + u * (1.01 - .14 * slack - .065 * Math.cos(phase)),
                bank + side * u * (.14 + .14 * Math.sin(phase)),
                y,
              )
            }
            for (let f = 0; f < 9; f++) for (const v of [0, .5]) {
              const a = fabric(f / 9, v), b = fabric((f + 1) / 9, v)
              const c = fabric((f + 1) / 9, v + .5), d = fabric(f / 9, v + .5)
              const colour = flag[Math.floor(f / 3)]
              for (const pt of [a, b, c, a, c, d]) {
                k.p.push(pt.x, pt.y, pt.z)
                k.c.push(colour.r, colour.g, colour.b)
              }
            }
          }
        }
      }
    }
  }
  const textured = new THREE.BufferGeometry()
  textured.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3))
  textured.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2))
  textured.computeVertexNormals()
  textured.computeBoundingSphere()
  return { solid: k.geometry(), textured, centre: v(p.x, y, p.z) }
}

// ---------- road-race team cars and KOM summit crowds / chalk ----------

const CAR_COL = {
  body: C('#f3f2ee'), glass: C('#26303b'), bumper: C('#2a2d33'), tyre: C('#1b1c20'),
  lamp: C('#fff6d8'), tail: C('#c81818'), rack: C('#8a8f98'), dark: C('#23262c'), team: C('#ffffff'),
}

/** Estate team car (~450 tris) with roof rack & 3 spare road bikes; #ffffff band & bike frames take the team colour */
export function roadTeamCarGeometry(): THREE.BufferGeometry {
  const k = new Kit()
  k.box(0, 0.64, 0, 4.7, 0.72, 1.82, CAR_COL.body)
  k.box(0, 0.78, 0, 4.72, 0.14, 1.84, CAR_COL.team)
  k.box(-0.45, 1.27, 0, 3.0, 0.56, 1.7, CAR_COL.glass)
  k.box(-0.45, 1.58, 0, 3.05, 0.07, 1.74, CAR_COL.body)
  for (const x of [1.04, -1.94]) k.box(x, 1.27, 0, 0.1, 0.56, 1.72, CAR_COL.body)
  k.box(0, 0.32, 0, 4.76, 0.2, 1.86, CAR_COL.bumper)
  for (const z of [-0.62, 0.62]) {
    k.box(2.36, 0.8, z, 0.05, 0.14, 0.34, CAR_COL.lamp)
    k.box(-2.36, 0.86, z, 0.05, 0.16, 0.3, CAR_COL.tail)
  }
  for (const [x, z] of [[1.45, 0.82], [1.45, -0.82], [-1.45, 0.82], [-1.45, -0.82]]) {
    k.add(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10), new THREE.Matrix4().compose(v(x, 0.33, z), new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), Math.PI / 2), v(1, 1, 1)), CAR_COL.tyre)
  }
  for (const x of [0.45, -1.35]) k.box(x, 1.66, 0, 0.06, 0.06, 1.8, CAR_COL.rack)
  for (const z of [-0.6, 0, 0.6]) {
    const y0 = 1.69
    for (const x of [0.12, -1.02]) {
      k.add(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 10), new THREE.Matrix4().compose(v(x, y0 + 0.31, z), new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), Math.PI / 2), v(1, 1, 1)), CAR_COL.tyre)
    }
    k.bar(v(-0.6, y0 + 0.32, z), v(-0.34, y0 + 0.78, z), 0.03, 0.05, CAR_COL.team)
    k.bar(v(-0.6, y0 + 0.32, z), v(0.0, y0 + 0.72, z), 0.03, 0.05, CAR_COL.team)
    k.bar(v(-0.34, y0 + 0.78, z), v(0.02, y0 + 0.76, z), 0.025, 0.04, CAR_COL.team)
    k.bar(v(-0.6, y0 + 0.32, z), v(-1.02, y0 + 0.31, z), 0.02, 0.03, CAR_COL.team)
  }
  k.bar(v(-1.9, 1.62, 0), v(-2.2, 2.35, 0), 0.015, 0.015, CAR_COL.dark)
  return k.geometry()
}

const CHALK_W = 512
const CHALK_H = 256

/** Transparent tarmac chalk inscriptions (4 cells of 256 × 128) */
export function drawChalkAtlas(ctx: CanvasRenderingContext2D): void {
  ctx.clearRect(0, 0, CHALK_W, CHALK_H)
  const cells: Array<[number, number, string, string]> = [
    [0, 0, 'ALLEZ!', 'rgba(248, 248, 244, 0.85)'],
    [256, 0, 'VAMOS!', 'rgba(247, 218, 72, 0.85)'],
    [0, 128, 'VAI!', 'rgba(248, 248, 244, 0.85)'],
    [256, 128, 'HOP! HOP!', 'rgba(247, 218, 72, 0.85)'],
  ]
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const [cx, cy, label, col] of cells) {
    ctx.save()
    ctx.translate(cx + 128, cy + 64)
    ctx.rotate((cx === 0 ? -1 : 1) * 0.08)
    ctx.font = 'bold 54px "Comic Sans MS", "Chalkboard SE", sans-serif'
    ctx.fillStyle = col
    ctx.fillText(label, 0, 0)
    // Polka dots / chalk brush texture
    ctx.fillStyle = 'rgba(232, 48, 66, 0.7)'
    for (const [dx, dy] of [[-95, -34], [96, 32]]) {
      ctx.beginPath()
      ctx.arc(dx, dy, 10, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
}

/**
 * KOM summit mountain fans along both verges (70–130 m before the gantry) and painted tarmac
 * chalk messages across the road surface.
 */
export function komSummitGeometry(
  track: Track, line: LineProp,
  groundY: (x: number, z: number) => number,
  guests?: Guest[], finishM = Infinity,
): LineGeometry {
  const k = new Kit()
  const tp: number[] = []
  const tuv: number[] = []
  const cat = String(line.category ?? '').toUpperCase()
  const spanM = cat === 'HC' || cat === '1' ? 130 : cat === '2' ? 95 : 65
  const sEnd = Math.min(track.total, line.atM)
  const sStart = Math.max(0, sEnd - spanM)
  const frame = (s: number) => {
    const p = trackAt(track, s)
    const [tx, tz] = tangentAt(track, s, 4)
    return { p, tx, tz, rx: -tz, rz: tx }
  }
  const W = (f: ReturnType<typeof frame>, along: number, l: number, y: number) => v(f.p.x + f.tx * along + f.rx * l, y, f.p.z + f.tz * along + f.rz * l)
  const boxAt = (f: ReturnType<typeof frame>, c: THREE.Vector3, hu: number, hv: number, hw: number, col: THREE.Color) => {
    const m = new THREE.Matrix4().makeBasis(v(f.tx, 0, f.tz), v(0, 1, 0), v(f.rx, 0, f.rz)).setPosition(c)
    k.solidBox(hu * 2, hv * 2, hw * 2, m, col)
  }
  const chalkQuad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, cell: number) => {
    const colIdx = cell % 2
    const rowIdx = Math.floor(cell / 2) % 2
    const u0 = (colIdx * 256) / CHALK_W
    const u1 = ((colIdx + 1) * 256) / CHALK_W
    const v0 = 1 - (rowIdx * 128) / CHALK_H
    const v1 = 1 - ((rowIdx + 1) * 128) / CHALK_H
    for (const [q, uu, vv] of [[a, u0, v1], [b, u1, v1], [c, u1, v0], [a, u0, v1], [c, u1, v0], [d, u0, v0]] as Array<[THREE.Vector3, number, number]>) {
      tp.push(q.x, q.y, q.z)
      tuv.push(uu, vv)
    }
  }
  // Roadside mountain fans (no barriers except a short 20 m chute on HC / cat 1)
  const stepM = 3.2
  const seed0 = Math.round(line.atM)
  for (let s = sStart, idx = 0; s < sEnd + 16; s += stepM, idx++) {
    const f = frame(s)
    const busy = s <= sEnd ? 0.45 + 0.55 * ((s - sStart) / Math.max(1, sEnd - sStart)) : 0.45
    for (const side of [-1, 1]) {
      const id = seed0 + idx * 7 + (side > 0 ? 3 : 0)
      if (hash(id) > busy) continue
      const lp = side * (3.6 + hash(id + 5) * 0.85)
      const along = (hash(id + 2) - 0.5) * 1.4
      const pp = W(f, along, lp, 0)
      const roadY = f.p.y + roadProfileY(lp, 3)
      const gy = Math.max(groundY(pp.x, pp.z), roadY - 0.4)
      const tall = 0.92 + hash(id + 11) * 0.18
      const polka = hash(id + 29) < 0.22
      const shirt = polka ? FIN.red : FIN.shirts[Math.floor(hash(id + 13) * FIN.shirts.length)]
      if (guests) {
        // At summit finishes the last 200 metres already have rails
        // and two rows of finish supporters. Stand behind both.
        const gap = finishM - s
        const lane = gap <= BARRIER_M && gap >= -30 ? side * ((gap < 90 ? 5.9 : 5.15) + hash(id + 5)*.24) : lp
        guests.push(guest(s + along, lane, tall, shirt, id))
        continue
      }
      boxAt(f, v(pp.x, gy + 0.42 * tall, pp.z), 0.11, 0.42 * tall, 0.16, FIN.legs[Math.floor(hash(id + 17) * FIN.legs.length)])
      boxAt(f, v(pp.x, gy + 1.1 * tall, pp.z), 0.13, 0.28 * tall, 0.21, shirt)
      k.add(new THREE.OctahedronGeometry(0.13, 0), new THREE.Matrix4().setPosition(pp.x, gy + 1.52 * tall, pp.z), FIN.skin[Math.floor(hash(id + 19) * FIN.skin.length)])
      if (hash(id + 23) < 0.6) {
        for (const e of [-1, 1]) boxAt(f, W(f, 0, lp + e * 0.2, gy + 1.55 * tall), 0.04, 0.22, 0.04, shirt)
      }
    }
  }
  // Tarmac chalk messages across the road crown
  const chalkStart = Math.max(0, sEnd - (spanM + 20))
  for (let s = chalkStart, c = 0; s < sEnd - 8; s += 16, c++) {
    const f = frame(s)
    const l0 = -1.7 + (hash(seed0 + c * 11) - 0.5) * 0.8
    const l1 = l0 + 2.6
    const y0 = f.p.y + roadProfileY(l0, 3) + 0.02
    const y1 = f.p.y + roadProfileY(l1, 3) + 0.02
    chalkQuad(W(f, -0.75, l0, y0), W(f, -0.75, l1, y1), W(f, 0.75, l1, y1), W(f, 0.75, l0, y0), c)
  }
  const textured = new THREE.BufferGeometry()
  textured.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3))
  textured.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2))
  textured.computeVertexNormals()
  textured.computeBoundingSphere()
  const cAt = trackAt(track, sEnd)
  return { solid: k.geometry(), textured, centre: v(cAt.x, cAt.y, cAt.z) }
}

// ---------- the podium ----------

/** The podium stands this far past the line, on our road */
export const PODIUM_AFTER_M = 38
/** Steps: across offset (viewer's left is the second), height, by position */
const STEP = { 1: { l: 0, h: 1.0 }, 2: { l: -1.3, h: 0.7 }, 3: { l: 1.3, h: 0.45 } } as const
const POD = { step: C('#f4f4f2'), stepSide: C('#d8dbe0'), user: C('#e0187a') }

export interface PodiumGeometry {
  pose(seconds: number): void
  solid: THREE.BufferGeometry
  textured: THREE.BufferGeometry
  /** Its middle at head height, and the way it faces (towards the line) */
  focus: { x: number; y: number; z: number; fx: number; fz: number; player?: number }
}

/** The podium past the finish: three steps with their numbers, the backdrop, the riders in their kits with flowers */
export function podiumGeometry(...args: Parameters<typeof buildPodium>): PodiumGeometry {
  const job = buildPodium(...args)
  let result = job.next()
  while (!result.done) result = job.next()
  return result.value
}

// A coast frame builds either the deck, one rider or the final buffers.
// Direct podium views can still run through all the steps in one go.
function* buildPodium(track: Track, finishM: number, steps: readonly PodiumStep[], worlds = false, nation?: Nation, player?: PodiumKit, giro = false): Generator<void, PodiumGeometry> {
  const joints: PodiumJoint[] = []
  const k = new Kit()
  const tp: number[] = []
  const tuv: number[] = []
  // Past the line, or before it when the route ends at the line (the arch then stands behind it)
  const sAt = finishM + PODIUM_AFTER_M <= track.total - 5 ? finishM + PODIUM_AFTER_M : Math.max(0, finishM - PODIUM_AFTER_M)
  const p = trackAt(track, sAt)
  const [tx, tz] = tangentAt(track, sAt, 4)
  // It faces back down the road: front = -t; the viewer's left (facing it) is the road's right
  const fx = -tx
  const fz = -tz
  const lx = tz
  const lz = -tx
  const base = p.y + 0.06
  const P = (front: number, left: number, y: number) => v(p.x + fx * front + lx * left, y, p.z + fz * front + lz * left)
  const box = (c: THREE.Vector3, hf: number, hv: number, hl: number, col: THREE.Color) => {
    const m = new THREE.Matrix4().makeBasis(v(fx, 0, fz), v(0, 1, 0), v(lx, 0, lz)).setPosition(c)
    k.solidBox(hf * 2, hv * 2, hl * 2, m, col)
  }
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0: number, v0: number, u1: number, v1: number) => {
    const U = (u: number) => u / ATLAS_W
    const V = (vv: number) => 1 - vv / ATLAS_H
    for (const [q, uu, vv] of [[a, U(u0), V(v1)], [b, U(u1), V(v1)], [c, U(u1), V(v0)], [a, U(u0), V(v1)], [c, U(u1), V(v0)], [d, U(u0), V(v0)]] as Array<[THREE.Vector3, number, number]>) {
      tp.push(q.x, q.y, q.z)
      tuv.push(uu, vv)
    }
  }
  // A level deck across the camber, with a skirt that meets the tarmac.
  // Reuse the finish atlas for the event header and regional side panels.
  const dark = C(giro ? '#30152e' : '#102038')
  const panel = C(giro ? '#512446' : '#1c3953')
  const bright = C(giro ? '#ff8cb4' : '#ffcc21')
  const steel = C('#65758a')
  const rim = C('#cad4dc')
  const floor = base + .16
  box(P(-.2, 0, floor - .36), 1.21, .35, 3.38, dark)
  box(P(-.2, 0, floor - .028), 1.24, .028, 3.42, steel)
  box(P(1.015, 0, floor - .093), .018, .017, 3.38, bright)
  box(P(-1.39, 0, floor + 2.065), .06, 2.065, 3.38, dark)
  box(P(-1.311, 0, floor + 1.67), .017, 1.65, 2.12, panel)
  box(P(-1.28, 0, floor + 3.34), .046, .016, 3.4, bright)
  box(P(-1.36, 0, floor + 4.127), .07, .026, 3.4, rim)
  const header = floor + 3.412
  quad(P(-1.3, 3.27, header), P(-1.3, -3.27, header), P(-1.3, -3.27, header + .633), P(-1.3, 3.27, header + .633), 0, 0, ATLAS_W, 160)
  for (const sign of [-1, 1]) {
    const centre = sign * 2.74
    box(P(-1.28, sign*3.377, floor + 2.065), .078, 2.065, .032, steel)
    box(P(-1.23, sign*3.345, floor + 1.655), .052, 1.645, .015, rim)
    box(P(-1.273, sign*2.087, floor + 1.655), .038, 1.645, .019, bright)
    box(P(-1.26, sign*2.14, floor + 1.655), .032, 1.645, .009, rim)
    for (const [i, tile] of [1, 3, 2, 0, 1].entries()) {
      const y = floor + .3 + i*.58
      quad(P(-1.29, centre+.493, y), P(-1.29, centre-.493, y), P(-1.29, centre-.493, y+.37), P(-1.29, centre+.493, y+.37),
        tile*256+2, RAIL_Y+2, (tile+1)*256-2, RAIL_Y+94)
    }
  }
  for (const pos of [1, 2, 3] as const) {
    const st = STEP[pos]
    box(P(0, -st.l, floor + st.h / 2), .6, st.h / 2, .648, POD.step)
    box(P(.601, -st.l, floor + .035), .002, .035, .648, dark)
    box(P(.602, -st.l, floor + st.h - .036), .003, .024, .648, pos === 1 ? bright : steel)
    box(P(0, -st.l, floor + st.h + 0.01), 0.62, 0.015, .65, POD.stepSide)
    // The number on its front face (seen from the front, left to right)
    const y0 = floor + st.h * 0.2
    const y1 = floor + st.h * 0.2 + Math.min(0.5, st.h * 0.62)
    const half = (y1 - y0) / 2
    quad(P(0.605, -st.l + half, y0), P(0.605, -st.l - half, y0), P(0.605, -st.l - half, y1), P(0.605, -st.l + half, y1), 256 + (pos - 1) * 96, 160, 256 + pos * 96, 256)
    const rider = steps.find((x) => x.position === pos)
    if (!rider) continue
    yield
    const champion = worlds && pos === 1
    const kit = champion
      ? { equipment: rider.isUser ? player?.equipment : undefined, helmet: rider.isUser ? player?.helmet : undefined,
        body: nation ? NATIONAL_KITS[nation][0] : '#ffffff', band: '#ffffff', stripes: nation ? NATIONAL_KITS[nation].slice(1) : RAINBOW }
      : rider.isUser && player ? player : { body: rider.colour, band: '#f2f1ec' }
    const top = floor + st.h + 0.025
    const at = (front: number, left: number, y: number) => P(front, -st.l + left, top + y)
    podiumRider(k, at(0, 0, 0), fx, fz, pos, kit, joints, POD.stepSide)
    // Keep the marker below the banner as the camera rises.
    if (rider.isUser) {
      const c = at(0, 0, 1.89)
      const g = new THREE.BufferGeometry().setFromPoints([P(0, -st.l - 0.18, top + 2.02), P(0, -st.l + 0.18, top + 2.02), c, P(0, -st.l + 0.18, top + 2.02), P(0, -st.l - 0.18, top + 2.02), c])
      k.add(g, new THREE.Matrix4(), POD.user)
    }
  }
  yield
  const textured = new THREE.BufferGeometry()
  textured.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3))
  textured.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2))
  textured.computeVertexNormals()
  textured.computeBoundingSphere()
  const paper = steps.some(r => r.isUser && r.position <= 3) ? podiumConfetti(k, P(0, 0, floor), fx, fz) : undefined
  const solid = k.geometry()
  return { solid, textured, pose: podiumMotion(solid, joints, fx, fz, paper), focus: { x: p.x, y: base + 1.9, z: p.z, fx, fz, player: steps.find(r => r.isUser)?.position } }
}

export interface FinishGeometry {
  solid: THREE.BufferGeometry
  callers: Caller[]
  /** The kilometre marker is the tail of each buffer. On a shared lap
   * the arch, barriers and chequers appear before the marker does. */
  marker: { solid: number; textured: number }
  /** Banner faces and the chequered line, on the atlas */
  textured: THREE.BufferGeometry
  /** Where it all is, for the draw distance */
  centre: THREE.Vector3
}

/**
 * The finish in world coordinates: the arch at `finishM` (feet beyond the shoulders, the ARRIVÉE
 * banner on both faces of its beam), the chequered line across the road, barriers on both
 * shoulders over the last BARRIER_M with a crowd behind them, and the flamme rouge gantry at
 * `flammeM` with its red triangle hanging over the road
 */
export function finishGeometry(
  track: Track, finishM: number, flammeM: number,
  groundY: (x: number, z: number) => number,
  guests?: Guest[], stands?: StageStands, giro = false, summit = false,
): FinishGeometry {
  const k = new Kit()
  const tp: number[] = []
  const tuv: number[] = []
  const frame = (s: number) => {
    // trackAt clamps at the line. Continue the rails along the same
    // scenic run-out as the fans instead of stacking 14 panels at s=total.
    const extra = stands && s > track.total
    const road = extra ? stands.track : track
    const at = extra ? stands.offset + s : s
    const p = trackAt(road, at)
    const [tx, tz] = tangentAt(road, at, 4)
    // Right of travel: (-tz, tx)
    return { p, tx, tz, rx: -tz, rz: tx }
  }
  /** World point: `s` along, `l` right of the centre line, `y` absolute */
  const W = (f: ReturnType<typeof frame>, along: number, l: number, y: number) => v(f.p.x + f.tx * along + f.rx * l, y, f.p.z + f.tz * along + f.rz * l)
  /** A box with its own axes along the road (u), up, across (w), centred at c */
  const boxAt = (f: ReturnType<typeof frame>, c: THREE.Vector3, hu: number, hv: number, hw: number, col: THREE.Color) => {
    const m = new THREE.Matrix4().makeBasis(v(f.tx, 0, f.tz), v(0, 1, 0), v(f.rx, 0, f.rz)).setPosition(c)
    k.solidBox(hu * 2, hv * 2, hw * 2, m, col)
  }
  const texQuad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0: number, v0: number, u1: number, v1: number) => {
    // a b c d counter-clockwise from the viewer, a bottom-left; u, v in atlas pixels (v down)
    const U = (u: number) => u / ATLAS_W
    const V = (vv: number) => 1 - vv / ATLAS_H
    const pts: Array<[THREE.Vector3, number, number]> = [[a, U(u0), V(v1)], [b, U(u1), V(v1)], [c, U(u1), V(v0)], [a, U(u0), V(v1)], [c, U(u1), V(v0)], [d, U(u0), V(v0)]]
    for (const [q, uu, vv] of pts) {
      tp.push(q.x, q.y, q.z)
      tuv.push(uu, vv)
    }
  }
  // ---- the arch ----
  const f = frame(finishM)
  const road = f.p.y
  // The climb sign hangs at 5.55 m. Give a summit finish enough
  // clearance to show both the category and the finish lettering.
  const beamY = road + ARCH_H + (summit ? 1 : 0)
  const frameInk = stands ? C(giro ? '#511035' : '#102642') : FIN.archDark
  const highlight = C(giro ? '#ff8cb4' : '#ffcc21')
  for (const side of [-1, 1]) {
    const foot = W(f, 0, side * ARCH_HALF, 0)
    const g = Math.min(road, groundY(foot.x, foot.z))
    const h = beamY - g
    if (stands) {
      const column = (y: number, height: number, w: number, col: THREE.Color) =>
        boxAt(f, v(foot.x, y, foot.z), w, height, w, col)
      column(g + h / 2 - .4, h / 2 + .4, .44, frameInk)
      column(beamY - 1.18, .64, .48, highlight)
      column(road + .92, .74, .48, highlight)
      if (stands.art) {
        const panel = (dx: number, y: number) => W(f, -.455, side * ARCH_HALF + dx, road + y)
        texQuad(panel(-.41, 2.26), panel(.41, 2.26), panel(.41, 2.76), panel(-.41, 2.76),
          512 + 57, RAIL_Y + 8, 512 + 199, RAIL_Y + 88)
      }
      // Pair the timing cells precisely across the line. The hooded
      // camera looks across the road from the judge's side.
      const device = (d: number, y: number, u: number, h: number, w: number, ink: THREE.Color) =>
        boxAt(f, W(f, 0, side * (ARCH_HALF - d), road + y), u, h, w, ink)
      device(.55, 1.24, .13, .09, .1, frameInk)
      device(.66, 1.24, .075, .047, .02, highlight)
      if (side > 0) {
        device(.67, 2.31, .19, .14, .26, C('#f3eee1'))
        device(.97, 2.31, .13, .12, .12, frameInk)
        device(1.09, 2.31, .079, .079, .02, C('#6894ae'))
      }
      for (const offset of [1.97, 2.19, 2.41]) column(beamY - offset, .048, .46, highlight)
      column(beamY + .15, .81, .59, frameInk)
      column(beamY + .95, .09, .61, highlight)
    } else {
      const m = new THREE.Matrix4().setPosition(foot.x, g + h / 2 - .4, foot.z)
      k.add(new THREE.CylinderGeometry(.42, .5, h + .8, 10), m, FIN.arch)
    }
    boxAt(f, v(foot.x, g + 0.25, foot.z), 0.7, 0.35, 0.7, FIN.base)
  }
  boxAt(f, v(f.p.x, beamY, f.p.z), 0.45, 0.6, ARCH_HALF + 0.4, frameInk)
  // The banner on both faces: facing the riders coming in (-u) and the other way
  const hw = ARCH_HALF - (stands?.art ? .64 : .2)
  for (const face of [-1, 1]) {
    const o = face * 0.47
    const bl = W(f, o, face < 0 ? -hw : hw, beamY - 0.55)
    const br = W(f, o, face < 0 ? hw : -hw, beamY - 0.55)
    const tr = W(f, o, face < 0 ? hw : -hw, beamY + 0.55)
    const tl = W(f, o, face < 0 ? -hw : hw, beamY + 0.55)
    texQuad(bl, br, tr, tl, 0, 0, ATLAS_W, 160)
  }
  if (stands?.art?.altitude) {
    // Bolt the elevation plate to the right upright at the timing line.
    // The lower edge clears the spectators and the photo-finish camera.
    const [x, y] = summitTile(giro)
    const plate = (d: number, h: number) => W(f, -.12, ARCH_HALF + d, road + h)
    for (const height of [3.05, 3.73])
      boxAt(f, W(f, .05, ARCH_HALF + 2.26, road + height), .09, .055, 2.11, frameInk)
    boxAt(f, W(f, -.044, ARCH_HALF + 2.51, road + 3.39), .07, .42, 2.1, frameInk)
    texQuad(plate(.46, 2.98), plate(4.56, 2.98), plate(4.56, 3.8), plate(.46, 3.8), x, y, x + 480, y + 96)
  }
  // The chequered line across the road (1.2 m deep, 30 cm squares), on the asphalt's crown
  const lineY = (l: number) => road + roadProfileY(l, 3) + 0.02
  for (let q = 0; q < 6; q++) {
    const l0 = -3 + q
    const l1 = l0 + 1
    texQuad(W(f, -0.6, l0, lineY(l0)), W(f, -0.6, l1, lineY(l1)), W(f, 0.6, l1, lineY(l1)), W(f, 0.6, l0, lineY(l0)), 0, 160, 96, 256)
  }
  const callers: Caller[] = []
  // ---- barriers and the crowd, the last BARRIER_M (and 30 m past the line) ----
  for (let s0 = finishM - BARRIER_M; s0 < finishM + 30; s0 += BARRIER_LEN) {
    // The approach joins the right bank of the avenue before lap one.
    // Leave the opening free, including the feet of the first rail.
    const junction = stands?.circuit
    const fb = frame(s0 + BARRIER_LEN / 2)
    for (const side of [-1, 1]) {
      if (junction && side > 0 && finishM - s0 > junction.line - junction.merge - 6) continue
      const l = side * BARRIER_LANE
      const y0 = fb.p.y + roadProfileY(l, 3)
      const n = Math.round(s0 / BARRIER_LEN)
      // Frame, sponsor panel, feet
      boxAt(fb, W(fb, 0, l, y0 + 1.05), BARRIER_LEN / 2 - 0.05, 0.03, 0.03, FIN.barrier)
      if (stands) {
        const edge = (along: number, height: number) => W(fb, along * side, l, y0 + height)
        const tile = ((n % 8) + 8) % 8
        const u = (stands.art ? [0, 1, 3, 2, 0, 0, 3, 2] : [0, 0, 1, 3, 3, 2, 0, 1])[tile] * 256
        texQuad(edge(1.02, .26), edge(-1.02, .26), edge(-1.02, .98), edge(1.02, .98), u + 3, RAIL_Y + 3, u + 253, RAIL_Y + 93)
      } else boxAt(fb, W(fb, 0, l, y0 + 0.62), BARRIER_LEN / 2 - 0.08, 0.36, 0.02, FIN.panels[n % FIN.panels.length])
      for (const e of [-1, 1]) boxAt(fb, W(fb, e * (BARRIER_LEN / 2 - 0.08), l, y0 + 0.52), 0.025, 0.52, 0.025, FIN.barrier)
      // Two rows of people behind, thinning away from the line
      const busy = 1 - (finishM - s0) / (BARRIER_M * 1.6)
      // A second row only near the line
      const rows = finishM - s0 < 90 ? 2 : 1
      for (let row = 0; row < rows; row++) {
        for (let j = 0; j < 2; j++) {
          const id = n * 8 + (side > 0 ? 4 : 0) + row * 2 + j
          if (hash(id) > busy - row * 0.25) continue
          const along = (j - 0.5) * 1.0 + (hash(id + 7) - 0.5) * 0.4
          const lp = side * (BARRIER_LANE + 0.55 + row * 0.75 + hash(id + 3) * 0.2)
          const pp = W(fb, along, lp, 0)
          const gy = Math.max(groundY(pp.x, pp.z), y0 - 0.4)
          const tall = 0.92 + hash(id + 11) * 0.18
          // Select actual front-row mouths on opposite sides of the run-in.
          const station = s0 + BARRIER_LEN / 2 + along
          if (!row && ((callers.length === 0 && side < 0 && station >= finishM - 155) ||
              (callers.length === 1 && side > 0 && station >= finishM - 36))) {
            callers.push({ s: station, x: pp.x, y: gy + 1.52 * tall, z: pp.z, index: Math.round(finishM / 37) + callers.length })
          }
          const shirt = FIN.shirts[Math.floor(hash(id + 13) * FIN.shirts.length)]
          if (guests) {
            guests.push(guest(s0 + BARRIER_LEN / 2 + along, lp, tall, shirt, id))
            continue
          }
          boxAt(fb, v(pp.x, gy + 0.42 * tall, pp.z), 0.11, 0.42 * tall, 0.16, FIN.legs[Math.floor(hash(id + 17) * FIN.legs.length)])
          boxAt(fb, v(pp.x, gy + 1.1 * tall, pp.z), 0.13, 0.28 * tall, 0.21, shirt)
          const skin = FIN.skin[Math.floor(hash(id + 19) * FIN.skin.length)]
          const head = new THREE.Matrix4().setPosition(pp.x, gy + 1.52 * tall, pp.z)
          k.add(new THREE.IcosahedronGeometry(.15, 0), head, skin)
          const pose = hash(id + 23)
          const towardRoad = -side
          if (pose > .62) {
            boxAt(fb, W(fb, along, lp + towardRoad * .035, gy + 1.64 * tall), .135, .046, .175, shirt)
          }
          // Face the riders. Shoulder separation is along the road, not across it.
          for (const sign of [-1, 1]) {
            const high = pose < .23 || (pose < .47 && sign > 0)
            const reach = high ? .32 : .10
            const shoulder = W(fb, along + sign * .12, lp, gy + 1.29 * tall)
            const hand = W(fb, along + sign * reach, lp + towardRoad * (high ? .15 : .31),
              gy + (high ? 1.87 + hash(id + 29) * .16 : 1.12 + pose * .23) * tall)
            k.bar(shoulder, hand, .094, .096, skin)
          }
        }
      }
    }
  }
  // ---- the flamme rouge: a light gantry, the red triangle hanging over the road ----
  const marker = { solid: k.p.length / 3, textured: tp.length / 3 }
  const fr = frame(flammeM)
  const ry = fr.p.y
  const printed = stands?.art && Math.abs(finishM - flammeM - 1000) < 1
  const pole = printed ? frameInk : FIN.pole
  const post = (l: number, y: number, depth: number, height: number, width: number, ink: THREE.Color) =>
    boxAt(fr, W(fr, 0, l, ry + y), depth / 2, height / 2, width / 2, ink)
  // Fit under the Portet gallery. Keep the two shoes behind the white
  // lines even in bends, with their bases sunk into the actual verge.
  for (const side of [-1, 1]) {
    const l = side * ARCH_HALF
    const foot = W(fr, 0, l, 0)
    const bottom = Math.min(0, groundY(foot.x, foot.z) - ry) - .6
    post(l, (5.2 + bottom) / 2, .28, 5.2 - bottom, .28, pole)
    if (!printed) continue
    post(l, .92, .48, 2.26, .47, frameInk)
    post(l, 1.94, .5, .24, .49, highlight)
    post(l, 4.12, .32, 1.58, .34, highlight)
    post(l, 4.55, .35, .15, .36, frameInk)
    k.bar(W(fr, 0, l, ry + 3.75), W(fr, 0, l - side * 1.08, ry + 4.94), .13, .13, frameInk)
  }
  if (printed) {
    post(0, 5.12, .38, .68, 9.84, frameInk)
    post(0, 5.49, .4, .09, 9.9, highlight)
    post(0, 4.79, .41, .07, 9.88, highlight)
    post(0, 5.11, .46, .83, 2.77, FIN.red)
    const label = (l: number, y: number) => W(fr, -.24, l, ry + y)
    // Rotate the narrow atlas cell back, leaving a two-texel guard.
    texQuad(label(1.3, 4.72), label(1.3, 5.50), label(-1.3, 5.50), label(-1.3, 4.72),
      CHECK_X - 30, CAT_Y + 2, CHECK_X - 2, CAT_Y + 94)
    for (const side of [-1, 1]) {
      const band = (x: number, w: number, left: number, right: number) => {
        const a = side * x - w / 2, b = a + w
        texQuad(label(a, 4.84), label(b, 4.84), label(b, 5.42), label(a, 5.42),
          left, RAIL_Y + 6, right, RAIL_Y + 90)
      }
      band(2.56, 2.19, 771, 1021) // town name
      band(4.26, 1.09, 568, 712) // regional flag
      post(side * 3.68, 5.12, .45, .54, .055, highlight)
    }
  } else post(0, 5.2, .12, .12, 2 * ARCH_HALF, FIN.pole)

  // A folded pennant with a dark return and two sewn edges. Both faces
  // use the existing solid buffer, including in the shadow pass.
  const top = printed ? 4.72 : 5.15
  const tip = W(fr, .09, 0, ry + 3.02)
  const fold = W(fr, -.15, 0, ry + top)
  const wine = C('#b20e26')
  for (const side of [-1, 1]) {
    const corner = W(fr, 0, side * 1.25, ry + top)
    const sheet = new THREE.BufferGeometry().setFromPoints([corner, tip, fold, corner, fold, tip])
    k.add(sheet, new THREE.Matrix4(), side < 0 ? FIN.red : wine)
    if (printed) k.bar(corner, tip, .042, .042, C('#fff2d2'))
  }
  const textured = new THREE.BufferGeometry()
  textured.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3))
  textured.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2))
  textured.computeVertexNormals()
  textured.computeBoundingSphere()
  return { solid: k.geometry(), textured, centre: v(f.p.x, road, f.p.z), callers, marker }
}

// ---------- the scene ----------

type Vec = { x: number; y: number; z: number }
export interface RacePropsScene {
  /** Material layouts for the finish, intermediate sprints and climb banners. */
  shaderSamples(): THREE.Mesh[]
  coast: RaceProps['coast']
  camera(s: number, rider: Vec, pos: Vec, look: Vec, drag: Parameters<typeof orbit>[3], aspect: number, still: boolean, fov?: number): ReturnType<typeof orbit> | null
  /** Once a frame: the props now (null: none), seconds since the last frame, reduced motion */
  update(props: RaceProps | null, dt: number, cam: THREE.Vector3, still: boolean, riderM?: number): void
  /** Use this pair when the shot owns the camera. The road culls against the new lens. */
  prepareShot(props: RaceProps | null): void
  updateRoad(props: RaceProps | null, dt: number, cam: THREE.Vector3, still: boolean, riderM?: number): void
  setWords(words: SlateWords): void
  /** A podium stands (the race is over) */
  hasPodium(): boolean
  /** The camera on the podium (when there is one), or not */
  setPodiumView(on: boolean): void
  /** Review: what is drawn */
  stats(): string
  /** Review: where the moto is, and its heading (null when off or not drawn) */
  where(): { x: number; y: number; z: number; fx: number; fz: number } | null
  /** The podium to look at once the race is over (the camera orbits it), null otherwise */
  podiumFocus(): PodiumGeometry['focus'] | null
  /** Review: the arch and the flamme rouge (null before the finish is built) */
  callerAt(s: number): Caller | undefined
  finishWhere(): { arch: { x: number; y: number; z: number; fx: number; fz: number }; flamme: { x: number; y: number; z: number; fx: number; fz: number } } | null
  /** Review: the sprint and KOM gantries */
  linesWhere(): Array<{ x: number; y: number; z: number; fx: number; fz: number }>
  dispose(): void
}

const DEFAULT_WORDS: SlateWords = { break: 'Break', chase: 'Chase', peloton: 'Peloton', gruppetto: 'Gruppetto' }

// Created lazily by the active race provider. A training partner uses the
// rider renderer too, but never owns this group or any of its vehicles.
export function raceCoverage(
  scene: THREE.Scene,
  track: Track,
  material: THREE.Material,
  ground: (x: number, z: number) => number,
) {
  const root = new THREE.Group()
  root.name = 'race-coverage'
  const dark = new THREE.Color('#172032')
  const glass = new THREE.Color('#366a94')
  const white = new THREE.Color('#fffbef')
  const hiVis = new THREE.Color('#ff9f19')
  const skin = new THREE.Color('#c18252')
  const mesh = (kit: Kit, name: string) => {
    const m = new THREE.Mesh(kit.geometry(), material)
    m.name = name
    m.userData.kind = 'race-props'
    root.add(m)
    return m
  }
  const cabin = new Kit()
  cabin.add(new THREE.IcosahedronGeometry(1, 1), new THREE.Matrix4().makeScale(2.84, 1.26, 1.13), white)
  cabin.add(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.Matrix4().makeScale(1.81, 1.06, 1.06).setPosition(1.19, 0.25, 0),
    glass,
  )
  cabin.bar(v(-1, 0, 0), v(-7.3, 0.97, 0), 0.48, 0.46, hiVis)
  cabin.bar(v(-7, 0.47, 0), v(-7.86, 2.24, 0), 0.17, 0.71, white)
  cabin.box(-6.48, 0.94, 0, 0.62, 0.16, 3.54, dark)
  cabin.box(0, 1.46, 0, 0.32, 1.11, 0.32, dark)
  cabin.box(1.93, -1.06, 0, 0.61, 0.7, 0.62, dark)
  for (const s of [-1, 1]) {
    cabin.box(0, -1.6, s, 4.36, 0.16, 0.17, dark)
    for (const x of [-1, 1]) cabin.bar(v(x, -0.61, s * 0.54), v(x, -1.6, s), 0.13, 0.14, dark)
  }
  const heli = mesh(cabin, 'race-helicopter')
  const blades = new Kit()
  blades.box(0, 0, 0, 12.41, 0.074, 0.29, dark).box(0, 0, 0, 0.29, 0.074, 12.41, dark)
  const rotor = mesh(blades, 'race-rotor')
  heli.add(rotor)
  rotor.position.y = 2
  const press = new Kit()
  press.box(0, 1.09, 0, 0.32, 0.61, 0.47, hiVis).box(0, 1.55, 0, 0.34, 0.34, 0.33, skin)
  press.box(0.043, 1.76, 0, 0.51, 0.11, 0.39, dark)
  press
    .box(0.29, 1.6, 0, 0.21, 0.23, 0.36, dark)
    .box(0.56, 1.62, 0, 0.4, 0.18, 0.21, white)
    .box(0.8, 1.62, 0, 0.17, 0.23, 0.24, dark)
  for (const s of [-1, 1]) {
    press.bar(v(0, 0.84, s * 0.13), v(-0.12 * s, -0.14, s * 0.29), 0.14, 0.16, dark)
    press.bar(v(0, 1.29, s * 0.2), v(0.39, 1.56, s * 0.12), 0.1, 0.11, skin)
  }
  const photographer = mesh(press, 'race-photographer')
  const fan = new Kit()
  fan.box(0, 1.09, 0, 0.37, 0.69, 0.45, white).box(0.06, 1.62, 0, 0.34, 0.34, 0.34, skin)
  fan.box(0.06, 1.81, 0, 0.48, 0.12, 0.39, hiVis)
  for (const s of [-1, 1]) fan.bar(v(0, 1.34, 0.18 * s), v(0.23, 1.94, 0.39 * s), 0.1, 0.12, skin)
  const runner = mesh(fan, 'race-runner')
  const marshal = new THREE.Mesh(motoGeometry(0, 1, true), material)
  marshal.name = 'race-marshal'
  root.add(marshal)
  // Two small groups at the press point. Give each a different reaction delay.
  const supporters = [-1, 1].map(side => {
    const people = new Kit()
    const arms = new Kit()
    for (const z of [-0.85, 0, 0.85]) {
      const shirt = z === 0 ? hiVis : side > 0 ? glass : white
      people.box(0, 1.08, z, 0.32, 0.62, 0.42, shirt).box(0, 1.55, z, 0.28, 0.32, 0.3, skin)
      for (const e of [-1, 1]) {
        people.box(0, 0.39, z + e * 0.11, 0.17, 0.8, 0.16, dark)
        arms.bar(v(0, 0, z + e * 0.19), v(0.08, 0.62, z + e * 0.34), 0.09, 0.1, skin)
      }
    }
    const group = mesh(people, 'race-supporters')
    const wave = mesh(arms, 'race-cheer')
    group.add(wave)
    wave.position.y = 1.32
    return { side, group, wave }
  })
  const legs = [-1, 1].map((side) => {
    const leg = mesh(new Kit().box(0, -0.45, 0, 0.16, 0.98, 0.17, dark), 'race-runner-leg')
    leg.position.set(0, 0.84, side * 0.13)
    runner.add(leg)
    return leg
  })
  let time = 0
  scene.add(root)
  return {
    update(props: RaceProps, s: number, dt: number, still: boolean) {
      if (!still) time += dt
      const finish = props.finishM
      let mark = Math.min(finish - 55, Math.round((s - 300) / 1500) * 1500 + 300)
      for (const line of props.lines) if (Math.abs(line.atM - s - 42) < 216) mark = line.atM - 42
      if (finish - s < 245) mark = finish - 55
      const place = (m: THREE.Mesh, at: number, lane: number, above: number) => {
        const p = trackAt(track, at)
        const [tx, tz] = tangentAt(track, at)
        const x = p.x - tz * lane,
          z = p.z + tx * lane
        const base = ground(x, z)
        m.visible = at > 0 && at < finish && (above > 0 || !Number.isFinite(base) || Math.abs(base - p.y) < 1.9)
        m.position.set(x, Math.max(p.y - 0.36, base) + above, z)
        m.rotation.y = Math.atan2(-tz, tx)
      }
      // Pass on the outside of the bunch, away from the timing bike and finish chute.
      const pass = ((s + 900) % 2600 - 1300) * 0.58
      const at = s + pass
      marshal.visible = false
      if (!props.tt && Math.abs(pass) < 280 && at < finish - 240 &&
          (!props.moto || Math.abs(props.moto.distanceM - at) > 10)) {
        const p = trackAt(track, at)
        const [tx, tz] = tangentAt(track, at, 4)
        const lane = -2.52 * laneSide()
        marshal.position.set(p.x - tz * lane, p.y + 0.04, p.z + tx * lane)
        marshal.rotation.set(0, Math.atan2(-tz, tx), Math.atan(gradeAt(track, at)), 'YZX')
        marshal.visible = at > 0
      }
      for (const { side, group, wave } of supporters) {
        const at = mark + side * 7
        group.visible = false
        if (Math.abs(s - at) > 140) continue
        place(group, at, side * (finish - at < BARRIER_M ? 5.85 : 4.1), 0)
        group.rotation.y += side * Math.PI / 2
        const cheer = Math.max(0, Math.min(1, (28 - Math.abs(s - at + 6)) / 18))
        wave.rotation.z = still ? -0.5 : -2.85 + cheer * (2.43 + 0.32 * Math.sin(time * 6 + side))
      }
      photographer.visible = runner.visible = false
      if (Math.abs(mark - s) < 212) {
        place(photographer, mark, 5.25, 0)
        photographer.rotation.y += Math.PI * 0.5 + Math.atan2(mark - s, 6)
        if (!props.tt && mark - s < 108 && mark - s > -48) {
          place(runner, mark - 12 + Math.max(-8, Math.min(8, (s - mark + 12) * 0.35)), -5.32, 0)
          const swing = still ? 0 : Math.sin(time * 10) * 0.54
          legs[0].rotation.z = swing
          legs[1].rotation.z = -swing
        }
      }
      heli.visible = false
      if (finish - s < 620 || s % 3400 < 440) {
        place(
          heli,
          Math.min(finish - 2, s + 111 + 27 * Math.sin(time * 0.17)),
          37 + 14 * Math.cos(time * 0.21),
          31 + 6 * Math.cos(time * 0.45),
        )
        rotor.rotation.y = time * 22
      }
    },
    dispose() {
      root.removeFromParent()
      root.traverse((m) => {
        if (m instanceof THREE.Mesh) m.geometry.dispose()
      })
    },
  }
}

export function buildRaceProps(
  scene: THREE.Scene, track: Track, toon: Toon,
  groundY: (x: number, z: number) => number = () => -Infinity,
  seg = 1, flags?: readonly string[],
  upload?: (texture: THREE.Texture) => void, stands?: StageStands, mount?: (group: THREE.Group) => void,
  earned?: PodiumKit,
): RacePropsScene {
  const group = new THREE.Group()
  group.visible = false
  scene.add(group)
  const motoGeo = posedMotoGeometry(seg)
  const spin = { value: 0 }
  const motoMat = toon({ vertexColors: true }, true)
  const prev = motoMat.onBeforeCompile
  const prevKey = motoMat.customProgramCacheKey()
  motoMat.onBeforeCompile = (sh, r) => {
    prev.call(motoMat, sh, r)
    sh.uniforms.uSpin = spin
    sh.vertexShader = 'attribute vec4 aWheel;\nuniform float uSpin;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nif (aWheel.w > 0.5) { vec3 wd = transformed - aWheel.xyz; float wc = cos(uSpin); float ws = sin(uSpin); transformed = aWheel.xyz + vec3(wc * wd.x - ws * wd.y, ws * wd.x + wc * wd.y, wd.z); }',
    )
  }
  motoMat.customProgramCacheKey = () => prevKey + '-wheels'
  const moto = new THREE.Mesh(motoGeo, motoMat)
  moto.userData.caster = true
  moto.userData.kind = 'race-props'
  group.add(moto)
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_W
  canvas.height = CANVAS_H
  const ctx = canvas.getContext('2d')
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const boardMat = toon({ map: tex })
  const board = new THREE.Mesh(boardGeometry(), boardMat)
  board.userData.kind = 'race-props'
  group.add(board)
  // The finish: built when a race's finish is known and the camera within 3 km (the ground is in)
  const atlas = document.createElement('canvas')
  atlas.width = ATLAS_W
  atlas.height = ATLAS_H
  const actx = atlas.getContext('2d')
  let uploadedAtlas = -1
  let lapAtlas = 0
  let giroAtlas = stands?.art?.giro ?? false
  if (actx) drawBannerAtlas(actx, giroAtlas, stands?.art)
  const atlasTex = new THREE.CanvasTexture(atlas)
  atlasTex.colorSpace = THREE.SRGBColorSpace
  atlasTex.anisotropy = 4
  const finishSolidMat = toon({ vertexColors: true, side: THREE.DoubleSide })
  const finishTexMat = toon({ map: atlasTex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -12 })
  const chalkCanvas = document.createElement('canvas')
  chalkCanvas.width = CHALK_W
  chalkCanvas.height = CHALK_H
  const cctx = chalkCanvas.getContext('2d')
  if (cctx) drawChalkAtlas(cctx)
  const chalkTex = new THREE.CanvasTexture(chalkCanvas)
  chalkTex.colorSpace = THREE.SRGBColorSpace
  chalkTex.anisotropy = 4
  let uploadedChalk = false
  const chalkMat = toon({ map: chalkTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 })
  const MAX_CARS = 3
  const carGeo = roadTeamCarGeometry()
  const carMat = tintWhiteOnly(toon({ vertexColors: true }, true))
  const carsMesh = new THREE.InstancedMesh(carGeo, carMat, MAX_CARS)
  carsMesh.count = 0
  carsMesh.frustumCulled = false
  carsMesh.userData.caster = true
  carsMesh.userData.kind = 'race-props'
  carsMesh.setColorAt(0, new THREE.Color('#ffffff'))
  scene.add(carsMesh)
  const carColours = new Map<string, THREE.Color>()
  const carColourOf = (hex: string) => {
    let c = carColours.get(hex)
    if (!c) carColours.set(hex, (c = new THREE.Color(hex)))
    return c
  }
  const carM = new THREE.Matrix4()
  const carE = new THREE.Euler(0, 0, 0, 'YZX')
  const carQ = new THREE.Quaternion()
  const carP = new THREE.Vector3()
  const carS = new THREE.Vector3(1, 1, 1)
  let arches: THREE.Mesh | undefined
  let archKey = ''
  function placeWorldArches(props: RaceProps | null) {
    const key = props?.worldsStartM == null ? '' : props.worldsStartM + ':' + props.finishM + ':' + props.championshipNation
    if (key === archKey) return
    archKey = key
    if (arches) {
      scene.remove(arches)
      arches.geometry.dispose()
      arches = undefined
    }
    if (props?.worldsStartM == null) return
    const kit = new Kit()
    for (const [s,start] of [[props.worldsStartM+12,true],[props.finishM,false]] as const) {
      const p = trackAt(track,s)
      const [x,z] = tangentAt(track,s,4)
      const box = (lane: number, height: number, width: number, h: number, colour: string) => {
        const m = new THREE.Matrix4().makeBasis(v(x,0,z),v(0,1,0),v(-z,0,x))
        m.setPosition(p.x-z*lane,p.y+height,p.z+x*lane)
        kit.solidBox(1,h,width,m,C(colour))
      }
      if (start) for (const side of [-1,1]) box(side*ARCH_HALF,2.4,.75,6,'#f9fafb')
      const stripes = props.championshipNation ? NATIONAL_KITS[props.championshipNation].slice(1) : RAINBOW
      stripes.forEach((c,i) => {
        box(0,ARCH_H+(start ? .4 : 1.5)-i*.2,2*ARCH_HALF+.8,.2,c)
        for (const side of [-1,1]) box(side*ARCH_HALF,4-i*.38,1,.38,c)
      })
    }
    arches = new THREE.Mesh(kit.geometry(),finishSolidMat)
    arches.userData.kind = 'race-props'
    scene.add(arches)
  }
  function addStand(guests?: Guest[]) {
    if (!stands || !guests?.length) return
    const stand = stands.create(guests)
    if (mount) mount(stand)
    else scene.add(stand)
    return stand
  }
  function dropStand(stand?: THREE.Group) {
    if (!stand) return
    stand.removeFromParent()
    stand.traverse(o => {
      if (o instanceof THREE.InstancedMesh) o.dispose()
    })
  }
  let finish: { marker: FinishGeometry['marker']; stand?: THREE.Group; callers: Caller[]; key: string; solid: THREE.Mesh; tex: THREE.Mesh; centre: THREE.Vector3; finishM: number; flammeM: number } | null = null
  const dropFinish = () => {
    if (!finish) return
    dropStand(finish.stand)
    scene.remove(finish.solid, finish.tex)
    finish.solid.geometry.dispose()
    finish.tex.geometry.dispose()
    finish = null
  }
  let solidLimit = Infinity
  const placeFinish = (props: RaceProps | null, cam: THREE.Vector3, riderM?: number) => {
    if (!props) {
      dropFinish()
      return
    }
    const giro = props.jerseyPalette === 'giro'
    const summit = !!stands && !!props.lines?.some(line => line.kind === 'kom' && Math.abs(line.atM - props.finishM) < 8)
    const key = `${Math.round(props.finishM)}:${Math.round(props.flammeRougeM)}:${giro}:${summit}`
    if (finish && finish.key !== key) dropFinish()
    if (!finish) {
      const p = trackAt(track, props.finishM)
      const q = trackAt(track, props.flammeRougeM)
      if (Math.min(Math.hypot(p.x - cam.x, p.z - cam.z), Math.hypot(q.x - cam.x, q.z - cam.z)) > 3000) return
      const guests: Guest[] | undefined = stands ? [] : undefined
      const g = finishGeometry(track, props.finishM, props.flammeRougeM, groundY, guests, stands, giro, summit)
      const solid = new THREE.Mesh(g.solid, finishSolidMat)
      windowRaceStructure(solid, () => solidLimit)
      const tex = new THREE.Mesh(g.textured, finishTexMat)
      // Let the opaque panels cover the lower rows before shading the fans.
      if (stands) tex.renderOrder = -.25
      solid.userData.caster = true
      solid.userData.kind = 'race-props'
      tex.userData.kind = 'race-props'
      scene.add(solid, tex)
      finish = { marker: g.marker, stand: addStand(guests), key, solid, tex, callers: g.callers, centre: g.centre, finishM: props.finishM, flammeM: props.flammeRougeM }
    }
    // On the Champs-Élysées the same piece of road comes round again.
    // Uncover the marker halfway between passes, out of the rider's view.
    const lap = stands?.circuit?.lap
    const early = lap && riderM !== undefined && riderM < props.flammeRougeM - lap / 2
    solidLimit = early ? finish.marker.solid : Infinity
    finish.tex.geometry.setDrawRange(0, early ? finish.marker.textured : Infinity)
    // Drawn within 3 km of the arch (the flamme rouge is 1 km out)
    const on = Math.hypot(finish.centre.x - cam.x, finish.centre.z - cam.z) < 3000
    if (finish.stand) finish.stand.visible = on
    finish.solid.visible = on
    finish.tex.visible = on
  }
  // Sprint and KOM gantries: built for the race's lines, drawn within 1.5 km
  let gantries: { key: string; items: Array<{ stand?: THREE.Group; solid: THREE.Mesh; tex: THREE.Mesh; extraSolid?: THREE.Mesh; extraTex?: THREE.Mesh; centre: THREE.Vector3; dir: THREE.Vector3 }> } | null = null
  const dropGantries = () => {
    for (const g of gantries?.items ?? []) {
      dropStand(g.stand)
      scene.remove(g.solid, g.tex)
      g.solid.geometry.dispose()
      g.tex.geometry.dispose()
      if (g.extraSolid) {
        scene.remove(g.extraSolid)
        g.extraSolid.geometry.dispose()
      }
      if (g.extraTex) {
        scene.remove(g.extraTex)
        g.extraTex.geometry.dispose()
      }
    }
    gantries = null
  }
  const placeGantries = (props: RaceProps | null, cam: THREE.Vector3, riderM?: number) => {
    // The sprint and KOM lines, and a time trial's checks
    const lines: GantryLine[] = [...(props?.lines ?? []), ...(props?.tt?.checkpoints ?? []).map((c) => ({ id: `check-${c.n}`, kind: 'check' as const, atM: c.atM, category: String(c.n) }))]
    const giro = props?.jerseyPalette === 'giro'
    const laps = props ? lapsToGo(props.finishM, stands?.circuit?.lap, riderM) : 0
    if (actx && props && (giroAtlas !== giro || lapAtlas !== laps)) {
      giroAtlas = giro
      lapAtlas = laps
      drawBannerAtlas(actx, giro, stands?.art, laps)
      atlasTex.needsUpdate = true
    }
    // Settle the palette before uploading. Otherwise the first glimpse of
    // a gantry forces two canvas transfers and mipmap builds mid-climb.
    if (upload && props && uploadedAtlas !== atlasTex.version) {
      upload(atlasTex)
      uploadedAtlas = atlasTex.version
    }
    const key = (stands && props ? props.finishM + ':' : '') + (giro ? 'giro:' : '') + lines.map((l) => `${l.id}:${Math.round(l.atM)}:${l.kind}${l.category ?? ''}`).join(',')
    if (gantries && gantries.key !== key) dropGantries()
    if (!lines.length) return
    if (!gantries) {
      gantries = {
        key,
        items: lines.map((l) => {
          const guests: Guest[] | undefined = stands ? [] : undefined
          const g = lineGeometry(track, l, groundY, giro, flags, guests)
          const solid = new THREE.Mesh(g.solid, finishSolidMat)
          windowRaceStructure(solid)
          const tex = new THREE.Mesh(g.textured, finishTexMat)
          solid.userData.caster = true
          solid.userData.kind = 'race-props'
          tex.userData.kind = 'race-props'
          scene.add(solid, tex)
          let extraSolid: THREE.Mesh | undefined
          let extraTex: THREE.Mesh | undefined
          if (l.kind === 'kom') {
            if (upload && !uploadedChalk) {
              upload(chalkTex)
              uploadedChalk = true
            }
            const ks = komSummitGeometry(track, { id: l.id, kind: 'kom', atM: l.atM, ...(l.category ? { category: l.category } : {}) }, groundY, guests, props?.finishM)
            extraSolid = new THREE.Mesh(ks.solid, finishSolidMat)
            extraTex = new THREE.Mesh(ks.textured, chalkMat)
            extraSolid.userData.caster = true
            extraSolid.userData.kind = 'race-props'
            extraTex.userData.kind = 'race-props'
            scene.add(extraSolid, extraTex)
          }
          const [dx, dz] = tangentAt(track, Math.max(0, Math.min(track.total, l.atM)), 4)
          return { stand: addStand(guests), solid, tex, extraSolid, extraTex, centre: g.centre, dir: v(dx, 0, dz) }
        }),
      }
    }
    for (const g of gantries.items) {
      const on = Math.hypot(g.centre.x - cam.x, g.centre.z - cam.z) < 1500
      g.solid.visible = on
      g.tex.visible = on
      if (g.stand) g.stand.visible = on
      if (g.extraSolid) g.extraSolid.visible = on
      if (g.extraTex) g.extraTex.visible = on
    }
  }
  const placeCars = (props: RaceProps | null, cam: THREE.Vector3) => {
    const list = props?.cars
    if (!list || !list.length) {
      carsMesh.count = 0
      return
    }
    let k = 0
    for (const c of list) {
      if (k >= MAX_CARS) break
      const s = Math.max(0, Math.min(track.total, c.distanceM))
      const p = trackAt(track, s)
      const [tx, tz] = tangentAt(track, s, 4)
      const lane = (c.lane + 0.22 * Math.sin(s / 31 + k * 2)) * laneSide()
      const x = p.x - tz * lane
      const z = p.z + tx * lane
      // Keep roof bikes clear of the moving camera as it passes the convoy.
      const distance = Math.hypot(x - cam.x, z - cam.z)
      if (distance > 500 || (distance < 7 && cam.y < p.y + 4)) continue
      carE.set(0, Math.atan2(-tz, tx), Math.atan(gradeAt(track, s)), 'YZX')
      carM.compose(carP.set(x, p.y + 0.02, z), carQ.setFromEuler(carE), carS)
      carsMesh.setMatrixAt(k, carM)
      paintInstance(carsMesh, k, carColourOf(c.colour))
      k++
    }
    carsMesh.count = k
    if (k) carsMesh.instanceMatrix.needsUpdate = true
  }
  type Podium = {
    steps: readonly PodiumStep[]
    key: string
    solid: THREE.Mesh
    tex: THREE.Mesh
    focus: PodiumGeometry['focus']
    pose: PodiumGeometry['pose']
  }
  let podium: Podium | null = null
  let podiumSince = 0
  let staging: {
    steps: readonly PodiumStep[]
    key: string
    job: ReturnType<typeof buildPodium>
    ready?: PodiumGeometry
  } | null = null
  const dropPodium = () => {
    staging?.ready?.solid.dispose()
    staging?.ready?.textured.dispose()
    staging = null
    if (!podium) return
    scene.remove(podium.solid, podium.tex)
    podium.solid.geometry.dispose()
    podium.tex.geometry.dispose()
    podium = null
  }
  const placePodium = (props: RaceProps | null) => {
    // Never mount the stand or change camera during the roll through
    // the arch. The early snapshot contains the final results already.
    const preview = props?.shot === 'coast' && props.coast && props.coast.seconds >= 1 ? props.coast.podium : null
    const steps = props?.podium ?? preview
    if (!props || !steps?.length) {
      dropPodium()
      return
    }
    if (podium?.steps === steps && props.podium) return
    if (!props.podium && staging?.steps === steps && staging.ready) return
    const key = `${props.jerseyPalette}:${props.userJersey}:${Math.round(props.finishM)}:${steps.map((x) => `${x.position}:${x.id}${x.colour}${x.isUser ? 'u' : ''}`).join(',')}`
    if (props.podium && podium?.key === key) return
    if (!staging || staging.key !== key) {
      dropPodium()
      const nation = kitNation(props.userWorldKit)
      const bands = props.userWorldKit === 'rainbow' ? RAINBOW
        : nation && props.userWorldKit?.startsWith('national-') ? NATIONAL_KITS[nation].slice(1) : undefined
      const player = podiumKit(props.userJersey, props.jerseyPalette, earned, props.userKit,
        props.nationalColour ?? championBase(props.userWorldKit), bands)
      staging = { steps, key, job: buildPodium(track, props.finishM, steps, props.worldsStartM != null, props.championshipNation, player, props.jerseyPalette === 'giro') }
    }
    // A skip, a replay or a short reduced-motion sequence can request
    // the podium before all the parts have been prepared.
    while (!staging.ready) {
      const part = staging.job.next()
      if (part.done) staging.ready = part.value
      else if (!props.podium) return
    }
    if (!props.podium) return
    const g = staging.ready
    staging = null
    // This small animated structure has a single conservative sphere.
    // Static triangle windows would clip a moving hand or bouquet.
    const solid = new THREE.Mesh(g.solid, finishSolidMat)
    const tex = new THREE.Mesh(g.textured, finishTexMat)
    solid.userData.caster = true
    solid.userData.kind = 'race-props'
    tex.userData.kind = 'race-props'
    scene.add(solid, tex)
    podiumSince = performance.now()
    podium = { steps, key, solid, tex, focus: g.focus, pose: g.pose }
  }
  let podiumOn = true
  let words = DEFAULT_WORDS
  let written = ''
  let st: MotoState = { on: false, leaving: false, off: 0, target: 0, speed: 0, lane: 0 }
  let lean = 0
  /** 0 riding, 1 pulled over (foot down, slate to the road), eased */
  let stopK = 0
  let wheelAngle = 0
  let lastS = NaN
  const Q = new THREE.Quaternion()
  const E = new THREE.Euler(0, 0, 0, 'YZX')
  const write = (lines: string[]) => {
    const key = lines.join('\n')
    if (key === written || !ctx) return
    written = key
    drawSlate(ctx, lines)
    tex.needsUpdate = true
  }
  write([])
  let coverage: ReturnType<typeof raceCoverage> | undefined
  let shot: RaceProps['shot']
  let since = 0
  const ease = (n: number) => {
    const t = Math.max(0, Math.min(1, n))
    return t * t * (3 - 2 * t)
  }
  const mix = (a: Vec, b: Vec, k: number) => ({
    x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k,
  })
  return {
    // The gantries are built only as the rider approaches them. Queue
    // their real materials with the matching vertex layouts at load time.
    // These stand-ins borrow existing geometry and never enter the scene.
    shaderSamples() {
      // The motorbike and slate have animated morph targets. Borrow
      // only the static attributes or Three will link a second program.
      const layout = (g: THREE.BufferGeometry) => {
        const sample = new THREE.BufferGeometry()
        for (const name of ['position', 'normal', 'color', 'uv']) {
          if (g.hasAttribute(name)) sample.setAttribute(name, g.getAttribute(name))
        }
        return sample
      }
      const textured = layout(board.geometry)
      return [
        new THREE.Mesh(layout(motoGeo), finishSolidMat),
        new THREE.Mesh(textured, finishTexMat),
        new THREE.Mesh(textured, chalkMat),
      ]
    },
    setWords(w) {
      words = w
      written = ''
    },
    coast: undefined,
    camera(s, rider, pos, look, drag, aspect, still, fov = 52) {
      const now = performance.now()
      const elapsed = (now - since) / 1000
      const pf = podiumOn && podium?.focus
      if (pf) {
        if (shot === 'results') return finishCamera(pf, still ? 0 : elapsed, groundY)
        const frame = podiumShot(pf, (now - podiumSince) / 1000, aspect, fov, still)
        const o = orbit(pf, frame.pos, frame.look, drag)
        o.pos.y = Math.max(o.pos.y, groundY(o.pos.x, o.pos.z) + 1.2)
        return o
      }
      if (still || (shot !== 'coast' && shot !== 'grid')) return null
      const grid = shot === 'grid'
      const k = grid ? 1 - ease(elapsed / 2.8) : ease((elapsed - 1.4) / 2.8)
      if (!k) return null
      const [tx, tz] = tangentAt(track, s, 5)
      const back = grid ? 9 : 2.8 - 5.3 * ease((elapsed - 2) / 5)
      const side = grid ? 1.5 : -3.6
      const x = rider.x - tx * back - tz * side
      const z = rider.z - tz * back + tx * side
      const y = Math.max(rider.y + (grid ? 4 : 1.35), groundY(x, z) + 1.2)
      const target = { x: rider.x, y: rider.y + 1 + (this.coast?.won ? .21 * k : 0), z: rider.z }
      return { pos: mix(pos, { x, y, z }, k), look: mix(look, target, k) }
    },
    update(props, dt, cam, still, riderM) {
      this.prepareShot(props)
      this.updateRoad(props, dt, cam, still, riderM)
    },
    prepareShot(props) {
      this.coast = props?.shot === 'coast' ? props.coast : undefined
      if (props?.shot !== shot) {
        shot = props?.shot
        since = performance.now()
      }
      placePodium(props)
    },
    updateRoad(props, dt, cam, still, riderM) {
      if (props && riderM !== undefined && !props.podium) {
        coverage ??= raceCoverage(scene, track, finishSolidMat, groundY)
        coverage.update(props, riderM, dt, still)
      } else if (coverage) {
        coverage.dispose()
        coverage = undefined
      }
      // A loop may start beside its finish on a different bearing. Keep
      // the finish barriers off the grid until the final approach.
      const approaching = riderM === undefined || !props || props.podium || props.flammeRougeM - riderM <= 3000
      placeWorldArches(props)
      placeFinish(approaching ? props : null, cam, riderM)
      if (podium) podium.pose(still || shot === 'results' ? 0 : (performance.now() - podiumSince) / 1000)
      placeGantries(props, cam, riderM)
      placeCars(props, cam)
      const spot = props?.moto ?? null
      if (spot) write(slateText(spot.slate, words))
      // The race moves the moto itself now (lib/race/moto.ts: up the race, stopped for the time
      // check, alongside each break): the follower snaps to it instead of easing
      st = stepMoto(st, spot ? { distanceM: spot.distanceM, lane: spot.lane } : null, dt, true)
      if (!st.on) {
        group.visible = false
        lastS = NaN
        return
      }
      const s = Math.max(0, Math.min(track.total, st.target + st.off))
      const p = trackAt(track, s)
      const [tx, tz] = tangentAt(track, s, 4)
      // Its lane mirrors where traffic keeps left (it overtakes on the outside there too)
      const lane = st.lane * laneSide()
      const x = p.x - tz * lane
      const z = p.z + tx * lane
      if (Math.hypot(x - cam.x, z - cam.z) > MOTO_DRAW_M) {
        group.visible = false
        lastS = s
        return
      }
      group.visible = true
      const speed = spot && 'speedMs' in spot ? spot.speedMs : Number.isFinite(lastS) && dt > 0 ? Math.max(0, (s - lastS) / dt) : st.speed
      lastS = s
      // Wheels roll with the speed; the bike leans into the bend (v² κ / g), smoothed
      if (!still) wheelAngle = (wheelAngle - (speed * dt) / WHEEL_R) % (Math.PI * 2)
      spin.value = wheelAngle
      const [ax, az] = tangentAt(track, s - 6, 4)
      const [bx, bz] = tangentAt(track, s + 6, 4)
      const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / 12
      // Pulled over for the time check: the foot goes down, the bike rests a little on it (left),
      // the pillion turns to the road; pulling away, all eases back upright over about a second
      const stopped = !!spot && (spot.phase === 'stopped' || spot.phase === 'timing') && speed < 0.5
      stopK = still ? (stopped ? 1 : 0) : Math.max(0, Math.min(1, stopK + (stopped ? 1.6 : -1.6) * dt))
      // Which verge: the left where traffic keeps right, the right where it keeps left
      const keepLeft = laneSide() < 0
      for (const m of [moto, board]) {
        if (!m.morphTargetInfluences) continue
        m.morphTargetInfluences[0] = keepLeft ? 0 : stopK
        m.morphTargetInfluences[1] = keepLeft ? stopK : 0
      }
      const curve = Math.max(-0.45, Math.min(0.45, Math.atan((speed * speed * turn) / 9.81)))
      const want = curve * (1 - stopK) + STOP_TILT * laneSide() * stopK
      lean = still ? want : lean + (want - lean) * Math.min(1, dt * 3)
      // Yaw along the road, pitch with the grade, roll into the bend (the model's +z is the right of travel)
      E.set(lean, Math.atan2(-tz, tx), Math.atan(gradeAt(track, s)), 'YZX')
      Q.setFromEuler(E)
      group.position.set(x, p.y + 0.06, z)
      group.quaternion.copy(Q)
    },
    where: () => {
      if (!group.visible) return null
      const f = new THREE.Vector3(1, 0, 0).applyQuaternion(group.quaternion)
      return { x: group.position.x, y: group.position.y, z: group.position.z, fx: f.x, fz: f.z }
    },
    podiumFocus: () => (podiumOn ? podium?.focus ?? null : null),
    setPodiumView: (on) => { podiumOn = on },
    hasPodium: () => !!podium,
    linesWhere: () => (gantries?.items ?? []).map((g) => {
      const n = g.centre
      return { x: n.x, y: n.y, z: n.z, fx: g.dir.x, fz: g.dir.z }
    }),
    callerAt: s => finish?.solid.visible ? finish.callers.find(c => Math.abs(c.s - s) < 38) : undefined,
    finishWhere: () => {
      if (!finish) return null
      const at = (sAt: number) => {
        const p = trackAt(track, sAt)
        const [fx, fz] = tangentAt(track, sAt, 4)
        return { x: p.x, y: p.y, z: p.z, fx, fz }
      }
      return { arch: at(finish.finishM), flamme: at(finish.flammeM) }
    },
    stats: () => (gantries ? `${gantries.items.filter((g) => g.solid.visible).length}/${gantries.items.length} lines · ` : '') + (podium ? 'podium · ' : '') + (finish ? `finish ${finish.solid.visible ? 'on' : 'far'} · ` : '') + (st.on ? `moto ${st.leaving ? 'leaving' : 'on'} at ${Math.round(st.target + st.off)} m (${st.off >= 0 ? '+' : ''}${st.off.toFixed(0)} m) lean ${(lean * 57.3).toFixed(0)}°${written ? ` · "${written.replace(/\n/g, ' / ')}"` : ''}` : 'moto off'),
    dispose() {
      placeWorldArches(null)
      dropFinish()
      dropPodium()
      dropGantries()
      coverage?.dispose()
      finishSolidMat.dispose()
      finishTexMat.dispose()
      atlasTex.dispose()
      chalkMat.dispose()
      chalkTex.dispose()
      scene.remove(carsMesh)
      carGeo.dispose()
      carMat.dispose()
      scene.remove(group)
      motoGeo.dispose()
      board.geometry.dispose()
      motoMat.dispose()
      boardMat.dispose()
      tex.dispose()
    },
  }
}

/**
 * Review stand-in for a race (?w3dprops=moto): the moto 8 m ahead of the rider with a sample
 * slate; `finishM` puts the finish there (?w3dprops=finish: 150 m ahead of where the page opened);
 * `podium`: the race over, a sample top three with you second (?w3dprops=podium); `lines`: a
 * sprint 60 m and a category-2 KOM 140 m ahead of where the page opened (?w3dprops=lines);
 * `userJersey`: the leader's jersey you wear (&w3djersey=yellow|green|polka|white); `stopped`: the
 * moto pulled over on the verge timing the race (?w3dprops=moto-stopped)
 */
export function reviewProps(riderS: number, finishM = riderS + 1200, podium = false, lines = false, userJersey: Jersey | null = null, stopped = false): RaceProps {
  return {
    moto: {
      groupId: 1,
      distanceM: riderS + 8,
      lane: stopped ? -3.4 : -1.6,
      speedMs: stopped ? 0 : 8,
      phase: stopped ? 'timing' : 'showing',
      slate: [
        { id: 0, label: 'break', size: 3, gapS: 0, riders: [] },
        { id: 1, label: 'peloton', size: 22, gapS: 85, riders: [] },
      ],
    },
    finishM,
    flammeRougeM: Math.max(0, finishM - 1000),
    lines: lines
      ? [
          { id: 'sprint-1', kind: 'sprint', atM: riderS + 60 },
          { id: 'kom-1', kind: 'kom', atM: riderS + 140, category: '2' },
        ]
      : [],
    podium: podium
      ? [
          { position: 1, id: 4, name: 'Moreau', colour: '#d0102a', isUser: false },
          { position: 2, id: 0, name: 'You', colour: '#1f56b8', isUser: true },
          { position: 3, id: 9, name: 'Bernal', colour: '#f2b705', isUser: false },
        ]
      : null,
    userJersey,
  }
}
