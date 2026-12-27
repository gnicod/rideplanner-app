import type { LivingRegion } from '../shared/open-world/living-worlds'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { both, cream, gold, ink, Stage, wood, type Vec } from './living-stage'
import { flight } from './living-sky'
import { lanternArch } from './living-festivals'
import { regionalArch } from './living-portals'

export const journeys = {
  catalunya: 'balcony',
  jura: 'fir',
  alps: 'suspension',
  ardennes: 'abbey',
  dales: 'abbey',
  outback: 'redrock',
  canaries: 'lava',
  provence: 'abbey',
  japan: 'bamboo',
  dolomites: 'balcony',
  atlantic: 'reef',
  pyrenees: 'fir',
  cappadocia: 'redrock',
  norway: 'fir',
  iceland: 'lava',
  tuscany: 'abbey',
  rockies: 'fir',
  utah: 'redrock',
  asturias: 'balcony',
  china: 'fortress',
  mexico: 'sun',
  peru: 'suspension',
  bali: 'bamboo',
  patagonia: 'suspension',
  newzealand: 'fir',
  lapland: 'ice',
  jordan: 'redrock',
  egypt: 'temple',
  sweden: 'ice',
  scotland: 'balcony',
  vietnam: 'bamboo',
  nepal: 'suspension',
  greece: 'reef',
  cape: 'balcony',
  ardennaise: 'fir',
  flandrienne: 'abbey',
  rio: 'coast',
} as const satisfies Record<LivingRegion, string>

const villages = new Set([
  'tea',
  'cafe',
  'market',
  'wine',
  'fruit',
  'cheese',
  'rice',
  'fish',
  'berries',
  'cider',
  'boules',
  'play',
])
export function waysideDetail(g: Stage) {
  const { kind, region, seed } = g.site
  if (region === 'jura' && g.site.road === 'poupet' && kind === 'paragliders') return
  const road = journeys[region]
  const winter = g.season === 'winter'
  const east = ['china', 'bali', 'vietnam', 'japan', 'nepal'].includes(region)
  const cold = ['ardennaise', 'flandrienne', 'scotland', 'dales', 'jura', 'alps', 'rockies', 'sweden', 'norway', 'lapland', 'iceland'].includes(
    region,
  )
  if (villages.has(kind)) {
    const house = east ? 'tea-room' : cold ? (seed % 2 ? 'boathouse' : 'croft-shop') : 'trattoria'
    for (const side of g.big ? [1] : both) {
      const u = side * (8 + (seed % 5)),
        v = 10
      const y = g.land(u, v, 3)
      if (y === null) continue
      g.model(house, u, y, v, 0.84 + (seed % 13) / 52, side * 0.26)
      g.footprint(u, v, 3)
      g.footprint(u, v - 2, 1.4, true)
    }
  }
  if (g.site.scale === 'rare' || g.site.scale === 'festival' || kind === 'horses') return
  const tree = winter && cold ? 'spruce-snow' : g.season === 'spring' && !cold ? 'judas' : cold ? 'cedar' : 'fig'
  if (!['redrock', 'temple', 'lava'].includes(road))
    for (const side of both) {
      const u = side * (13 + (seed % 6)),
        v = -8.76
      const h = g.land(u, v, 2.4)
      if (h === null) continue
      g.model(tree, u, h, v, 0.8 + (seed % 8) * 0.047, (side * seed) % 6)
      g.footprint(u, v, 2.3)
    }
  if (!g.big && (kind === 'play' || kind === 'cafe' || kind === 'market')) lanternArch(g)
}

// Fit every rib to its own station. This keeps the portal centred on the
// rider through a bend, instead of cutting the corner with a long box.
export function journeyPassage(g: Stage) {
  const p = g.site,
    road = g.w.roads.get(p.road)!,
    theme = journeys[p.region]
  const tunnel = ['reef', 'temple', 'lava'].includes(theme)
  const width = (road.def.half ?? 3.2) + 3.42
  const stone =
    theme === 'lava'
      ? '#493949'
      : theme === 'temple'
        ? '#925431'
        : theme === 'reef'
          ? '#075273'
          : '#626179'
  const source = (u: number) => {
    const at = p.s + u
    const c = trackAt(road.track, at)
    const [dx, dz] = tangentAt(road.track, at)
    const point = (v: number, h: number): Vec => {
      const a = g.local(c.x - dz * v, c.z + dx * v)
      return [a.u, c.y - p.y + h, a.v]
    }
    const safe = (v: number, r: number) => {
      const x = c.x - dz * v,
        z = c.z + dx * v
      const near = g.w.roadNear(x, z)
      return near.d > (g.w.roads.get(near.id)?.def.half ?? 3.2) + r + 0.75
    }
    return { point, safe, at }
  }
  // Each cross section sweeps between two terrain samples. The deck is
  // always the original carriageway and the lamp remains on the bike.
  const length = theme === 'fortress' ? 12 : theme === 'suspension' ? 60 : 42
  const n = length / 6
  let bays = 0
  for (let j = -n; j <= n; j++) {
    const { point, safe, at } = source(6 * j)
    if (at < 10 || at > road.track.total - 10) continue
    const next = source(6 * j + 6)
    const variation = Math.sin(j * 13.8 + (p.seed % 41))
    if (theme === 'redrock' || theme === 'abbey' || theme === 'sun') {
      if (regionalArch(g, point, safe, width, j, variation)) bays++
      continue
    }
    const span = j < n && next.at <= road.track.total - 10
    const height = theme === 'fortress' ? 8.55 : 9.1
    const atTop = (v: number) => point(v, height)
    const shell = (v: number, h: number, v2: number, h2: number, col: string) => {
      const a = point(v, h),
        b = point(v2, h2),
        c = next.point(v, h),
        d = next.point(v2, h2)
      g.tri(a, b, d, col)
      g.tri(d, c, a, col)
    }
    // Close the section at both mouths. Carry the masonry down into the
    // bank and cap the wall returns so neither approach sees a thin plane.
    if (tunnel && Math.abs(j) === n) {
      const surround =
        theme === 'reef' ? '#2b8e9d' : theme === 'temple' ? '#cb8950' : theme === 'lava' ? '#694e50' : '#8b909e'
      const trim = theme === 'reef' ? '#5affec' : theme === 'temple' ? gold : theme === 'lava' ? '#ed5928' : cream
      g.bar(atTop(-width * 1.53), atTop(width * 1.53), 2.45, surround, 2.25)
      g.bar(point(-width * 1.58, height + 1.24), point(width * 1.58, height + 1.24), 2.73, stone, 0.4)
      for (const sign of both) {
        const end = sign * width
        if (!safe(end, 1.66)) continue
        const base = point(end * 1.25, 0)
        base[1] = Math.min(base[1], g.ground(base[0], base[2])) - 2
        g.bar(base, atTop(end * 1.25), width * 0.54, surround, 2.1)
        g.bar(point(end, 5.25), atTop(end * 0.43), 1.96, surround, 1.52)
        g.glow = 0.86
        g.bar(point(end * 0.94, -0.62), point(end * 0.94, 5.28), 0.23, trim, 2.38)
        g.bar(point(end * 0.94, 5.22), point(end * 0.49, 8.05), 0.22, trim, 2.38)
        g.bar(point(end * 0.49, 8.05), point(0, 8.05), 2.38, trim, 0.22)
        g.glow = 0
      }
    }
    if (tunnel && span) {
      if (theme === 'reef') g.glow = 0.58
      shell(-width, height, width, height, theme === 'reef' ? '#177e97' : stone)
      if (theme === 'reef') {
        g.motion(0.55, 0.21, 0.33, 1.38, j)
        g.glow = 0.94
        for (let l = -3; l <= 3; l++) {
          const v = l * 1.72
          const a = point(v, height - 0.35)
          g.tri(a, next.point(v + variation, height - 0.35), next.point(v + variation + 0.22, height - 0.35), '#68e2df')
          g.tri(a, point(v + 0.19, height - 0.35), next.point(v - 1.71 + variation, height - 0.35), '#45a9ca')
        }
        g.motion()
        g.glow = 0
      }
    }
    if (theme === 'fortress') {
      g.bar(atTop(-width - 4), atTop(width + 4), 6.1, '#646875', 3.3)
      if (j === 0) g.model('watch-pavilion', 0, 10, 0, 2.8)
      for (let i = -5; i <= 5; i++) {
        const [u, h, v] = point(i * 2, 10.64)
        g.box(u, h, v, 1.45, 1.53, 1.45, '#9b9383')
      }
    }
    for (const side of both) {
      const offset = side * width
      if (!safe(offset, 1.66)) continue
      const [x, y, z] = point(offset, 0)
      const floor = Math.min(g.ground(x, z), y)
      bays++
      if (theme === 'suspension') {
        if (span) shell(side * (width - 2.8), -0.22, offset * 0.76, -0.22, '#4b3835')
        const tower = Math.abs(j) === n - 2
        const v = side * (width - 1.6)
        const cable = (i: number) => 3.7 + 14 * Math.min(1, (i / (n - 2)) ** 2)
        if (tower) {
          g.bar(point(v, -2), point(v, 19), 1.2, '#67473c')
          if (side === 1) g.bar(point(-v, 17), point(v, 17), 1.32, '#af5a34')
          g.glow = 1.2
          g.oval(...point(v, 19.1), 0.29, 0.49, 0.29, gold)
          g.glow = 0
        }
        if (span && next.safe(v, 0.33)) {
          g.bar(point(v, -0.47), next.point(v, -0.47), 1.83, '#653c2d', 0.88)
          g.bar(point(v, 1.18), next.point(v, 1.18), 0.16, wood)
          g.bar(point(v, cable(j)), next.point(v, cable(j + 1)), 0.22, ink)
          g.bar(point(v, 0.02), point(v, cable(j)), 0.085, ink)
          // Cable clamps at every hanger and cross braces under the rail.
          g.bar(point(v,cable(j)-.21),point(v,cable(j)+.11),.33,g.a)
          if (j%2===0) {
            g.bar(point(v,.14),next.point(v,1.1),.115,wood)
            g.bar(point(v,1.1),next.point(v,.14),.115,wood)
          }
          for (let l = 0; l < 4; l++) {
            const start = source(6 * j + l * 1.5)
            g.motion(0.07, 0.14, 0.12, 2.4, j + l)
            g.tri(
              start.point(v, 1.17),
              source(6 * j + l * 1.5 + 1.29).point(v, 1.17),
              start.point(v, 0.19),
              [g.a, g.b, cream, '#df4434'][(j + 12 + l) % 4],
            )
            g.motion()
          }
        }
        continue
      }
      if (theme === 'ice') {
        if (span && next.safe(offset, 1)) {
          shell(side * (width - 2.8), -0.17, offset * 3, -0.17, j % 2 ? '#93cee4' : '#aeddea')
          g.bar(point(offset * 0.89, -0.06), next.point(offset * 1.82, -0.06), 0.07, cream)
        }
        if (j % 4 === 0) g.model('frost', x + side * 1.4, floor, z, 0.45 + 0.12 * variation)
        g.glow = 0.84
        g.oval(x, y + 0.31, z, 0.29, 0.62, 0.34, '#84f7ff')
        g.glow = 0
        continue
      }
      if (theme === 'bamboo' || theme === 'fir') {
        const tree = theme === 'bamboo' ? 'fig' : g.season === 'winter' ? 'spruce-snow' : 'cedar'
        if (j % (theme === 'bamboo' ? 6 : 5) === 0 && safe(offset * 1.58, 4.4) && (theme === 'fir' || j !== 0)) {
          const [tx, , tz] = point(offset * 1.58, 0)
          const base = g.land(tx, tz, 2)
          if (base !== null && Math.abs(base - y) < 3) g.model(tree, tx, base, tz, 1.22 + 0.16 * variation, j)
        }
        for (let i = -1; i <= 1; i++) {
          if (theme === 'bamboo') {
            // Stagger the culms, lean the tallest over the road and put
            // sprays of individual leaves at different nodes on each stalk.
            const seed = j * 17.16 + i * 2.35 + side + (p.seed % 61)
            const a = source(6 * j + i * 1.79 + 0.4 * Math.cos(seed))
            const h = 11 + 2.75 * Math.cos(seed * 3.2)
            const lean = 1.56 + 1.32 * Math.sin(seed)
            const stalk = (t: number) => a.point(offset + side * (0.8 - lean * t), t * h)
            const ink = Math.cos(seed) > 0 ? '#859948' : '#4d7630'
            g.bar(stalk(-0.15), stalk(1), 0.213, ink)
            for (let k = 1; k <= 5; k++) {
              const [u, h0, v] = stalk(k / 6)
              g.tri([u - 0.17, h0, v], [u + 0.17, h0, v], [u, h0 + 0.19, v + 0.19], '#bfd383')
              g.tri([u, h0, v - 0.17], [u, h0, v + 0.17], [u + 0.19, h0 + 0.19, v], '#bfd383')
            }
            g.motion(0.09, 0.08, 0.14, 1.6, seed)
            const tint = g.season === 'autumn' ? '#dd982e' : i === 1 ? '#92b638' : '#39724a'
            for (let k = 0; k < 3; k++) {
              const [u, level, v] = stalk(1 - 0.17 * k)
              const angle = seed + k * 2.7
              const tip: Vec = [u + 1.24 * Math.cos(angle), level + 0.65, v + 1.24 * Math.sin(angle)]
              g.tri([u, level, v], [u + 0.05, level + 0.095, v + 0.035], tip, ink)
              for (let leaf = -2; leaf <= 2; leaf++) {
                const th = angle + leaf * 0.54
                const dx = Math.cos(th),
                  dz = Math.sin(th)
                g.tri(
                  tip,
                  [tip[0] + dx * 0.77 - dz * 0.36, tip[1] + 0.27, tip[2] + dz * 0.77 + dx * 0.36],
                  [tip[0] + dx * 1.6, tip[1] - 0.5 + 0.5 * Math.sin(th), tip[2] + dz * 1.6],
                  leaf === 1 ? '#afc951' : tint,
                )
              }
            }
            g.oval(...stalk(1), 1.66, 1.14, 1.82, tint, 5)
            g.motion()
            continue
          }
          const q = Math.sin(i * 12.7 + j * 4.38 + side * 8.13)
          if (q < -0.54) continue
          const h = 10 + 3.9 * q + variation
          // Check the actual trunk, including water and other roads on the bend.
          const [u, , v] = source(6 * j + i * 1.83).point(offset * (1.08 + q * 0.13), 0)
          const ground = g.land(u, v, 1)
          if (ground === null || Math.abs(ground - y) > 4.4) continue
          g.rings(
            u,
            ground,
            v,
            [
              [-0.95, 0.49],
              [h * 0.67, 0.21],
            ],
            wood,
            5,
          )
          const frost = g.season === 'winter'
          for (let layer = 0; layer < 3; layer++) {
            const wide = 2.33 - layer * 0.49 + 0.17 * variation
            g.motion(0.04 * layer, 0.03, 0.044 * layer, 1.3, q + j)
            g.rings(
              u,
              ground + h * (0.38 + 0.175 * layer),
              v,
              [
                [-0.5, 0],
                [0, wide],
                [h * 0.29, 0],
              ],
              frost && layer > 0 ? '#dce7e9' : layer === 2 ? '#487853' : layer === 1 ? '#33583c' : '#204338',
              7,
            )
          }
          g.motion()
        }
        g.footprint(x, z, 2.5)
        continue
      }
      if (theme === 'balcony' || theme === 'coast') {
        if (side < 0 && theme === 'balcony') {
          if (safe(offset * 1.84, 4.35)) {
            const high = 10 + 3 * variation
            const [u, , v] = point(offset * 1.84, 0)
            const ground = g.ground(u, v)
            // Exposed outcrops often sit on the downhill side of the
            // contour. Keep a wide foot buried across the full slope.
            const top = Math.max(y + high, ground + 3)
            const rock = p.region === 'catalunya' ? '#bc7352' : p.region === 'dolomites' ? '#b8a496' : '#666979'
            g.rings(
              u,
              top,
              v,
              [
                [Math.min(ground, y) - top - 6, 5.06],
                [-3.4, 4.52],
                [0, 3.8],
                [0.66, 0],
              ],
              rock,
              7,
            )
            g.oval(u, top + 0.12, v, 4.1, 1.02, 4.2, '#62874b')
            g.footprint(u, v, 4.5)
          }
        } else if (span) {
          g.bar(point(offset * 0.81, 0.82), next.point(offset * 0.81, 0.82), 0.24, cream)
          g.bar(point(offset * 0.81, -1), point(offset * 0.81, 0.82), 0.26, stone)
          if (safe(offset*.81,.38) && next.safe(offset*.81,.38)) {
            const v=offset*.81
            g.bar(point(v,.16),next.point(v,.16),.32,stone)
            if (j%2===0) g.bar(point(v,.83),point(v,1.15),.41,g.a)
            for (const u of [2,4]) {
              const middle = source(6*j+u)
              if (middle.safe(v,.29)) g.bar(middle.point(v,.13),middle.point(v,.83),.15,stone)
            }
          }
          if (theme === 'coast' && j % 2 === 0) {
            g.bar(point(offset, -1), point(offset, 5), 0.17, ink)
            g.motion(0.17, 0.18, 0, 1.9, j)
            g.tri(point(offset, 4.91), point(offset, 3.54), next.point(offset, 4.66), j % 4 ? g.a : g.b)
            g.motion()
          }
        }
        continue
      }
      if (theme === 'temple') {
        if (j % 3 === 0) g.model('lotus', x, y, z, 1.21)
        else if (j % 3 === 1 || j % 3 === -1) {
          g.model('brazier', x, y, z, 1.15)
          g.motion(0, 0.15, 0, 4.8, j, 11)
          g.glow = 1.92
          g.oval(x, y + 3.18, z, 0.42, 0.71, 0.37, gold)
          g.glow = 0
          g.motion()
        }
      } else if (theme === 'fortress') {
        g.box(x, floor + 4, z, 6.42, 12, 3.1, stone)
        for (let l = 0; l < 6; l++) g.box(x, y + l * 1.57, z, 6.47, 0.19, 3.22, '#948679')
        g.bar(point(offset, 4.9), point(offset * 0.52, 7.44), 5.87, stone, 1.14)
        const hook = offset * 0.69
        g.bar(point(hook, 6.82), point(hook, 5.67), 0.085, wood)
        g.glow = 1.7
        g.oval(...point(hook, 5.03), 0.52, 0.68, 0.52, '#ff4017', 8)
        g.oval(...point(hook, 5.03), 0.54, 0.12, 0.54, '#ffc237', 8)
        g.bar(point(hook, 4.42), point(hook, 4.02), 0.085, gold)
        g.glow = 0
        g.footprint(x, z, 2.49, true)
      } else {
        g.bar([x, floor - 1, z], atTop(offset), theme === 'reef' ? 0.49 : 1.04, stone)
        g.bar(point(offset, 5.6), atTop(offset * 0.48), 0.82, stone)
        if (side === 1) g.bar(atTop(-width), atTop(width), theme === 'reef' ? 0.51 : 1.24, stone)
      }
      if (tunnel && span && next.safe(offset, 1.66)) {
        const wall = offset * 1.31
        if (theme === 'reef') {
          g.glow = 0.61
          shell(wall, -3, wall, height * 0.41, '#184676')
          shell(wall, height * 0.41, wall, height * 0.76, '#116990')
          shell(wall, height * 0.76, wall, height, '#199da6')
        } else {
          if (theme === 'lava') g.glow = 0.22
          shell(wall, -4, wall, height, stone)
        }
        shell(offset, height, wall, height, theme === 'reef' ? '#178fa1' : stone)
        g.glow = 0
        if (theme === 'lava') {
          // Fractured basalt lit from underneath. The seam follows the
          // rock between consecutive bays and splits toward the ceiling.
          const edge = offset * 1.07
          const c = point(edge, 4.35 + variation * 1.64)
          g.glow = 0.43
          g.oval(...point(offset * 1.17, 7.37 + variation), 3.22, 3.54, 1.87, j % 2 ? '#82403d' : '#60343e', 7)
          g.oval(...point(offset * 0.65, 9.76 + variation), 4.3, 1.81, 3.74, '#814137')
          g.glow = 1.44
          g.motion(0.03, 0.07, 0.03, 2.1, j, 11)
          shell(offset * 0.85, 0.07, offset * 1.32, 0.07, j % 2 ? '#ff540f' : '#fc9618')
          const crack = source(j * 6 + 2.7).point(edge, 2.4 + variation)
          g.bar(point(edge, 0.13), crack, 0.28, '#ff630e')
          g.bar(crack, c, 0.13, '#ff9412')
          g.bar(crack, next.point(edge, 1.28), 0.18, '#ff480e')
          g.tri(c, point(edge - 0.09, 4.62 + variation * 1.64), next.point(offset * 0.94, 6.6), '#ff6516')
          for (let k = 0; k < 8; k++) {
            const start = source(j * 6 + 0.68 * k)
            g.motion(0.3, 4 + variation, 0.3, 0.43, k * 0.21, 1)
            g.tri(start.point(edge, 0.08), start.point(edge, 0.29), start.point(edge + 0.09, 0.15), '#ffce3c')
          }
          g.motion()
          g.glow = 0
        } else if (theme === 'reef') {
          const depth = offset * 1.14
          const h = 3.82 + 1.62 * variation
          g.glow = 0.78
          for (let i = 0; i < 3; i++) {
            const d = j * 6 + 1.58 + i * 1.43
            const size = i === 0 ? 1 : 0.58
            const t = h + 0.85 * Math.sin(i * 3 + j) + i * 0.24
            const fish = source(d)
            const tail = source(d + size * 1.42)
            const colour = (i + j) % 2 ? gold : '#67e6ec'
            g.motion(1.16, 0.33, 0.06, 0.87, j)
            g.oval(...fish.point(depth, t), size, size * 0.53, size * 0.31, colour)
            g.tri(fish.point(depth, t), tail.point(depth, t + size * 0.59), tail.point(depth, t - size * 0.59), colour)
            g.tri(
              fish.point(depth, t + 0.67 * size),
              fish.point(depth, t),
              source(d + 0.73 * size).point(depth, t + 0.29 * size),
              cream,
            )
            g.tri(
              fish.point(depth, t),
              fish.point(depth * 0.91, t + 0.38 * size),
              fish.point(depth * 0.94, t - 0.21 * size),
              '#127d93',
            )
          }
          for (let i = 0; i < 6; i++) {
            const kelp = source(j * 6 + 0.92 * i)
            g.motion(0.26, 0.08, 0.04, 1.44, i + j)
            g.tri(
              kelp.point(depth, -0.6),
              kelp.point(depth + 0.46, 1.53 + Math.cos(i + j)),
              source(j * 6 + 0.92 * i + 0.39).point(depth, -0.32),
              i % 3 ? '#238177' : '#ff7162',
            )
            g.motion(0.23, 6, 0.22, 0.21, 0.17 * i, 1)
            g.tri(kelp.point(depth, 0.71), kelp.point(depth + 0.11, 0.7), kelp.point(depth, 0.84), '#aaffff')
          }
          g.glow = 0
          g.motion()
        }
      }
      if (j % 2 === 0) {
        g.footprint(x, z, 1.2, true)
        g.motion(0, 0, 0, 0, .1 + Math.abs(j) * .04, 16)
        g.glow = 1.47
        g.oval(...point(offset * 0.82, 5.66), 0.26, 0.53, 0.27, theme === 'reef' ? '#53fbfc' : gold)
        g.motion()
        g.glow = 0
      }
    }
  }
  if (!bays || theme === 'coast' || theme === 'balcony') flight(g, false)
}
