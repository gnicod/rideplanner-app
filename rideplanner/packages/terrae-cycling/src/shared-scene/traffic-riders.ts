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
  const rim = '#282b32'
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
    // Deep-section carbon aero rims + tyres + silver disc brake rotors
    [tpl(new THREE.TorusGeometry(0.325, 0.017, 3, 13), new THREE.Matrix4().makeTranslation(WR.x, WR.y, WR.z)), '#1d1f24'],
    [poseT(new THREE.TorusGeometry(0.292, 0.026, 3, 13), WR.x, WR.y, WR.z, 0, 0, 0, 1, 1, 0.46), rim],
    [poseT(new THREE.CylinderGeometry(0.068, 0.068, 0.004, 6), WR.x, WR.y, -0.038, Math.PI / 2, 0, 0), '#c3c7cf'],
    [tpl(new THREE.TorusGeometry(0.325, 0.017, 3, 13), new THREE.Matrix4().makeTranslation(WF.x, WF.y, WF.z)), '#1d1f24'],
    [poseT(new THREE.TorusGeometry(0.292, 0.026, 3, 13), WF.x, WF.y, WF.z, 0, 0, 0, 1, 1, 0.46), rim],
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

function seatedHeadParts(): Array<[Tpl, string]> {
  return [
    [tpl(new THREE.IcosahedronGeometry(0.102, 0), at(0.464, 1.5, 0, 1.04, 1, 0.94)), '#e0ae8c'],
    [poseT(new THREE.SphereGeometry(0.128, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.56), 0.452, 1.524, 0, 0, 0, -0.22, 1.44, 0.88, 1.03), '#ffffff'],
    [poseT(new THREE.ConeGeometry(0.085, 0.14, 5, 1, true), 0.328, 1.545, 0, 0, 0, 1.42, 0.65, 1, 0.96), '#ffffff'],
    [poseT(new THREE.BoxGeometry(0.042, 0.04, 0.196), 0.564, 1.502, 0, 0, 0, -0.14), '#1b2634'],
  ]
}

export function seatedHeadGeometry(): THREE.BufferGeometry {
  return merged(seatedHeadParts()).translate(-0.432, -1.452, 0)
}

/** A stylized low-poly rider and aero road bike (~750 triangles): pure white (#ffffff) parts take the team kit colour */
export function lightRiderGeometry(separateHead = false): THREE.BufferGeometry {
  const dark = '#24272d'
  const waist = new THREE.Vector3().lerpVectors(HIP, SH, 0.38)
  const parts: Array<[Tpl, string]> = [
    ...roadBikeChassisParts(),
    // Sculpted jersey (#ffffff: takes the team kit colour), 3-pocket back pouch, bib pelvis, head, aero helmet & shield glasses
    [tpl(new THREE.CylinderGeometry(0.146, 0.132, 1, 6, 1, true), new THREE.Matrix4().compose(new THREE.Vector3().addVectors(HIP, waist).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3().subVectors(waist, HIP).normalize()), v3(0.76, HIP.distanceTo(waist), 1.12))), '#ffffff'],
    [tpl(new THREE.CylinderGeometry(0.174, 0.146, 1, 6), new THREE.Matrix4().compose(new THREE.Vector3().addVectors(waist, SH).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3().subVectors(SH, waist).normalize()), v3(0.8, waist.distanceTo(SH), 1.22))), '#ffffff'],
    [poseT(new THREE.BoxGeometry(0.145, 0.05, 0.205), HIP.x + 0.062, HIP.y + 0.145, 0, 0, 0, 0.67), '#ffffff'],
    [tpl(new THREE.IcosahedronGeometry(0.142, 0), at(HIP.x, HIP.y, 0, 1.08, 0.91, 1.16)), '#1b1e24'],
    [tube(SH, v3(0.432, 1.452, 0), 0.054, 1, 1, 0.048), '#e0ae8c'],
    ...(separateHead ? [] : seatedHeadParts()),
  ]
  for (const z of [-1, 1]) {
    const s = v3(SH.x, SH.y, 0.188 * z)
    const hand = v3(0.642, 0.895, 0.205 * z)
    const [ex, ey] = ik2(s.x, s.y, hand.x, hand.y, 0.3, 0.29, -1)
    const el = v3(ex, ey, 0.226 * z)
    const sleeveEnd = new THREE.Vector3().lerpVectors(s, el, 0.65)
    parts.push(
      [tpl(new THREE.IcosahedronGeometry(0.072, 0), at(SH.x, SH.y, 0.172 * z)), '#ffffff'],
      [tube(s, sleeveEnd, 0.054, 1, 1, 0.047), '#ffffff'],
      [tube(sleeveEnd, el, 0.045, 1, 1, 0.041), '#e0ae8c'],
      [tube(el, hand, 0.04, 1, 1, 0.032), '#e0ae8c'],
      [tpl(new THREE.IcosahedronGeometry(0.034, 0), at(hand.x + 0.01, hand.y, hand.z, 1.2, 0.85, 0.9)), dark],
    )
  }
  return merged(parts)
}

/** Out-of-the-saddle rider and aero bike: hips forward/up, hands over the hoods */
export function standingRiderGeometry(): THREE.BufferGeometry {
  const dark = '#24272d'
  const sh = v3(0.45, 1.42, 0)
  const hip = STANDING_HIP
  const waist = new THREE.Vector3().lerpVectors(hip, sh, 0.38)
  const parts: Array<[Tpl, string]> = [
    ...roadBikeChassisParts(),
    [tpl(new THREE.CylinderGeometry(0.146, 0.132, 1, 6, 1, true), new THREE.Matrix4().compose(new THREE.Vector3().addVectors(hip, waist).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3().subVectors(waist, hip).normalize()), v3(0.76, hip.distanceTo(waist), 1.12))), '#ffffff'],
    [tpl(new THREE.CylinderGeometry(0.174, 0.146, 1, 6), new THREE.Matrix4().compose(new THREE.Vector3().addVectors(waist, sh).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3().subVectors(sh, waist).normalize()), v3(0.8, waist.distanceTo(sh), 1.22))), '#ffffff'],
    [poseT(new THREE.BoxGeometry(0.145, 0.05, 0.205), hip.x + 0.062, hip.y + 0.145, 0, 0, 0, 0.67), '#ffffff'],
    [tpl(new THREE.IcosahedronGeometry(0.142, 0), at(hip.x + 0.01, hip.y, 0, 1.08, 0.82, 1.16)), '#1b1e24'],
    [tube(sh, v3(0.548, 1.482, 0), 0.054, 1, 1, 0.048), '#e0ae8c'],
    [tpl(new THREE.IcosahedronGeometry(0.102, 0), at(0.585, 1.525, 0, 1.04, 1, 0.94)), '#e0ae8c'],
    [poseT(new THREE.SphereGeometry(0.128, 7, 4, 0, Math.PI * 2, 0, Math.PI * 0.56), 0.57, 1.55, 0, 0, 0, -0.32, 1.44, 0.88, 1.03), '#ffffff'],
    [poseT(new THREE.ConeGeometry(0.085, 0.14, 5, 1, true), 0.448, 1.57, 0, 0, 0, 1.32, 0.65, 1, 0.96), '#ffffff'],
    [poseT(new THREE.BoxGeometry(0.042, 0.04, 0.196), 0.684, 1.522, 0, 0, 0, -0.24), '#1b2634'],
  ]
  for (const z of [-1, 1]) {
    const s = v3(sh.x, sh.y, 0.188 * z)
    const hand = v3(0.642, 0.895, 0.205 * z)
    const [ex, ey] = ik2(s.x, s.y, hand.x, hand.y, 0.3, 0.29, -1)
    const el = v3(ex, ey, 0.226 * z)
    const sleeveEnd = new THREE.Vector3().lerpVectors(s, el, 0.65)
    parts.push(
      [tpl(new THREE.IcosahedronGeometry(0.072, 0), at(sh.x, sh.y, 0.172 * z)), '#ffffff'],
      [tube(s, sleeveEnd, 0.054, 1, 1, 0.047), '#ffffff'],
      [tube(sleeveEnd, el, 0.045, 1, 1, 0.041), '#e0ae8c'],
      [tube(el, hand, 0.04, 1, 1, 0.032), '#e0ae8c'],
      [tpl(new THREE.IcosahedronGeometry(0.034, 0), at(hand.x + 0.01, hand.y, hand.z, 1.2, 0.85, 0.9)), dark],
    )
  }
  return merged(parts)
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
