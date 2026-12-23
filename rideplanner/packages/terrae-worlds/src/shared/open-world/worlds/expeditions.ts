import type { RoadDef, WorldDef } from '../world-map'

type Line = [number, number][]
type Crossing = [name: string, line: Line]
type Expedition = Pick<WorldDef, 'id' | 'title' | 'name' | 'lat' | 'lng' | 'palette' | 'waterLevel' | 'terrain' | 'hillside' | 'places'> & {
  lanes?: boolean
  south: Line
  east: Line
  north: Line
  west: Line
  crossings: [Crossing, Crossing, Crossing]
  villages: [string, string, string, string]
  circuits: [string, string, string, string]
}

// Three connectors run south to north. Their endpoints are also control
// points of the perimeter so all six circuits use the same physical turns.
export function expedition({ lanes, south, east, north, west, crossings, villages, circuits, ...def }: Expedition): WorldDef {
  const roads: RoadDef[] = []
  const stops: WorldDef['stops'] = []
  const sides = [south, east, north, west]
  for (const [i, pts] of sides.entries()) {
    const [x, z] = pts[0]
    stops.push({ name: villages[i], x, z })
    roads.push({ id: ['south', 'east', 'north', 'west'][i], name: circuits[i], pts: [...pts, sides[(i + 1) % 4][0]] })
  }
  for (const [i, [name, pts]] of crossings.entries()) {
    const [x, z] = pts[pts.length - 1]
    stops.push({ name, x, z, viewpoint: true })
    roads.push({ id: ['grove', 'pass', 'spur'][i], name, pts, half: 2.85, maxGrade: 0.095 })
  }
  if (lanes) for (const road of roads) {
    road.half = 2.55
    road.unmarked = true
  }
  const between = (from: string, to: string) => [
    { road: 'south', from, to }, { road: to }, { road: 'north', from: to, to: from }, { road: from, from: 'end', to: 'start' },
  ]
  return {
    ...def, kit: def.id, roads, stops, bounds: { x0: -6600, x1: 6600, z0: -4900, z1: 4100 },
    routes: [
      { id: 'loop', name: def.title + ' · Grand Tour', legs: roads.slice(0, 4).map(r => ({ road: r.id })) },
      { id: 'pass', name: crossings[1][0], format: 'itt', legs: [{ road: 'pass' }] },
      { id: 'valley', name: circuits[0], legs: between('grove', 'pass') },
      { id: 'ridge', name: circuits[2], legs: between('pass', 'spur') },
      { id: 'west', name: circuits[3], legs: [{ road: 'south', to: 'grove' }, { road: 'grove' }, { road: 'north', from: 'grove' }, { road: 'west' }] },
      { id: 'east', name: circuits[1], legs: [{ road: 'south', from: 'spur' }, { road: 'east' }, { road: 'north', to: 'spur' }, { road: 'spur', from: 'end', to: 'start' }] },
    ],
  }
}

const bump = (a: number) => Math.exp(-a * a)
const meadow = (x: number, z: number) => 11 * Math.sin(x / 420 + z / 600) + 6 * Math.cos(x / 300 - z / 260) + 2 * Math.sin(z / 70 + x / 120)

export const JAPAN = expedition({
  id: 'japan', title: 'Japan', name: 'Japan · Fuji & Sakura', lat: 35.51, lng: 138.75,
  palette: ['#9ec78a', '#79aa68', '#43845f', '#3c716a', '#7987ac', '#e3e7ed'],
  waterLevel: 830,
  terrain(x, z) {
    const shore = 2130 + 0.00009 * (x + 3030) ** 2 + 95 * Math.sin((x + 3100) / 300)
    const lake = Math.min(z - shore, 3920 - z, x + 5130, -670 - x)
    const upland = Math.max(0, 1600 - z)
    return Math.min(850 + upland * 0.044 + meadow(x, z) + 110 * bump((x - 700) / 1500) * bump((z + 2600) / 1250),
      835 + Math.max(-40, -lake * 0.32))
  },
  south: [[-5300, 1450],[-4550, 1770],[-3800, 2040],[-3460, 1990],[-3200, 1990],[-3030, 2010],[-2610, 2090],[-1820, 1980],[-950, 1430],[200, 1660],[1280, 2220],[2420, 2060],[3220, 1900],[4300, 2110]],
  east: [[5150, 1640],[5480, 550],[5080, -120],[5510, -1010],[5040, -1940]],
  north: [[4680, -2950],[3500, -3460],[2640, -3510],[1400, -3320],[250, -3700],[-1140, -3230],[-2300, -3490],[-3650, -3110]],
  west: [[-4930, -2750],[-5530, -1790],[-4930, -710],[-5650, 630]],
  crossings: [
    ['Chureito', [[-3200, 1990],[-3210, 1570],[-2730, 1020],[-3390, 450],[-3850, -340],[-3260, -1510],[-3690, -2390],[-3650, -3110]]],
    ['Fifth Station', [[200, 1660],[460, 1050],[-210, 330],[-500, -430],[370, -820],[760, -1230],[-90, -1740],[550, -2100],[60, -2570],[250, -3700]]],
    ['Torii Pass', [[3220, 1900],[3110, 780],[2270, 380],[3030, -660],[3560, -1470],[2840, -2010],[2640, -3510]]],
  ],
  villages: ['Kawaguchi', 'Oshino', 'Yamanaka', 'Saiko'],
  circuits: ['Sakura lakeside', 'Oshino springs', 'Caldera rim', 'Cedar sanctuary'],
  places: [],
})

export const DOLOMITES = expedition({
  id: 'dolomites', title: 'Dolomites', name: 'Dolomites · Tre Cime', lat: 46.58, lng: 12.14,
  palette: ['#95b95c', '#719f54', '#477960', '#86827a', '#bca49a', '#e4d4c7'],
  terrain: (x, z) => 1210 + (2400 - z) * 0.064 + meadow(x, z) + 80 * bump((x + 780) / 980) * bump((z + 2300) / 1400)
    + 255 * bump((x + 2030) / 490) * bump((z + 490) / 720),
  south: [[-4900, 1800],[-4160, 2310],[-3500, 2180],[-2940, 2030],[-2380, 1930],[-1400, 2400],[-750, 2230],[400, 1850],[1300, 2230],[2530, 2570],[3760, 1950]],
  east: [[4890, 1570],[5400, 420],[4790, -790],[5340, -1810],[4520, -2320]],
  north: [[3890, -3350],[3120, -3700],[2170, -3150],[900, -3440],[-640, -3500],[-1800, -3020],[-3100, -3300],[-3750, -3460]],
  west: [[-5000, -2630],[-5350, -1140],[-4590, -610],[-5110, 180],[-5530, 890]],
  crossings: [
    ['Braies', [[-3500, 2180],[-3510, 1440],[-4270, 780],[-3550, -130],[-3810, -1270],[-3100, -2140],[-3100, -3300]]],
    ['Passo Gardena', [[-750, 2230],[-1050, 1240],[-330, 680],[-940, 120],[190, -520],[-820, -1100],[90, -1480],[-800, -2050],[-380, -2570],[-640, -3500]]],
    ['Tre Cime', [[2530, 2570],[2290, 1580],[3080, 740],[2470, 160],[2900, -510],[1690, -1100],[2800, -2130],[2170, -3150]]],
  ],
  villages: ['La Villa', 'Cortina', 'Misurina', 'Badia'],
  circuits: ['Larch valley', 'Cortina balcony', 'Three towers', 'Val di Braies'],
  places: [{ kind: 'towers', x: -1760, z: 1640, scale: 1.23, yaw: 1.22 }, { kind: 'towers', x: 1040, z: -1750, scale: 1.8 }, { kind: 'snowrange', x: 530, z: -4600, scale: 1.6 }],
})

export const ATLANTIC = expedition({
  id: 'atlantic', title: 'Atlantic Coast', name: 'Atlantic Coast · Côte d’Albâtre', lat: 48.66, lng: -1.73,
  palette: ['#e8cf99', '#b9c860', '#8aaa54', '#658c4f', '#457f63', '#315d56'],
  waterLevel: 0,
  terrain(x, z) {
    const coast = 2360 + 150 * Math.sin(x / 580) + 80 * Math.cos(x / 270) - z
    return Math.max(-46, Math.min(34 + (2050 - z) * 0.012 + meadow(x, z) + 58 * bump((x - 1300) / 1060) * bump((z + 1250) / 1000), 8 + coast * 0.36))
  },
  south: [[-5240, 1120],[-4450, 1730],[-3820, 2020],[-3420, 2100],[-3100, 2170],[-2770, 2190],[-2070, 2020],[-1130, 1720],[-330, 1970],[510, 2090],[1600, 2200],[2840, 1840],[3680, 2080],[4620, 1970]],
  east: [[5480, 1470],[5250, 460],[4600, 170],[4960, -450],[5410, -1250],[5130, -2210]],
  north: [[4620, -3110],[3350, -3500],[2600, -3380],[1250, -2800],[370, -3100],[-910, -3490],[-2170, -2700],[-3340, -2810],[-4300, -3190]],
  west: [[-5330, -2900],[-5750, -2000],[-4960, -1160],[-5100, -280],[-5580, 470]],
  crossings: [
    ['Cancale', [[-3100, 2170],[-3020, 1540],[-3570, 940],[-3950, 30],[-3250, -760],[-3310, -1710],[-3340, -2810]]],
    ['Mûr de Bretagne', [[-330, 1970],[-110, 1170],[760, 810],[1420, 190],[950, -750],[1430, -1510],[580, -2240],[370, -3100]]],
    ['Yport', [[2840, 1840],[2730, 1150],[3510, 670],[2890, -340],[3550, -1350],[2660, -2280],[2600, -3380]]],
  ],
  villages: ['Saint-Michel', 'Étretat', 'Fécamp', 'Guerlédan'],
  circuits: ['Baie du Mont', 'Falaises blanches', 'Bocage normand', 'Pointe du Grouin'],
  places: [{ kind: 'etretat', x: -2140, z: 2540, scale: 1.15 }, { kind: 'etretat', x: 3950, z: 2450, yaw: 0.18 }, { kind: 'faro', x: -3240, z: 2175, scale: 1.5 }],
})

export const PYRENEES = expedition({
  id: 'pyrenees', title: 'Pyrenees', name: 'Pyrenees · Tourmalet & Gavarnie', lat: 42.88, lng: 0.01,
  palette: ['#b8bd65', '#7c9a49', '#417350', '#335e57', '#787781', '#b1afaf'],
  terrain: (x, z) => 950 + (2550 - z) * 0.073 + 18 * Math.cos(x / 600) + meadow(x, z)
    + 230 * bump((x - 1840) / 580) * bump((z + 490) / 900) + 310 * bump((x + 2200) / 660) * bump((z + 1020) / 860),
  south: [[-5420, 1820],[-4550, 2470],[-3640, 2360],[-2990, 2180],[-2440, 2090],[-1520, 2350],[-370, 1860],[550, 2150],[1570, 2640],[2820, 2110],[3660, 2210],[4360, 2670]],
  east: [[5240, 2320],[5740, 1300],[5280, 660],[4860, -40],[5720, -1000],[5360, -2330]],
  north: [[4530, -3500],[3720, -3240],[3050, -3300],[1930, -3060],[810, -3280],[-310, -3660],[-1500, -3590],[-2620, -3230],[-3550, -3610]],
  west: [[-5060, -3170],[-5320, -2120],[-4830, -1360],[-5410, -790],[-4940, 140],[-5730, 830]],
  crossings: [
    ['Gavarnie', [[-3640, 2360],[-3850, 1840],[-3160, 1190],[-3300, 460],[-4050, -380],[-3500, -1060],[-4130, -1930],[-3220, -2650],[-3550, -3610]]],
    ['Tourmalet', [[-370, 1860],[-600, 1190],[90, 690],[-960, 230],[310, -390],[-890, -950],[240, -1320],[-690, -1760],[280, -2160],[-730, -2600],[-310, -3660]]],
    ['Vallter', [[2820, 2110],[2830, 1460],[2470, 890],[3630, 150],[3140, -570],[3950, -920],[3040, -1650],[3180, -2400],[3050, -3300]]],
  ],
  villages: ['Gèdre', 'Setcases', 'La Mongie', 'Luz'],
  circuits: ['Vallée des Gaves', 'Ull de Ter', 'Pic du Midi', 'Cirque de Gavarnie'],
  places: [{ kind: 'escarpment', x: -2200, z: -980, scale: 1.35 }, { kind: 'snowrange', x: -1470, z: 1290, scale: 0.82 }, { kind: 'snowrange', x: 1770, z: -840, scale: 1.25 }],
})

export const CAPPADOCIA = expedition({
  id: 'cappadocia', title: 'Cappadocia', name: 'Cappadocia · Göreme & Aurelia', lat: 38.64, lng: 34.83,
  palette: ['#eed499', '#eaba78', '#cb875c', '#aa6350', '#935267', '#7a4866'],
  terrain: (x, z) => 1020 + (2100 - z) * 0.026 + 35 * Math.sin(x / 650 + z / 940) + meadow(x, z)
    + 116 * bump((x + 1500 + z * 0.25) / 500) * bump(z / 1300),
  south: [[-5100, 990],[-4350, 1670],[-4030, 2120],[-3360, 2370],[-2890, 2460],[-2130, 1790],[-1170, 1600],[-40, 2170],[1130, 2600],[2140, 2290],[3380, 1680],[4100, 1990]],
  east: [[5120, 1300],[4990, 560],[5520, -300],[4800, -1330],[4570, -2140]],
  north: [[3910, -3150],[2910, -3570],[1990, -3350],[1410, -2940],[-290, -3340],[-1570, -2700],[-2890, -3290],[-3770, -3010]],
  west: [[-4920, -2400],[-5480, -1690],[-4820, -1070],[-5010, -190],[-5600, 360]],
  crossings: [
    ['Uçhisar', [[-3360, 2370],[-3050, 1830],[-3250, 1100],[-2470, 690],[-3150, -70],[-2570, -560],[-3210, -1480],[-2610, -2270],[-2890, -3290]]],
    ['Paşabağ', [[-40, 2170],[350, 1550],[-100, 980],[810, 250],[380, -500],[-740, -1370],[80, -2120],[-290, -3340]]],
    ['Aurelia', [[3380, 1680],[3180, 790],[2290, 350],[3320, -800],[2560, -1630],[3040, -2420],[2910, -3570]]],
  ],
  villages: ['Göreme', 'Ürgüp', 'Avanos', 'Çavuşin'],
  circuits: ['Rose Valley', 'Golden canyon', 'Red valley rim', 'Pigeon Valley'],
  places: [{ kind: 'mesa', x: -1160, z: 80, scale: 1.25 }, { kind: 'mesa', x: 3700, z: -1540, scale: 0.55 }],
})
