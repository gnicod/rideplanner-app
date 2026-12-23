import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { AQUEDUCT_M, MILL } from '../shared/open-world/worlds/valensole'
import type { OpenWorldApi } from './open-world-landscape'
import type { WorldKit } from './open-world-kits'
import { hills, ridges } from './painted-backdrop'
import { rideModel } from './world-model'

type Patch = Omit<OpenWorldApi, 'foundation'>
const straw = new THREE.Color('#af975f')
const sage = new THREE.Color('#808149')
const limestone = new THREE.Color('#bda282')
const lavender = ['#65457e', '#61407d', '#714c89', '#624278', '#6d4a90']
const drift = (x: number, z: number) => .5 + .27 * Math.sin(x / 133 + z / 86) + .21 * Math.cos(x / 57 - z / 97)

function onTerrace(t: Track, s: number, d: number) {
  const p = trackAt(t, s)
  const [tx, tz] = tangentAt(t, s)
  return { x: p.x - tz * d, z: p.z + tx * d }
}

// Each bay shares its end samples with the next. The masks before the
// villages and junctions are in road metres so they work on the return.
// Verge trees break the long sight lines without blocking the windmill.
const umbrellaTrees = [-104, 302, -615, -1165, 1354, 1563, -2118, 2261, 3522, -4024, -5758, 6226, -6832, 8124]
const plots = [
  [40, 1080, 23, 18], [1096, 1816, 16, 23], [1864, 2560, 24, 15],
  [2584, 3264, 0, 20], [3304, 4104, 20, 15], [4968, 5536, 15, 23],
  [5560, 5888, 18, 12], [6120, 6864, 25, 16], [7024, 7712, 0, 16],
  [7760, 8096, 16, 21], [8544, 8904, 16, 14], [9576, 10368, 20, 15],
]
const climbPlots = [[248, 1032, 22, 18], [1064, 1616, 20, 0], [1664, 2240, 15, 19], [2288, 2752, 24, 12], [3056, 3792, 18, 0], [4232, 4784, 0, 20]]

function lavenderBay(t: Track, s: number, row: number, side: number, { w, prop, H }: Patch) {
  const offset = (m: number) => side * (6.85 + 2.08 * row + .56 * Math.sin(m / 75) + row * .1 * Math.sin(m / 203))
  const a = onTerrace(t, s, offset(s))
  const b = onTerrace(t, s + 8, offset(s + 8))
  const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2
  const dx = b.x - a.x, dz = b.z - a.z
  const span = Math.hypot(dx, dz)
  if (span < 5 || span > 11 || w.roadNear(x, z).d < 5.85) return
  if (w.roadNear(a.x, a.z).d < 5.85 || w.roadNear(b.x, b.z).d < 5.85) return
  const y0 = H(a.x, a.z), y1 = H(b.x, b.z)
  if (Math.abs(y1 - y0) > .3 * span || Math.abs(H(x, z) - (y0 + y1) / 2) > .38) return
  const ink = lavender[(row * 7 + (side + 1)) % lavender.length]
  prop('lavandin', x, (y0 + y1) / 2 - .04, z, (Math.hypot(span, y1 - y0) + .06) / 8,
    1.08 + .08 * Math.cos(row * 2.7 + s * .013), 1.14, ink, Math.atan2(-dz, dx), Math.atan2(y1 - y0, span))
}

export const provenceKit: WorldKit = {
  tarmac: '#625963',
  sea: false,
  ground(x, z, _y, slope, _w, out) {
    out.copy(straw).lerp(sage, drift(x, z) ** 2)
      .lerp(limestone, THREE.MathUtils.smoothstep(slope, .25, .65))
      .multiplyScalar(.92 + .07 * Math.sin(x / 21 + z / 38))
  },
  scatter(x0, z0, size, { prop, rand, H, w }) {
    for (let i = 0; i < 69; i++) {
      const cx = x0 + rand() * size, cz = z0 + rand() * size
      const olive = drift(cx, cz) > .36
      for (let j = 0; j < (olive ? 5 : 2); j++) {
        const x = cx + rand() * 42 - 21, z = cz + rand() * 33 - 16
        if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size || w.roadNear(x, z).d < 60) continue
        if (Math.hypot(x - MILL.x, z - MILL.z) < 34 || Math.hypot(x + 632, z - 1752) < 82) continue
        if (Math.abs(.9 * (x - 854) - .435 * (z - 1736)) < 9 && Math.abs(z - 1736) < 170) continue
        const k = .74 + rand() * .52
        prop(olive ? 'olive' : 'parasol', x, H(x, z) - .25, z, k, k, k, olive ? '#747a4b' : '#55683e', rand() * 6)
      }
    }
  },
  place(p, { w, prop, H, foundation }) {
    if (p.kind === 'aqueduct') {
      const t = w.roads.get('valley')!.track
      const [tx, tz] = tangentAt(t, AQUEDUCT_M)
      const y = trackAt(t, AQUEDUCT_M).y
      for (let i = -8; i <= 8; i++) {
        const a = onTerrace(t, AQUEDUCT_M, i * 19)
        prop('roman-bay', a.x, y, a.z, 1, 1, 1, '#ffffff', Math.atan2(-tx, -tz))
      }
    } else if (p.kind === 'moulin') {
      prop('moulin', p.x, H(p.x, p.z), p.z, 1, 1, 1, '#ffffff', MILL.yaw)
      for (const [dx, dz, k] of [[7, -9, 1.35], [12, -6, 1.14], [17, -8, .97]]) {
        prop('cypress', p.x + dx, H(p.x + dx, p.z + dz) - .25, p.z + dz, k, k, k, '#415a35')
      }
    } else if (p.kind === 'campanile') {
      prop('campanile', p.x, H(p.x, p.z) - .35, p.z, 1, 1, 1, '#ffffff', -.26)
      for (let j = 0; j < 19; j++) {
        const x = p.x + (j % 7 - 3) * 18 + Math.sin(j * 3.4) * 3, z = p.z + (Math.floor(j / 7) - 1) * 16
        if (Math.hypot(x - p.x, z - p.z) < 12 || w.roadNear(x, z).d < 22) continue
        prop(j % 3 === 1 ? 'casa-red' : 'bastide', x, H(x, z) - .25, z, 1, .84 + j % 4 * .11, 1, '#ffebcd', j * .06)
      }
    } else if (p.kind === 'monastery') {
      prop('monastery', p.x, H(p.x, p.z) - 1, p.z, 1.8, 1.8, 1.8, '#ffffff')
    } else if (p.kind === 'snowrange') {
      const k = Number(p.scale)
      prop('snowrange', p.x, foundation('snowrange', p.x, p.z, k, 0) - 8, p.z, k, k * .63, k, '#ffffff')
    }
  },
  backdropBase: 490,
  backdrop: [
    { r: 17000, colour: '#6e86b4', haze: .34, height: a => ridges(a, 930, 1300, 14, 53) },
    { r: 8500, colour: '#788985', haze: .22, height: a => hills(a, 240, 530, 13, 9) },
  ],
}

export function moulinSails(root: THREE.Group, H: Patch['H'], painted: THREE.MeshLambertMaterial) {
  const turn = new THREE.Group()
  const rotor = new THREE.Mesh(rideModel('linen-sails'), painted)
  turn.position.set(MILL.x, H(MILL.x, MILL.z) + 10.3, MILL.z)
  turn.rotation.y = MILL.yaw
  rotor.position.z = 5.06
  rotor.rotation.z = .63
  rotor.name = 'Moulin de la Lavande'
  turn.add(rotor)
  root.add(turn)
  return (x: number, z: number, dt: number) => {
    turn.visible = Math.hypot(x - MILL.x, z - MILL.z) < 1350
    rotor.rotation.z += dt * .38
  }
}

export function provenceRoadside(x0: number, z0: number, size: number, api: Patch) {
  const { w, prop, H, rand } = api
  for (const { track: t, def } of w.roads.values()) {
    const valley = def.id === 'valley'
    const beds = valley ? plots : def.id === 'pass' ? climbPlots : []
    for (let i = 2; i < t.n - 2; i += 2) {
      const x = t.x[i], z = t.z[i], s = t.s[i]
      if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue
      if (valley && Math.abs(s - AQUEDUCT_M) < 12) continue
      const [tx, tz] = tangentAt(t, s)
      const yaw = Math.atan2(-tz, tx)
      const face = i % 4 ? -1 : 1
      const at = (d: number) => ({ x: x - tz * d, z: z + tx * d })
      const clear = (p: { x: number; z: number }, r: number) => w.roadNear(p.x, p.z).d > r
      const village = w.def.stops.some(p => !p.viewpoint && Math.hypot(p.x - x, p.z - z) < 135)
        || valley && s > 4270 && s < 4710
      const umbrella = valley && umbrellaTrees.find(m => Math.abs(Math.abs(m) - s) < 4)
      if (umbrella) {
        const side = Math.sign(umbrella)
        const tree = at(8.15 * side)
        if (clear(tree, 7.5)) {
          prop('parasol', tree.x, H(tree.x, tree.z) - .22, tree.z, 1.38, 1.23, 1.38, '#536633', yaw)
          const b = at(6.6 * side)
          prop('gneiss', b.x, H(b.x, b.z) - .25, b.z, .84, .89, 1, '#d3b797', yaw)
        }
      }
      if (village) {
        const p = at((14.5 + 2.8 * rand()) * face)
        if (clear(p, 13) && Math.abs(H(p.x, p.z) - t.y[i]) < 2.8 && i % 12 !== 0) {
          const kind = rand() < .28 ? 'casa-red' : 'bastide'
          prop(kind, p.x, H(p.x, p.z) - .26, p.z, .89, .78 + rand() * .5, .94, rand() < .42 ? '#f5cbac' : '#fff3d4', yaw + (face > 0 ? Math.PI : 0))
        }
        const b = at(6.7 * face)
        const garden = at(8.1 * face)
        if (clear(garden, 7.7) && rand() < .7) {
          const tree = rand() < .35
          prop(tree ? 'cypress' : 'pot', garden.x, H(garden.x, garden.z) - .04, garden.z, .96, tree ? .83 : 1, .96, tree ? '#415d34' : '#d97676', yaw)
        }
        if (i % 6 === 0 && clear(b, 6.4)) prop('walker', b.x, H(b.x, b.z), b.z, 1, 1, 1, '#497888', yaw)
        if (i % 12 === 0 && clear(p, 13)) prop('parasol', p.x, H(p.x, p.z) - .22, p.z, .94, 1.13, .94, '#626c38', yaw)
        continue
      }
      const bed = beds.find(([a, b]) => s >= a && s < b)
      for (const side of [-1, 1]) {
        const count = bed ? bed[side < 0 ? 2 : 3] : 0
        if (count) {
          for (let j = 0; j < count; j++) lavenderBay(t, s, j, side, api)
          if (valley && side > 0 && [584, 1664, 3640].some(m => Math.abs(m - s) < 4)) {
            const farm = at(side * (count * 2.08 + 25))
            if (clear(farm, 19)) {
              prop('bastide', farm.x, H(farm.x, farm.z) - .44, farm.z, 1.2, 1.24, 1.2, '#fff3cd', yaw)
              for (let j = 0; j < 3; j++) {
                const px = farm.x + tx * (11 + j * 4), pz = farm.z + tz * (11 + j * 4)
                if (w.roadNear(px, pz).d > 12) prop('cypress', px, H(px, pz) - .23, pz, 1, 1.48 - j * .12, 1, '#445635', yaw)
              }
            }
          }
          if (rand() < .08) {
            const b = at(side * (count * 2.08 + 14))
            if (clear(b, 14) && Math.hypot(b.x - MILL.x, b.z - MILL.z) > 40)
              prop('cypress', b.x, H(b.x, b.z) - .22, b.z, 1, .83 + rand() * .56, 1, '#485f36', yaw)
          }
        } else {
          const edge = at(side * 7.3)
          if (i % 48 < 32 && clear(edge, 6.55)) prop('fell-wall-far', edge.x, H(edge.x, edge.z) - .45, edge.z,
            2.02, .87, .92, '#d4af7c', yaw, Math.atan2(t.y[i + 1] - t.y[i - 1], 8))
          if (side !== face || valley && Math.abs(s - AQUEDUCT_M) < 140) continue
          const p = at(side * (14 + rand() * 13))
          if (!clear(p, 12)) continue
          const k = .86 + rand() * .35
          if (def.id === 'east' || def.id === 'link') {
            for (const d of [14, 25, 36]) {
              const b = at(side * d)
              if (clear(b, 11)) prop('olive', b.x, H(b.x, b.z) - .22, b.z, k, k, k, '#818650', yaw)
            }
          } else if (i % 22 === 0 && clear(p, 14)) {
            prop('bastide', p.x, H(p.x, p.z) - .38, p.z, 1, 1, 1, '#ffffff', yaw)
          } else prop(i % 6 === 0 ? 'cypress' : 'parasol', p.x, H(p.x, p.z) - .25, p.z, k, k, k, '#536738', yaw)
        }
      }
      const b = at(face * 5.54)
      if (clear(b, 5.48) && rand() < .53) prop('thyme', b.x, H(b.x, b.z) - .04, b.z, .82, .97, .82, '#9881ad', yaw)
    }
  }
}
