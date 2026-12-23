// A time trial in the 3D world (race mode, format 'itt'; lib/race/props.ts TTProp): the start
// ramp at the course start (the deck the riders wait on, the slope down to the road), the start
// house over the deck with its DÉPART fascia, the start clock counting the user down ("5..1",
// green at the go), the official who holds the saddle, and the team car following the user with
// spare TT bikes on its roof. The deck lifts whoever stands on it (rampLift: our rider, the
// racers rolling down at their start). The time-check gantries are race-props-scene.ts's lines.
// Low-poly toon, vertex colours, one canvas texture (the fascia and the clock); built once per
// race, drawn within 1.5 km.

import * as THREE from 'three'
import { laneSide, RIDER_LANE_M } from '@terrae/engine/environment'
import type { TTProp } from '../../lib/race/props'
import { gradeAt, tangentAt, trackAt, type Track } from '@terrae/engine/routes'
import { COURSE_MAGENTA, type makeToon } from '@terrae/engine/scene'

type Toon = ReturnType<typeof makeToon>
const C = (h: string) => new THREE.Color(h)
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** The ramp along the road from the start line (rampM): the deck behind it, flat, then the slope down */
export const RAMP = { back: 4.5, deck: 0.4, slope: 6.5, h: 1.0, half: 1.25 } as const

/**
 * Height above the road at route distance `s` for a rider on the ramp's lane: the deck's height
 * from `back` metres behind the start line to `deck` past it, then down the slope to the road,
 * curving out at the bottom (no step); 0 off the ramp
 */
export function rampLift(s: number, rampM: number): number {
  const d = s - rampM
  if (d < -RAMP.back || d >= RAMP.deck + RAMP.slope) return 0
  if (d <= RAMP.deck) return RAMP.h
  const t = (d - RAMP.deck) / RAMP.slope
  return RAMP.h * Math.pow(1 - t, 1.6)
}

/** The slope of the ramp at `s` (rise per metre, negative going down), 0 off the slope */
export function rampSlope(s: number, rampM: number): number {
  const d = s - rampM
  if (d <= RAMP.deck || d >= RAMP.deck + RAMP.slope) return 0
  const t = (d - RAMP.deck) / RAMP.slope
  return (-1.6 * RAMP.h * Math.pow(1 - t, 0.6)) / RAMP.slope
}

/** On the ramp's lane (the riders' lane, where the deck is): lateral offset in metres, as RacerPosition.lane */
export const onRampLane = (lane: number) => Math.abs(lane - RIDER_LANE_M) < RAMP.half

const COL = {
  carpet: C('#c8102e'), slope: C('#3a3d44'), line: C('#f4f4f2'), side: C('#1f4fa8'), trim: C('#f2c21b'),
  post: C('#c9ccd2'), roof: C('#f4f4f2'), fascia: C('#1f4fa8'), dark: C('#23262c'), blazer: C('#1d2b4f'),
  trousers: C('#3a3d44'), skin: C('#e0ae8c'), shirt: C('#f4f4f2'),
  car: C('#f3f2ee'), glass: C('#26303b'), bumper: C('#2a2d33'), tyre: C('#1b1c20'), lamp: C('#fff6d8'), tail: C('#c81818'),
  carbon: C('#2a2d33'), rack: C('#8a8f98'), frame: C('#d4d9e1'),
}

/** Positions and colours from primitives (the colour per part), normals left to flat shading */
class Parts {
  p: number[] = []
  c: number[] = []
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, col: THREE.Color): this {
    const g = geo.index ? geo.toNonIndexed() : geo
    g.applyMatrix4(m)
    const pa = g.attributes.position.array
    for (let i = 0; i < pa.length; i += 3) {
      this.p.push(pa[i], pa[i + 1], pa[i + 2])
      this.c.push(col.r, col.g, col.b)
    }
    if (g !== geo) g.dispose()
    geo.dispose()
    return this
  }
  /** Raw triangles (a, b, c counter-clockwise from the outside) */
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, col: THREE.Color): this {
    for (const q of [a, b, c]) {
      this.p.push(q.x, q.y, q.z)
      this.c.push(col.r, col.g, col.b)
    }
    return this
  }
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, col: THREE.Color): this {
    return this.tri(a, b, c, col).tri(a, c, d, col)
  }
  /** A box between two points (its long axis), `w` wide and `t` thick, its up the world's up as far as it can be */
  bar(a: THREE.Vector3, b: THREE.Vector3, w: number, t: number, col: THREE.Color): this {
    const d = new THREE.Vector3().subVectors(b, a)
    const len = d.length()
    const q = new THREE.Quaternion().setFromUnitVectors(v(1, 0, 0), d.normalize())
    return this.add(new THREE.BoxGeometry(len, t, w), new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), col)
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

// ---------- the canvas: the DÉPART fascia and the start clock ----------

const TEX_W = 512
const TEX_H = 256
/** The fascia: the top 512 × 96; the clock face: 256 × 160 below it, left */
const CLOCK = { x: 0, y: 96, w: 256, h: 160 }

function drawFascia(ctx: CanvasRenderingContext2D): void {
  ctx.fillStyle = '#1f4fa8'
  ctx.fillRect(0, 0, TEX_W, 96)
  ctx.fillStyle = '#f2c21b'
  ctx.fillRect(0, 0, TEX_W, 8)
  ctx.fillRect(0, 88, TEX_W, 8)
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 70px sans-serif'
  ctx.fillText('DÉPART', TEX_W / 2, 50)
}

/** The start clock: the seconds left, big, white on black (a red bar under them); green at the go; dark otherwise */
export function drawClock(ctx: CanvasRenderingContext2D, countdown: number | null): void {
  const { x, y, w, h } = CLOCK
  ctx.fillStyle = countdown === 0 ? '#1f9a4a' : '#121317'
  ctx.fillRect(x, y, w, h)
  ctx.fillStyle = countdown === 0 ? '#7ee08f' : '#d3121b'
  ctx.fillRect(x, y + h - 18, w, 18)
  if (countdown === null) {
    // Waiting: the five lamps out
    ctx.fillStyle = '#3a3d44'
    for (let i = 0; i < 5; i++) {
      ctx.beginPath()
      ctx.arc(x + 40 + i * 44, y + 70, 15, 0, Math.PI * 2)
      ctx.fill()
    }
    return
  }
  if (countdown > 0) {
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 120px sans-serif'
    ctx.fillText(String(countdown), x + w / 2, y + 72)
  } else {
    // The go: all five lamps lit
    ctx.fillStyle = '#e9ffe9'
    for (let i = 0; i < 5; i++) {
      ctx.beginPath()
      ctx.arc(x + 40 + i * 44, y + 70, 17, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

// ---------- the ramp and the start house ----------

export interface RampGeometry {
  solid: THREE.BufferGeometry
  textured: THREE.BufferGeometry
  centre: THREE.Vector3
}

/**
 * The start ramp at `rampM` on the riders' lane: a deck (red carpet) from RAMP.back metres
 * behind the line, the slope down to the road (white edge lines), blue side panels with a yellow
 * trim, steps at the back; the start house over the front of the deck (four posts, the roof, the
 * DÉPART fascia on both faces), the clock on its post facing the rider, and the official who
 * holds the saddle. Built along the road (it follows the bend and the grade)
 */
export function rampGeometry(track: Track, rampM: number): RampGeometry {
  const k = new Parts()
  const tp: number[] = []
  const tuv: number[] = []
  const side = laneSide()
  const centreLane = RIDER_LANE_M * side
  /** A point at route distance s, `l` metres right of travel from the ramp's centre line, `dy` above the road there */
  const P = (s: number, l: number, dy: number) => {
    const q = Math.max(0, Math.min(track.total, s))
    const p = trackAt(track, q)
    const [tx, tz] = tangentAt(track, q, 4)
    const lat = centreLane + l
    return v(p.x - tz * lat, p.y + dy, p.z + tx * lat)
  }
  const quadT = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0: number, v0: number, u1: number, v1: number) => {
    const U = (u: number) => u / TEX_W
    const V = (vv: number) => 1 - vv / TEX_H
    for (const [q, uu, vv] of [[a, U(u0), V(v1)], [b, U(u1), V(v1)], [c, U(u1), V(v0)], [a, U(u0), V(v1)], [c, U(u1), V(v0)], [d, U(u0), V(v0)]] as Array<[THREE.Vector3, number, number]>) {
      tp.push(q.x, q.y, q.z)
      tuv.push(uu, vv)
    }
  }
  const H = RAMP.half
  // The deck and the slope: a strip every half metre, the top at the ramp's lift, the sides down into the road
  const s0 = rampM - RAMP.back
  const s1 = rampM + RAMP.deck + RAMP.slope
  const steps = Math.ceil((s1 - s0) / 0.5)
  for (let i = 0; i < steps; i++) {
    const a = s0 + ((s1 - s0) * i) / steps
    const b = s0 + ((s1 - s0) * (i + 1)) / steps
    const ya = rampLift(a, rampM) + 0.02
    const yb = rampLift(b, rampM) + 0.02
    const onDeck = a - rampM < RAMP.deck
    const top = onDeck ? COL.carpet : COL.slope
    // Our travel is +s; right of travel is +l: from above, the quad (left a, left b, right b, right a)
    const edge = onDeck ? 0 : 0.12
    k.quad(P(a, -H + edge, ya), P(b, -H + edge, yb), P(b, H - edge, yb), P(a, H - edge, ya), top)
    if (edge) {
      k.quad(P(a, -H, ya), P(b, -H, yb), P(b, -H + edge, yb), P(a, -H + edge, ya), COL.line)
      k.quad(P(a, H - edge, ya), P(b, H - edge, yb), P(b, H, yb), P(a, H, ya), COL.line)
    }
    // The side panels (blue), a yellow trim along their top
    for (const sd of [-1, 1]) {
      const l = sd * H
      const trimA = Math.max(0, ya - 0.08)
      const trimB = Math.max(0, yb - 0.08)
      const outA = [P(a, l, -0.15), P(a, l, trimA), P(a, l, ya)]
      const outB = [P(b, l, -0.15), P(b, l, trimB), P(b, l, yb)]
      if (sd > 0) {
        k.quad(outA[0], outB[0], outB[1], outA[1], COL.side)
        k.quad(outA[1], outB[1], outB[2], outA[2], COL.trim)
      } else {
        k.quad(outB[0], outA[0], outA[1], outB[1], COL.side)
        k.quad(outB[1], outA[1], outA[2], outB[2], COL.trim)
      }
    }
  }
  // The back of the deck: its wall and two steps up
  k.quad(P(s0, H, -0.15), P(s0, -H, -0.15), P(s0, -H, RAMP.h + 0.02), P(s0, H, RAMP.h + 0.02), COL.side)
  for (const [d, h] of [[0.7, 0.36], [0.35, 0.7]] as const) {
    const a = s0 - d
    const b = s0 - d + 0.36
    k.quad(P(a, -0.7, h), P(b, -0.7, h), P(b, 0.7, h), P(a, 0.7, h), COL.dark)
    k.quad(P(a, 0.7, -0.1), P(a, -0.7, -0.1), P(a, -0.7, h), P(a, 0.7, h), COL.dark)
  }
  // The start house: posts, the roof and its fascia front and back
  const deckY = RAMP.h + 0.02
  const houseA = rampM - 1.8
  const houseB = rampM + 0.45
  const roofY = deckY + 2.8
  for (const s of [houseA, houseB]) for (const l of [-H - 0.12, H + 0.12]) {
    const foot = P(s, l, -0.1)
    k.add(new THREE.CylinderGeometry(0.05, 0.05, roofY + 0.1 + 0.1, 6), new THREE.Matrix4().setPosition(foot.x, foot.y + (roofY + 0.2) / 2, foot.z), COL.post)
  }
  const ra = houseA - 0.25
  const rb = houseB + 0.25
  const RW = H + 0.4
  k.quad(P(ra, -RW, roofY + 0.12), P(rb, -RW, roofY + 0.12), P(rb, RW, roofY + 0.12), P(ra, RW, roofY + 0.12), COL.roof)
  k.quad(P(rb, -RW, roofY - 0.06), P(ra, -RW, roofY - 0.06), P(ra, RW, roofY - 0.06), P(rb, RW, roofY - 0.06), COL.roof)
  for (const sd of [-1, 1]) {
    const l = sd * RW
    if (sd > 0) k.quad(P(ra, l, roofY - 0.06), P(rb, l, roofY - 0.06), P(rb, l, roofY + 0.12), P(ra, l, roofY + 0.12), COL.fascia)
    else k.quad(P(rb, l, roofY - 0.06), P(ra, l, roofY - 0.06), P(ra, l, roofY + 0.12), P(rb, l, roofY + 0.12), COL.fascia)
  }
  // The fascia boards hanging under the roof's front and back edges, DÉPART on both faces
  for (const [s, face] of [[rb, 1], [ra, -1]] as const) {
    const o = face * 0.02
    const L = (l: number) => (face > 0 ? -l : l)
    // The viewer's left from the front (looking back at it, face +1) is the road's right
    quadT(P(s + o, L(-RW), roofY - 0.56), P(s + o, L(RW), roofY - 0.56), P(s + o, L(RW), roofY - 0.06), P(s + o, L(-RW), roofY - 0.06), 0, 0, TEX_W, 96)
    k.quad(P(s, -RW, roofY - 0.57), P(s, RW, roofY - 0.57), P(s, RW, roofY - 0.05), P(s, -RW, roofY - 0.05), COL.fascia)
  }
  // The clock on its post at the front of the deck, on the far side from the official, facing back at the rider
  const clockS = rampM + 0.3
  const clockL = -H + 0.12
  const cf = P(clockS, clockL, deckY)
  k.add(new THREE.CylinderGeometry(0.035, 0.035, 1.25, 6), new THREE.Matrix4().setPosition(cf.x, cf.y + 0.62, cf.z), COL.dark)
  const cw = 0.42
  const ch = 0.26
  const cy = deckY + 1.5
  k.add(new THREE.BoxGeometry(1, 1, 1), new THREE.Matrix4().compose(P(clockS + 0.03, clockL, cy), new THREE.Quaternion().setFromUnitVectors(v(1, 0, 0), dirAt(track, clockS)), v(0.06, ch * 2 + 0.06, cw * 2 + 0.06)), COL.dark)
  // The face (facing -s, towards the rider): the viewer's left is the road's left
  quadT(P(clockS - 0.005, clockL - cw + 0.03, cy - ch + 0.03), P(clockS - 0.005, clockL + cw - 0.03, cy - ch + 0.03), P(clockS - 0.005, clockL + cw - 0.03, cy + ch - 0.03), P(clockS - 0.005, clockL - cw + 0.03, cy + ch - 0.03), CLOCK.x, CLOCK.y, CLOCK.x + CLOCK.w, CLOCK.y + CLOCK.h)
  // The official behind the rider, at the saddle, hands forward on it
  official(k, (along, l, dy) => P(rampM - 0.62 + along, 0.42 + l, deckY + dy), dirAt(track, rampM))
  const textured = new THREE.BufferGeometry()
  textured.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3))
  textured.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2))
  textured.computeVertexNormals()
  textured.computeBoundingSphere()
  return { solid: k.geometry(), textured, centre: P(rampM, 0, 0) }
}

function dirAt(track: Track, s: number): THREE.Vector3 {
  const [tx, tz] = tangentAt(track, Math.max(0, Math.min(track.total, s)), 4)
  return v(tx, 0, tz)
}

/** A standing official (blazer, white shirt), facing along the road, leaning a little to the saddle in front */
function official(k: Parts, at: (along: number, l: number, dy: number) => THREE.Vector3, fwd: THREE.Vector3): void {
  const yaw = new THREE.Quaternion().setFromUnitVectors(v(1, 0, 0), fwd)
  const put = (g: THREE.BufferGeometry, along: number, l: number, dy: number, col: THREE.Color, sx = 1, sy = 1, sz = 1) =>
    k.add(g, new THREE.Matrix4().compose(at(along, l, dy), yaw, v(sx, sy, sz)), col)
  for (const z of [-0.1, 0.1]) put(new THREE.CylinderGeometry(0.065, 0.055, 0.86, 6), 0, z, 0.43, COL.trousers)
  put(new THREE.CylinderGeometry(0.19, 0.16, 0.62, 7), 0.02, 0, 1.17, COL.blazer, 0.8, 1, 1.15)
  put(new THREE.BoxGeometry(0.02, 0.3, 0.1), 0.15, 0, 1.3, COL.shirt)
  put(new THREE.IcosahedronGeometry(0.11, 1), 0.03, 0, 1.62, COL.skin)
  for (const z of [-1, 1]) {
    // Upper arm down, forearm forward to the saddle
    const sh = at(0.02, 0.2 * z, 1.4)
    const el = at(0.15, 0.2 * z - 0.12, 1.12)
    const hand = at(0.45, 0.05 * z - 0.36, 1.0)
    k.bar(sh, el, 0.08, 0.08, COL.blazer)
    k.bar(el, hand, 0.065, 0.065, COL.blazer)
  }
}

// ---------- the team car ----------

/** The following team car (about 600 triangles): white, our magenta band, spare TT bikes on the roof rack. Faces +x, wheels on y = 0 */
export function teamCarGeometry(): THREE.BufferGeometry {
  const k = new Parts()
  const box = (sx: number, sy: number, sz: number, x: number, y: number, z: number, col: THREE.Color) => k.add(new THREE.BoxGeometry(sx, sy, sz), new THREE.Matrix4().setPosition(x, y, z), col)
  box(4.7, 0.72, 1.82, 0, 0.64, 0, COL.car)
  box(4.72, 0.13, 1.84, 0, 0.78, 0, COL_MAGENTA)
  // The estate's cabin: the glass all round, the roof over it to the tailgate, a sloped bonnet line
  box(3.0, 0.56, 1.7, -0.45, 1.27, 0, COL.glass)
  box(3.05, 0.07, 1.74, -0.45, 1.58, 0, COL.car)
  for (const x of [1.04, -1.94]) box(0.1, 0.56, 1.72, x, 1.27, 0, COL.car)
  box(4.76, 0.2, 1.86, 0, 0.32, 0, COL.bumper)
  for (const z of [-0.62, 0.62]) {
    box(0.05, 0.14, 0.34, 2.36, 0.8, z, COL.lamp)
    box(0.05, 0.16, 0.3, -2.36, 0.86, z, COL.tail)
  }
  for (const [x, z] of [[1.45, 0.82], [1.45, -0.82], [-1.45, 0.82], [-1.45, -0.82]]) {
    k.add(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10), new THREE.Matrix4().compose(v(x, 0.33, z), new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), Math.PI / 2), v(1, 1, 1)), COL.tyre)
  }
  // The roof rack: two cross bars, three TT bikes standing on it along the car
  for (const x of [0.45, -1.35]) box(0.06, 0.06, 1.8, x, 1.66, 0, COL.rack)
  for (const z of [-0.6, 0, 0.6]) {
    const y0 = 1.69
    for (const x of [0.12, -1.02]) {
      k.add(new THREE.SphereGeometry(1, 10, 4), new THREE.Matrix4().compose(v(x, y0 + 0.33, z), new THREE.Quaternion(), v(0.33, 0.33, 0.03)), COL.carbon)
    }
    k.bar(v(-0.6, y0 + 0.34, z), v(-0.32, y0 + 0.8, z), 0.03, 0.07, COL.frame)
    k.bar(v(-0.6, y0 + 0.34, z), v(-0.02, y0 + 0.68, z), 0.03, 0.08, COL.frame)
    k.bar(v(-0.32, y0 + 0.8, z), v(0.0, y0 + 0.78, z), 0.025, 0.05, COL.frame)
    k.bar(v(-0.6, y0 + 0.34, z), v(-1.02, y0 + 0.33, z), 0.02, 0.03, COL.frame)
    k.bar(v(-0.4, y0 + 0.86, z), v(-0.2, y0 + 0.86, z), 0.08, 0.03, COL.dark)
    k.bar(v(0.0, y0 + 0.78, z), v(0.25, y0 + 0.8, z), 0.03, 0.03, COL.dark)
  }
  // The radio aerial
  k.bar(v(-1.9, 1.62, 0), v(-2.2, 2.4, 0), 0.015, 0.015, COL.dark)
  return k.geometry()
}
const COL_MAGENTA = COURSE_MAGENTA.clone()

// ---------- the scene ----------

/** The car is drawn within this distance of the camera */
const CAR_DRAW_M = 500
/** The ramp and house: built and drawn within this distance of the camera */
const RAMP_DRAW_M = 1500

export interface TTScene {
  /** Once a frame: the time trial now (null: none) */
  update(tt: TTProp | null, dt: number, cam: THREE.Vector3): void
  /** Review: the ramp's start line and the car (null when not drawn) */
  where(): { ramp: { x: number; y: number; z: number; fx: number; fz: number } | null; car: { x: number; y: number; z: number; fx: number; fz: number } | null }
  stats(): string
  dispose(): void
}

export function buildTT(scene: THREE.Scene, track: Track, toon: Toon): TTScene {
  const canvas = document.createElement('canvas')
  canvas.width = TEX_W
  canvas.height = TEX_H
  const ctx = canvas.getContext('2d')
  if (ctx) {
    drawFascia(ctx)
    drawClock(ctx, null)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const solidMat = toon({ vertexColors: true, side: THREE.DoubleSide })
  const texMat = toon({ map: tex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -12 })
  let ramp: { key: string; solid: THREE.Mesh; tex: THREE.Mesh; centre: THREE.Vector3; rampM: number } | null = null
  const dropRamp = () => {
    if (!ramp) return
    scene.remove(ramp.solid, ramp.tex)
    ramp.solid.geometry.dispose()
    ramp.tex.geometry.dispose()
    ramp = null
  }
  let shown: number | null | undefined
  const carGeo = teamCarGeometry()
  const carMat = toon({ vertexColors: true }, true)
  const car = new THREE.Mesh(carGeo, carMat)
  car.visible = false
  car.userData.caster = true
  car.userData.kind = 'race-props'
  scene.add(car)
  const E = new THREE.Euler(0, 0, 0, 'YZX')
  let carS = 0
  return {
    update(tt, _dt, cam) {
      if (!tt) {
        dropRamp()
        car.visible = false
        return
      }
      const key = `${Math.round(tt.rampM * 10)}:${laneSide()}`
      if (ramp && ramp.key !== key) dropRamp()
      if (!ramp) {
        const p = trackAt(track, Math.max(0, Math.min(track.total, tt.rampM)))
        if (Math.hypot(p.x - cam.x, p.z - cam.z) < RAMP_DRAW_M) {
          const g = rampGeometry(track, tt.rampM)
          const solid = new THREE.Mesh(g.solid, solidMat)
          const tm = new THREE.Mesh(g.textured, texMat)
          solid.userData.caster = true
          solid.userData.kind = 'race-props'
          tm.userData.kind = 'race-props'
          scene.add(solid, tm)
          ramp = { key, solid, tex: tm, centre: g.centre, rampM: tt.rampM }
        }
      }
      if (ramp) {
        const on = Math.hypot(ramp.centre.x - cam.x, ramp.centre.z - cam.z) < RAMP_DRAW_M
        ramp.solid.visible = on
        ramp.tex.visible = on
      }
      if (ctx && tt.countdown !== shown) {
        shown = tt.countdown
        drawClock(ctx, tt.countdown)
        tex.needsUpdate = true
      }
      if (!tt.car) {
        car.visible = false
        return
      }
      const s = Math.max(0, Math.min(track.total, tt.car.distanceM))
      carS = s
      const p = trackAt(track, s)
      const [tx, tz] = tangentAt(track, s, 4)
      const lane = tt.car.lane * laneSide()
      const x = p.x - tz * lane
      const z = p.z + tx * lane
      car.visible = Math.hypot(x - cam.x, z - cam.z) < CAR_DRAW_M
      if (!car.visible) return
      E.set(0, Math.atan2(-tz, tx), Math.atan(gradeAt(track, s)), 'YZX')
      car.position.set(x, p.y + 0.02, z)
      car.quaternion.setFromEuler(E)
    },
    where: () => {
      const at = (o: THREE.Object3D | null, s: number) => {
        const [fx, fz] = tangentAt(track, Math.max(0, Math.min(track.total, s)), 4)
        return o ? { x: o.position.x, y: o.position.y, z: o.position.z, fx, fz } : null
      }
      let r = null
      if (ramp) {
        const [fx, fz] = tangentAt(track, Math.max(0, Math.min(track.total, ramp.rampM)), 4)
        r = { x: ramp.centre.x, y: ramp.centre.y, z: ramp.centre.z, fx, fz }
      }
      return { ramp: r, car: car.visible ? at(car, carS) : null }
    },
    stats: () => (ramp ? `ramp ${ramp.solid.visible ? 'on' : 'far'}${shown !== null && shown !== undefined ? ` (${shown})` : ''} · ` : '') + (car.visible ? 'tt car · ' : ''),
    dispose() {
      dropRamp()
      scene.remove(car)
      carGeo.dispose()
      carMat.dispose()
      solidMat.dispose()
      texMat.dispose()
      tex.dispose()
    },
  }
}
