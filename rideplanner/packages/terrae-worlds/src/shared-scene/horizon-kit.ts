import { groundColour } from './ground-colour'
import { HORIZONS, type HorizonId } from '../shared/open-world/worlds/horizons'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { seeded, smoothstep, vnoise } from '@terrae/engine/scene-kit'
import { hills, ridges, peak, type BackdropLayer } from './painted-backdrop'
import type { OpenWorldApi, OpenWorldShape as Shape } from './open-world-landscape'
import type { WorldKit } from './open-world-kits'
import type { Sight } from './sight-plan'

const backdrops: Record<HorizonId, BackdropLayer[]> = {
  vietnam: [
    { r: 11300, colour: '#597ca1', haze: 0.35, height: (a) => ridges(a, 1160, 1820, 12, 35) },
    { r: 7500, colour: '#397776', haze: 0.29, height: (a) => hills(a, 590, 1320, 21, 7) },
    {
      r: 4200,
      colour: '#3c7249',
      haze: 0.21,
      height: (a) => hills(a, 280, 530, 13, 22) + 720 * Math.pow(0.5 + 0.5 * Math.cos(a * 31), 3),
    },
  ],
  nepal: [
    {
      r: 11900,
      colour: '#6584c3',
      snow: 1950,
      haze: 0.15,
      relief: 'granite',
      height: (a) => ridges(a, 2780, 2390, 18, 16) + peak(a, 0.16, 0.27, 2120) + peak(a, -1.7, 0.3, 2410),
    },
    { r: 8200, colour: '#5976a7', snow: 2130, haze: 0.25, relief: 'granite', height: (a) => ridges(a, 1320, 1650, 19, 23) },
    { r: 4700, colour: '#685d77', haze: 0.22, height: (a) => ridges(a, 440, 1030, 17, 28) },
  ],
  greece: [
    { r: 10900, colour: '#5772ab', haze: 0.33, height: (a) => hills(a, 160, 1030, 11, 19) },
    { r: 7200, colour: '#42639b', haze: 0.28, height: (a) => hills(a, -140, 600, 13, 5) },
    { r: 5100, colour: '#a37f70', haze: 0.32, height: (a) => hills(a, -312, 460, 17, 23) + peak(a, 0.53, 0.2, 345) },
  ],
  cape: [
    { r: 10500, colour: '#6d7394', haze: 0.29, height: (a) => ridges(a, 400, 1320, 9, 38) },
    {
      r: 5800,
      colour: '#836c62',
      relief: 'sandstone',
      haze: 0.17,
      height: (a) =>
        hills(a, 110, 260, 14, 9) + 1340 * (1 - smoothstep(0.19, 0.37, Math.abs(a - 0.14))) + peak(a, 0.62, 0.14, 815),
    },
  ],
  rio: [
    { r: 11000, colour: '#5887a1', haze: 0.26, height: (a) => ridges(a, 660, 1620, 15, 12) },
    { r: 7700, colour: '#387f72', haze: 0.25, height: (a) => hills(a, 180, 870, 18, 14) },
    { r: 4600, colour: '#21634c', haze: 0.24, height: (a) => hills(a, 30, 385, 15, 44) + peak(a, 0.48, 0.12, 1160, 2) },
  ],
}
const palettes: Record<HorizonId, [string, string, string, Shape, string, string]> = {
  vietnam: ['#c7da35', '#438834', '#777663', 'canopy', '#519b35', '#ff6579'],
  nepal: ['#c89a59', '#707332', '#935f49', 'forest-fir', '#365c37', '#f05687'],
  greece: ['#ecc688', '#a9ae53', '#e5c692', 'olive', '#678348', '#e52686'],
  cape: ['#d4b853', '#68762c', '#a06d52', 'parasol', '#47672b', '#f68242'],
  rio: ['#a4c742', '#257a3f', '#976458', 'palm', '#619d29', '#f83a76'],
}
function kit(id: HorizonId, base: number): WorldKit {
  const [light, dark, rock, tree, leaf] = palettes[id]
  const high = id === 'nepal',
    rice = id === 'vietnam',
    islands = id === 'greece'
  return {
    tarmac: high ? '#655758' : '#545665',
    sea: true,
    waterClass: high ? 'glacial-milky' : rice ? 'karst-blue' : 'med-turquoise',
    lakeBounds: { x0: -10600, x1: 10600, z0: 1220, z1: 4300 },
    fineWater: [{ x0: -5200, x1: -2580, z0: 1660, z1: 2670 }],
    backdrop: backdrops[id],
    backdropBase: base,
    ground(x, z, y, slope, _w, out) {
      const field = vnoise(x / 153, z / 138),
        fleck = vnoise(x / 37, z / 34)
      const alt = y - base
      const terraced = rice && alt < 760 && slope < 0.53
      const shade = terraced ? 0.27 * Math.sin(alt * 1.35) + field * 0.23 : field + 0.31 * fleck
      out
        .copy(groundColour(light))
        .lerp(groundColour(dark), smoothstep(-0.53, 0.39, shade))
        .lerp(groundColour(rock), smoothstep(0.29, 0.92, slope + 0.14 * fleck))
      if (id === 'rio') {
        const dome = Math.hypot(x + 2850, z - 2140)
        out.lerp(groundColour('#465732'), 0.77 * smoothstep(13, 61, alt))
        out.lerp(groundColour('#ac8777'), smoothstep(0.39, 1.1, slope + fleck * 0.39) * smoothstep(80, 235, alt))
        // Forest climbs the gullies around the pale granite dome.
        if (dome < 340) {
          const gully = vnoise(x / 32, z / 95)
          const bare = smoothstep(101, 194, alt + field * 51 + gully * 87)
          out.lerp(groundColour('#284f34'), (1 - bare) * (1 - smoothstep(290, 340, dome)))
          out.lerp(groundColour('#887577'), bare * 0.46)
          out.multiplyScalar(0.94 + gully * 0.23)
        }
      }
      if (id === 'cape') out.lerp(groundColour('#99565d'), smoothstep(0.38, 0.72, fleck) * 0.63)
      if (high) out.lerp(groundColour('#edf5ff'), smoothstep(1710, 2310, alt + 180 * field))
      if (islands) {
        // Pale limestone outcrops and darker, contour-following olive terraces.
        const exposed = smoothstep(0.19, 0.65, slope + fleck * 0.17)
        const grove = smoothstep(-0.2, 0.35, fleck + field * .6) * (1 - exposed)
        out.lerp(groundColour('#808645'), grove * (.42 + .15 * Math.cos(alt * .58 + field)))
        out.lerp(groundColour('#ffead6'), exposed * (.73 - .36 * smoothstep(32, 90, alt)))
      }
      if (alt < 6 && !high) out.lerp(groundColour('#ffdd9b'), 1 - smoothstep(1, 6, alt))
      out.multiplyScalar(0.94 + 0.09 * field + 0.13 * fleck)
    },
    scatter(x0, z0, size, { H, rand, w, prop }) {
      for (let j = 0; j < (islands ? 176 : 352); j++) {
        const x = x0 + rand() * size,
          z = z0 + rand() * size,
          y = H(x, z)
        if (y < base - 4 && z > 2000 && !high && j % 47 === 0)
          prop(rice ? 'llaut' : 'sailboat', x, base, z, 1.58, 1.58, 1.58, '#fffbee', j)
        if (y < base + 1 || w.roadNear(x, z).d < 26) continue
        if (id === 'rio' && z > 1700 && z < 2380 && Math.abs(x + 2930) < 330) {
          if (y >= base + 119 + 35 * vnoise(x / 91, z / 68)) continue
          const k = 5.2 + 5.95 * rand()
          for (let l = -1; l <= 1; l++) {
            const u = x + l * k * 1.82,
              v = z + Math.sin(l * j) * k
            const floor = H(u, v)
            if (floor > base && w.roadNear(u, v).d > 25)
              prop('canopy', u, floor - k * 0.29, v, k * 1.95, k * 1.23, k * 1.82, (j + l) % 3 ? '#357c36' : '#689235', j + l)
          }
          continue
        }
        if (Math.abs(H(x + 6, z) - y) > 3.4 || (high && y > base + 1200)) {
          const k = 3 + rand() * 12
          prop('crag', x, y - k * 0.31, z, k, k * 0.73, k, rock, j)
        } else if (vnoise(x / 128, z / 145) > -0.28) {
          const k = 0.74 + 0.87 * rand()
          prop(id === 'rio' && j % 4 ? 'canopy' : tree, x, y - 0.43, z, k, k * (0.8 + rand() * 0.45), k, leaf, j)
        }
      }
    },
    place() {},
  }
}
export const HORIZON_KITS = Object.fromEntries(HORIZONS.map((w) => [w.id, kit(w.id as HorizonId, w.waterLevel!)]))
type Tile = Pick<OpenWorldApi, 'w' | 'H' | 'prop' | 'rand'>
export function horizonVerge(id: HorizonId, x0: number, z0: number, size: number, { w, H, rand, prop }: Tile) {
  const [, , rock, tree, leaf, pink] = palettes[id]
  for (const { track: t } of w.roads.values())
    for (let i = 2; i < t.n - 1; i += 2) {
      if (t.x[i] < x0 || t.z[i] < z0 || t.x[i] >= x0 + size || t.z[i] >= z0 + size) continue
      const [dx, dz] = tangentAt(t, t.s[i])
      for (const side of [-1, 1]) {
        const spread = Math.sin(i / 34 + side) + Math.cos(i / 73)
        const near = side * (5.72 + rand() * 0.7),
          far = side * (9 + rand() * 8)
        const x = t.x[i] - dz * far,
          z = t.z[i] + dx * far
        const u = t.x[i] - dz * near,
          v = t.z[i] + dx * near
        const k = 0.67 + rand() * 0.84
        if (H(x, z) > w.def.waterLevel! + 0.74 && w.roadNear(x, z).d > 8.5) {
          if (id === 'greece' && spread > .36 && Math.sin(i * .29 + side * 2) > .91) {
            prop('cypress', x, H(x, z) - .35, z, .84, .75 + k * .26, .84, '#425c39', i)
          } else if (spread > 0.36) prop(tree, x, H(x, z) - 0.35, z, k, k, k, leaf, i)
          else
            prop(
              spread < -0.44 ? 'gneiss' : 'shrub',
              x,
              H(x, z) - 0.27,
              z,
              1.6 * k,
              k,
              1.46 * k,
              spread < -0.44 ? rock : id === 'greece' && i % 6 ? '#98a16a' : leaf,
              i,
            )
        }
        if (w.roadNear(u, v).d < 5.35 || H(u, v) < w.def.waterLevel! + 0.61) continue
        if (id === 'greece' && Math.cos(i * .17 + side * 2) > .94) {
          prop('flower-bush', u, H(u, v) - .12, v, k * .85, k * .65, k * .85, spread > 0 ? '#fff1db' : '#dc427b', i)
        } else if (spread < -0.65 && i % 4 === 0) prop('snow-pole', u, H(u, v), v, 1, 0.65, 1, '#f3523c', 0)
        else
          prop(
            id === 'cape' && i % 6 === 0 ? 'gorse' : 'flower-drift',
            u,
            H(u, v),
            v,
            1.29,
            k,
            1.28,
            i % 6 ? pink : '#ffcc21',
            i,
          )
      }
    }
}

const white = '#ffffff'
const architecture: Record<HorizonId, Shape> = {
  nepal: 'gompa-hall',
  greece: 'aegean-home',
  vietnam: 'rice-house',
  cape: 'cape-gable',
  rio: 'rio-sun',
}

export function horizonSight(id: HorizonId, site: Sight, { w, H, prop }: Omit<Tile, 'rand'>) {
  const { s, scene, road } = site
  const t = w.roads.get(road)!.track,
    rand = seeded(site.seed)
  const [, , rock, tree, leaf, pink] = palettes[id]
  const side = road === 'south' ? -1 : site.side
  const base = w.def.waterLevel!
  function at(u: number, v: number) {
    const m = Math.max(0, Math.min(t.total, s + u))
    const p = trackAt(t, m)
    const [dx, dz] = tangentAt(t, m)
    const x = p.x - dz * v,
      z = p.z + dx * v
    return { x, z, y: H(x, z), yaw: Math.atan2(-dz, dx), level: p.y }
  }
  function put(shape: Shape, u: number, v: number, k = 1, r = 3, ink = white, angle = 0, dy = 0) {
    if (s + u < 0 || s + u > t.total) return
    const p = at(u, v)
    if (p.y < base + 0.4 || w.roadNear(p.x, p.z).d < 5 + r * k) return
    const yaw = p.yaw + (v > 0 ? Math.PI : 0) + angle
    if (shape === 'gompa-hall' || shape === 'aegean-home' || shape.startsWith('rio-') || shape === 'rice-house') {
      // The rear half of a terrace can be a storey higher than its front.
      const tall = shape === 'gompa-hall'
      const width = (tall ? 16.8 : shape === 'aegean-home' ? 7.92 : 7.12) * k
      const depth = (tall ? 10.83 : 6.61) * k
      const floor = Math.min(H(p.x + Math.sin(yaw) * depth * 0.52, p.z + Math.cos(yaw) * depth * 0.52), p.y)
      const h = p.y - floor + 5 * k
      if (h > 6.25 * k) prop('box', p.x, p.y + dy - h * 0.5 - 0.14, p.z, width, h, depth, tall ? '#ae7046' : rock, yaw)
    }
    prop(shape, p.x, p.y + dy, p.z, k, k, k, ink, yaw)
    return true
  }
  function homes(start: number, count: number, dist: number) {
    for (let i = 0; i < count; i++) {
      const shape = id === 'rio' ? (['rio-sun', 'rio-rose', 'rio-lagoon'] as const)[i % 3] : architecture[id]
      const u = start + i * (id === 'nepal' || id === 'cape' ? 26 : 15)
      const k = 0.85 + rand() * 0.29,
        v = side * (dist + rand() * 3)
      put(shape, u, v, k, id === 'nepal' || id === 'cape' ? 10.8 : 6, white, (rand() - 0.5) * 0.24)
      if (i % 2) put('bougainvillea', u - 4, side * 7.6, 1.15, 1.5, pink)
      else put('walker', u + 4, side * 6.2, 1, 0.65, '#e98531')
    }
  }
  function span(shape: 'mantra-flags' | 'rock-gallery', u: number) {
    const p = at(u, 0)
    prop(shape, p.x, p.level, p.z, 1, 1, 1, white, p.yaw)
  }
  function orchard(shape: Shape = tree) {
    for (let i = -6; i <= 6; i++)
      for (let j = 0; j < 3; j++) put(shape, 12 * i + j * 2, side * (11 + 12 * j), 0.82 + rand() * 0.5, 3, leaf, i, -0.32)
  }
  // Set off the houses with irregular raised stone gardens and leave the
  // sea side open. Gaps frame the approach from either direction.
  for (let i = -14; i <= 14; i++) {
    const u = i * 6.32
    const front = at(u, side * 8.6)
    if (w.roadNear(front.x, front.z).d < 8 || front.y < base + 0.6) continue
    const k = 0.74 + rand() * 0.52
    if (i % 5 !== 0 && scene !== 'market') {
      prop('split-rock', front.x, front.y - 0.3, front.z, 1.56, k * (id === 'nepal' ? 2.67 : 1.5), 1.69, rock, front.yaw)
      if (i % 3) put('flower-bush', u - 1.9, side * 7.47, k * 0.82, 1.9, pink, i)
    }
    if (i % 7 === 0 && id !== 'nepal' && id !== 'greece') {
      const tropical = id === 'vietnam' || id === 'rio'
      put(tropical ? 'shade-tree' : tree, u - 2, side * 10.1, 0.94, 5, leaf, i, -0.39)
    }
  }
  if (road === 'secret' && Math.abs(s - t.total * 0.5) < 450) {
    for (let i = -4; i <= 4; i++) span('rock-gallery', i * 5.96)
    if (id === 'rio' || id === 'greece' || id === 'vietnam') {
      const p = at(-30, side * 46)
      for (const k of ['sapins-cirque', 'sapins-falls'] as const)
        prop(k, p.x, p.y - 2, p.z, 0.47, 1.29, 0.47, white, p.yaw + (side > 0 ? Math.PI : 0))
    }
  }
  switch (scene) {
    case 'stilts':
    case 'rice':
    case 'terraces':
    case 'karst':
      for (let i = -2; i <= 2; i++) {
        put('rice-steps', i * 46, side * (31 + rand() * 5), 1.17, 20, white, i * 0.58, -4)
        put('rice-steps', i * 51 - 10, side * 64, 1.5, 24)
        if (road === 'south') {
          const p = at(i * 164 + 110, 390 + rand() * 200)
          prop('karst-pillar', p.x, base - 7, p.z, 4.5, 3.7 + rand() * 2.6, 5, white, i)
        }
        put('karst-pillar', i * 98, side * (178 + rand() * 84), 3.7, 30, white, i, -23)
      }
      if (scene !== 'karst') {
        homes(-22, 2, 14)
        homes(74, 2, 15)
      }
      if (scene === 'stilts') put('rice-house', 32, -side * 17, 1.4, 7)
      break
    case 'pagoda':
    case 'stupa':
      put('pagoda', 0, side * 36, 1.1, 22)
      homes(-77, 3, 15)
      break
    case 'gompa':
    case 'chorten':
    case 'flags':
    case 'skybridge':
      for (let i = -2; i <= 2; i++) {
        if (i % 2 === 0) span('mantra-flags', i * 32)
        put('chorten', i * 24 - 8, side * 10, 0.99, 4)
        if (scene === 'gompa' || scene === 'skybridge')
          put('gompa-hall', 53 + i * 27, side * (25 + Math.abs(i) * 5), 1.23, 11)
      }
      if (scene === 'gompa' && road === 'south' && Math.abs(site.x + 3650) < 18) {
        // A footbridge to the monastery on the outcrop across the ravine.
        // The rails and walkway follow the same hanging curve.
        const a = at(39, 19)
        const x = -3520,
          z = 2006
        const dx = x - a.x,
          dz = z - a.z
        const length = Math.hypot(dx, dz),
          yaw = Math.atan2(-dz, dx)
        const end = H(x, z)
        const level = Math.max(a.y + 1, end + 0.62)
        const deck = (t: number) => level - t * (1 - t) * 23
        const cable = (t: number) => level + 9.5 - t * (1 - t) * 54
        for (const t of [0, 1]) {
          const u = a.x + dx * t,
            v = a.z + dz * t
          const foot = H(u, v)
          prop('split-rock', u, foot - 4, v, 4.3, level - foot + 4.5, 4.8, rock, yaw)
          prop('box', u, level - 1.6, v, 5, 3.8, 5.6, '#a8806b', yaw)
          for (const j of [-1, 1])
            prop('box', u - (dz / length) * 1.7 * j, level + 5, v + (dx / length) * 1.7 * j, 0.62, 11, 0.62, '#832f1f', yaw)
          prop('box', u, level + 10.1, v, 1.3, 1.05, 5.49, '#efa532', yaw)
        }
        for (let j = 0; j < 32; j++) {
          const t = (j + 0.5) / 32
          const u = a.x + dx * t,
            v = a.z + dz * t
          prop('box', u, deck(t), v, length / 32 + 0.15, 0.43, 3.28, '#965638', yaw, Math.atan(((2 * t - 1) * 23) / length))
          for (const e of [-1, 1]) {
            const b = u - (dz / length) * 1.6 * e,
              c = v + (dx / length) * 1.6 * e
            prop(
              'box',
              b,
              cable(t),
              c,
              length / 32 + 0.39,
              0.21,
              0.23,
              '#442e3c',
              yaw,
              Math.atan(((2 * t - 1) * 54) / length),
            )
            prop('box', b, (deck(t) + cable(t)) / 2, c, 0.13, cable(t) - deck(t), 0.13, '#553c31', yaw)
            prop(
              'box',
              b,
              cable(t) - 0.42,
              c,
              1.69,
              0.84,
              0.19,
              ['#e54a23', '#f9be2e', '#fffcee', '#4881be', '#228c60'][j % 5],
              yaw,
            )
          }
        }
      }
      if (scene === 'skybridge') put('bush-bridge', 0, -side * 58, 1, 46)
      break
    case 'dome':
      homes(-107, 3, 14)
      homes(-52, 2, 16)
      homes(29, 5, 16)
      homes(-98, 15, 29)
      homes(-90, 14, 48)
      homes(-87, 11, 68)
      if (road === 'south' && Math.abs(site.x + 3650) < 18) {
        const x = -3265,
          z = 2060
        prop('marble-temple', x, H(x, z) - 1, z, 2.52, 2.52, 2.52, white, 1.12)
      }
      put('blue-chapel', 0, side * 18, 1.38, 8)
      for (let i = -6; i <= 6; i++) put('bougainvillea', i * 14, side * 9.35, 0.88 + 0.55 * rand(), 1.9, pink)
      for (let i = -25; i <= 25; i++) {
        const q = at(i * 4.1, -side * 4.85)
        if (w.roadNear(q.x, q.z).id !== road || Math.abs(q.level - q.y) > 1.4) continue
        prop('box', q.x, q.level - 0.28, q.z, 4.16, 1.31, 0.61, '#fff6ed', q.yaw)
        prop('box', q.x, q.level + 0.33, q.z, 0.89, 0.73, 0.77, '#fffafa', q.yaw)
      }
      break
    case 'temple':
    case 'ruins':
      put('marble-temple', 0, side * 26, 1.24, 12)
      for (let i = -5; i <= 5; i++) put('cypress', i * 12, -side * 11, 1.13, 3, '#334d2a')
      break
    case 'sails':
      for (let i = -2; i <= 2; i++) put('windmill', i * 32, side * (20 + rand() * 9), 1.74, 7)
      break
    case 'beacon':
    case 'penguins':
    case 'wharf':
      if (id === 'cape') {
        if (scene === 'beacon') {
          if (road === 'south' && Math.abs(site.x + 3650) < 18) {
            const x = -3555,
              z = 1940
            prop('cape-light', x, H(x, z) - 1, z, 1.66, 1.66, 1.66, white, 0.7)
            for (let j = 0; j < 19; j++) {
              const u = x + 36 * Math.cos(j * 2.4),
                v = z + 29 * Math.sin(j * 2.4)
              prop('split-rock', u, H(u, v) - 4, v, 7, 9, 10, rock, j)
            }
          } else put('cape-light', 10, side * 19, 1.68, 4)
        }
        for (let i = -10; i <= 10; i++) {
          put('cape-penguin', i * 3.6, -side * (6 + rand() * 3.5), 1.23, 0.64, white, rand() * 3)
          put('gneiss', i * 7.8, -side * 12, 2.1, 2.38, rock, i, -0.44)
          const b = at(i * 6.1, -side * (14.3 + rand() * 7))
          if (w.roadNear(b.x, b.z).d > 12 && b.y > base - 2)
            prop('split-rock', b.x, b.y - 1.6, b.z, 3.5, 2.28 + rand() * 1.97, 3.4, i % 3 ? '#d9ac84' : '#846171', b.yaw)
        }
        homes(-84, 3, 17)
      } else homes(-61, 8, 15)
      break
    case 'estate':
    case 'vineyard':
      homes(-68, 5, 18)
      for (let i = -11; i <= 11; i++) for (let j = 0; j < 4; j++) put('vine-bay', 6 * i, -side * (10 + 4 * j), 1, 3)
      break
    case 'steps':
    case 'beach':
    case 'cable':
      homes(-88, 4, 16)
      homes(22, 5, 16)
      homes(-80, 11, 31)
      homes(-72, 12, 45)
      homes(-104, 13, 62)
      homes(-95, 13, 78)
      put('tile-stairs', 0, side * 13, 1.12, 9)
      for (let i = -7; i <= 7; i++) {
        put('palm', i * 12, -side * 10.4, 1.12, 3, leaf, i)
        put('umbrella', i * 12 + 4, -side * 16, 1.38, 2, i % 2 ? '#f74e43' : '#ffca28')
      }
      if (road === 'south')
        for (let i = -20; i <= 20; i++) {
          const q = at(i * 3.96, 7.24)
          if (w.roadNear(q.x, q.z).d >= 7.12) prop('wave-mosaic', q.x, q.level - 0.132, q.z, 1.054, 1, 1.04, white, q.yaw)
        }
      break
    case 'market':
      homes(-64, 6, 18)
      for (let i = -6; i <= 6; i++) {
        put('stall', i * 10, -side * 10, 1, 4, i % 2 ? '#f53846' : '#fabb22')
        put('walker', i * 10 + rand() * 4, -side * 6.3, 1, 0.66, i % 2 ? '#cc2266' : '#e3b91c', i)
      }
      break
    case 'falls':
    case 'waterfall': {
      const p = at(0, side * 52)
      if (w.roadNear(p.x, p.z).d > 39)
        for (const shape of ['sapins-cirque', 'sapins-falls'] as const)
          prop(shape, p.x, p.y - 1, p.z, 0.48, 1.69, 0.48, white, p.yaw + (side > 0 ? Math.PI : 0))
      break
    }
    case 'summit':
    case 'lookout':
    case 'tableland':
    case 'stones':
    case 'tram':
      put('col-sun', 0, side * 10, 1.5, 2)
      if (scene === 'lookout' || scene === 'tram') put('lookout', 23, side * 21, 1.73, 8)
      for (let i = -4; i <= 4; i++) put('crag', i * 30, -side * (43 + rand() * 28), 16, 2, rock, i, -6)
      break
    case 'village':
      homes(-72, 8, 18)
      break
    default:
      orchard()
  }
  if (road === 'south' && id !== 'nepal')
    for (let i = 0; i < 5; i++) {
      const p = at(57 * i - 100, 90 + 53 * i)
      if (p.y < base - 2) prop(id === 'vietnam' ? 'llaut' : 'sailboat', p.x, base, p.z, 1.5, 1.5, 1.5, white, i)
    }
}
