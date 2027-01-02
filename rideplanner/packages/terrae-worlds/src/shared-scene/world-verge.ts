import { tangentAt } from '@terrae/engine/simulation'
import { revermontSite } from '../shared/open-world/worlds/revermont'
import { districtStation, districtWaterAt } from '../shared/open-world/worlds/districts'
import { isCrossing, passes } from '../shared/open-world/worlds/crossings'
import { inTorrent } from './alpine-stream'
import { inBeck } from './yorkshire-beck'
import { fieldBoundary } from './field-boundary'
import { landscapeStyle } from './landscape-style'
import { seeded } from '@terrae/engine/scene-kit'
import type { OpenWorldApi, OpenWorldShape as Shape } from './open-world-landscape'

// Pigments for broken stone, two plants flowering together and the dominant
// tree. Crossings change species along the route, at their own watershed.
type Flora = [string, string, string, Shape?, string?]
const alpine: Flora = ['#938987', '#ffc444', '#ffedcf', 'silver-fir', '#315638']
const scrub: Flora = ['#b68869', '#ff6a30', '#ffd137', 'parasol', '#58732e']
const meadow: Flora = ['#9e8d7c', '#fff4da', '#e56891', 'shade-tree', '#77912f']
const regions: Record<string, Flora> = {
  lapland: ['#f7faff', '', '', 'snow-spruce', '#fffcfb'],
  egypt: ['#dea45f', '#ff2a80', '#ffb629', 'fan-palm', '#789339'],
  scotland: ['#796e73', '#bb4da3', '#fbad2d', 'wind-larch', '#4b6528'],
  sweden: ['#bf8e73', '#ff89af', '#8848d6', 'birch', '#95bd2b'],
  jordan: ['#cd7150', '#dc2961', '#fc9d34', 'acacia', '#657e2a'],
  greece: ['#f3d09f', '#ff217e', '#fff4cd', 'olive', '#779347'],
  vietnam: ['#908366', '#fa4b86', '#fff458', 'shade-tree', '#84b327'],
  ardennaise: ['#9b9288', '#e080ab', '#ffe782', 'beech', '#578438'],
  flandrienne: ['#bb9067', '#ee4020', '#edd427', 'poplar', '#698a36'],
  rio: ['#bb7f54', '#ef235f', '#ff9b28', 'fan-palm', '#6fa82e'],
  cape: ['#b77548', '#ff493b', '#ffcf1c', 'parasol', '#657823'],
  nepal: ['#c78c66', '#e62054', '#ffbb52', 'silver-fir', '#2c5948'],
  norway: ['#8c8182', '#b652dc', '#fff1cb', 'silver-fir', '#204a32'],
  rockies: ['#9f8584', '#fa523e', '#f7be31', 'wind-larch', '#d99927'],
  iceland: ['#494151', '#8957ce', '#efd038'],
  tuscany: ['#cca278', '#da3322', '#ffd061', 'cypress', '#3e5b26'],
  utah: ['#c05b39', '#ffae1c', '#f25138'],
  asturias: ['#95877c', '#fcce3d', '#de6d9d', 'shade-tree', '#75962a'],
  mexico: ['#c67b4e', '#ff3185', '#ff8b18', 'shade-tree', '#739033'],
  china: ['#95827b', '#f46926', '#eba622', 'shade-tree', '#e94c1e'],
  bali: ['#a07954', '#ee4295', '#ffe8c7', 'fan-palm', '#578e2b'],
  japan: ['#7a7585', '#f592bf', '#9070d8', 'shade-tree', '#fb95ba'],
  outback: ['#ab4b29', '#e7b548', '#ffd177', 'ghost-gum', '#879250'],
  peru: ['#995a49', '#ff8839', '#facb34'],
  patagonia: ['#998a80', '#fb8d28', '#aa56d9'],
  canaries: ['#694340', '#ddb131', '#e94437', 'canary-pine', '#557435'],
  cappadocia: ['#d59672', '#ffbb42', '#fe7647'],
  provence: ['#c09773', '#9778ee', '#f8bf3e', 'parasol', '#617c29'],
  catalunya: scrub,
  atlantic: meadow,
  ardennes: meadow,
  dales: meadow,
  alps: alpine,
  jura: alpine,
  pyrenees: alpine,
  dolomites: alpine,
  newzealand: alpine,
}
const arid = new Set(['outback', 'utah', 'jordan', 'cape', 'canaries', 'cappadocia', 'peru', 'mexico', 'egypt'])
type Tile = Pick<OpenWorldApi, 'w' | 'H' | 'prop'>

export function worldVerge(
  x0: number,
  z0: number,
  size: number,
  { w, H, prop }: Tile,
  reserved: (x: number, z: number) => boolean,
  occupied = reserved,
) {
  const region = w.def.id
  const style = landscapeStyle(region)
  const api = { w, H, prop }
  // Leave the openings of a junction clear even when its two arms belong
  // to different scenery tiles. Road ends are the junctions of this graph.
  const ends = [...w.roads.values()]
    .flatMap(({ track }) => [0, track.n - 1].map((i) => ({ x: track.x[i], z: track.z[i] })))
    .filter((p) => p.x >= x0 - 24 && p.x < x0 + size + 24 && p.z >= z0 - 24 && p.z < z0 + size + 24)
  for (const road of w.roads.values()) {
    const { track: t, def } = road
    const half = def.half ?? 3.2
    const suspension = region === 'norway' && def.id === 'balcony' ? districtStation(road) : -200
    for (let i = 3; i < t.n - 3; i++) {
      const px = t.x[i],
        pz = t.z[i],
        s = t.s[i]
      // Each station belongs to one tile even when its plants cross a seam.
      if (px < x0 || pz < z0 || px >= x0 + size || pz >= z0 + size || Math.abs(s - suspension) < 103) continue
      if (ends.some((p) => (px - p.x) ** 2 + (pz - p.z) ** 2 < 21 ** 2)) continue
      const id = isCrossing(region) ? passes[region][s < t.total * 0.5 ? 0 : 1] : region
      if (region === 'jura' && revermontSite(px, pz)) continue
      const [rock, primary, secondary, tree, leaves] = regions[id] ?? meadow
      const snow =
        id === 'lapland' || t.y[i] > (id === 'norway' ? 1170 : id === 'rockies' ? 2240 : id === 'iceland' ? 898 : 3400)
      const dry = arid.has(id)
      const [dx, dz] = tangentAt(t, s)
      const yaw = Math.atan2(-dz, dx)
      const rand = seeded(i * 719 + 17 * def.id.charCodeAt(0))
      for (const side of [-1, 1]) {
        // Keep the paving of Copacabana clear right across its curved
        // four-metre width. The tile centres can sit across a seam.
        if (side > 0 && region === 'rio' && def.id === 'south' && reserved(px, pz)) continue
        const run = Math.sin(s / 33 + side * 2.3) + 0.73 * Math.sin(s / 13 - side) + 0.46 * Math.cos(s / 66)
        const offset = (v: number) => [px - dz * v * side, pz + dx * v * side]
        const [x, z] = offset(half + 1.84 + rand() * 0.68)
        if ((region === 'alps' && inTorrent(x, z)) || (region === 'dales' && inBeck(x, z))) continue
        const y = H(x, z)
        if (Math.abs(t.y[i] - y) > 1.45 || y < districtWaterAt(w.def, x, z) + 0.14 || w.roadNear(x, z).id !== def.id) continue
        const [u, v] = offset(half + 5.2 + 3.8 * rand())
        const b = H(u, v)
        const incline = b - y
        const vista =
          def.id === 'south' && (id === 'asturias' || id === 'china' || id === 'mexico') && px > -3820 && px < -2930
        const clear = !vista && b > districtWaterAt(w.def, u, v) + 0.52 && w.roadNear(u, v).d > 7.7 && !reserved(u, v)
        const k = 0.71 + rand() * 0.56
        const blooms = rand() > 0.33 ? primary : secondary
        const wall =
          id === 'tuscany' ||
          id === 'scotland' ||
          id === 'nepal' ||
          id === 'norway' ||
          id === 'sweden' ||
          id === 'catalunya' ||
          id === 'peru'
        // The boundary has its own offset and seed. Never skip or resample
        // the original rocks, trees, flower banks or drifts on either side.
        if (style && !vista && !(wall && !snow && run < .28)) {
          fieldBoundary(api, style, road, i, side, dx, dz, rock, occupied)
        }
        if (wall && !snow && run < 0.28 && (side < 0 || !['nepal', 'norway', 'sweden'].includes(id) || incline < 0)) {
          prop('stone-bank', x, y - 0.13, z, 1.04, k, 0.85, rock, yaw)
        } else if (snow) {
          prop('snow-drift', x, y - 0.13, z, 1.22, k * (0.91 + 0.28 * run), 1.4, '#e1efff', yaw)
        } else if (!vista && run < -0.46 && rand() > 0.31) {
          prop('split-rock', x, y - 0.22, z, k, k * (dry ? 1.12 : 0.91), k, rock, yaw + rand() * 0.52 - 0.26)
        } else if (run > -0.83 && rand() > (dry ? 0.41 : 0.21)) {
          prop(dry ? 'dry-bank' : 'wild-bank', x, y - 0.03, z, k, 1.36 * k, k, blooms, yaw + rand() * 0.28)
        }
        if (!clear) continue
        if (tree && leaves && run > 0.25 && i % 3 === 0 && Math.abs(incline) < 2.4 && (!snow || id === 'lapland')) {
          prop(tree, u, b - 0.34, v, k, k * (0.98 + rand() * 0.35), k, leaves, i * 1.76)
        } else if (incline > 0.82 || ((run < -0.83 || (dry && run < 0)) && rand() > 0.42)) {
          prop(
            snow ? 'snow-drift' : 'split-rock',
            u,
            b - 0.56,
            v,
            1.48 * k,
            (1.48 + Math.min(3, Math.max(0, incline))) * k,
            2.1 * k,
            snow ? '#e1efff' : rock,
            yaw + rand() * 0.84 - 0.42,
          )
        } else if (!snow && run > 0.72 && i % 2 === 0) {
          prop('flower-bush', u, b - 0.28, v, k, k * (dry ? 0.58 : 0.76), k, blooms, i)
        }
      }
    }
  }
}

// When the authored town, forest and vista passes left an open shoulder,
// add a small group of native plants along the contour. Keep high country
// and deserts open. The rocks and shrubs follow the same regional palette
// as the near verge. Never consume a kit's random stream.
export function roadsideGaps(
  x0: number, z0: number, size: number, { w, H, prop }: Tile,
  blocked: (x: number, z: number) => boolean,
  occupied: (x: number, z: number) => boolean,
) {
  const region = w.def.id
  for (const { track: t, def } of w.roads.values()) {
    // All roads are sampled every four metres. Stagger the spacing by road.
    for (let i = 12 + def.id.charCodeAt(0) % 13; i < t.n - 12; i += 29) {
      const px = t.x[i], pz = t.z[i], s = t.s[i]
      if (px < x0 || pz < z0 || px >= x0 + size || pz >= z0 + size) continue
      if (def.bridge && Math.abs(s - def.bridge.span) < def.bridge.halfSpan + 30) continue
      if (region === 'jura' && revermontSite(px, pz)) continue
      const id = isCrossing(region) ? passes[region][s < t.total / 2 ? 0 : 1] : region
      const [rock, primary, , tree, leaves] = regions[id] ?? meadow
      const snow = id === 'lapland' || t.y[i] > (id === 'norway' ? 1170 : id === 'rockies' ? 2240 : id === 'iceland' ? 898 : 3050)
      const dry = arid.has(id)
      const [dx, dz] = tangentAt(t, s)
      const random = seeded(i * 1931 + def.id.charCodeAt(0) * 673 + region.charCodeAt(1))
      const sign = random() < .5 ? 1 : -1
      for (const side of [sign, -sign]) {
        const d = (18 + random() * 14) * side
        const cx = px - dz * d, cz = pz + dx * d
        if (cx < x0 + 14 || cz < z0 + 14 || cx > x0 + size - 14 || cz > z0 + size - 14) continue
        if (blocked(cx, cz) || occupied(cx, cz)) continue
        if (w.def.stops.some(p => (p.x - cx) ** 2 + (p.z - cz) ** 2 < 72 ** 2)) continue
        const count = 3 + Math.floor(random() * 4)
        const grove = tree && leaves && (!snow || id === 'lapland') && (!dry || random() > .53)
        let planted = false
        for (let j = 0; j < count; j++) {
          const u = (j - count * .5) * 3.6 + random() * 1.8, v = random() * 8 - 4
          const x = cx + dx * u - dz * v, z = cz + dz * u + dx * v
          if (blocked(x, z) || w.roadNear(x, z).d < 11) continue
          if ((id === 'alps' && inTorrent(x, z)) || (id === 'dales' && inBeck(x, z))) continue
          const y = H(x, z)
          if (Math.abs(t.y[i] - y) > 10 || y < districtWaterAt(w.def, x, z) + .8) continue
          const slope = Math.max(Math.abs(H(x + 2, z) - H(x - 2, z)), Math.abs(H(x, z + 2) - H(x, z - 2)))
          if (slope > 2.4) continue
          const yaw = random() * Math.PI * 2, k = .74 + random() * .49
          if (grove && j % 3 !== 2 && slope < 1.35) {
            prop(tree, x, y - .41, z, k, k * (.83 + random() * .31), k, leaves, yaw)
          } else if (snow || dry || !primary || j % 2 === 0 || slope > 1) {
            prop(snow ? 'snow-drift' : 'split-rock', x, y - .54, z, k * 2, k * (1.7 + random() * 1.9),
              k * 2.3, snow ? '#e1efff' : rock, yaw)
          } else prop('flower-bush', x, y - .28, z, k * 1.4, k, k * 1.4, primary, yaw)
          planted = true
        }
        if (planted) break
      }
    }
  }
}
