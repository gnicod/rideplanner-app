import * as THREE from 'three'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { rideModel } from './world-model'
import type { OpenWorldApi } from './open-world-landscape'
import { vinePose } from '@terrae/engine/scene-kit'

type Patch = Omit<OpenWorldApi, 'foundation'>
export const COVE_M = 2460
const vines = ['#5b683c', '#798047', '#536439', '#6a7239']

// Different plots have different lengths and aspects. Leave the gaps
// between them for olives, old farm tracks and the masia.
const plots = [
  [2112, 2340, 1, 10, .12], [2350, 2718, -1, 13, -.09],
  [2470, 2660, 1, 8, .14], [2760, 3100, 1, 14, -.11],
  [2960, 3210, -1, 8, .12], [3220, 3570, 1, 10, .08],
]
export const vineReserve = (x: number, z: number) => x > -2790 && x < -2200 && z < -1040 && z > -2560

export function terraces(x0: number, z0: number, size: number, { w, prop, H }: Patch) {
  if (x0 > -2200 || x0 + size < -2790 || z0 > -1040 || z0 + size < -2560) return
  const t = w.roads.get('riera')!.track
  const owns = (x: number, z: number) => x >= x0 && z >= z0 && x < x0 + size && z < z0 + size
  for (const [a, b, side, count, turn] of plots) {
    for (let row = 0; row < count; row++) {
      const first = a + 5 * Math.sin(row * .5) + row * turn * 6
      const end = b - 8 * Math.cos(row * .55)
      const point = (s: number) => {
        const p = trackAt(t, s)
        const [tx, tz] = tangentAt(t, s)
        const offset = side * (10 + row * 3.28 + turn * (s - a) ** 2 / (b - a) * .2)
        return { x: p.x - tz * offset, z: p.z + tx * offset }
      }
      for (let s = first; s < end; s += 6) {
        const l = point(s), r = point(s + 6)
        const x = (l.x + r.x) * .5, z = (l.z + r.z) * .5
        if (!owns(x, z) || w.roadNear(x, z).d < 8.5) continue
        const yaw = Math.atan2(l.z - r.z, r.x - l.x)
        const span = Math.hypot(l.x - r.x, l.z - r.z)
        const pose = vinePose(x, z, yaw, H, span)
        if (!pose) continue
        if (row % 5 === 0) {
          prop('fell-wall-far', x, pose.y - .46, z, pose.scale * 1.5, .82, .93, '#e1c397', yaw, pose.tilt)
        } else {
          prop('vine-bay', x, pose.y, z, pose.scale, 1, 1, vines[row % 4], yaw, pose.tilt)
        }
      }
    }
  }
  // Field walls, olive windbreaks beyond the last vine and occasional
  // wayside fan palms close the gaps without planting through a row.
  for (const [start, end, side] of plots) {
    for (let s = start + 8; s < end; s += 15) {
      const p = trackAt(t, s)
      const [tx, tz] = tangentAt(t, s)
      const yaw = Math.atan2(-tz, tx)
      for (let j = 0; j < 3; j++) {
        const d = side * (62 + 20 * j + 7 * Math.sin(s * .087 + j))
        const x = p.x - tz * d + 6 * j * tx, z = p.z + tx * d + 6 * j * tz
        if (!owns(x, z) || w.roadNear(x, z).d < 14 || Math.sin(s * .028 - j) < -.48) continue
        const k = .89 + .33 * Math.cos(s * .052 + j)
        prop(j === 1 ? 'parasol' : 'olive', x, H(x, z) - .25, z, k, k, k, j === 1 ? '#566d42' : '#7b875a', yaw + j)
      }
      const x = p.x - tz * side * 6.7, z = p.z + tx * side * 6.7
      if (owns(x, z) && w.roadNear(x, z).d > 6 && Math.cos(s * .13) > -.2) {
        prop('margallo', x, H(x, z), z, .84, .82, .84, '#ffffff', yaw)
      }
    }
  }
  for (const [s, d] of [[2304, -26], [2704, 33], [2872, -22], [3264, -34]]) {
    const p = trackAt(t, s)
    const [tx, tz] = tangentAt(t, s)
    const x = p.x - d * tz, z = p.z + d * tx
    if (!owns(x, z) || w.roadNear(x, z).d < 18) continue
    const yaw = Math.atan2(-tz, tx)
    prop('casa_torre', x, H(x, z) - .55, z, 1, 1.1, 1, '#fff3d4', yaw + (d < 0 ? Math.PI : 0))
    for (const u of [-12, -16, 12, 16, 21]) {
      const px = x + tx * u, pz = z + tz * u
      if (w.roadNear(px, pz).d > 9) prop('cypress', px, H(px, pz) - .28, pz, 1.25, 1.44 + .34 * Math.sin(u), 1.25, '#415836', yaw)
    }
  }
}

export function coveLookout({ w, prop }: Patch) {
  const t = w.roads.get('corniche')!.track
  const p = trackAt(t, COVE_M)
  const [tx, tz] = tangentAt(t, COVE_M)
  const yaw = Math.atan2(-tz, tx)
  const place = (u: number, v: number) => [p.x + tx * u - tz * v, p.z + tz * u + tx * v]
  const [x, z] = place(0, 8.8)
  prop('box', x, p.y - 6, z, 17, 12, 9.2, '#c49768', yaw)
  prop('box', x, p.y + .018, z, 17.2, .14, 9.3, '#e1c396', yaw)
  for (const side of [-1, 1]) {
    const [bx, bz] = place(side * 4.1, 13)
    prop('rail', bx, p.y, bz, 1.05, 1, 1, '#fff6db', yaw)
    const [rx, rz] = place(side * 8.38, 9)
    prop('rail', rx, p.y, rz, 1, 1, 1, '#fff6db', yaw + Math.PI / 2)
    const [sx, sz] = place(side * 4.6, 8)
    prop('bench', sx, p.y + .09, sz, 1.15, 1, 1, '#ffffff', yaw + Math.PI)
  }
  const [vx, vz] = place(-1, 11)
  prop('walker', vx, p.y + .09, vz, 1, 1, 1, '#bc6847', yaw)
}

// Keep the fishing lane and its turning circles free of moorings. The
// trawler follows a closed path, so it never jumps across the bay.
export const inFairway = (x: number, z: number) =>
  // The smaller radius is 41 m. This annulus reserves at least 15 m
  // from the centreline even on the long sides of the ellipse.
  Math.abs(Math.hypot((x - 1450) / 181, (z - 1270) / 41) - 1) < .38

export function boatAt(time: number) {
  const a = time * .024 + .2
  return {
    x: 1450 + 181 * Math.sin(a), z: 1270 - 41 * Math.cos(a),
    yaw: Math.atan2(-41 * Math.sin(a), 181 * Math.cos(a)),
  }
}

export function fishingBoat(root: THREE.Group, painted: THREE.MeshLambertMaterial) {
  const hull = new THREE.Mesh(rideModel('barca'), painted)
  hull.name = 'Port de la Selva · barca'
  const wake = new THREE.BufferGeometry()
  wake.setAttribute('position', new THREE.Float32BufferAttribute([
    -3,0,1.3, -15,0,4.2, -13,0,2.9, -3,0,-1.3, -13,0,-2.9, -15,0,-4.2,
  ], 3))
  const foam = new THREE.MeshBasicMaterial({ color: '#c4e7df', transparent: true, opacity: .48, side: THREE.DoubleSide, depthWrite: false })
  const ripple = new THREE.Mesh(wake, foam)
  const fleet = new THREE.Group()
  fleet.add(hull, ripple)
  root.add(fleet)
  return {
    update(x: number, z: number, seconds: number, moving: boolean) {
      fleet.visible = Math.hypot(x - 1450, z - 1270) < 1120
      if (!fleet.visible) return
      const p = boatAt(seconds)
      fleet.position.set(p.x, .09, p.z)
      fleet.rotation.y = p.yaw
      hull.position.y = .08 * Math.sin(seconds * 1.6)
      hull.rotation.x = .055 * Math.sin(seconds * 1.1)
      ripple.visible = moving
    },
    dispose() { foam.dispose() },
  }
}
