import { SEATED_HIP as HIP, RAISED_HIP, ROAD_SHOULDER as SH } from './rider-fit'
import * as THREE from 'three'
import { ClubPair } from '../shared/club-pair'
import { steadySpeed } from '../shared/ride-speed'
import { ik2 } from './rider'
import { LIFE_KIT, carRunOf } from '@terrae/engine/scene-kit'
import type { BuildCtx } from '@terrae/engine/scene-kit'
import type { SideRoad } from '@terrae/engine/simulation'
import type { Season } from '@terrae/engine/simulation'
import { bendLane } from '@terrae/engine/simulation'
import { gradeAt, riderSurfaceY, tangentAt, trackAt, visualPitchAt } from '@terrae/engine/simulation'
import { wheelContact, type RoadHeight } from '@terrae/engine/scene-kit'
import { riderSheen, seeded, tintWhiteOnly } from '@terrae/engine/scene-kit'
import {
  RIDER_LANE_M, carCount, carXZ, laneSide, linkRuns, headingXZ, spawnCars, stepCars,
  type AmbientCar, type CarRun, type Lane,
} from '@terrae/engine/simulation'
import { cyclistCount, spawnCyclists, stepCyclists, type AmbientRider } from '../shared/ambient-riders'

const { tpl, at, box, poseT, merged, KITS, carGeometry, CAR_COLOURS } = LIFE_KIT
const UP = new THREE.Vector3(0, 1, 0)
type Tpl = Float32Array

const tube = (a: THREE.Vector3, b: THREE.Vector3, r: number, sx = 1, sz = 1, rt = r) => {
  const d = new THREE.Vector3().subVectors(b, a)
  const m = new THREE.Matrix4().compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()), new THREE.Vector3(sx, d.length(), sz))
  return tpl(new THREE.CylinderGeometry(rt, r, 1, 4, 1, true), m)
}
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
// The same frame points as our rider (rider.ts), so the leg IK matches
const BB = v3(0, 0.27, 0)
/** The frame points the leg IK hangs on (ghost-scene.ts poses its legs the same way) */
export const RIDER_FRAME = { BB, HIP, SH } as const

/** The existing seated and standing meshes share the same chassis and
 * triangle order. Interpolate only the rider. The same weight sets the
 * hip for leg IK so the feet stay on the pedals throughout the effort. */
export function climbPose(geo: THREE.BufferGeometry, mat: THREE.Material, count: number) {
  const standing = standingRiderGeometry()
  geo.setAttribute('aStanding', standing.getAttribute('position').clone())
  standing.dispose()
  const rise = new THREE.InstancedBufferAttribute(new Float32Array(count), 1)
  geo.setAttribute('aRise', rise)
  const prev = mat.onBeforeCompile
  const key = mat.customProgramCacheKey()
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r)
    sh.vertexShader = 'attribute vec3 aStanding; attribute float aRise;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>', 'vec3 transformed = mix(position, aStanding, aRise);')
  }
  mat.customProgramCacheKey = () => key + '-climbing'
  return rise
}
export const STANDING_HIP = RAISED_HIP

/** Sculpted peloton thigh (local -0.5 hip -> +0.5 knee): bib short, white gripper band & bare sculpted knee */
export function lightThighGeometry(seg = 5): THREE.BufferGeometry {
  return merged([
    [tpl(new THREE.CylinderGeometry(0.059, 0.076, 0.72, seg, 1, true), at(0, -0.14, 0, 1.06, 1, 0.96)), '#1b1e24'],
    [tpl(new THREE.CylinderGeometry(0.058, 0.06, 0.045, seg, 1, true), at(0, 0.24, 0, 1.06, 1, 0.96)), '#f2f1ec'],
    [tpl(new THREE.CylinderGeometry(0.049, 0.058, 0.24, seg, 1, true), at(0, 0.38, 0, 1.03, 1, 0.95)), '#e0ae8c'],
  ])
}

/** Sculpted peloton shin (local -0.5 knee -> +0.5 pedal): muscular calf, tall pro cycling sock & sleek white shoe cuff */
export function lightShinGeometry(seg = 5): THREE.BufferGeometry {
  return merged([
    [tpl(new THREE.CylinderGeometry(0.054, 0.048, 0.36, seg, 1, true), at(0, -0.32, 0, 1.05, 1, 0.94)), '#e0ae8c'],
    [tpl(new THREE.CylinderGeometry(0.04, 0.054, 0.3, seg, 1, true), at(0, 0.01, 0, 1.03, 1, 0.94)), '#e0ae8c'],
    [tpl(new THREE.CylinderGeometry(0.036, 0.041, 0.28, seg, 1, true), at(0, 0.3, 0)), '#f5f5f2'],
    [box(0.19, 0.056, 0.078, 0.035, 0.472, 0), '#f5f5f2'],
    [box(0.2, 0.015, 0.08, 0.035, 0.498, 0), '#262930'],
  ])
}

/** Shared aero carbon road bike chassis for seated & out-of-the-saddle peloton riders */
function roadBikeChassisParts(): Array<[Tpl, string]> {
  const ST = v3(-0.155, 0.79, 0)
  const HT = v3(0.445, 0.83, 0)
  const HB = v3(0.475, 0.7, 0)
  const WR = v3(-0.41, 0.34, 0)
  const WF = v3(0.585, 0.34, 0)
  const frame = '#cfd4dc'
  const dark = '#24272d'
  const parts: Array<[Tpl, string]> = [
    // Aero carbon frame with dropped seatstays, bladed fork, chainring & bidon
    [tube(ST, HT, 0.016, 1.35, 0.8, 0.019), frame], [tube(BB, HB, 0.025, 1.5, 0.76, 0.022), frame],
    [tube(BB, ST, 0.02, 1.4, 0.75, 0.018), frame], [tube(HB, HT, 0.024, 1.4, 0.86, 0.023), frame],
    [tube(v3(0, 0.27, -0.04), v3(WR.x, WR.y, -0.062), 0.013, 1.4, 0.7, 0.009), frame],
    [tube(v3(0, 0.27, 0.04), v3(WR.x, WR.y, 0.062), 0.013, 1.4, 0.7, 0.009), frame],
    [tube(v3(-0.125, 0.685, -0.02), v3(WR.x, WR.y, -0.062), 0.0095, 1.3, 0.75, 0.0075), frame],
    [tube(v3(-0.125, 0.685, 0.02), v3(WR.x, WR.y, 0.062), 0.0095, 1.3, 0.75, 0.0075), frame],
    [tube(v3(HB.x, HB.y, -0.036), v3(WF.x, WF.y, -0.048), 0.016, 1.6, 0.62, 0.01), frame],
    [tube(v3(HB.x, HB.y, 0.036), v3(WF.x, WF.y, 0.048), 0.016, 1.6, 0.62, 0.01), frame],
    [poseT(new THREE.CylinderGeometry(0.095, 0.095, 0.008, 8), 0, 0.27, 0.06, Math.PI / 2, 0, 0), dark],
    [tube(v3(0.115, 0.455, 0), v3(0.24, 0.58, 0), 0.033, 1, 1, 0.033), '#eaf3f6'],
    // Aero seatpost, contoured saddle, integrated stem & aero bar tops
    [tube(ST, v3(-0.205, 0.945, 0), 0.013, 1.4, 0.78), dark],
    [poseT(new THREE.IcosahedronGeometry(0.065, 0), -0.255, 0.964, 0, 0, 0, 0.04, 1.25, 0.24, 0.88), dark],
    [tube(v3(-0.25, 0.964, 0), v3(-0.098, 0.966, 0), 0.045, 0.36, 0.95, 0.018), dark],
    [tube(HT, v3(0.545, 0.862, 0), 0.015, 1.25, 0.95), dark],
    [poseT(new THREE.CylinderGeometry(0.013, 0.013, 0.41, 5, 1, true), 0.545, 0.862, 0, Math.PI / 2, 0, 0, 1.45, 1, 0.8), dark],
    // Rotors. The tyre and rim share a continuous section below.
    [poseT(new THREE.CylinderGeometry(0.068, 0.068, 0.004, 6), WR.x, WR.y, -0.038, Math.PI / 2, 0, 0), '#c3c7cf'],
    [poseT(new THREE.CylinderGeometry(0.068, 0.068, 0.004, 6), WF.x, WF.y, -0.038, Math.PI / 2, 0, 0), '#c3c7cf'],
  ]
  for (const z of [-1, 1]) {
    // Drop bar curves & brake hoods
    parts.push(
      [tube(v3(0.545, 0.862, 0.205 * z), v3(0.64, 0.865, 0.205 * z), 0.012), dark],
      [tube(v3(0.64, 0.865, 0.205 * z), v3(0.655, 0.78, 0.206 * z), 0.011), dark],
      [tube(v3(0.655, 0.78, 0.206 * z), v3(0.565, 0.75, 0.208 * z), 0.011), dark],
      [poseT(new THREE.BoxGeometry(0.062, 0.042, 0.028), 0.642, 0.885, 0.205 * z, 0, 0, 0.28), dark],
    )
  }
  return parts
}

// Sweep a section along the spine or helmet. Seated and standing riders
// must emit the same corners in the same order for climbPose. White pieces
// take the per-rider colour. All the trim stays inside the same draw.
type Point = [number, number, number]
function panels(rows: Point[][], paint: (row: number, panel: number) => string): Array<[Tpl, string]> {
  const groups = new Map<string, number[]>()
  for (let i = 1; i < rows.length; i++) {
    for (let j = 1; j < rows[i].length; j++) {
      const colour = paint(i - 1, j - 1)
      let positions = groups.get(colour)
      if (!positions) groups.set(colour, (positions = []))
      const a = rows[i - 1][j - 1], b = rows[i - 1][j]
      const c = rows[i][j], d = rows[i][j - 1]
      positions.push(...a, ...b, ...d, ...b, ...c, ...d)
    }
  }
  return Array.from(groups, ([colour, positions]) => [new Float32Array(positions), colour])
}

// Sweep one continuous rim and tyre section. Twenty stations put both
// hubs exactly 34 cm above the contact patch. The seam closes on vertex
// zero so indexing can share it in the colour and shadow passes.
function wheel(x: number) {
  const section = [[.268, -.006], [.316, -.014], [.34, 0], [.316, .014], [.268, .006], [.268, -.006]]
  const rows = section.map(([r, z]) => Array.from({ length: 21 }, (_, j): Point => {
    const angle = j % 20 * Math.PI / 10
    return [x + r * Math.sin(angle), .34 - r * Math.cos(angle), z]
  }))
  return panels(rows, i => i === 1 || i === 2 ? '#1d1f24' : '#30343c')
}

function jersey(hip: THREE.Vector3, sh: THREE.Vector3) {
  const axis = sh.clone().sub(hip)
  const length = axis.length()
  axis.normalize()
  const point = (t: number, back: number, side: number): Point => [
    hip.x + length * t * axis.x - back * axis.y,
    hip.y + length * t * axis.y + back * axis.x,
    side,
  ]
  // Leave the number panel clear between the waist and shoulder blades.
  const sections = [
    [.045, .106, .132], [.145, .125, .148], [.168, .124, .148],
    [.36, .104, .14], [.67, .134, .179], [.87, .125, .196],
    [.975, .084, .175], [1.01, .046, .044],
  ]
  const rows = sections.map(([t, depth, width]) => Array.from({ length: 13 }, (_, j) => {
    const angle = j % 12 * Math.PI / 6
    return point(t, depth * Math.cos(angle), width * Math.sin(angle))
  }))
  const parts = panels(rows, i => i === 1 ? '#242939' : '#ffffff')
  // Three rounded pockets. Their tops follow the curve of the waist,
  // with a small reflective tab on the centre pocket.
  for (const pocket of [-1, 0, 1]) {
    const pockets = [[.175, .12], [.212, .14], [.304, .13], [.327, .13], [.341, .096]].map(([t,depth]) =>
      [-1, 0, 1].map(edge => {
        const angle = .62 * pocket + .30 * edge
        return point(t, (depth - Math.abs(edge) * .007) * Math.cos(angle), .153 * Math.sin(angle))
      }))
    parts.push(...panels(pockets, i => i === 3 ? '#242939' : i === 2 && pocket === 0 ? '#e5ecee' : '#ffffff'))
  }
  return parts
}

function helmet(x: number, y: number, angle: number) {
  const cs = Math.cos(angle), sn = Math.sin(angle)
  // Tail lip, four exhaust ports, crown and brow. The narrow end rings
  // close the shell around the head without a cone projecting through it.
  const sections = [
    [-.123, .012, .009, .077], [-.153, .033, .018, .087],
    [-.124, .036, .064, .098], [-.062, .032, .102, .116],
    [.025, .025, .112, .123], [.107, .026, .078, .094], [.138, .023, .017, .051],
  ]
  const ribs = [-1.86, -1.32, -1.06, -.68, -.42, -.16, .16, .42, .68, 1.06, 1.32, 1.86]
  const rows = sections.map(([u, base, height, width]) => ribs.map((a): Point => {
    const v = base + height * Math.cos(a)
    return [x + cs * u - sn * v, y + sn * u + cs * v, width * Math.sin(a)]
  }))
  return panels(rows, (i, j) => {
    if (!i) return '#262c39'
    if (i < 5 && (j === 2 || j === 4 || j === 6 || j === 8)) return '#151c2a'
    return '#ffffff'
  })
}

function headParts(standing: boolean): Array<[Tpl, string]> {
  const x = standing ? .585 : .464, y = standing ? 1.525 : 1.5
  const tilt = standing ? -.24 : -.14
  return [
    [tpl(new THREE.SphereGeometry(.102, 8, 4), at(x, y, 0, 1.04, 1, .94)), '#e0ae8c'],
    ...helmet(x, y, tilt),
    [poseT(new THREE.BoxGeometry(.042, .04, .196), x + .1, y + .002, 0, 0, 0, tilt), '#1b2634'],
  ]
}

// Smooth the rims, fabric, helmet and limbs. The material boundaries and
// the rigid bicycle keep their creases. Matching normals let the existing
// indexer reuse the shared corners without changing the morph order.
function riderSurface(parts: Array<[Tpl, string]>, start = 0) {
  const geometry = merged(parts)
  const { position, normal, color } = geometry.attributes
  const sums = new Map<string, THREE.Vector3>()
  const corners: THREE.Vector3[] = []
  const n = new THREE.Vector3()
  for (let i = start; i < position.count; i++) {
    const key = position.getX(i) + '/' + position.getY(i) + '/' + position.getZ(i) + '/' +
      color.getX(i) + '/' + color.getY(i) + '/' + color.getZ(i)
    let sum = sums.get(key)
    if (!sum) sums.set(key, (sum = new THREE.Vector3()))
    sum.add(n.fromBufferAttribute(normal, i))
    corners.push(sum)
  }
  for (const v of sums.values()) v.normalize()
  corners.forEach((v, i) => { if (v.lengthSq() > .5) normal.setXYZ(start + i, v.x, v.y, v.z) })
  return geometry
}

export function seatedHeadGeometry(): THREE.BufferGeometry {
  return riderSurface(headParts(false)).translate(-.432, -1.452, 0)
}

export function lightRiderGeometry(separateHead = false): THREE.BufferGeometry {
  return roadRider(false, separateHead)
}

export function standingRiderGeometry(): THREE.BufferGeometry {
  return roadRider(true, false)
}

function roadRider(standing: boolean, separateHead: boolean) {
  const hip = standing ? STANDING_HIP : HIP
  const sh = standing ? v3(.45, 1.42, 0) : SH
  const neck = standing ? v3(.548, 1.482, 0) : v3(.432, 1.452, 0)
  const parts = roadBikeChassisParts()
  const start = parts.reduce((total, [p]) => total + p.length / 3, 0)
  parts.push(
    ...wheel(-.41), ...wheel(.585),
    ...jersey(hip, sh),
    [tpl(new THREE.IcosahedronGeometry(.142, 1), at(hip.x, hip.y, 0, 1.08, .82, 1.16)), '#1b1e24'],
    [tube(sh, neck, .054, 1, 1, .048), '#e0ae8c'],
  )
  if (!separateHead) parts.push(...headParts(standing))
  for (const z of [-1, 1]) {
    const s = v3(sh.x, sh.y, .188 * z)
    const hand = v3(.642, .895, .205 * z)
    const [ex, ey] = ik2(s.x, s.y, hand.x, hand.y, .3, .29, -1)
    const el = v3(ex, ey, .226 * z)
    const cuff = new THREE.Vector3().lerpVectors(s, el, .58)
    const sleeveEnd = new THREE.Vector3().lerpVectors(s, el, .65)
    parts.push(
      [tpl(new THREE.SphereGeometry(.068, 8, 4), at(sh.x - .008, sh.y - .008, .173 * z, 1, .95, .96)), '#ffffff'],
      [tube(s, cuff, .056, 1, 1, .049), '#ffffff'],
      [tube(cuff, sleeveEnd, .049, 1, 1, .047), '#e5ecee'],
      [tube(sleeveEnd, el, .045, 1, 1, .041), '#e0ae8c'],
      [tube(el, hand, .04, 1, 1, .032), '#e0ae8c'],
      [tpl(new THREE.IcosahedronGeometry(.034, 0), at(hand.x + .01, hand.y, hand.z, 1.2, .85, .9)), '#24272d'],
    )
  }
  return riderSurface(parts, start)
}

export interface Traffic {
  update(dt: number, usS: number, usV: number, cam: THREE.Vector3, playerLean?: number): void
  /** The side roads cars may drive (the live chunks'): cars on a road that stays keep driving */
  setRoads(roads: readonly SideRoad[]): void
  setSeason(s: Season): void
  setVisible(on: boolean): void
  /** Ambient cyclists on our road: off during a race (only racers ride then); cars, herds and people stay */
  setCyclists(on: boolean): void
  /** Ambient cyclists allowed now (e2e: canvas data-cyclists) */
  cyclistsOn(): boolean
  stats(): string
  /** Review: what is drawn */
  drawn(): string
  /** For tests and review: the riders and cars now */
  riders: AmbientRider[]
  cars: AmbientCar[]
}

/** Cyclists on our road and cars on the side roads, a few instanced meshes moved each frame */
export function buildTraffic(ctx: Pick<BuildCtx, 'track' | 'index' | 'geo' | 'own' | 'toon' | 'scene'>, roads: readonly SideRoad[], season: Season, startS = 0, pavement?: RoadHeight, halfAt?: (s:number)=>number): Traffic {
  const { track, index, geo } = ctx
  const scale = geo.lifeDensity
  const rand = seeded(Math.round(track.total * 3 + 5))
  // Riders
  const maxRiders = cyclistCount(scale, 'summer')
  let nRiders = cyclistCount(scale, season)
  const riders = spawnCyclists(track.total, startS, maxRiders, rand, KITS.length)
  const riderMat = ctx.own(riderSheen(tintWhiteOnly(ctx.toon({ vertexColors: true }, true))))
  const bodyGeo = ctx.own(lightRiderGeometry())
  const pair = new ClubPair()
  const rise = climbPose(bodyGeo, riderMat, maxRiders)
  const bodies = new THREE.InstancedMesh(bodyGeo, riderMat, maxRiders)
  const legMat = ctx.own(ctx.toon({ vertexColors: true }))
  const thighGeo = ctx.own(lightThighGeometry(6))
  const shinGeo = ctx.own(lightShinGeometry(6))
  const thighs = new THREE.InstancedMesh(thighGeo, legMat, maxRiders * 2)
  const shins = new THREE.InstancedMesh(shinGeo, legMat, maxRiders * 2)
  riders.forEach((r, i) => bodies.setColorAt(i, KITS[r.kit]))
  // Cars: on the side roads of the live chunks (setRoads), the same cars kept as roads come and go
  let lanes: Lane[] = []
  let heights: Array<ArrayLike<number>> = []
  let runs: CarRun[] = []
  const nCars = carCount(scale)
  const lanesFor = (list: readonly SideRoad[]) => {
    const L: Lane[] = []
    const H: Array<ArrayLike<number>> = []
    const R: CarRun[] = []
    for (const r of list) {
      const run = carRunOf(r, index)
      if (!run) continue
      L.push(r.track)
      H.push(r.track.y)
      R.push({ ...run, road: L.length - 1, near: [] })
    }
    linkRuns(R, L)
    return { L, H, R }
  }
  {
    const first = lanesFor(roads)
    lanes = first.L
    heights = first.H
    runs = first.R
  }
  const cam0 = trackAt(track, startS)
  const cars = spawnCars(nCars, runs, lanes, { x: cam0.x, z: cam0.z }, rand, CAR_COLOURS.length)
  const carMat = ctx.own(tintWhiteOnly(ctx.toon({ vertexColors: true }, true)))
  const carGeo = ctx.own(carGeometry())
  const carMesh = new THREE.InstancedMesh(carGeo, carMat, Math.max(1, nCars))
  carMesh.count = 0
  carMesh.userData.kind = 'traffic'
  for (const m of [bodies, thighs, shins, carMesh]) {
    m.frustumCulled = false
    m.userData.caster = true
    ctx.scene.add(m)
  }
  const M = new THREE.Matrix4()
  const L = new THREE.Matrix4()
  const Q = new THREE.Quaternion()
  const E = new THREE.Euler()
  const V = new THREE.Vector3()
  const S = new THREE.Vector3(1, 1, 1)
  const knee = new THREE.Vector3()
  const foot = new THREE.Vector3()
  const hip = new THREE.Vector3()
  const dir = new THREE.Vector3()
  const legM = (a: THREE.Vector3, b: THREE.Vector3) => {
    dir.subVectors(b, a)
    const len = dir.length()
    return L.compose(V.addVectors(a, b).multiplyScalar(0.5), Q.setFromUnitVectors(UP, dir.normalize()), S.set(1, len, 1))
  }
  const speedAt = (p: number, g: number) => steadySpeed(p, g)
  const gAt = (s: number) => gradeAt(track, s)
  let visible = true
  let cyclistsOn = true
  return {
    riders,
    cars,
    setCyclists(on) {
      cyclistsOn = on
    },
    cyclistsOn: () => cyclistsOn,
    setRoads(list) {
      const next = lanesFor(list)
      // A car whose run is still there keeps driving it; the others leave (and come back far from the camera)
      for (const c of cars) {
        if (!c.active) continue
        const lane = lanes[c.run.road]
        const ri = next.R.findIndex((r) => next.L[r.road] === lane && r.a === c.run.a && r.b === c.run.b)
        if (ri >= 0) c.run = next.R[ri]
        else c.active = false
      }
      lanes = next.L
      heights = next.H
      runs = next.R
    },
    setSeason(s) {
      nRiders = cyclistCount(scale, s)
      for (let i = nRiders; i < riders.length; i++) riders[i].active = false
    },
    setVisible(on) {
      visible = on
      for (const m of [bodies, thighs, shins, carMesh]) {
        m.visible = on
        if (!on) m.count = 0
      }
    },
    drawn: () => {
      const e = bodies.instanceMatrix.array
      return `${bodies.count} bodies ${carMesh.count} cars, first at ${e[12].toFixed(1)} ${e[13].toFixed(1)} ${e[14].toFixed(1)}, visible ${bodies.visible}`
    },
    stats: () => !visible ? '0/0 riders · 0 cars' : `${cyclistsOn ? riders.filter((r) => r.active).length : 0}/${cyclistsOn ? nRiders : 0} riders · ${cars.filter((c) => c.active).length} cars on ${runs.length} side-road runs`,
    update(dt, usS, usV, cam, playerLean = 0) {
      if (!visible) return
      // In a race only the racers ride our road: the ambient cyclists hold (none drawn) until it ends
      const live = cyclistsOn ? riders.slice(0, nRiders) : []
      stepCyclists(live, usS, usV, track.total, dt, speedAt, gAt, rand)
      const up = trackAt(track, usS)
      const [utx, utz] = tangentAt(track, usS, 4)
      const usLane = bendLane(track, usS, RIDER_LANE_M * laneSide())
      const ux = up.x - utz * usLane
      const uz = up.z + utx * usLane
      const leanAbs = Math.abs(playerLean)
      const leanClearR = 0.95 + leanAbs * 0.85
      const drawnXZ: Array<[number, number]> = []
      let k = 0
      for (const r of pair.line(live, usS, dt, halfAt)) {
        if (!r.active) continue
        const p = trackAt(track, r.s)
        const [tx, tz] = tangentAt(track, r.s, 4)
        // Facing their travel, pitched with the local road surface so neither wheel clips into concave dips
        const fx = tx * r.dir
        const fz = tz * r.dir
        const pitch = visualPitchAt(track, r.s) * r.dir
        E.set(0, Math.atan2(-fz, fx), pitch)
        let lane = bendLane(track, r.s, r.lane * laneSide())
        let rx = p.x - tz * lane
        let rz = p.z + tx * lane
        if (Math.abs(r.s - usS) <= 8 && r.dir > 0 && leanAbs > 0.12 && Math.hypot(rx - ux, rz - uz) < leanClearR) {
          lane = bendLane(track, r.s, lane + Math.min(0.32, leanAbs * 0.8) * laneSide())
          rx = p.x - tz * lane
          rz = p.z + tx * lane
        }
        if (Math.hypot(rx - ux, rz - uz) < 0.92) continue
        if (drawnXZ.some(([ox, oz]) => (rx - ox) * (rx - ox) + (rz - oz) * (rz - oz) < 1.25 * 1.25)) continue
        drawnXZ.push([rx, rz])
        const contact = pavement && wheelContact(pavement, rx, rz, fx, fz, p.y, pitch)
        if (contact) E.z = contact.pitch
        M.compose(V.set(rx, contact?.y ?? riderSurfaceY(track, r.s, pitch), rz), Q.setFromEuler(E), S.set(1, 1, 1))
        rise.setX(k, r.rise ?? 0)
        bodies.setMatrixAt(k, M)
        bodies.setColorAt(k, KITS[r.kit])
        const W = M.clone()
        for (const sd of [-1, 1]) {
          const a = r.crank + (sd > 0 ? 0 : Math.PI)
          const z = 0.115 * sd
          foot.set(BB.x + Math.cos(a) * 0.17, BB.y + Math.sin(a) * 0.17 + 0.03, z)
          hip.copy(HIP).lerp(STANDING_HIP, r.rise ?? 0)
          hip.z = .095 * sd
          const [kx, ky] = ik2(hip.x, hip.y, foot.x, foot.y, 0.52, 0.52, 1)
          knee.set(kx, ky, (hip.z + z) / 2 + 0.01 * sd)
          const j = k * 2 + (sd > 0 ? 1 : 0)
          thighs.setMatrixAt(j, M.copy(W).multiply(legM(hip, knee)))
          shins.setMatrixAt(j, M.copy(W).multiply(legM(knee, foot)))
        }
        k++
      }
      rise.needsUpdate = k > 0
      bodies.count = k
      thighs.count = k * 2
      shins.count = k * 2
      bodies.instanceMatrix.needsUpdate = true
      if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true
      thighs.instanceMatrix.needsUpdate = true
      shins.instanceMatrix.needsUpdate = true
      if (!nCars || !runs.length) {
        carMesh.count = 0
        return
      }
      stepCars(cars, runs, lanes, dt, { x: cam.x, z: cam.z }, rand, CAR_COLOURS.length)
      let n = 0
      for (const c of cars) {
        if (!c.active) continue
        const t = lanes[c.run.road]
        const [x, z] = carXZ(c, t)
        const [hx, hz] = headingXZ(c, t)
        // Height and pitch from the side road's profile
        let i = 0
        while (i < t.n - 2 && t.s[i + 1] < c.s) i++
        const ys = heights[c.run.road]
        const span = t.s[i + 1] - t.s[i] || 1
        const y = ys[i] + ((ys[i + 1] - ys[i]) * (c.s - t.s[i])) / span
        const pitch = Math.atan(((ys[i + 1] - ys[i]) / span) * c.dir)
        E.set(0, Math.atan2(-hz, hx), pitch)
        M.compose(V.set(x, y + 0.02, z), Q.setFromEuler(E), S.set(1, 1, 1))
        carMesh.setMatrixAt(n, M)
        carMesh.setColorAt(n, CAR_COLOURS[c.colour])
        n++
      }
      carMesh.count = n
      carMesh.instanceMatrix.needsUpdate = true
      if (carMesh.instanceColor) carMesh.instanceColor.needsUpdate = true
    },
  }
}
