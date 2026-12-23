import type { LandmarkStamp } from '../landmark-stamps'
import type { WorldDef } from '../world-map'
import { expedition } from './expeditions'
import { addDiscovery } from './discovery'

type Point = [number, number]
interface Region {
  title: string
  name: string
  centre: Point
  water: number
  gain: number
  palette: string[]
  villages: [string, string, string, string]
  circuits: [string, string, string, string]
  cols: [string, string, string]
  lanes: [string, string, string]
  marks: [string, LandmarkStamp][]
  spine: Point[]
  // East-west displacement at each bend of the outer roads and the two side climbs.
  bends: number[]
  shore: number[]
}

const regions = {
  vietnam: {
    title: 'Vietnam',
    name: 'Vietnam · Hà Giang',
    centre: [105.39, 23.24],
    water: 380,
    gain: 941,
    palette: ['#ecda58', '#a6c837', '#589734', '#248459', '#416860', '#877f70'],
    villages: ['Đồng Văn', 'Mèo Vạc', 'Lũng Cú', 'Yên Minh'],
    circuits: ['Nho Quế river', 'Bamboo valley', 'Karst plateau', 'Market road'],
    cols: ['Heaven’s Gate', 'Mã Pí Lèng', 'The Twin Hills'],
    lanes: ['Rice harvest', 'Cave of swallows', 'Bamboo theatre'],
    marks: [
      ['Hillside hamlet', 'stilts'],
      ['Dragon’s teeth', 'karst'],
      ['Golden staircase', 'terraces'],
    ],
    spine: [
      [-460, 1820],
      [-550, 720],
      [280, 180],
      [-630, -920],
      [1140, -1910],
      [-810, -2840],
      [-1150, -4210],
      [1250, -5190],
      [-930, -5730],
      [-1240, -6480],
      [980, -7250],
      [1250, -8190],
      [-950, -9180],
      [-420, -10560],
    ],
    bends: [-250, 720, -810, 510, -970, 780, 680, -420, 990, -510, 380],
    shore: [1670, 1880, 1530, 1840, 1460, 1610, 1930],
  },
  nepal: {
    title: 'Nepal',
    name: 'Nepal · Annapurna',
    centre: [83.91, 28.46],
    water: 1630,
    gain: 1190,
    palette: ['#9eb354', '#c99157', '#9a6850', '#826977', '#7585ab', '#eefaff'],
    villages: ['Beni', 'Tatopani', 'Marpha', 'Ghandruk'],
    circuits: ['Gandaki gorge', 'Red rhododendrons', 'Annapurna balcony', 'Yak valley'],
    cols: ['Poon Hill', 'Pass of a Thousand Flags', 'The icefall'],
    lanes: ['Stupa trail', 'Cloud passage', 'Hidden gompa'],
    marks: [
      ['Golden monastery', 'gompa'],
      ['Chorten ridge', 'chorten'],
      ['Sky bridge', 'skybridge'],
    ],
    spine: [
      [-290, 1770],
      [-330, 900],
      [470, 40],
      [1190, -840],
      [-1150, -1630],
      [-1360, -1980],
      [860, -3200],
      [1360, -3980],
      [-760, -4620],
      [-1080, -5210],
      [1290, -6040],
      [1060, -6550],
      [-1220, -7470],
      [-1230, -7960],
      [1040, -8780],
      [1200, -9410],
      [-470, -10570],
    ],
    bends: [610, -920, 770, -860, 790, -880, 960, -750, 490, -640, 520],
    shore: [1380, 1650, 1930, 1410, 1540, 1810, 1230],
  },
  greece: {
    title: 'Greece',
    name: 'Greece · Aegean islands',
    centre: [25.42, 36.42],
    water: 0,
    gain: 585,
    palette: ['#f5d894', '#dbae78', '#b3ac5e', '#878c47', '#b68c76', '#ebe4cd'],
    villages: ['Oia', 'Akrotiri', 'Pyrgos', 'Imerovigli'],
    circuits: ['Caldera road', 'Olive groves', 'Temple of the wind', 'White cliffs'],
    cols: ['Profitis Ilias', 'Marble summit', 'Windmill ridge'],
    lanes: ['Blue hour', 'Grotto of the nymphs', 'Oracle of the springs'],
    marks: [
      ['The blue dome', 'dome'],
      ['Sanctuary of Apollo', 'temple'],
      ['Windmills of the north', 'sails'],
    ],
    spine: [
      [-80, 1890],
      [80, 730],
      [-470, -40],
      [290, -1200],
      [940, -2460],
      [-710, -3570],
      [490, -4630],
      [-880, -5730],
      [110, -6960],
      [1290, -7710],
      [-910, -8460],
      [1080, -9100],
      [240, -10690],
    ],
    bends: [120, -520, -710, 470, 800, -590, 690, 540, -640, -210, 110],
    shore: [1890, 1660, 1910, 1530, 1890, 1710, 1590],
  },
  cape: {
    title: 'South Africa',
    name: 'South Africa · The Cape',
    centre: [18.38, -34.06],
    water: 0,
    gain: 798,
    palette: ['#cfbf6b', '#a5ab54', '#798939', '#42644c', '#856751', '#c1a08a'],
    villages: ['Hout Bay', 'Simon’s Town', 'Constantia', 'Noordhoek'],
    circuits: ['Chapman’s Peak Drive', 'Boulders Beach', 'Table Mountain', 'Fynbos coast'],
    cols: ['Silvermine', 'Twelve Apostles', 'Vineyard pass'],
    lanes: ['Two oceans', 'Smugglers’ hollow', 'Colony of the Cape'],
    marks: [
      ['Cape Point', 'beacon'],
      ['The Twelve Apostles', 'tableland'],
      ['Cape Dutch estate', 'estate'],
    ],
    spine: [
      [-160, 1870],
      [0, 790],
      [-610, 80],
      [130, -850],
      [-1100, -2020],
      [-250, -3120],
      [1030, -4110],
      [880, -4920],
      [-1040, -5850],
      [-670, -7000],
      [890, -7840],
      [-170, -8720],
      [-380, -10560],
    ],
    bends: [-310, 790, 550, -810, 430, 810, -610, -440, -580, 740, -430],
    shore: [1580, 1850, 1550, 1840, 1160, 1740, 1870],
  },
  rio: {
    title: 'Brazil',
    name: 'Brazil · Rio de Janeiro',
    centre: [-43.17, -22.95],
    water: 0,
    gain: 713,
    palette: ['#f6ce77', '#88bd43', '#379457', '#266451', '#445b65', '#b28277'],
    villages: ['Leblon', 'Urca', 'Tijuca', 'Santa Teresa'],
    circuits: ['Copacabana', 'Guanabara Bay', 'Forest of Tijuca', 'Atlantic gardens'],
    cols: ['Pedra Bonita', 'Vista Chinesa', 'Dois Irmãos'],
    lanes: ['Ipanema sunset', 'Jungle aqueduct', 'Orchid theatre'],
    marks: [
      ['Sugarloaf', 'cable'],
      ['Rainforest cascades', 'waterfall'],
      ['Painted stairs', 'steps'],
    ],
    spine: [
      [-420, 1790],
      [-230, 740],
      [330, 180],
      [-230, -720],
      [-1080, -1440],
      [490, -2630],
      [1090, -3800],
      [-610, -4620],
      [-880, -5540],
      [980, -6670],
      [630, -7860],
      [-940, -8990],
      [150, -10640],
    ],
    bends: [140, -540, 870, 510, -840, -410, 860, -790, 390, 860, -160],
    shore: [1900, 1760, 1830, 1330, 1790, 1520, 1910],
  },
} satisfies Record<string, Region>

export type HorizonId = keyof typeof regions
export const isHorizon = (id: string): id is HorizonId => Object.hasOwn(regions, id)

const bell = (t: number) => Math.exp(-t * t)
const unit = (t: number) => Math.max(0, Math.min(1, t))

function region(id: HorizonId): WorldDef {
  const d: Region = regions[id]
  const [lng, lat] = d.centre
  const { water, spine: pass, shore: h, bends } = d
  const rail = (x: number, offset: number, sign: number): Point[] =>
    bends.map((_, i) => [x + sign * bends[(i + offset) % bends.length], 1800 - 1250 * i + 140 * Math.sin(i + offset)])
  const grove = rail(-5120, 1, 1),
    spur = rail(5070, 5, -1)
  grove[0] = [-5100, 1810]
  grove[1] = [-5180, 995]
  grove[2] = [-4960, 90]
  spur[0] = [5030, 1790]
  spur[1] = [5150, 760]
  if (id === 'nepal') {
    spur[5] = [4880, -4480]
    spur[6] = [5010, -5730]
    spur[7] = [5390, -6960]
  }
  const west = rail(-8580, 7, -1).reverse(),
    east = rail(8540, 3, 1)
  // Set the final tangent independently of the preceding switchbacks.
  for (const [road, x] of [
    [grove, -5100],
    [spur, 5100],
    [west, -8590],
    [east, 8590],
  ] as const) {
    const top = road === west ? 0 : 10
    road[top] = [x, -10640]
    road[top === 0 ? 1 : 9] = [x + 110, -9760]
  }
  for (const line of [east, west]) {
    const x = line === west ? -8590 : 8590
    line[line === west ? 10 : 0] = [x, 1790]
    line[line === west ? 9 : 1] = [x - 80, 760]
  }
  const last = pass.at(-1)!
  pass.splice(-1, 0, [last[0] + 87, -10020])
  const shore: Point = [-3650, 1850],
    ridge: Point = [2280, -10770]
  const secret: Point = [2720, (pass[6][1] + spur[6][1]) / 2 + 295]
  const w = expedition({
    id,
    title: d.title,
    name: d.name,
    lat,
    lng,
    waterLevel: water,
    palette: d.palette,
    villages: d.villages,
    circuits: d.circuits,
    places: [],
    south: [
      west.pop()!,
      [-7520, h[0]],
      [-6380, h[1]],
      [-5770, 1750],
      grove[0],
      [-4420, 1740],
      [-3990, 1830],
      [-3800, 1824],
      [-3710, 1853],
      shore,
      [-3560, 1810],
      [-3420, 1840],
      [-2880, 1650],
      [-1590, h[2]],
      pass[0],
      [1310, h[3]],
      [2470, h[4]],
      [3890, h[5]],
      spur[0],
      [6790, h[6]],
    ],
    east: east.slice(0, -1),
    west,
    north: [
      east.at(-1)!,
      [6910, -11310],
      spur.at(-1)!,
      [3550, -10100],
      ridge,
      pass.at(-1)!,
      [-1970, -9990],
      [-3410, -11350],
      grove.at(-1)!,
      [-6760, -11310],
    ],
    crossings: [
      [d.cols[0], grove],
      [d.cols[1], pass],
      [d.cols[2], spur],
    ],
    terrain(x, z) {
      const t = 1800 - z
      const roll = 12 * Math.sin(x / 318 + t / 555) + 8 * Math.sin(t / 293 + lng) + 6 * Math.cos(x / 194 + z / 214)
      const floor = id === 'nepal' ? 87 : id === 'vietnam' ? 28 : id === 'greece' ? 17 : 7
      const hill = floor + Math.max(0, (t * d.gain) / 12450 + roll)
      if (z < 1220) return water + hill
      const beach = 2170 + 115 * Math.sin(x / 323 + lng) + 54 * Math.sin(x / 90)
      const edge = beach + (1892 - beach) * unit((910 - Math.abs(x + 3650)) / 410)
      const shoreY = (edge - z) * (id === 'nepal' ? 2.45 : id === 'vietnam' ? 0.82 : id === 'greece' ? 0.51 : 0.23)
      const bank = (z - (id === 'nepal' ? 2210 : id === 'vietnam' ? 2460 : 4540) + 92 * Math.cos(x / 308)) * 0.36
      return water + Math.max(-46, Math.min(hill, Math.max(shoreY, bank)))
    },
    hillside(x, z) {
      const m = (u: number, v: number, a: number, b: number) => bell((x - u) / a) * bell((z - v) / b)
      const coast = unit((1810 - z) / 340)
      const upland = unit((1400 - z) / 750)
      const spurs =
        680 * m(-2750, -4330, 810, 2610) +
        835 * m(2860, -7170, 1340, 3300) +
        580 * m(6870, -2940, 1310, 3040) +
        610 * m(-6940, -6870, 1210, 3510) +
        960 * m(40, -12420, 7200, 1410)
      const folds = Math.sin(x / 130 + z / 192) + 0.63 * Math.sin(x / 59 - z / 127)
      // Terraces rise above the western fishing villages. The road solver
      // has already fixed the grades, so this only sculpts the shoulder.
      const bench = m(-3630, 1680, 495, 165) * unit((1860 - z) / 96)
      const near = m(-3420, 1490, 590, 365) * coast
      const reef = m(-3555, 1940, 48, 37)
      if (id === 'cape') return 34 * reef + 32 * bench + Math.min(780, spurs * 1.65) * upland + Math.min(310, near * 760) + 32 * coast * (1.64 + folds)
      if (id === 'rio') {
        const dome = m(-2850, 2140, 158, 162)
        return spurs * upland + 112 * near + 23 * bench + 322 * Math.pow(dome, .73) +
          108 * m(-2995, 2110, 178, 186) + 84 * m(-3220, 2310, 231, 96)
      }
      if (id === 'greece') return 23 * bench + 54 * m(-3265, 2060, 117, 130) + 41 * m(-3385, 2045, 72, 81) + (0.62 * spurs * upland + 62 * near) * (1 + 0.12 * folds) + 100 * m(-2520, 2160, 310, 203)
      if (id === 'nepal') return 21 * bench + 110 * m(-3520, 2006, 43, 62) + (1.63 * spurs * upland + 355 * near + 380 * m(-3720, 2780, 640, 310)) * (1 + 0.09 * folds)
      const karst = Math.max(0, Math.sin(x / 198 + z / 143) + Math.cos(z / 163 - x / 206) - 0.72)
      return 17 * bench + 0.56 * spurs * upland + 92 * near + 152 * m(-3150, 2170, 98, 79) + Math.min(1, karst ** 1.27) * 262 * (upland + unit((z - 2180) / 340))
    },
  })
  w.bounds = { x0: -10500, x1: 10500, z0: -12100, z1: 3650 }
  w.roads.push({
    id: 'secret',
    name: d.lanes[1],
    half: 2.6,
    unmarked: true,
    pts: [pass[6], [1750, pass[6][1]], secret, [3730, spur[6][1] + 310], spur[6]],
    destination: { x: secret[0], z: secret[1] },
  })
  addDiscovery(w, d.lanes[0], [grove[2], [-3880, 120], [-2780, 160], [-1580, -315], pass[2]])
  w.routes.push({
    id: 'secret',
    name: d.lanes[1],
    legs: [
      { road: 'secret' },
      { road: 'spur', from: 'secret' },
      { road: 'north', from: 'spur', to: 'pass' },
      { road: 'pass', from: 'end', to: 'secret' },
    ],
  })
  for (const [i, [name, stamp]] of d.marks.entries()) {
    const [x, z] = [shore, pass[5], ridge][i]
    w.stops.push({ x, z, name, stamp })
  }
  w.stops.push({ x: secret[0], z: secret[1], name: d.lanes[2], secret: true })
  for (const road of w.roads) road.maxGrade ??= 0.095
  return w
}

export const HORIZONS = (Object.keys(regions) as HorizonId[]).map(region)
