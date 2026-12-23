// Time trial rider and bike (race mode, format 'itt'): the TT bike (deep aero tubes, a disc at
// the back, a tri-spoke at the front, the base bar and the extensions) and the rider folded in
// the aero position (flat back, forearms on the pads, the long-tail helmet). Parts by role, so
// our rider (rider.ts: its kit colours, ink outline, turning wheels) and the instanced racers
// (ghost-scene.ts: white = the kit colour, one merged geometry) share one model. Faces +x, y up,
// the same bottom bracket and wheel centres as the road bike, so the cranks and the leg IK match.

import type { RiderEquipment } from '../shared/rider-equipment'
import * as THREE from 'three'

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** The TT frame points the leg IK hangs on: the hip forward and up on the saddle nose, the shoulders low over the bars */
export const TT_FRAME = { BAR: v3(0.535, 0.79, 0), BB: v3(0, 0.27, 0), HIP: v3(-0.1, 1.082, 0), SH: v3(0.46, 1.22, 0), WR: v3(-0.41, 0.34, 0), WF: v3(0.585, 0.34, 0) } as const

/** What a part is, for its colour: `kit` and `helmet` take the team colour on the racers */
export type TTRole = 'frame' | 'carbon' | 'comp' | 'tyre' | 'kit' | 'band' | 'bib' | 'skin' | 'helmet' | 'visor' | 'glove' | 'wheel' | 'extension'

export interface TTPart {
  geo: THREE.BufferGeometry
  m: THREE.Matrix4
  role: TTRole
  /** Which piece it rides with: the frame and rider, or a wheel (wheel parts are about the wheel's centre) */
  piece: 'static' | 'rear' | 'front'
}

const UP = v3(0, 1, 0)
const X = v3(1, 0, 0)

/** A box between two points in the bike's plane (local z stays the world's z): `t` deep in the plane, `w` wide */
function barM(a: THREE.Vector3, b: THREE.Vector3): { m: THREE.Matrix4; len: number } {
  const d = new THREE.Vector3().subVectors(b, a)
  const len = d.length()
  const q = new THREE.Quaternion().setFromUnitVectors(X, d.normalize())
  return { m: new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), len }
}
function tubeM(a: THREE.Vector3, b: THREE.Vector3, sx = 1, sz = 1): THREE.Matrix4 {
  const d = new THREE.Vector3().subVectors(b, a)
  const len = d.length()
  return new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), v3(sx, len, sz))
}
const at = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rz = 0) =>
  new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), rz), v3(sx, sy, sz))

/** Two-bone IK in a plane (rider.ts ik2, repeated to keep this module free of the rider's) */
function ik(ax: number, ay: number, bx: number, by: number, l1: number, l2: number, sign: number): [number, number] {
  const dx = bx - ax
  const dy = by - ay
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 1e-4)
  const a = Math.atan2(dy, dx)
  const A = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))))
  const t = a + sign * A
  return [ax + Math.cos(t) * l1, ay + Math.sin(t) * l1]
}

/**
 * The TT bike and the rider in the aero position, as parts. `seg` scales the round parts'
 * segments (the racers: 0.6, light; our rider: 1, Epic: 2.5)
 */
export function ttParts(seg = 1, gear: RiderEquipment = {}): TTPart[] {
  const n = (k: number) => Math.max(3, Math.round(k * seg))
  const { BB, HIP, SH, WR } = TT_FRAME
  const parts: TTPart[] = []
  const add = (geo: THREE.BufferGeometry, m: THREE.Matrix4, role: TTRole, piece: TTPart['piece'] = 'static') => parts.push({ geo, m, role, piece })
  const bar = (a: THREE.Vector3, b: THREE.Vector3, deep: number, wide: number, role: TTRole) => {
    const { m, len } = barM(a, b)
    add(new THREE.BoxGeometry(len, deep, wide), m, role)
  }
  const delta = gear.ttFrame?.variant === 1
  const needle = gear.ttFrame?.variant === 2
  const wheels = gear.ttWheels?.variant ?? 0
  const bars = gear.ttBars?.variant ?? 0
  const helmet = gear.ttHelmet?.variant ?? 0
  const ST = v3(-0.115, 0.8, 0)
  const HT = v3(0.45, 0.775, 0)
  const HB = v3(0.465, 0.725, 0)
  const join = needle ? ST : ST.clone().lerp(BB, delta ? 0.31 : 0.22)
  const front = v3(0.411, 0.764, 0)
  bar(ST, HT, delta ? 0.081 : needle ? 0.031 : 0.052, 0.025, 'frame')
  bar(BB, front, delta ? 0.104 : needle ? 0.051 : 0.082, 0.028, 'frame')
  bar(BB, ST, needle ? 0.034 : 0.058, 0.026, 'frame')
  bar(HB, HT, needle ? 0.053 : 0.091, 0.032, 'frame')
  if (delta) {
    bar(join, ST.clone().lerp(HT, 0.27), 0.055, 0.027, 'frame')
    bar(BB, v3(0.016, 0.433, 0), 0.09, 0.027, 'frame')
  }
  if (!needle) {
    add(new THREE.BoxGeometry(0.056, 0.091, 0.026), at(0.487, 0.756, 0, 1, 1, 1, -0.2), 'frame')
    add(new THREE.BoxGeometry(0.14, 0.068, 0.038), at(0.015, 0.285, 0, 1, 1, 1, 0.25), 'frame')
  }
  bar(v3(HB.x, HB.y, -0.038), v3(HB.x, HB.y, 0.038), 0.027, 0.03, 'frame')
  for (const z of [-1, 1]) {
    const dropout = v3(WR.x, WR.y, 0.06 * z)
    bar(v3(0, 0.27, 0.04 * z), dropout, 0.034, 0.013, 'frame')
    bar(v3(join.x, join.y, 0.016 * z), dropout, needle ? 0.017 : 0.032, 0.011, 'frame')
    bar(v3(HB.x, HB.y, 0.036 * z), v3(TT_FRAME.WF.x, TT_FRAME.WF.y, 0.046 * z), needle ? 0.031 : 0.058, 0.013, 'frame')
  }
  // Aero disc chainring, rear derailleur & aero flat-mount disc calipers
  const axis = new THREE.Quaternion().setFromAxisAngle(X, Math.PI / 2)
  add(new THREE.CylinderGeometry(0.106, 0.106, 0.008, n(18)), new THREE.Matrix4().compose(v3(0, 0.27, 0.062), axis, v3(1, 1, 1)), 'carbon')
  add(new THREE.BoxGeometry(0.032, 0.054, 0.018), at(WR.x - 0.012, WR.y - 0.045, 0.058, 1, 1, 1, -0.35), 'comp')
  for (const sign of [-1, 1]) {
    const chain = tubeM(v3(WR.x, WR.y + sign * 0.038, 0.06), v3(BB.x, BB.y + sign * 0.105, 0.063))
    add(new THREE.CylinderGeometry(0.0035, 0.0035, 1, 5), chain, 'comp')
  }
  // Deep aero seatpost and sculpted split-nose TT saddle
  bar(ST, v3(-0.13, 0.94, 0), 0.05, 0.02, 'carbon')
  add(new THREE.SphereGeometry(0.065, n(8), n(5)), at(-0.175, 0.958, 0, 1.15, 0.22, 0.85, 0.04), 'comp')
  add(new THREE.BoxGeometry(0.17, 0.024, 0.056), at(-0.08, 0.958, 0, 1, 1, 1, 0.04), 'comp')
  // The glove and the end of each extension share one grip point.
  const handY = [0.935, 0.907, 1.035][bars]
  // Integrated aero stem, wing-section bullhorn basebar, brake levers, mono-riser, sculpted elbow cups & ski-tip extensions
  bar(HT, TT_FRAME.BAR, 0.034, 0.032, 'comp')
  add(new THREE.CylinderGeometry(0.014, 0.014, 0.4, n(6)), new THREE.Matrix4().compose(TT_FRAME.BAR, axis, v3(2.2, 1, 0.75)), 'comp')
  for (const z of [-1, 1]) {
    bar(v3(0.535, 0.79, 0.2 * z), v3(0.655, 0.775, 0.2 * z), 0.024, 0.018, 'comp')
    bar(v3(0.655, 0.775, 0.2 * z), v3(0.685, 0.785, 0.2 * z), 0.014, 0.01, 'carbon')
    // Sculpted aero riser, contoured forearm cradle pad, and upturned ski-bend carbon extensions
    bar(v3(0.505, 0.79, 0.075 * z), v3(0.482, 0.88, 0.082 * z), 0.034, 0.016, 'carbon')
    add(new THREE.CylinderGeometry(0.042, 0.042, 0.125, n(7), 1, true, Math.PI * 0.15, Math.PI * 0.7), new THREE.Matrix4().compose(v3(0.472, 0.892, 0.085 * z), new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), Math.PI / 2), v3(0.55, 1, 1)), 'comp')
    const bend = v3(bars === 2 ? 0.61 : 0.695, bars === 2 ? 0.91 : 0.865, 0.048 * z)
    bar(v3(0.49, 0.865, 0.065 * z), bend, 0.019, 0.018, 'extension')
    bar(bend, v3(0.777, handY, 0.048 * z), 0.019, 0.018, 'extension')
  }
  for (const piece of ['rear', 'front'] as const) {
    const rear = piece === 'rear'
    add(new THREE.TorusGeometry(0.325, 0.016, n(5), n(32)), new THREE.Matrix4(), 'tyre', piece)
    if (rear && wheels !== 2) {
      add(new THREE.SphereGeometry(1, n(32), n(8)), new THREE.Matrix4().makeScale(0.314, 0.314, 0.034), 'wheel', piece)
    } else {
      const depth = !rear && wheels === 2 ? 0.06 : 0.08
      add(new THREE.TorusGeometry(0.32 - depth / 2, depth / 2, n(4), n(32)), new THREE.Matrix4().makeScale(1, 1, 0.028 / depth), 'wheel', piece)
      const spokes = wheels === 0 ? 3 : 16
      for (let k = 0; k < spokes; k++) {
        const a = k / spokes * Math.PI * 2 + Math.PI / 2
        const tip = v3(Math.cos(a) * 0.274, Math.sin(a) * 0.274, 0)
        const blade = spokes === 3
        add(new THREE.CylinderGeometry(blade ? 0.018 : 0.002, blade ? 0.032 : 0.002, 1, n(5)),
          tubeM(v3(0, 0, 0), tip, 1.5, 0.38), blade ? 'wheel' : 'comp', piece)
      }
    }
    add(new THREE.TorusGeometry(0.066, 0.009, n(3), n(14)), at(0, 0, -0.038, 1, 1, 0.18), 'comp', piece)
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.11, n(8)), new THREE.Matrix4().compose(v3(0, 0, 0), axis, v3(1, 1, 1)), 'comp', piece)
  }
  // The rider: sculpted flat aero skinsuit back, skinsuit stripe, tucked shoulders, teardrop long-tail TT helmet & wraparound aero visor
  {
    const waist = new THREE.Vector3().lerpVectors(HIP, SH, 0.42)
    const dir = new THREE.Vector3().subVectors(SH, HIP).normalize()
    const mid = new THREE.Vector3().lerpVectors(HIP, SH, 0.56)
    add(new THREE.CylinderGeometry(0.148, 0.132, 1, n(10)), tubeM(HIP, waist, 0.74, 1.12), 'kit')
    add(new THREE.CylinderGeometry(0.168, 0.148, 1, n(10)), tubeM(waist, SH, 0.78, 1.2), 'kit')
    add(new THREE.SphereGeometry(0.138, n(10), n(7)), at(SH.x - 0.05, SH.y + 0.01, 0, 0.92, 0.52, 1.18, -0.25), 'kit')
    add(new THREE.CylinderGeometry(0.156, 0.151, 1, n(10)), tubeM(mid.clone().addScaledVector(dir, -0.032), mid.clone().addScaledVector(dir, 0.032), 0.81, 1.22), 'band')
  }
  add(new THREE.SphereGeometry(0.142, n(10), n(8)), at(HIP.x, HIP.y, 0, 1.08, 0.82, 1.16, 0.15), 'bib')
  add(new THREE.CylinderGeometry(0.048, 0.055, 1, n(8)), tubeM(SH, v3(0.58, 1.3, 0)), 'skin')
  add(new THREE.SphereGeometry(0.098, n(12), n(10)), at(0.618, 1.312, 0, 1.05, 1, 0.94), 'skin')
  const dome = helmet === 2
  // Sweep only the back half of the shell. The visor stays flush with
  // the brow and the tail follows the back without piercing the shoulders.
  const shell = new THREE.SphereGeometry(1, n(24), n(14))
  const points = shell.getAttribute('position')
  const tail = [0.205, 0.079, 0][helmet]
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i)
    const sweep = Math.max(0, -x) ** 4
    points.setXYZ(i, 0.137 * x - tail * sweep,
      (dome ? 0.121 : 0.094) * points.getY(i) - 0.019 * x - tail * sweep * 0.24,
      points.getZ(i) * 0.13)
  }
  shell.computeVertexNormals()
  add(shell, at(0.618, 1.373, 0, 1, 1, 1), 'helmet')
  add(new THREE.SphereGeometry(0.126, n(16), n(8), Math.PI * 0.56, Math.PI * 0.88, 1.13, 1.14),
    at(0.626, 1.316, 0, 1.06, dome ? 0.94 : 0.73, 1.02, -0.12), 'visor')
  for (const z of [-1, 1]) {
    // Tucked shoulder, skinsuit sleeve + white cuff band dropping to the pad, forearm along the ski-bend extension
    const s = v3(SH.x, SH.y, 0.162 * z)
    const el = v3(0.472, 0.922, 0.088 * z)
    const hand = v3(0.748, handY, 0.048 * z)
    const sleeve = new THREE.Vector3().lerpVectors(s, el, 0.68)
    const cuff = new THREE.Vector3().lerpVectors(s, el, 0.78)
    add(new THREE.SphereGeometry(0.072, n(8), n(6)), at(SH.x, SH.y, 0.148 * z), 'kit')
    add(new THREE.CylinderGeometry(0.046, 0.054, 1, n(8)), tubeM(s, sleeve), 'kit')
    add(new THREE.CylinderGeometry(0.045, 0.047, 1, n(8)), tubeM(sleeve, cuff), 'band')
    add(new THREE.CylinderGeometry(0.041, 0.045, 1, n(8)), tubeM(cuff, el), 'skin')
    add(new THREE.SphereGeometry(0.041, n(7), n(5)), at(el.x, el.y, el.z), 'skin')
    add(new THREE.CylinderGeometry(0.032, 0.041, 1, n(8)), tubeM(el, hand), 'skin')
    add(new THREE.SphereGeometry(0.035, n(6), n(4)), at(hand.x + 0.016, hand.y, hand.z, 1.2, 0.9, 0.9), 'glove')
  }
  return parts
}

/** One knee for the TT leg IK (the same bone lengths as the road rider) */
export function ttKnee(hip: THREE.Vector3, foot: THREE.Vector3): [number, number] {
  return ik(hip.x, hip.y, foot.x, foot.y, 0.52, 0.52, 1)
}

/** Merge parts into one vertex-coloured, non-indexed geometry with normals; wheel parts moved to their centres */
export function mergeTTParts(parts: readonly TTPart[], colour: (role: TTRole) => THREE.Color): THREE.BufferGeometry {
  const p: number[] = []
  const nn: number[] = []
  const c: number[] = []
  const { WR, WF } = TT_FRAME
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone()
    g.applyMatrix4(part.m)
    if (part.piece !== 'static') g.translate(...(part.piece === 'rear' ? WR : WF).toArray())
    const pa = g.attributes.position.array
    const na = g.attributes.normal.array
    const col = colour(part.role)
    for (let i = 0; i < pa.length; i += 3) {
      p.push(pa[i], pa[i + 1], pa[i + 2])
      nn.push(na[i], na[i + 1], na[i + 2])
      c.push(col.r, col.g, col.b)
    }
    g.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3))
  out.setAttribute('color', new THREE.Float32BufferAttribute(c, 3))
  out.computeBoundingSphere()
  return out
}

/** The racers' TT rider and bike (one instanced geometry): white parts take the kit colour */
export function lightTTRiderGeometry(seg = 0.6): THREE.BufferGeometry {
  const C = (h: string) => new THREE.Color(h)
  const pal: Record<TTRole, THREE.Color> = {
    wheel: C('#282b32'), extension: C('#2a2d33'), frame: C('#c9ced6'), carbon: C('#2a2d33'), comp: C('#24272d'), tyre: C('#1d1f24'), kit: C('#ffffff'),
    band: C('#ffffff'), bib: C('#1b1e24'), skin: C('#e0ae8c'), helmet: C('#ffffff'), visor: C('#1f2a36'), glove: C('#24272d'),
  }
  const parts = ttParts(seg)
  const g = mergeTTParts(parts, (r) => pal[r])
  for (const part of parts) part.geo.dispose()
  return g
}
