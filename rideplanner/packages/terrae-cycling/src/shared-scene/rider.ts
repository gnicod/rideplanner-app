import { indexRigidPart } from './index-rigid'
import { paintRainbowEquipment, rainbowBand, timeTrialCuff, torsoBand } from './rainbow'
import { championBase, kitNation, type WorldKitProps } from '../engine/jerseys'
import { SEATED_HIP as HIP, ROAD_SHOULDER as SH, SADDLE_TOP } from './rider-fit'
// The rider and bike from the style study: toon body, ink outline, vermilion jersey and white
// helmet, legs pedalling by 2-bone IK. Faces +x; y up.

import type { RaceProps } from '../../index'
import * as THREE from 'three'
import { ROAD_FRAMES, RIM_DEPTH_MM, type RiderEquipment } from '../shared/rider-equipment'
import { paintPiece, sculptRider } from './rider-sculpt'
import accessories from './rider-accessories.json'
import { expandRideModel } from '@terrae/engine/scene-kit'
import type { PedalStroke } from '../shared/rider-motion'
import { finishMotion, poseArm, RiderMotion } from './rider-motion'
import { raceFabric } from './race-fabric'
import { inkMat } from '@terrae/engine/scene-kit'
import { jerseyColours, type JerseyPalette, type Jersey } from '../engine/jerseys'
import { mergeTTParts, TT_FRAME, ttParts, type TTRole } from './tt-geometry'

const C = (h: string) => new THREE.Color(h)
const DEFAULT_KIT = {
  frame: C('#d4d9e1'), comp: C('#24272d'), tyre: C('#1d1f24'), rim: C('#282b32'), silver: C('#c3c7cf'), jersey: C('#ec372a'),
  stripe: C('#f2f1ec'), bib: C('#1b1e24'), skin: C('#e0ae8c'), shoe: C('#f5f5f2'), sole: C('#262930'), helmet: C('#fffdfa'),
  lens: C('#1b2634'), sock: C('#f5f5f2'), bottle: C('#eaf3f6'), chain: C('#8f959f'), screen: C('#37475a'),
}
const UP = new THREE.Vector3(0, 1, 0)
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

class Geo {
  p: number[] = []
  n: number[] = []
  c: number[] = []
  add(geo: THREE.BufferGeometry, m: THREE.Matrix4, col: THREE.Color): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone()
    g.applyMatrix4(m)
    const pa = g.attributes.position.array
    const na = g.attributes.normal.array
    for (let i = 0; i < pa.length; i++) {
      this.p.push(pa[i])
      this.n.push(na[i])
    }
    for (let i = 0; i < pa.length / 3; i++) this.c.push(col.r, col.g, col.b)
    g.dispose()
    geo.dispose()
    return this
  }
  accessory(name: keyof typeof accessories, transform: THREE.Matrix4) {
    const geo = expandRideModel(name, accessories[name]).applyMatrix4(transform)
    this.p.push(...geo.attributes.position.array)
    this.n.push(...geo.attributes.normal.array)
    this.c.push(...geo.attributes.color.array)
    geo.dispose()
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3))
    return g
  }
}

const V = new THREE.Vector3()
function poseM(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(v3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), v3(sx, sy, sz))
}
function tubeM(a: THREE.Vector3, b: THREE.Vector3, sx = 1, sz = 1): THREE.Matrix4 {
  const d = new THREE.Vector3().subVectors(b, a)
  const len = d.length()
  return new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(sx, len, sz))
}
/** Two-bone IK in a plane: the joint (knee, elbow) between a and b for bone lengths l1, l2 */
export function ik2(ax: number, ay: number, bx: number, by: number, l1: number, l2: number, sign: number): [number, number] {
  const dx = bx - ax
  const dy = by - ay
  const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 1e-4)
  const a = Math.atan2(dy, dx)
  const A = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))))
  const t = a + sign * A
  return [ax + Math.cos(t) * l1, ay + Math.sin(t) * l1]
}

export interface Rider {
  group: THREE.Group
  pose(crank: number, wheel: number, standK?: number, motion?: RiderMotion, speed?: number, stroke?: PedalStroke, coast?: RaceProps['coast'], followRoad?: (distanceM: number) => void): void
  /** Race mode: the leader's jersey the rider wears (null: the own kit) */
  setJersey(j: Jersey | null, team?: RaceProps['userKit'], props?: WorldKitProps | null): void
  /** A time trial: the TT bike and the aero position (tt-geometry.ts) */
  setTT(on: boolean): void
  /** Garage close-up of the road bike. */
  setBikeOnly(on: boolean): void
  readonly tt: boolean
  dispose(): void
}

const ROAD_BAR = v3(0.545, 0.862, 0)

// The group sits directly in ride coordinates. Read the pose before Three
// updates matrixWorld, including lane placement, pitch and lean. Both road
// shaders measure the cone horizontally along the bike's local +X axis.
export function bikeLampPose({ group, tt }: Pick<Rider, 'group' | 'tt'>, mount: THREE.Vector3, forward: THREE.Vector3) {
  mount.copy(tt ? TT_FRAME.BAR : ROAD_BAR).applyQuaternion(group.quaternion).add(group.position)
  forward.set(1, 0, 0).applyQuaternion(group.quaternion)
  forward.y = 0
  forward.normalize()
}

export interface RiderKit { body: string; band: string; frame?: string; helmet?: string; equipment?: RiderEquipment }

export function makeRider(toon: (o: THREE.MeshLambertMaterialParameters, rim?: boolean) => THREE.MeshLambertMaterial, seg = 1, earned?: RiderKit, broadcast?: 'player' | 'team'): Rider {
  const gear = earned?.equipment ?? {}
  const KIT = {
    ...DEFAULT_KIT,
    frame: paintPiece(gear, 'frame', earned?.frame ? C(earned.frame) : DEFAULT_KIT.frame),
    rim: paintPiece(gear, 'rims', DEFAULT_KIT.rim),
    bar: paintPiece(gear, 'cockpit', DEFAULT_KIT.comp),
    helmet: broadcast === 'team' ? new THREE.Color(-1, 0, 0)
      : paintPiece(gear, 'helmet', earned?.helmet ? C(earned.helmet) : DEFAULT_KIT.helmet),
    lens: paintPiece(gear, 'glasses', DEFAULT_KIT.lens),
  }
  // Segment counts times `seg` (Epic: the high-poly rider and bike)
  const n = (k: number) => Math.max(3, Math.round(k * seg))
  const tube = (r: number) => new THREE.CylinderGeometry(r, r, 1, n(8))
  const taper = (rt: number, rb: number, segs = 8) => new THREE.CylinderGeometry(rt, rb, 1, n(segs))
  const ST = v3(-0.155, 0.79, 0), HT = v3(0.445, 0.83, 0), HBt = v3(0.468, 0.732, 0), BB = v3(0, 0.27, 0)
  const WR = v3(-0.41, 0.34, 0), WF = v3(0.585, 0.34, 0)
  const axisZ = new THREE.Quaternion().setFromAxisAngle(v3(1, 0, 0), Math.PI / 2)
  const F = new Geo()
  // Keep the fit and wheelbase fixed across road frames.
  const { name, depth, stay } = ROAD_FRAMES[gear.frame?.variant ?? 0] ?? ROAD_FRAMES[0]
  const classic = name === 'classic'
  const sprint = name === 'sprint'
  const blade = name === 'blade'
  const twin = name === 'twinY'
  const portal = name === 'portal'
  const summit = name === 'summit'
  const geometry = gear.frame?.geometry
  const saddle = v3(-0.205, 0.945, 0)
  const clusterY = geometry === 'level' ? HT.y : geometry === 'compact' ? 0.69 : ST.y
  const cluster = BB.clone().lerp(saddle, (clusterY - BB.y) / (saddle.y - BB.y))
  const top = !geometry && name === 'endurance' ? BB.clone().lerp(cluster, 0.89) : cluster
  // Meet the head tube higher on deeper frames so the down tube can run
  // straight past the front tyre. The lower head tube still carries the fork.
  const downEnd = HBt.clone().lerp(HT, classic ? 0.35 : 0.2 + depth * 0.28)
  downEnd.x -= classic ? 0 : 0.019 * depth
  const downAxis = downEnd.clone().sub(BB).normalize()
  const normal = v3(-downAxis.y, downAxis.x, 0)
  const lower = classic ? 0.016 : 0.027 * 1.55 * depth
  const upper = classic ? 0.016 : 0.023 * 1.55 * depth
  const downSurface = (t: number) => BB.clone().lerp(downEnd, t)
    .addScaledVector(normal, THREE.MathUtils.lerp(lower, upper, t))
  F.add(taper(upper, lower), tubeM(BB, downEnd, 1, classic ? 1 : 0.018 / lower), KIT.frame)

  // Keep the seat tube's leading edge straight. Only the trailing edge
  // narrows locally for the rear tyre, with a smooth transition at each end.
  const seatEnd = cluster.clone()
  if (portal || twin) seatEnd.lerp(BB, 0.105 / (clusterY - BB.y))
  const seatWidth = classic ? 0.014 : 0.03 * depth
  const seat = new THREE.CylinderGeometry(1, 1, 1, n(10), 20)
  const vertices = seat.getAttribute('position')
  const seatAxis = seatEnd.clone().sub(BB).normalize()
  const axle = WR.clone().sub(BB)
  const closest = axle.dot(seatAxis)
  const distance = Math.abs(axle.x * seatAxis.y - axle.y * seatAxis.x)
  const cut = Math.max(0, 0.357 + seatWidth - distance)
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i)
    if (x >= 0) continue
    const along = (vertices.getY(i) + 0.5) * seatEnd.distanceTo(BB)
    const blend = Math.exp(-(((along - closest) / 0.15) ** 2))
    vertices.setX(i, x * (1 - blend * cut / seatWidth))
  }
  seat.computeVertexNormals()
  F.add(seat, tubeM(BB, seatEnd, seatWidth, classic ? 0.014 : 0.016), KIT.frame)
  const stayTop = portal || twin ? seatEnd : BB.clone().lerp(cluster, Math.max(0.33 / (clusterY - BB.y), stay))
  if (twin || portal) {
    const bridge = cluster.clone().lerp(HT, 0.19)
    F.add(taper(0.017, 0.021), tubeM(seatEnd, bridge, 1.14, 0.8), KIT.frame)
    if (portal) {
      F.add(tube(0.015), tubeM(seatEnd, cluster), KIT.frame)
    } else {
      // A forward brace and a cantilevered seat mast meet at the top tube.
      F.add(taper(0.013, 0.021), tubeM(bridge, cluster.clone().lerp(saddle, 0.35)), KIT.frame)
    }
  }
  if (classic) {
    // Slim, constant-diameter tubes and silver collars at the head and seat.
    F.add(tube(0.013), tubeM(top, HT), KIT.frame)
      .add(tube(0.018), tubeM(HBt, HT), KIT.frame)
    for (const [end, other] of [[HT, HBt], [HBt, HT], [cluster, BB]]) {
      F.add(tube(0.02), tubeM(end, end.clone().lerp(other, 0.022 / end.distanceTo(other))), KIT.silver)
    }
  } else {
    F.add(taper(0.02, 0.017, 8), tubeM(top, HT, (summit ? 0.96 : 1.35) * depth, 0.8), KIT.frame)
      .add(taper(0.024, 0.025, 10), tubeM(HBt, HT, (blade ? 1.94 : summit ? 1.8 : 1.45) * depth, 0.86), KIT.frame)
  }
  // Bottom bracket shell & headtube-crown aero gussets
  F.add(new THREE.CylinderGeometry(0.034, 0.034, 0.088, n(10)), new THREE.Matrix4().compose(BB, axisZ, v3(1, 1, 1)), KIT.frame)
  // The fork crown joins both blades to the lower headset on every model.
  F.add(new THREE.CylinderGeometry(0.018, 0.018, 0.066, n(10)),
    new THREE.Matrix4().compose(v3(0.47, 0.724, 0), axisZ, v3(blade ? 1.65 : 1, 1, 1)), KIT.frame)
  if (name === 'aero' || sprint || blade) {
    F.add(new THREE.BoxGeometry(0.065, 0.045, 0.034), poseM(0.42, 0.81, 0, 0, 0, 0.08), KIT.frame)
    F.add(new THREE.BoxGeometry(0.055, 0.048, 0.046), poseM(0.47, 0.721, 0, 0, 0, -0.28), KIT.frame)
  }
  for (const z of [-1, 1]) {
    // Sculpted asymmetric-feel chainstays, dropped aero seatstays, and bladed aero fork legs
    F.add(taper(0.009, 0.014, 7), tubeM(v3(0, 0.27, 0.042 * z), v3(WR.x, WR.y, 0.066 * z), 1.45, 0.72), KIT.frame)
    F.add(taper(0.0075, 0.01, 7), tubeM(v3(stayTop.x, stayTop.y, 0.012 * z), v3(WR.x, WR.y, 0.066 * z), sprint || blade ? 2.15 : classic || summit ? 0.85 : 1.35, 0.75), KIT.frame)
    F.add(taper(0.01, 0.017, 8), tubeM(v3(0.47, 0.716, 0.03 * z), v3(WF.x, WF.y, 0.05 * z), (blade ? 2.3 : 1.65) * depth, 0.62), KIT.frame)
  }
  // Flat-mount disc brake calipers (left rear chainstay & left fork leg)
  F.add(new THREE.BoxGeometry(0.048, 0.028, 0.024), poseM(WR.x + 0.058, WR.y + 0.022, -0.042, 0, 0, -0.35), KIT.comp)
  F.add(new THREE.BoxGeometry(0.026, 0.052, 0.024), poseM(WF.x - 0.035, WF.y + 0.055, -0.038, 0, 0, -0.28), KIT.comp)
  // D-shaped aero seatpost, saddle rails, and contoured ergonomic road saddle (winged rear + narrow nose)
  F.add(tube(0.0135), tubeM(cluster, saddle, sprint || blade ? 2.1 : classic || summit ? 1 : 1.45, 0.78), KIT.comp)
  for (const z of [-1, 1]) {
    F.add(tube(0.0035), tubeM(v3(-0.26, 0.945, 0.022 * z), v3(-0.13, 0.952, 0.014 * z)), KIT.silver)
  }
  F.add(new THREE.SphereGeometry(0.072, n(10), n(6)), poseM(-0.265, SADDLE_TOP - 0.014, 0, 0, 0, 0.03, 1.15, 0.22, 0.96), KIT.comp)
  F.add(taper(0.018, 0.052, 8), tubeM(v3(-0.255, SADDLE_TOP - 0.014, 0), v3(-0.095, SADDLE_TOP - 0.011, 0), 0.34, 1.0), KIT.comp)
  // Leave the hoods under the hands as the bar profile and drops change.
  const cockpit = gear.cockpit?.variant ?? 0
  const dropY = cockpit === 1 ? 0.78 : 0.742
  const halfWidth = cockpit === 2 ? 0.266 : 0.208
  if (cockpit === 3) {
    // Swept, flattened wings rise out of a low central stem.
    const centre = v3(0.554, 0.808, 0)
    F.add(taper(0.023, 0.019), tubeM(HT, centre, 0.7, 1.25), KIT.bar)
    for (const side of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([
        centre, v3(0.552, 0.815, side * 0.045), v3(0.53, 0.863, side * 0.115),
        v3(0.532, 0.87, side * 0.165), v3(0.545, 0.862, side * 0.205),
      ])
      const wing = new THREE.TubeGeometry(curve, n(16), 0.022, n(8), false)
      // Flatten each cross section around its own centreline.
      const vertices = wing.getAttribute('position')
      for (let i = 0; i <= n(16); i++) {
        const y = curve.getPointAt(i / n(16)).y
        for (let j = 0; j <= n(8); j++) {
          const index = i * (n(8) + 1) + j
          vertices.setY(index, y + (vertices.getY(index) - y) * 0.44)
        }
      }
      wing.computeVertexNormals()
      F.add(wing, new THREE.Matrix4(), KIT.bar)
    }
    F.add(tube(0.006), tubeM(centre, v3(0.571, 0.865, 0)), KIT.comp)
  } else {
    if (cockpit === 4) {
      // Twin blades bridge the steerer and bar, leaving the centre open.
      for (const side of [-1, 1]) {
        F.add(taper(0.018, 0.022), tubeM(HT, v3(ROAD_BAR.x, ROAD_BAR.y, side * 0.115), 0.82, 0.82), KIT.bar)
      }
    } else {
      F.add(tube(0.016), tubeM(HT, ROAD_BAR, cockpit === 0 ? 1.25 : 0.9, 0.95), KIT.bar)
    }
    const barScale = cockpit === 4 ? v3(1.95, 1, 0.7) : cockpit === 0 ? v3(1.5, 1, 0.78) : v3(1, 1, 1)
    F.add(new THREE.CylinderGeometry(0.013, 0.013, 0.41, n(8)), new THREE.Matrix4().compose(ROAD_BAR, axisZ, barScale), KIT.bar)
  }
  F.add(new THREE.BoxGeometry(0.058, 0.012, 0.038), poseM(0.592, 0.868, 0, 0, 0, -0.08), KIT.comp)
  F.add(new THREE.BoxGeometry(0.048, 0.004, 0.03), poseM(0.592, 0.874, 0, 0, 0, -0.08), KIT.screen)
  for (const z of [-1, 1]) {
    const path = new THREE.CatmullRomCurve3([v3(0.545, 0.862, 0.205 * z), v3(0.625, 0.865, 0.205 * z), v3(0.665, 0.808, 0.205 * z), v3(0.63, dropY, halfWidth * z), v3(cockpit === 1 ? 0.58 : 0.558, dropY + 0.006, halfWidth * z)])
    F.add(new THREE.TubeGeometry(path, n(10), 0.012, n(6), false), new THREE.Matrix4(), KIT.bar)
    // Sculpted STI brake/shifter hoods and angled carbon brake lever blades
    F.add(new THREE.BoxGeometry(0.068, 0.044, 0.03), poseM(0.642, 0.885, 0.205 * z, 0, 0, 0.28), KIT.comp)
    F.add(new THREE.SphereGeometry(0.02, n(6), n(5)), poseM(0.668, 0.902, 0.205 * z, 0, 0, 0.2, 0.9, 1.35, 0.78), KIT.comp)
    F.add(new THREE.BoxGeometry(0.01, 0.088, 0.012), poseM(0.676, 0.832, 0.205 * z, 0, 0, 0.16), KIT.silver)
  }
  // Drivetrain: outer & inner chainrings, 5-arm aero spider, chain runs, rear derailleur & pulley cage
  F.add(new THREE.TorusGeometry(0.098, 0.008, n(4), n(20)), poseM(0, 0.27, 0.064), KIT.comp)
  F.add(new THREE.CylinderGeometry(0.092, 0.092, 0.005, n(18)), new THREE.Matrix4().compose(v3(0, 0.27, 0.062), axisZ, v3(1, 1, 1)), KIT.silver)
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.2
    F.add(new THREE.BoxGeometry(0.088, 0.018, 0.007), poseM(Math.cos(a) * 0.045, 0.27 + Math.sin(a) * 0.045, 0.065, 0, 0, a), KIT.comp)
  }
  F.add(tube(0.0035), tubeM(v3(0.01, 0.368, 0.061), v3(WR.x, WR.y + 0.048, 0.052)), KIT.chain)
  F.add(tube(0.0035), tubeM(v3(-0.01, 0.172, 0.061), v3(WR.x - 0.015, WR.y - 0.072, 0.055)), KIT.chain)
  F.add(new THREE.BoxGeometry(0.032, 0.058, 0.018), poseM(WR.x - 0.01, WR.y - 0.044, 0.058, 0, 0, -0.35), KIT.comp)
  F.add(new THREE.CylinderGeometry(0.016, 0.016, 0.012, n(8)), new THREE.Matrix4().compose(v3(WR.x - 0.016, WR.y - 0.072, 0.056), axisZ, v3(1, 1, 1)), KIT.comp)
  // The bottle and rail share the slope of the inner face of the down tube.
  const base = downSurface(0.28)
  const dir = downSurface(0.55).sub(base).normalize()
  const inward = v3(-dir.y, dir.x, 0)
  const cage = base.addScaledVector(inward, 0.048)
  const mount = {
    grip: cage.clone().addScaledVector(dir, 0.153),
    angle: Math.atan2(-dir.x, dir.y),
  }
  const rail = cage.clone().addScaledVector(inward, -0.041)
  F.add(new THREE.BoxGeometry(0.01, 1, 0.027), tubeM(rail, rail.clone().addScaledVector(dir, 0.134)), KIT.comp)
  for (const ring of [6, 8]) {
    const foot = downSurface(ring / 16)
    const length = rail.clone().sub(foot).dot(inward)
    F.add(tube(0.008), tubeM(foot.clone().addScaledVector(inward, -0.004), foot.addScaledVector(inward, length)), KIT.comp)
  }
  F.add(new THREE.TorusGeometry(0.038, 0.0045, n(4), n(12)), new THREE.Matrix4().compose(
    cage.clone().addScaledVector(dir, 0.076), new THREE.Quaternion().setFromUnitVectors(v3(0, 0, 1), dir), v3(1, 1, 1),
  ), KIT.comp)
  F.accessory('rear-light', poseM(-.172,.846,0,0,0,.29))
  const frame = F.build()
  // Deep-section aero carbon wheels with silver vented disc rotor & cassette/hub detail
  const W = new Geo()
  W.add(new THREE.TorusGeometry(0.325, 0.0165, n(6), n(32)), new THREE.Matrix4(), KIT.tyre)
  // Colour the existing casing ring, leaving the contact strip black.
  // Normalise to the highest ring on both the 4- and 6-sided tyres.
  const casing = C('#b6905e')
  const tint = new THREE.Color()
  const shoulder = Math.sin(Math.round(n(6) / 4) * 2 * Math.PI / n(6)) * .0165
  for (let i = 0; i < W.p.length; i += 3) {
    const wrap = Math.min(1, Math.abs(W.p[i + 2]) / shoulder)
    tint.copy(KIT.tyre).lerp(casing, .85 * wrap ** 3).toArray(W.c, i)
  }
  const rimStart = W.p.length
  const rimDepth = RIM_DEPTH_MM[gear.rims?.variant ?? 0] / 1000
  const innerRadius = 0.32 - rimDepth
  W.add(new THREE.TorusGeometry(0.32 - rimDepth / 2, rimDepth / 2, n(4), n(32)), new THREE.Matrix4().makeScale(1, 1, 0.02688 / rimDepth), KIT.rim)
  // Satin flashes on opposite sides of the stock rim. Preserve custom
  // finishes, including the negative channels used by champions' paint.
  if (KIT.rim === DEFAULT_KIT.rim) {
    const foil = C('#a1b1bd')
    for (let i = rimStart; i < W.p.length; i += 9) {
      const x = W.p[i] + W.p[i + 3] + W.p[i + 6]
      const y = W.p[i + 1] + W.p[i + 4] + W.p[i + 7]
      const arc = Math.abs(Math.atan2(y, x))
      const phase = Math.min(arc, Math.PI - arc)
      if (phase > .29) continue
      tint.copy(KIT.rim).lerp(foil, phase < .13 ? .85 : .28)
      for (let j = 0; j < 9; j += 3) tint.toArray(W.c, i + j)
    }
  }
  W.add(new THREE.CylinderGeometry(0.02, 0.02, 0.096, n(10)), new THREE.Matrix4().makeRotationX(Math.PI / 2), KIT.comp)
  for (const z of [-1, 1]) {
    W.add(new THREE.CylinderGeometry(0.028, 0.028, 0.007, n(10)), poseM(0, 0, 0.032 * z, Math.PI / 2, 0, 0), KIT.silver)
  }
  // Vented disc brake rotor on left side (z = -0.04) + spider carrier
  W.add(new THREE.TorusGeometry(0.068, 0.01, n(3), n(18)), poseM(0, 0, -0.04, 0, 0, 0, 1, 1, 0.16), KIT.silver)
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2
    W.add(new THREE.BoxGeometry(0.056, 0.008, 0.003), poseM(Math.cos(a) * 0.034, Math.sin(a) * 0.034, -0.04, 0, 0, a), KIT.comp)
  }
  const wheel = W.build()
  // Spokes: 18 thin aero bladed lines per wheel, crossed at the hub, readable from the chase camera (no ink outline)
  const Sp = new Geo()
  const spokeEnd = innerRadius + 0.0145
  const spokeMid = (spokeEnd + 0.0135) / 2
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2
    const z = k % 2 ? 0.024 : -0.024
    Sp.add(new THREE.BoxGeometry(spokeEnd - 0.0135, 0.005, 0.004), new THREE.Matrix4().compose(v3(Math.cos(a) * spokeMid, Math.sin(a) * spokeMid, z * 0.5), new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), a), v3(1, 1, 1)), KIT.silver)
  }
  const spokes = Sp.build()
  const Cr = new Geo()
  for (const z of [-1, 1]) {
    const ang = z > 0 ? 0 : Math.PI
    Cr.add(new THREE.BoxGeometry(0.172, 0.027, 0.015), new THREE.Matrix4().compose(v3(Math.cos(ang) * 0.085, Math.sin(ang) * 0.085, 0.084 * z), new THREE.Quaternion().setFromAxisAngle(v3(0, 0, 1), ang), v3(1, 1, 1)), KIT.comp)
    Cr.add(new THREE.CylinderGeometry(0.006, 0.006, 0.036, n(6)), poseM(Math.cos(ang) * 0.17, Math.sin(ang) * 0.17, 0.098 * z, Math.PI / 2, 0, 0), KIT.silver)
  }
  const cranks = Cr.build()
  const { body, headGeo, arms, thigh, shin, shoe } = sculptRider(KIT, gear, HIP, SH, seg)

  const g = new THREE.Group()
  const surface = toon({ vertexColors: true })
  const mBody = broadcast ? surface : raceFabric(surface)
  if (broadcast === 'team') {
    // Negative red marks the team fabric and helmet ribs. The bike and shoes retain their paint.
    const compile = mBody.onBeforeCompile
    const key = mBody.customProgramCacheKey()
    mBody.customProgramCacheKey = () => key + '-team'
    mBody.onBeforeCompile = (shader, renderer) => {
      compile.call(mBody, shader, renderer)
      shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>',
        THREE.ShaderChunk.color_vertex.replace('vColor.rgb *= instanceColor.rgb;',
          'if (color.r < 0.) vColor.rgb = instanceColor.rgb * (-color.r);'))
    }
  }
  if (broadcast === 'player') {
    // A negative colour marks only the polka fabric. Project repeatable dots in
    // garment space so the print follows the rider, without per-frame uploads.
    const compile = mBody.onBeforeCompile
    const key = mBody.customProgramCacheKey()
    mBody.customProgramCacheKey = () => key + '-polka'
    mBody.onBeforeCompile = (shader, renderer) => {
      compile.call(mBody, shader, renderer)
      shader.vertexShader = 'varying vec3 kitPos;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\nkitPos = position;')
      shader.fragmentShader = 'varying vec3 kitPos;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>', `#include <color_fragment>
        if (diffuseColor.r < 0.) {
          vec2 uv = vec2(kitPos.z, kitPos.x * .85 + kitPos.y * .52) * 11.;
          uv.x += .5 * mod(floor(uv.y), 2.);
          float edge = length(fract(uv) - .5);
          float aa = max(.01, fwidth(edge));
          diffuseColor.rgb = mix(vec3(.94,.009,.025), vec3(.96), smoothstep(.26-aa,.26+aa,edge));
        }`)
    }
  }
  const nation = Object.values(gear).find(piece => piece.national)?.national
  if (nation || Object.values(gear).some(piece => piece.rainbow)) paintRainbowEquipment(mBody, nation)
  // Only these rigid, opaque shells can share a pose palette in the race scene.
  const shell = (width: number) => {
    const ink = inkMat('#1b1f2b', width)
    ink.userData.riderInkWidth = width
    return ink
  }
  const outline = shell(0.009)
  const stitching = shell(0.004)
  // A soft contact shadow under the wheels: the rider sits on the road at every light (phones too)
  const contact = contactShadow(WR.x, WF.x)
  g.add(contact)
  const geos = [frame, wheel, cranks, body, thigh, shin, shoe, spokes, contact.geometry]
  const add = (geo: THREE.BufferGeometry, parent: THREE.Object3D = g) => {
    const m = new THREE.Mesh(geo, mBody)
    parent.add(m)
    m.add(new THREE.Mesh(geo, geo === frame || geo === wheel || geo === cranks ? outline : stitching))
    return m
  }
  const roadFrame = add(frame)
  roadFrame.name = 'bike-frame'
  const roadBody = add(body)
  const head = add(headGeo, roadBody)
  const bottle = add(expandRideModel('bidon',accessories.bidon), roadFrame)
  bottle.name = 'bidon'
  head.name = 'road-helmet'
  const sleeve = arms[0].upper
  const joints = arms.map(a => {
    const upper = add(sleeve, roadFrame)
    upper.name = 'rider-sleeve'
    return { side: a.side, upper, lower: add(a.lower, roadFrame) }
  })
  geos.push(head.geometry, bottle.geometry, sleeve, ...arms.map(a => a.lower))
  // These rigid pieces depend only on the equipment, never the rider's
  // jersey. Mark the matching geometry across rigs built at the same detail.
  // Leave the numbered torso, sleeves and champion bands on their own rig.
  const rigid = [frame, wheel, cranks, spokes, thigh, shin, shoe, headGeo, bottle.geometry, ...arms.map(a => a.lower)]
  for (const [i, part] of rigid.entries()) {
    // A career finish can paint the frame and helmet independently.
    part.userData.roadPart = part === frame ? 'frame/' + (earned?.frame ?? '')
      : part === headGeo ? 'helmet/' + (earned?.helmet ?? '') : String(i)
    indexRigidPart(part)
  }
  const idle = new RiderMotion()
  const wheels = [WR, WF].map((p) => {
    const w = new THREE.Group()
    w.position.copy(p)
    add(wheel, w).name = 'road-wheel'
    w.add(new THREE.Mesh(spokes, mBody))
    g.add(w)
    return w
  })
  const cr = new THREE.Group()
  cr.position.copy(BB)
  add(cranks, cr)
  g.add(cr)
  // The TT bike and the aero rider: built the first time a time trial is on
  let tt: { group: THREE.Group; wheels: THREE.Group[]; torso: THREE.Mesh; body: THREE.BufferGeometry } | null = null
  let ttOn = false
  let hipAt = HIP
  const buildTT = () => {
    const pal: Record<TTRole, THREE.Color> = {
      frame: paintPiece(gear, 'ttFrame', earned?.frame ? C(earned.frame) : DEFAULT_KIT.frame),
      wheel: paintPiece(gear, 'ttWheels', DEFAULT_KIT.rim),
      extension: paintPiece(gear, 'ttBars', KIT.comp),
      carbon: C('#2a2d33'), comp: KIT.comp, tyre: KIT.tyre, kit: KIT.jersey, band: KIT.stripe,
      bib: KIT.bib, skin: KIT.skin, helmet: paintPiece(gear, 'ttHelmet', earned?.helmet ? C(earned.helmet) : DEFAULT_KIT.helmet), visor: KIT.lens, glove: paintPiece(gear, 'gloves', KIT.comp),
    }
    const parts = ttParts(seg, gear)
    const tg = new THREE.Group()
    const riderRoles = new Set<TTRole>(['kit', 'band', 'bib', 'skin', 'helmet', 'visor', 'glove'])
    const fixed = parts.filter(x => x.piece === 'static')
    // Keep the team helmet paint independent of a leader's skinsuit.
    const helmet = mergeTTParts(fixed.filter(x => x.role === 'helmet'), r => pal[r])
    const tb = mergeTTParts(fixed.filter(x => riderRoles.has(x.role) && x.role !== 'helmet'), r => pal[r])
    const chassis = mergeTTParts(fixed.filter(x => !riderRoles.has(x.role)), r => pal[r])
    indexRigidPart(chassis)
    geos.push(tb, chassis, helmet)
    const torso = add(tb, tg)
    add(helmet, torso).name = 'tt-helmet'
    add(chassis, tg).name = 'bike-frame'
    const tw = (['rear', 'front'] as const).map((piece) => {
      const c = piece === 'rear' ? TT_FRAME.WR : TT_FRAME.WF
      const wg = mergeTTParts(parts.filter((x) => x.piece === piece), (r) => pal[r])
      wg.translate(-c.x, -c.y, -c.z)
      indexRigidPart(wg)
      geos.push(wg)
      const w = new THREE.Group()
      w.position.copy(c)
      add(wg, w)
      tg.add(w)
      return w
    })
    for (const x of parts) x.geo.dispose()
    tg.traverse((o) => { o.userData.caster = true })
    g.add(tg)
    return { group: tg, wheels: tw, torso, body: tb }
  }
  const legs = [-1, 1].map((sd) => ({ sd, thigh: add(thigh), shin: add(shin), shoe: add(shoe) }))
  roadBody.name = 'rider-torso'
  for (const leg of legs) {
    const side = leg.sd > 0 ? 'right' : 'left'
    leg.shoe.name = side + '-shoe'
    leg.thigh.name = side + '-thigh'
    leg.shin.name = side + '-shin'
  }
  const axis = new THREE.Vector3()
  const bend = new THREE.Vector3()
  const knee = new THREE.Vector3()
  const hip = new THREE.Vector3()
  const foot = new THREE.Vector3()
  const cylBetween = (mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    V.subVectors(b, a)
    const len = V.length()
    mesh.position.copy(a).addScaledVector(V, 0.5)
    mesh.quaternion.setFromUnitVectors(UP, V.normalize())
    mesh.scale.set(1, len, 1)
  }
  const pose = (crank: number, wheelA: number, standK = 0, motion = idle, speed = 0, stroke?: PedalStroke, coast?: RaceProps['coast'], followRoad?: (distanceM: number) => void) => {
    const finish = coast && finishMotion(coast.seconds, coast.won && !ttOn, stroke?.rate ?? 0, coast.teamWin && !ttOn)
    if (finish) {
      // Near racers share one instanced rig and already have world-space runout.
      if (!coast?.poseOnly) {
        if (followRoad) followRoad(finish.distance)
        else g.translateX(finish.distance)
        wheelA -= finish.distance / .335
        crank -= finish.crank
      }
      standK *= 1 - finish.release
    }
    cr.rotation.z = crank
    wheels.forEach((w) => (w.rotation.z = wheelA))
    tt?.wheels.forEach((w) => (w.rotation.z = wheelA))
    const sk = ttOn ? 0 : Math.max(0, Math.min(1, standK))
    if (!ttOn) {
      const grip = motion.pose(roadBody, head, bottle, mount, crank, sk, speed, stroke, finish)
      for (const a of joints) poseArm(a.side, roadBody, bottle, grip, a.upper, a.lower, cylBetween, (stroke?.sprint ?? 0) * (1 - (finish?.release ?? 0)), finish)
    }
    for (const L of legs) {
      const a = crank + (L.sd > 0 ? 0 : Math.PI)
      const x = BB.x + .17 * Math.cos(a), y = BB.y + .17 * Math.sin(a)
      // Let the heel fall through the power stroke and lift as the pedal
      // passes the bottom. Keep the centre of the spindle fixed in the shoe.
      const pitch = -.145 + .123 * Math.cos(a - .31) + .05 * Math.sin(2*a + .28) - .155 * sk
      L.shoe.rotation.set(0, 0, pitch)
      L.shoe.position.set(-.01, .018, 0).applyQuaternion(L.shoe.quaternion)
      L.shoe.position.x += x
      L.shoe.position.y += y
      L.shoe.position.z = .115 * L.sd
      foot.set(-.059, .066, 0).applyQuaternion(L.shoe.quaternion).add(L.shoe.position)
      hip.set(hipAt.x, hipAt.y, .095 * L.sd)
      if (!ttOn) hip.applyMatrix4(roadBody.matrix)

      // Intersect two spheres about the hip and ankle. The knee follows
      // the forward bend plane even while the rider rocks over the bike.
      axis.subVectors(foot, hip)
      const length = axis.length()
      axis.multiplyScalar(1 / length)
      const thighM = .494, shinM = .49
      const along = (thighM * thighM - shinM * shinM + length * length) / (2 * length)
      bend.set(1, 0, L.sd * (.044 + .028 * sk))
      bend.addScaledVector(axis, -bend.dot(axis)).normalize()
      knee.copy(hip).addScaledVector(axis, along)
        .addScaledVector(bend, Math.sqrt(Math.max(0, thighM * thighM - along * along)))
      cylBetween(L.thigh, hip, knee)
      cylBetween(L.shin, knee, foot)
    }
  }
  pose(0, 0)
  // The jersey's triangles (sleeves and shoulders included) and its band, found by their kit colour
  interface Kit { col: THREE.BufferAttribute; jerseyTris: number[]; stripeTris: number[] }
  const kitOf = (geo: THREE.BufferGeometry, base = KIT.jersey): Kit => {
    const col = geo.attributes.color as THREE.BufferAttribute
    const same = (i: number, c: THREE.Color) => Math.abs(col.getX(i) - c.r) < 1e-4 && Math.abs(col.getY(i) - c.g) < 1e-4 && Math.abs(col.getZ(i) - c.b) < 1e-4
    const jerseyTris: number[] = []
    const stripeTris: number[] = []
    for (let t = 0; t * 3 < col.count; t++) {
      if (same(t * 3, base)) jerseyTris.push(t)
      else if (same(t * 3, KIT.stripe)) stripeTris.push(t)
    }
    return { col, jerseyTris, stripeTris }
  }
  const kits = [kitOf(body), kitOf(sleeve)]
  const helmet = broadcast === 'player' && !gear.helmet && !earned?.helmet ? kitOf(headGeo, KIT.helmet) : null
  const ordinary = earned ? { jersey: C(earned.body), stripe: C(earned.band) } : KIT
  let baseKit = ordinary
  let teamKit: RaceProps['userKit']
  let palette: JerseyPalette | undefined
  let worn: Jersey | null = null
  let col = kits[0].col
  const paint = (tris: number[], pick: (t: number) => THREE.Color) => {
    for (const t of tris) {
      const c = pick(t)
      for (let q = 0; q < 3; q++) col.setXYZ(t * 3 + q, c.r, c.g, c.b)
    }
  }
  let decoration: WorldKitProps['userWorldKit']
  let national: string | undefined
  const bands = new Map<THREE.Object3D, THREE.Mesh[]>()
  function decorate(parent: THREE.Object3D, on: boolean, create: () => THREE.BufferGeometry[]) {
    if (on && !bands.has(parent)) {
      bands.set(parent, create().map(geo => {
        geos.push(geo)
        const mesh = new THREE.Mesh(geo,mBody)
        parent.add(mesh)
        return mesh
      }))
    }
    for (const mesh of bands.get(parent) ?? []) mesh.visible = on
  }
  function updateBands() {
    decorate(roadBody, !!championBase(decoration), () => [torsoBand(HIP,SH,true,decoration)])
    for (const arm of joints) decorate(arm.upper, !!decoration, () => [
      rainbowBand(new THREE.Vector3(0,.19,0), new THREE.Vector3(0,.04,0), .052,.056,1,decoration),
    ])
    if (tt) {
      // The skinsuit is one merged mesh, including both sleeves.
      const parent = tt.torso
      decorate(parent, !!decoration, () => [timeTrialCuff(-1,decoration), timeTrialCuff(1,decoration), torsoBand(TT_FRAME.HIP,TT_FRAME.SH,false,decoration)])
      const chest = bands.get(parent)?.[2]
      if (chest) chest.visible = !!championBase(decoration)
    }
  }
  const setJersey = (j: Jersey | null, team?: RaceProps['userKit'], props?: WorldKitProps | null) => {
    const next = j ? undefined : props?.userWorldKit
    if (palette === props?.jerseyPalette && j === worn && team === teamKit && decoration === next && national === props?.nationalColour) return
    if (kitNation(next) !== kitNation(decoration)) {
      for (const [parent, meshes] of bands) for (const mesh of meshes) {
        parent.remove(mesh)
        mesh.geometry.dispose()
        const index = geos.indexOf(mesh.geometry)
        if (index >= 0) geos.splice(index, 1)
      }
      bands.clear()
    }
    decoration = next
    national = props?.nationalColour
    updateBands()
    teamKit = team
    baseKit = team ? { jersey: C(team.primary), stripe: C(team.secondary) } : ordinary
    palette = props?.jerseyPalette
    worn = j
    if (helmet) {
      col = helmet.col
      const shell = j ? C(jerseyColours(palette)[j]) : KIT.helmet
      paint(helmet.jerseyTris, () => shell)
    }
    for (const k of kits) {
      col = k.col
      paintKit(j, k.jerseyTris, k.stripeTris)
    }
  }
  const paintKit = (j: Jersey | null, jerseyTris: number[], stripeTris: number[]) => {
    if (!j && (!!championBase(decoration) || national)) {
      const colour = C(national ?? championBase(decoration) ?? '#fafafa')
      paint(jerseyTris, () => colour)
      paint(stripeTris, () => colour)
    } else if (!j) {
      paint(jerseyTris, () => baseKit.jersey)
      paint(stripeTris, () => baseKit.stripe)
    } else if (j === 'polka' && palette !== 'giro') {
      if (broadcast) {
        const mask = new THREE.Color(-1, 0, 0)
        paint(jerseyTris, () => mask)
        paint(stripeTris, () => mask)
        col.needsUpdate = true
        return
      }
      // White with red dots: about two facets in five, scattered
      const red = new THREE.Color(jerseyColours(palette).polka)
      const white = new THREE.Color('#f7f7f5')
      paint(jerseyTris, (t) => (Math.sin(t * 12.9898) * 43758.5453 % 1 + 1) % 1 < 0.4 ? red : white)
      paint(stripeTris, () => red)
    } else {
      const c = new THREE.Color(jerseyColours(palette)[j])
      paint(jerseyTris, () => c)
      // The band: a shade darker (the white jersey keeps a light grey one)
      const band = c.clone().multiplyScalar(j === 'white' ? 0.86 : 0.8)
      paint(stripeTris, () => band)
    }
    col.needsUpdate = true
  }
  if (broadcast === 'team') for (const k of kits) {
    col = k.col
    const fabric = new THREE.Color(-1, 0, 0)
    const band = new THREE.Color(-.7, 0, 0)
    paint(k.jerseyTris, () => fabric)
    paint(k.stripeTris, () => band)
  }
  else if (earned) for (const k of kits) {
    col = k.col
    paintKit(null,k.jerseyTris,k.stripeTris)
  }
  const setTT = (on: boolean) => {
    if (on === ttOn) return
    ttOn = on
    if (on && !tt) {
      tt = buildTT()
      const k = kitOf(tt.body)
      kits.push(k)
      // Already in a leader's jersey: the skinsuit too
      updateBands()
      if (worn || earned || teamKit || decoration || national) {
        col = k.col
        paintKit(worn, k.jerseyTris, k.stripeTris)
      }
    }
    roadFrame.visible = !on
    roadBody.visible = !on
    wheels.forEach((w) => (w.visible = !on))
    if (tt) tt.group.visible = on
    hipAt = on ? TT_FRAME.HIP : HIP
  }
  return {
    group: g,
    pose,
    setJersey,
    setTT,
    setBikeOnly(on) {
      if (tt) tt.torso.visible = !on
      roadBody.visible = !on && !ttOn
      for (const arm of joints) arm.upper.visible = arm.lower.visible = !on
      for (const leg of legs) leg.thigh.visible = leg.shin.visible = leg.shoe.visible = !on
    },
    get tt() {
      return ttOn
    },
    dispose: () => {
      geos.forEach((x) => x.dispose())
      mBody.dispose()
      outline.dispose()
      stitching.dispose()
      ;(contact.material as THREE.MeshBasicMaterial).map?.dispose()
      ;(contact.material as THREE.Material).dispose()
    },
  }
}

// Keep the original 4096 texels and draw. Spend more samples along the
// wheelbase. The dark tyre contacts sit inside the soft chassis shadow.
function contactShadow(rear: number, front: number): THREE.Mesh {
  const width = 128, height = 32, centre = (rear + front) / 2
  const pixels = new Uint8Array(width * height * 4).fill(255)
  for (let j = 0; j < height; j++) {
    const z = ((j + .5) / height - .5) * .55
    for (let i = 0; i < width; i++) {
      const dx = ((i + .5) / width - .5) * 1.8
      const wheel = Math.abs(dx) - (front - rear) / 2
      const chassis = Math.max(0, 1 - (dx / .9) ** 2 - (z / .275) ** 2) ** 1.6
      const rim = Math.max(0, 1 - (wheel / .345) ** 2 - (z / .13) ** 2) ** 2
      const rubber = Math.max(0, 1 - (wheel / .128) ** 2 - (z / .037) ** 2)
      const opacity = 1 - (1 - .5 * chassis) * (1 - .35 * rim) * (1 - .8 * rubber)
      pixels[4 * (j * width + i) + 3] = Math.round(255 * opacity)
    }
  }
  const tex = new THREE.DataTexture(pixels, width, height)
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, color: '#1a2030', polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.55).rotateX(-Math.PI / 2), m)
  mesh.position.set(centre, 0.012, 0)
  mesh.renderOrder = 1
  return mesh
}
