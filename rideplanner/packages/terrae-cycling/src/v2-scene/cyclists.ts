// World v2 ambient cyclists (job P5): other riders on the rider's road, one set of instanced meshes for the whole world.
//
// The rules are v1's (lib/world3d/ambient.ts: same-way and oncoming lanes, MIN_GAP_M, the window around the rider, counts by detail and
// season, mirrored where traffic keeps left) run by CyclistSim on the OVERLAY track (lib/world-v2/route-life.ts), so a rider sits on the
// drawn road height. The body is v1's lightRiderGeometry (about 500 triangles, white parts take the kit colour), the legs are two
// instanced cylinders per rider posed with the same IK as v1: 3 draw calls for every rider in the world, no per-rider calls.
import * as THREE from 'three'
import { ik2 } from '../shared-scene/rider'
import { makeToon, riderSheen, tintWhiteOnly } from '@terrae/engine/scene-kit'
import { ClubPair } from '../shared/club-pair'
import { climbPose, STANDING_HIP, RIDER_FRAME, lightRiderGeometry, lightShinGeometry, lightThighGeometry } from '../shared-scene/traffic-riders'
import { LIFE_KIT } from '@terrae/engine/scene-kit'
import { RIDER_LANE_M, laneSide } from '@terrae/engine/simulation'
import { bendLane } from '@terrae/engine/simulation'
import { riderSurfaceY, tangentAt, trackAt, visualPitchAt, type Track } from '@terrae/engine/simulation'
import type { Season } from '@terrae/engine/simulation'
import { CYCLIST_LIFT_M, CYCLISTS_MAX, CyclistSim, cyclistLaneForHalf, cyclistPose, type CyclistPose } from '../v2/route-life'

const { KITS } = LIFE_KIT
const { BB, HIP } = RIDER_FRAME
const UP = new THREE.Vector3(0, 1, 0)

export interface CyclistsHandle {
  /** The three instanced meshes (bodies, thighs, shins) */
  group: THREE.Group
  meshes: THREE.InstancedMesh[]
  sim: CyclistSim
  /** One step: `track` is the overlay track (it may change under a swap; the riders keep their metres) */
  update(dt: number, usS: number, usV: number, track: Track, halfAt?: (s: number) => number, playerLean?: number): void
  setSeason(s: Season): void
  /** Off during a race (only racers ride then) */
  setOn(on: boolean): void
  /** Ambient cyclists allowed now (canvas data-cyclists) */
  isOn(): boolean
  /** Riders drawn now */
  count(): number
  /** Where the riders are drawn (review and tests): x, y, z, lane dir */
  poses(): Array<CyclistPose & { dir: 1 | -1 }>
  tris(): number
  dispose(): void
}

export function createCyclists(scale: number, season: Season, track: Track, startS: number): CyclistsHandle {
  const sim = new CyclistSim({ scale, season, total: track.total, startS, kits: KITS.length })
  const max = CYCLISTS_MAX
  const toon = makeToon()
  const bodyMat = riderSheen(tintWhiteOnly(toon({ vertexColors: true }, true)))
  const legMat = toon({ vertexColors: true })
  const bodyGeo = lightRiderGeometry()
  const thighGeo = lightThighGeometry(6)
  const shinGeo = lightShinGeometry(6)
  const pair = new ClubPair()
  const rise = climbPose(bodyGeo, bodyMat, max)
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, max)
  const thighs = new THREE.InstancedMesh(thighGeo, legMat, max * 2)
  const shins = new THREE.InstancedMesh(shinGeo, legMat, max * 2)
  const meshes = [bodies, thighs, shins]
  const group = new THREE.Group()
  group.name = 'cyclists'
  for (const m of meshes) group.add(m)
  for (const m of meshes) {
    m.count = 0
    m.frustumCulled = false
    m.userData.caster = true
    m.userData.kind = 'cyclists'
  }
  sim.riders.forEach((r, i) => bodies.setColorAt(i, KITS[r.kit]))
  const M = new THREE.Matrix4()
  const W = new THREE.Matrix4()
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
  const pose: CyclistPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }
  let drawn: Array<CyclistPose & { dir: 1 | -1 }> = []
  const perRider = bodyGeo.attributes.position.count / 3 + (thighGeo.attributes.position.count / 3) * 2 + (shinGeo.attributes.position.count / 3) * 2
  return {
    group,
    meshes,
    sim,
    setSeason: (s) => sim.setSeason(s),
    setOn: (on) => sim.setOn(on),
    isOn: () => sim.isOn(),
    count: () => bodies.count,
    poses: () => drawn,
    tris: () => Math.round(bodies.count * perRider),
    update(dt, usS, usV, track, halfAt, playerLean = 0) {
      sim.step(dt, usS, usV, track)
      drawn = []
      const up = track.n >= 2 ? trackAt(track, usS) : null
      const [utx, utz] = track.n >= 2 ? tangentAt(track, usS, 4) : [1, 0]
      const usHalf = halfAt ? halfAt(usS) : 3
      const usBase = usHalf < 2.6 ? Math.min(RIDER_LANE_M, Math.max(0.35, usHalf * 0.45)) : RIDER_LANE_M
      const usLane = bendLane(track, usS, usBase * laneSide())
      const ux = up ? up.x - utz * usLane : Infinity
      const uz = up ? up.z + utx * usLane : Infinity
      const leanAbs = Math.abs(playerLean)
      const leanClearR = 0.95 + leanAbs * 0.85
      let k = 0
      for (const r of pair.line(sim.live(), usS, dt, halfAt)) {
        if (!r.active) continue
        const half = halfAt ? halfAt(r.s) : 3
        const laneVal = cyclistLaneForHalf(r, half)
        if (laneVal === null) continue
        cyclistPose(track, r, pose, half)
        const vPitch = visualPitchAt(track, r.s) * r.dir
        pose.pitch = vPitch
        pose.y = Math.max(pose.y, riderSurfaceY(track, r.s, vPitch, CYCLIST_LIFT_M))
        if (Math.abs(r.s - usS) <= 8 && r.dir > 0 && leanAbs > 0.12 && Math.hypot(pose.x - ux, pose.z - uz) < leanClearR) {
          const [, rtz] = tangentAt(track, r.s, 4)
          const [rtx] = tangentAt(track, r.s, 4)
          const extra = bendLane(track, r.s, (laneVal + Math.min(.35, Math.max(0, half - .36 - Math.abs(laneVal)))) * laneSide()) -
            bendLane(track, r.s, laneVal * laneSide())
          pose.x -= rtz * extra
          pose.z += rtx * extra
        }
        if (Math.hypot(pose.x - ux, pose.z - uz) < 0.92) continue
        if (drawn.some((o) => (pose.x - o.x) * (pose.x - o.x) + (pose.z - o.z) * (pose.z - o.z) < 1.25 * 1.25)) continue
        E.set(0, pose.yaw, pose.pitch)
        M.compose(V.set(pose.x, pose.y, pose.z), Q.setFromEuler(E), S.set(1, 1, 1))
        rise.setX(k, r.rise ?? 0)
        bodies.setMatrixAt(k, M)
        bodies.setColorAt(k, KITS[r.kit])
        W.copy(M)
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
        drawn.push({ ...pose, dir: r.dir })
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
    },
    dispose() {
      for (const m of meshes) m.dispose()
      bodyGeo.dispose()
      thighGeo.dispose()
      shinGeo.dispose()
      bodyMat.dispose()
      legMat.dispose()
    },
  }
}
