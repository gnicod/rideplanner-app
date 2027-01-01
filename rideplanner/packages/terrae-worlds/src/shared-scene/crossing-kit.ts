import { groundColour } from './ground-colour'
import { Color } from 'three'
import { passes, type Crossing } from '../shared/open-world/worlds/crossings'
import type { CompiledWorld } from '../shared/open-world/world-map'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { hills, ridges } from './painted-backdrop'
import { smoothstep, vnoise } from '@terrae/engine/scene-kit'
import type { Sight } from './sight-plan'
import type { OpenWorldApi, OpenWorldShape as Shape } from './open-world-landscape'
import type { WorldKit } from './open-world-kits'

type Palette = [string, Shape, Shape, string]
const landscape: Record<Crossing, [Palette, Palette]> = {
  siljan: [
    ['#87ae36', 'birch', 'falu-house', '#837976'],
    ['#e1edfb', 'snow-ghost', 'polar-cabin', '#6c93b4'],
  ],
  lyngen: [
    ['#e2eeff', 'snow-ghost', 'glass-igloo', '#9caad2'],
    ['#55804c', 'forest-fir', 'falu-house', '#627983'],
  ],
  firehole: [
    ['#7c963b', 'arolla', 'chalet', '#76726d'],
    ['#e09851', 'acacia', 'adobe', '#ad462c'],
  ],
  marches: [
    ['#95ab34', 'ash', 'field-barn', '#817057'],
    ['#908046', 'wind-larch', 'croft', '#9a4f85'],
  ],
  needles: [
    ['#ccb15d', 'olive', 'casa', '#cc9148'],
    ['#538037', 'silver-fir', 'monastery', '#ae8665'],
  ],
  cantabria: [
    ['#79984a', 'pine', 'chalet', '#868073'],
    ['#8ab247', 'orchard-elm', 'casa-red', '#617978'],
  ],
  verdon: [
    ['#cec25d', 'cypress', 'bastide', '#aa82ab'],
    ['#74a54d', 'larch', 'alpine-hut', '#968f89'],
  ],
  leman: [
    ['#688540', 'larch', 'chalet', '#848991'],
    ['#91b949', 'jura-spruce', 'comtois', '#827b78'],
  ],
  garda: [
    ['#d2bb53', 'cypress', 'casa-tall', '#ac8450'],
    ['#8ab13a', 'arolla', 'chalet', '#a19495'],
  ],
}

function crossingKit(id: Crossing): WorldKit {
  const [a, b] = landscape[id]
  const winter = id === 'lyngen' || id === 'siljan'
  const high = winter || id === 'verdon' || id === 'leman' || id === 'garda'
  const face = new Color()
  return {
    tarmac: '#55535b',
    sea: true,
    waterClass: id === 'verdon' ? 'karst-blue' : 'deep-blue',
    lakeBounds: { x0: -5300, x1: 5300, z0: 400, z1: 2900 },
    backdrop: [
      {
        r: 9500,
        haze: 0.24,
        colour: high ? '#607898' : '#887184',
        snow: high ? 1620 : undefined,
        height: (t) => ridges(t, high ? 1650 : 680, high ? 2320 : 880, 16, 5),
      },
      {
        r: 5900,
        haze: 0.23,
        colour: high ? '#435d71' : '#895843',
        snow: winter ? 854 : undefined,
        height: (t) => hills(t, 420, 910, 16, 33),
      },
    ],
    ground(x, z, y, slope, _w, out) {
      const field = vnoise(x / 147, z / 164)
      const k = smoothstep(-2010, 1980, x + 470 * field)
      out.copy(groundColour(a[0])).lerp(groundColour(b[0]), k)
      face.copy(groundColour(a[3])).lerp(groundColour(b[3]), k)
      out.lerp(face, smoothstep(0.22, 0.74, slope + field * 0.18))
      if (high) out.lerp(groundColour('#f5faff'), smoothstep(winter ? 244 : 571, winter ? 440 : 890, y + field * 71))
      out.multiplyScalar(0.94 + field * 0.16)
    },
    scatter(x0, z0, size, { H, rand, w, prop }) {
      for (let j = 0; j < 320; j++) {
        const x = x0 + rand() * size,
          z = z0 + rand() * size,
          y = H(x, z)
        if (y < -4 && j % 45 === 0) prop('sailboat', x, 0, z, 2, 2, 2, '#ffffff', j)
        if (y < 2 || w.roadNear(x, z).d < 19 || vnoise(x / 140, z / 136) < -0.34) continue
        const part = x < rand() * 1250 - 625 ? a : b
        const crag = Math.abs(H(x + 9, z) - y) > 5 || (id === 'firehole' && x > 770)
        const k = crag ? 6 + rand() * 18 : 0.92 + rand() * 0.83
        prop(
          crag ? 'crag' : part[1],
          x,
          y - k * 0.22,
          z,
          k,
          k,
          k,
          crag ? part[3] : part[1] === 'snow-ghost' ? '#ffffff' : '#44723b',
          j,
        )
      }
    },
    place() {},
  }
}
export const CROSSING_KITS = Object.fromEntries((Object.keys(passes) as Crossing[]).map((id) => [id, crossingKit(id)]))

export function crossingPlan(w: CompiledWorld, id: Crossing): Sight[] {
  const t = w.roads.get('pass')!.track
  const n = Math.ceil(t.total / 495)
  return Array.from({ length: n }, (_, i) => {
    const s = (t.total * (i + 0.5)) / n
    const { x, z } = trackAt(t, s)
    const summit = i === Math.floor(n / 2)
    return {
      road: 'pass',
      s,
      x,
      z,
      side: i % 2 ? 1 : -1,
      seed: i,
      kind: !summit && id === 'firehole' && i % 4 === 2 ? 'springs' : 'crossing',
      scene: summit ? 'summit' : i % 5 === 1 ? 'market' : i % 4 === 0 ? 'village' : 'forest',
      feature: highTram(id, i) ? 'tram' : undefined,
    }
  })
}
function highTram(id: Crossing, i: number) {
  return ['lyngen', 'garda', 'verdon', 'leman'].includes(id) && i === 6
}

export function crossingSight(id: Crossing, site: Sight, { w, H, prop }: Pick<OpenWorldApi, 'w' | 'H' | 'prop'>) {
  const t = w.roads.get('pass')!.track
  const [, tree, house, rock] = landscape[id][Number(site.x > 0)]
  const { side, scene, seed } = site
  function place(shape: Shape, u: number, v: number, k = 1, r = 3, ink = '#ffffff') {
    const s = site.s + u
    if (s < 0 || s > t.total) return
    const p = trackAt(t, s),
      [dx, dz] = tangentAt(t, s)
    const x = p.x - dz * v,
      z = p.z + dx * v,
      y = H(x, z)
    if (y < 1 || w.roadNear(x, z).d < 5 + r * k) return
    prop(shape, x, y, z, k, k, k, ink, Math.atan2(-dz, dx) + (v > 0 ? Math.PI : 0))
  }
  for (let i = -26; i <= 26; i++) {
    const e = i % 2 ? -1 : 1
    place(tree, i * 8, e * (14 + 6 * Math.cos(i * 0.44)), 1.28, 3, tree === 'snow-ghost' ? '#ffffff' : '#508236')
    place('flower-drift', i * 8, -e * 6.2, 1.4, 0.5, id === 'marches' || id === 'verdon' ? '#bf69c9' : '#ffbd35')
    if (i % 4 === 0) place('gneiss', i * 8, -side * 9, 2, 1.7, rock)
  }
  if (scene === 'summit') {
    place('col-sun', 0, -11, 2, 2)
    for (const dir of [-1, 1]) for (let i = 1; i <= 5; i++) place('snow-pole', i * dir * 8, dir * 6, 1.6, 0.38)
    return
  }
  if (id === 'marches' && Math.abs(site.s - t.total * 0.43) < 195) return
  if (scene === 'market' || scene === 'village') {
    for (let i = -3; i <= 3; i++) {
      place(house, i * 34, -32, 1, house === 'monastery' ? 22 : 14)
      if (scene === 'market') {
        place('stall', i * 13, 12, 1.12, 4, i % 2 ? '#fbb727' : '#ca354a')
        place('walker', i * 13, 7, 1, 0.6)
      }
    }
  } else if (id === 'garda' || id === 'leman') {
    for (let i = -15; i <= 15; i++) for (let j = 0; j < 5; j++) place('vine-bay', i * 6, -12 - 5 * j)
    place(id === 'garda' ? 'tower' : 'comtois', 0, 29, 1.25, 12)
  } else if (id === 'marches' || id === 'cantabria') {
    place(id === 'marches' ? 'dale-church' : 'faro', 0, -34, 1.4, 16)
    for (let i = -7; i <= 7; i++) place(id === 'marches' ? 'sheep' : 'montbeliarde', i * 12, 18 + 5 * Math.sin(i), 1.25)
  } else if (id === 'siljan' || id === 'lyngen') {
    for (let i = -5; i <= 5; i++) place('reindeer', i * 14, -18 + 6 * Math.cos(i), 1.24)
    place(seed % 3 ? 'lavvu' : 'glass-igloo', 0, 22, 1.4, 9)
  } else {
    for (let i = -3; i <= 3; i++) place(id === 'firehole' ? 'hoodoo' : 'karst-pillar', i * 56, -86, 1.87, 32, rock)
    if (id === 'verdon' || id === 'needles') place('monastery', 0, 53, 1.16, 29)
  }
}
