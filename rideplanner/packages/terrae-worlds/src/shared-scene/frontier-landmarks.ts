import type { OpenWorldApi } from './open-world-landscape'
import { STEP_M } from '../shared/open-world/world-map'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { HOT_SPRINGS } from './geothermal'
import { vnoise } from '@terrae/engine/scene-kit'
import { vinePose } from '@terrae/engine/scene-kit'

type TileApi = Pick<OpenWorldApi, 'w' | 'H' | 'prop' | 'rand'>

export const TUSCAN_AQUEDUCT_M = 4312

// Keep the churchyard, lodge and aqueduct clear of roadside trees.
export function frontierClearing(id: string, road: string, s: number) {
  if (road !== 'south') return false
  if (id === 'tuscany') return Math.abs(s - TUSCAN_AQUEDUCT_M) < 10
  if (id === 'norway') return s > 4390 && s < 4540
  if (id === 'rockies') return s > 4910 && s < 5050
  return false
}

function fishingHut(prop: TileApi['prop'], x: number, base: number, z: number) {
  prop('barn', x, base + 1.06, z + 6, 1, 1, 1, '#bb382a', 0)
  // Boarded facade, white corner trim and two inset windows on the land side.
  prop('box', x, base + 3.6, z + 2.25, 10.1, 4.65, .25, '#b32d25')
  for (const sign of [-1, 1]) {
    prop('box', x + sign * 4.94, base + 3.5, z + 2.1, .24, 4.85, .24, '#ffe6c4')
    prop('box', x + sign * 2.6, base + 3.95, z + 2.04, 1.87, 2.18, .16, '#fff3d4')
    prop('box', x + sign * 2.6, base + 3.95, z + 1.93, 1.53, 1.85, .12, '#24465c')
    prop('box', x + sign * 2.6, base + 3.95, z + 1.84, .1, 1.89, .09, '#fff3d4')
    // The gable is what a rider sees approaching along the bank.
    const wall = x + sign * 5.13
    prop('box', wall, base + 3.58, z + 6, .16, 4.7, 7.24, '#aa3023')
    prop('box', wall + sign * .12, base + 3.52, z + 9.5, .15, 4.82, .22, '#f3e7d4')
    prop('box', wall + sign * .13, base + 4.01, z + 6, .18, 2.3, 1.96, '#fff0d9')
    prop('box', wall + sign * .24, base + 4.01, z + 6, .09, 1.96, 1.62, '#2c495b')
    prop('box', wall + sign * .30, base + 4.01, z + 6, .09, 1.99, .12, '#ffefdf')
    prop('box', wall + sign * .31, base + 4.27, z + 6, .09, .12, 1.8, '#ffefdf')
  }
}

// Keep each group in its anchor tile. The same landmarks are seen from both
// directions and the tile's seeded random stream survives a return visit.
export function frontierTile(x0: number, z0: number, size: number, { w, H, prop, rand }: TileApi) {
  const owns = (x: number, z: number) => x >= x0 && x < x0 + size && z >= z0 && z < z0 + size
  const id = w.def.id
  if (id === 'norway' || id === 'rockies') {
    const water = w.def.waterLevel!
    // Pine stands follow hollows in the rock, with windows onto the water.
    // These are 18-triangle silhouettes. Detailed trees own the road edge.
    for (let j = 0; j < 52; j++) {
      const cx = x0 + rand() * size
      const cz = z0 + rand() * size
      if (vnoise(cx / 113, cz / 95) < -.13) continue
      for (let k = 0; k < 18; k++) {
        const x = cx + rand() * 74 - 37
        const z = cz + rand() * 58 - 29
        const y = H(x, z)
        if (y < water + 14 || y > water + (z < -5000 ? 845 : 336) || w.roadNear(x, z).d < 34) continue
        if (Math.abs(H(x + 4, z) - y) + Math.abs(H(x, z + 4) - y) > 4) continue
        const r = .55 + rand() * .85
        prop('forest-fir', x, y - .4, z, r, r * (.82 + rand() * .41), r, k % 3 ? '#25604d' : '#507338', k)
      }
    }
    const shore = w.roads.get('south')!.track
    for (let i = 65; i < shore.n; i += 54) {
      const x = shore.x[i]
      const z = shore.z[i] + 113 + 57 * Math.cos(i)
      if (!owns(x, z) || H(x, z) > water - 4) continue
      prop('sailboat', x, water, z, 2.15, 2.15, 2.15, '#ffffff', rand() * 6)
    }
    // Locate the end of each timber landing from the actual carved bank.
    // Chainage on the southern road, in metres from the port.
    const landings = id === 'norway' ? [1996, 2100, 2332, 2460, 2504, 2624, 2720, 4444, 4468, 4504] : [2428, 2596, 2668, 5000]
    for (let m = 460; m < shore.total; m += 716) {
      if (m < 1800 || m > 2840) landings.push(m)
    }
    for (const m of landings) {
      const i = Math.round(m / STEP_M)
      if (i >= shore.n) continue
      const x = shore.x[i]
      const bank = shore.z[i]
      if (!owns(x, bank)) continue
      let z = bank + 20
      while (z < bank + 150 && H(x, z) > water + .5) z += 2
      if (z >= bank + 150 || H(x, z + 14) > water - 1 || w.roadNear(x, z).d < 17) continue
      const width = id === 'norway' ? 12 : 3
      prop('box', x, water + .85, z + 8, width, .44, 21, '#a27853')
      for (const sign of [-1, 1]) for (let k = 0; k < 5; k++) {
        const pz = z + 4.4 * k
        const px = x + sign * (width / 2 - .3)
        const depth = Math.max(1, water - H(px, pz) + 2)
        prop('box', px, water + 1.4 - depth / 2, pz, .42, depth, .42, '#583c32')
      }
      if (id === 'norway') fishingHut(prop, x, water, z)
    }
    if (id === 'rockies') {
      // The main lodge and its two cabins occupy the flat on the inside
      // of the lake bend. Leave the opposite bank open to the peaks.
      if (owns(-814, 1862)) {
        prop('aiguilles-refuge', -814, H(-814, 1862) - .2, 1862, 1.65, 1.65, 1.65, '#fff3de', -.53)
        for (const [x, z] of [[-841, 1851], [-794, 1882]]) {
          prop('chalet', x, H(x, z) - .28, z, 1.1, 1.1, 1.1, '#ffffff', -.56)
        }
        for (const [x, z, k] of [[-864, 1844, 1.7], [-855, 1842, 1.1], [-849, 1839, 1.5],
          [-832, 1841, 1.8], [-810, 1840, 1.4], [-788, 1867, 1.45], [-780, 1872, 1.05]]) {
          prop('silver-fir', x, H(x, z) - .38, z, k, k, k, '#284e3e', x)
        }
      }
      for (const [x, z] of [[-3192, 2303], [-3145, 2301], [-2697, 2240], [-1230, 1890], [1270, 2040]]) {
        if (!owns(x, z) || w.roadNear(x, z).d < 21 || H(x, z) < water + 4) continue
        const base = H(x, z)
        prop('box', x, base - 2.85, z, 10.1, 5, 9.3, '#725746', .44)
        prop('chalet', x, base - .48, z, 1.18, 1.23, 1.18, '#fff1cb', .44)
      }
    }
    if (id === 'norway') {
      if (owns(-1178, 1509)) {
        prop('alpage-chapel', -1178, H(-1178, 1509) - .28, 1509, 1.18, 1.22, 1.18, '#ffffff', -.46)
        // The upper row faces the lane. Timber posts take the downhill
        // edge of the deck while the roofline clears the wharf below.
        for (const [x, z] of [[-1196, 1549], [-1172, 1560]]) {
          const deck = H(x, z - 5)
          prop('box', x, deck - .22, z, 11.6, .44, 9.2, '#9d714c')
          for (const dx of [-5, 0, 5]) for (const dz of [-4, 0, 4]) {
            const depth = Math.max(.5, deck - H(x + dx, z + dz) + .5)
            prop('box', x + dx, deck - depth / 2, z + dz, .44, depth, .44, '#633a29')
          }
          fishingHut(prop, x, deck - 1.06, z - 6)
        }
        for (const [x, z, k] of [[-1232, 1501, 1.37], [-1228, 1499, .88], [-1198, 1502, .95],
          [-1193, 1504, .72], [-1172, 1497, 1.45], [-1167, 1516, .81], [-1122, 1537, .78]]) {
          prop('silver-fir', x, H(x, z) - .3, z, k, k, k, '#316447', z)
        }
        for (const [x, z, yaw] of [[-1212, 1504, -.18], [-1156, 1520, -.45], [-1141, 1529, -.36]]) {
          const y = H(x, z)
          prop('box', x, y - 2.45, z, 8.6, 4.5, 6.6, '#82746c', yaw)
          prop('cottage', x, y - .25, z, 1, 1, 1, '#ffffff', yaw)
        }
      }
      if (owns(-1000, 1610)) {
        prop('faro', -1000, H(-1000, 1610) - .35, 1610, 1.6, 1.85, 1.6, '#ffffff', -.36)
      }
      for (const [x, z, yaw] of [[-2910, 1640, -0.5], [1370, 1780, .35], [-1530, -1740, .2]]) {
        if (!owns(x, z)) continue
        const base = Math.min(H(x, z), H(x + 36 * Math.sin(yaw), z + 36 * Math.cos(yaw))) - 2
        for (const shape of ['sapins-cirque', 'sapins-falls'] as const) {
          prop(shape, x, base, z, 1.65, 2.45, 1.65, '#ffffff', yaw)
        }
      }
    }
  }
  if (id === 'iceland') {
    for (const [x, z, rx, rz] of HOT_SPRINGS) {
      if (!owns(x, z)) continue
      prop('spring-pool', x, H(x, z), z, rx, 1, rz, '#ffffff')
      for (let j = 0; j < 19; j++) {
        const a = j * 2.4
        const px = x + rx * Math.sin(a)
        const pz = z + rz * Math.cos(a)
        if (w.roadNear(px, pz).d < 13) continue
        const r = 1.8 + .8 * Math.cos(j)
        prop('gneiss', px, H(px, pz), pz, r, r * .59, r * .85, j % 4 ? '#c28e63' : '#51464d', a)
      }
    }
    // The lee of the headland is grazing land. Space individual sheep
    // across the shelf and check the slope under their feet.
    for (const [x, z] of [[-3820, 2639], [-3625, 2671], [-3567, 2646], [-3170, 2440]]) {
      if (!owns(x, z)) continue
      for (let i = 0; i < 7; i++) {
        const px = x + (i % 4) * 3.9 + rand() * 1.6
        const pz = z - Math.floor(i / 4) * 4 - 3 * rand()
        const y = H(px, pz)
        if (w.roadNear(px, pz).d < 8 || Math.abs(H(px + 1.3, pz) - y) + Math.abs(H(px, pz + 1.3) - y) > .45) continue
        const k = .94 + .42 * rand()
        prop('sheep', px, y, pz, k, k, k, '#ffffff', rand() * 6)
      }
    }
    // Sea stacks, and fans of columnar basalt with a broken, mossy rim.
    for (const [x, z, h] of [[-3600, 2755, 15], [-3340, 2850, 49], [-3200, 3010, 76], [-2980, 2130, 34],
      [-1830, 2311, 32], [-1660, 2450, 18], [910, 2830, 65], [1910, -1060, 57]]) {
      if (!owns(x, z)) continue
      for (let j = -10; j <= 10; j++) {
        const px = x + j * 4
        const pz = z + Math.sin(j * .4) * 9
        if (w.roadNear(px, pz).d < 17) continue
        const top = h * (1 - Math.abs(j) * .074) * (.8 + .35 * rand())
        const base = H(px, pz)
        prop('basalt-column', px, base, pz, 3.6, top + Math.max(0, -base), 6, j % 3 ? '#444358' : '#595765', j * .14)
      }
    }
  }
  if (id === 'utah') {
    // Two sandstone fins with a weathered crown spanning the gap.
    for (const [x, z, yaw] of [[-2770, 2452, 1.14], [3220, -520, .44]]) {
      if (!owns(x, z)) continue
      const floor = H(x, z)
      prop('sandstone-arch', x, floor, z, 1, 1, 1, '#c5592f', yaw)
      for (const u of [-39, 39]) {
        const px = x + u * Math.cos(yaw)
        const pz = z - u * Math.sin(yaw)
        prop('crag', px, H(px, pz), pz, 14, 21, 16, '#ae492c', yaw)
      }
    }
    for (const [x, z, width, h] of [[-2980, 2110, 51, 82], [-2540, 2170, 98, 148],
      [-2260, 2050, 141, 215], [-1870, 3030, 176, 160], [-1570, 3140, 220, 224],
      [-1448, 2366, 17, 48], [-1429, 2363, 13, 36], [-1385, 2405, 16, 58], [-1362, 2391, 12, 44],
      [-1300, 2294, 33, 112], [-786, 1790, 30, 95], [446, 2076, 36, 124], [1650, 1260, 26, 91]]) {
      if (!owns(x, z)) continue
      const base = H(x, z)
      prop('butte', x, base - Math.min(13, h * .12), z, width, h, width * .74, '#b95039', .4)
      if (width < 20) {
        prop('crag', x, base - 1, z, width, h * .37, width * .93, '#bd5934', .87)
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = x0 + rand() * size
      const z = z0 + rand() * size
      const width = 29 + rand() * 39
      if (w.roadNear(x, z).d < width * 1.6 + 9) continue
      const h = width * (.72 + rand() * 1.73)
      prop('butte', x, H(x, z) - 3, z, width, h, width * .74, '#b95039', rand() * 6)
    }
  }
  if (id === 'tuscany') {
    // A level arcade across a curved road. Its middle opening follows the
    // local tangent and all bays share a cornice and two half-piers.
    const t = w.roads.get('south')!.track
    const p = trackAt(t, TUSCAN_AQUEDUCT_M)
    if (owns(p.x, p.z)) {
      const [tx, tz] = tangentAt(t, TUSCAN_AQUEDUCT_M)
      for (let i = -5; i <= 5; i++) {
        const d = i * 19
        prop('roman-bay', p.x - tz * d, p.y - .3, p.z + tx * d, 1, 1, 1, '#ffffff', Math.atan2(-tx, -tz))
      }
    }
    for (const [x, z] of [[-2650, 1680], [-1310, 2100], [1190, -1540], [3540, -2820], [-4090, -1200]]) {
      if (!owns(x, z)) continue
      prop('campanile', x, H(x, z) - .55, z, 1.32, 1.48, 1.32, '#ffffff', .3)
      for (const dx of [-39, -22, -9, 14, 33]) {
        const pz = z + dx * .32 + (dx % 3) * 7
        if (w.roadNear(x + dx, pz).d > 17) prop('bastide', x + dx, H(x + dx, pz) - .6, pz, 1, 1, 1, '#ffffff', -.3)
      }
    }
    // Closely spaced plots turn with the hillside under the campanile.
    for (const [x, z, angle] of [[-2845, 1594, -.4], [-2770, 1624, -.48], [-2690, 1689, -.32],
      [-2640, 1750, -.54], [-2200, 2130, -.4], [-1080, 2140, .4]]) {
      if (!owns(x, z)) continue
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      for (let row = 0; row < 10; row++) for (let bay = 0; bay < 12; bay++) {
        const px = x + bay * 6 * c + row * 3.6 * s
        const pz = z - bay * 6 * s + row * 3.6 * c
        if (w.roadNear(px, pz).d < 9 || Math.hypot(px + 2650, pz - 1680) < 33) continue
        const pose = vinePose(px, pz, angle, H)
        if (pose) prop('vine-bay', px, pose.y, pz, pose.scale, 1.1, 1, row % 3 ? '#52642a' : '#77903a', angle, pose.tilt)
      }
    }
    for (let j = 0; j < 3; j++) {
      const x = x0 + rand() * size
      const z = z0 + rand() * size
      for (let row = 0; row < 7; row++) for (let bay = 0; bay < 9; bay++) {
        const px = x + bay * 6
        const pz = z + row * 3.8
        if (w.roadNear(px, pz).d < 15) continue
        const pose = vinePose(px, pz, 0, H)
        if (pose) prop('vine-bay', px, pose.y, pz, pose.scale, 1, 1, row % 3 ? '#657835' : '#869345', 0, pose.tilt)
      }
    }
  }
}

type Site = { x: number; y: number; z: number }

/** Dress an eight metre stretch, using the road frame and clearance
 * predicate shared with the rest of the open-world countryside. */
export function frontierVerge(
  id: string, road: string, i: number, yaw: number,
  at: (offset: number, along?: number) => Site, clear: (p: Site, d: number) => boolean,
  prop: TileApi['prop'], rand: TileApi['rand'], clearing: boolean,
) {
  const centre = at(0)
  const dry = id === 'utah'
  const ice = id === 'iceland'
  const italy = id === 'tuscany'
  const canada = id === 'rockies'
  const shore = (canada || id === 'norway') && road === 'south'
  const side = i % 4 === 0 ? 1 : -1
  const drift = Math.sin(i * .072 + centre.z / 157) + Math.cos(i * .21 + centre.x / 34)
  const mass = drift > -.2
  // Gold grasses in dry washes and groups of lupines in the north.
  for (const sign of [-1, 1]) {
    const ink = dry ? '#e5ab37' : ice ? '#a486ec' : italy ? '#ed6638' : sign > 0 ? '#ffcf51' : '#db80bf'
    const count = clearing ? 4 : mass && sign === side ? 3 : 1
    for (let j = 0; j < count; j++) {
      const d = (italy ? 4.65 : 5.36) + j * 1.23 + rand() * 1.8
      const p = at(sign * d, rand() * 7 - 3.5)
      if (clear(p, italy ? 4.45 : 5.25)) {
        const height = (clearing ? 1.42 : mass ? .85 : .53) + rand() * .54
        prop('flower-drift', p.x, p.y - .04, p.z, 1.24, height, 1, mass || clearing ? ink : '#b5a44c', yaw + rand() * .22)
      }
    }
  }

  if (italy) {
    if (clearing) return
    // Space olive groves beyond the cypresses, clear of the village vines.
    if (i % 6 === 0 && (road === 'south' || road === 'grove' || road === 'north')) {
      const sign = road === 'south' && centre.x < -2450 ? 1 : Math.sin(i / 105) > 0 ? 1 : -1
      if (Math.cos(i / 77) < -.15 && centre.x > -2450) return
      for (let j = 0; j < 9; j += 3) {
        const a = at(sign * (11 + j * 4.5))
        if (!clear(a, 11)) continue
        prop('olive', a.x, a.y - .25, a.z, 1.08, 1, 1.08, '#738a47', yaw)
      }
    }
    return
  }

  if (ice || dry) {
    if (mass) {
      const p = at(side * (9 + rand() * 8))
      if (clear(p, 8.5)) prop(dry ? 'ironstone' : 'basalt', p.x, p.y - .16, p.z, 2.5, 1.1 + rand() * 2.8, 2.2, dry ? '#b54b2b' : '#423d51', yaw + rand() * 6)
    }
    if (dry) {
      for (let k = 0; k < (mass ? 4 : 1); k++) {
        const a = at(side * (6.7 + rand() * 7), rand() * 8 - 4)
        if (clear(a, 6.3)) prop('spinifex', a.x, a.y - .08, a.z, 1.42, 1.34, 1.42, '#cdad5b', yaw + k)
      }
    } else if (i % 56 === 0) {
      for (let k = 0; k < 7; k++) {
        const a = at(-(8 + rand() * 16), rand() * 30 - 15)
        if (clear(a, 7) && Math.abs(a.y - centre.y) < 3.5) prop('sheep', a.x, a.y, a.z, 1.28, 1.28, 1.28, '#ffffff', rand() * 6)
      }
    }
    return
  }

  // Tall trees on the landward bank, with a much lower strip of
  // exposed rock on the shore. Interrupt the canopy at open meadows.
  if (!clearing && drift > -.85) {
    const p = at((shore ? -1 : side) * (12 + rand() * 16), rand() * 7 - 3.5)
    if (clear(p, 11) && Math.abs(p.y - centre.y) < 9) {
      const gold = canada && Math.sin(i / 17) > -.15
      const r = .84 + rand() * .73
      prop(gold ? 'wind-larch' : i % 10 === 0 ? 'silver-fir' : 'fir', p.x, p.y - .45, p.z, r, r * 1.15, r, gold ? '#efa936' : '#356842', yaw + rand() * 6)
    }
  }
  if (mass || shore) {
    const p = at(side * (7.2 + rand() * 4))
    const r = .85 + rand() * 1.9
    if (clear(p, 5 + r * 1.4)) prop('gneiss', p.x, p.y - .2, p.z, r * 1.34, r * 1.32, r, i % 6 ? '#837e74' : '#9a9392', yaw + rand() * 6)
  }
}
