import * as THREE from 'three'
import { washDistance } from '../shared/open-world/worlds/red-centre'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { OpenWorldApi } from './open-world-landscape'
import type { WorldKit } from './open-world-kits'
import { hills, ringNoise } from './painted-backdrop'
import { grazingGroups } from './kangaroos'

type Patch = Omit<OpenWorldApi, 'foundation'>
const red = new THREE.Color('#b35437')
const ochre = new THREE.Color('#c97646')
const gravel = new THREE.Color('#9c5744')
const sand = new THREE.Color('#dfb682')
const gum = ['#65733f', '#758442', '#697344', '#858644']
const straw = ['#b98e40', '#c8a651', '#d2ad54', '#b39852']
const scrub = (x: number, z: number) => .5 + .25 * Math.sin(x / 113 + z / 77) + .24 * Math.cos(x / 49 - z / 36)
const pick = (palette: string[], rand: () => number) => palette[Math.floor(rand() * palette.length)]

export const outbackKit: WorldKit = {
  tarmac: '#565462',
  sea: false,
  ground(x, z, _y, slope, _w, out) {
    const d = washDistance(x, z)
    out.copy(red).lerp(ochre, scrub(x, z))
      .lerp(gravel, THREE.MathUtils.smoothstep(slope, .09, .35))
      .lerp(sand, 1 - THREE.MathUtils.smoothstep(d, 12, 38))
      .multiplyScalar(.98 + .056 * Math.sin(x / 16 - z / 21) + .043 * Math.cos(x / 27 + z / 17))
  },
  scatter(x0, z0, size, { w, prop, rand, H }) {
    // River red gums follow the banks, with open stands on the plain.
    for (let i = 0; i < 96; i++) {
      const cx = x0 + size * rand(), cz = z0 + size * rand()
      const wash = washDistance(cx, cz)
      if (wash > 96 && scrub(cx, cz) < .51) continue
      const count = wash < 96 ? 8 : 3
      for (let j = 0; j < count; j++) {
        const x = cx + rand() * 63 - 31, z = cz + rand() * 55 - 27
        if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue
        if (w.roadNear(x, z).d < 40 || washDistance(x, z) < 23) continue
        const k = .66 + rand() * .68
        prop('ghost-gum', x, H(x, z) - .21, z, k, k, k, pick(gum, rand), rand() * 6.28)
      }
    }
  },
  place(p, { foundation, prop }) {
    const k = p.kind === 'monolith' ? 'monolith' : p.kind === 'red-dome' ? 'red-dome' : 'sandstone-rim'
    const yaw = Number(p.yaw), scale = Number(p.scale)
    const floor = foundation(k, p.x, p.z, scale, yaw)
    prop(k, p.x, floor - 2, p.z, scale, Number(p.height), scale, '#ffffff', yaw)
  },
  backdropBase: 402,
  backdrop: [
    { r: 16000, colour: '#877593', haze: .41, height: a => hills(a, 280, 770, 12, 41) },
    { r: 8600, colour: '#a66050', haze: .26, height: a =>
      hills(a, 105, 235, 16, 7) + THREE.MathUtils.smoothstep(ringNoise(a, 29, 11), .47, .57) * 124 },
  ],
}

function verge(t: Track, s: number, d: number) {
  const centre = trackAt(t, s)
  const [tx, tz] = tangentAt(t, s)
  return { x: centre.x - tz * d, z: centre.z + tx * d, yaw: Math.atan2(-tz, tx) }
}

// Spacing and side in road metres, chosen for the approaches in both directions.
const stationSites: Record<string, number[]> = {
  valley: [2752, -5792, 5888, -5968, 6032, -10128],
  east: [176], ridge: [-1344], link: [-2112, 2240],
}
const mobs: [string, number, number][] = [
  ['valley', 836, 9.5], ['valley', 3164, -10], ['east', 1212, 9.3],
  ['ridge', 3150, -9.1], ['pass', 750, 10.2], ['west', 932, -10],
]

export function outbackRoadside(x0: number, z0: number, size: number, { w, prop, H, rand }: Patch) {
  for (const { track: t, def } of w.roads.values()) {
    const sites = stationSites[def.id] ?? []
    for (let i = 2; i < t.n - 2; i += 2) {
      const x = t.x[i], z = t.z[i], s = t.s[i]
      if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue
      const [tx, tz] = tangentAt(t, s)
      const yaw = Math.atan2(-tz, tx)
      const at = (d: number, u: number) => ({ x: x - tz * d + tx * u, z: z + tx * d + tz * u })
      const clear = (p: { x: number; z: number }, r: number) => w.roadNear(p.x, p.z).d > r
      const ford = washDistance(x, z) < 32
      for (const side of [-1, 1]) {
        const site = sites.find(m => Math.sign(m) === side && Math.abs(Math.abs(m) - s) < 4)
        const yard = sites.some(m => Math.sign(m) === side && Math.abs(Math.abs(m) - s) < 24)
        if (site) {
          const house = at(side * 20, 0), tank = at(side * 23, -10), pump = at(side * 17, 15)
          if (clear(house, 15) && clear(tank, 10) && clear(pump, 10)) {
            prop('station-house', house.x, H(house.x, house.z) - .26, house.z, 1, 1, 1, '#ffffff', yaw)
            prop('rain-tank', tank.x, H(tank.x, tank.z) - .18, tank.z, 1, 1, 1, '#ffffff')
            prop('windpump', pump.x, H(pump.x, pump.z) - .19, pump.z, 1, 1, 1, '#ffffff', yaw + .84)
          }
        }
        // Keep the banks visible through the gaps between the trees.
        const mob = mobs.some(([road, m, d]) => def.id === road && side === Math.sign(d) && Math.abs(m - s) < 13)
        const framed = def.id === 'valley' && side === -1 && (i === 28 || i === 202)
        if (!yard && !mob && (framed || rand() < (washDistance(x, z) < 93 ? .38 : .105))) {
          const tree = at(side * (framed ? 9.5 : 8.4 + rand() * 26), rand() * 5 - 2.5)
          if (clear(tree, 8) && washDistance(tree.x, tree.z) > 22) {
            const k = framed ? 1.16 : .69 + rand() * .6
            prop('ghost-gum', tree.x, H(tree.x, tree.z) - .15, tree.z, k, k, k, pick(gum, rand), framed ? yaw - Math.PI / 2 : rand() * 6.28)
          }
        }
        const groups = ford ? 2 : 4
        for (let j = 0; j < groups; j++) {
          const d = j === 0 ? 6.17 + rand() * 4.2 : 10 + rand() * (yard ? 2 : 36)
          const u = rand() * 6 - 3
          const n = 2 + Math.floor(rand() * 2.3)
          for (let b = 0; b < n; b++) {
            const a = at(side * (d + rand() * 1.3), u + (b - 1) * 1.53)
            if (!clear(a, 5.86) || mob && d < 14) continue
            const bed = washDistance(a.x, a.z) < 22
            const v = rand()
            const kind = bed || v < .11 ? 'ironstone' : v < .24 ? 'saltbush' : 'spinifex'
            const k = bed ? .24 + rand() * .43 : .72 + rand() * .67
            const ink = kind === 'saltbush' ? '#818043' : kind === 'spinifex' ? pick(straw, rand) : '#ffffff'
            prop(kind, a.x, H(a.x, a.z) - .04, a.z, k, k * (.72 + rand() * .46), k, ink, rand() * 6.28)
          }
        }
        if (i % 24 === 0 || ford && i % 4 === 0) {
          const post = at(5.33 * side, 0)
          if (!clear(post, 5.2)) continue
          const y = H(post.x, post.z)
          const h = ford ? 1.62 : .95
          prop('box', post.x, y + h / 2 - .09, post.z, .14, h, .09, '#e8dfc9', yaw)
          prop('box', post.x, y + h - .26, post.z, .15, .16, .1, '#ab392a', yaw)
        }
      }
    }
  }
}

export function kangaroos(root: THREE.Group, w: Patch['w'], H: Patch['H'], material: THREE.MeshLambertMaterial) {
  return grazingGroups(root, material, mobs.map(([road, s, d]) => ({
    s, d,
    sample: (along, off) => {
      const p = verge(w.roads.get(road)!.track, along, off)
      return w.roadNear(p.x, p.z).d < 8 ? null : { ...p, y: H(p.x, p.z) }
    },
  })))
}
