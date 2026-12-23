import { CALDERA, TEIDE_PLACES, teideRelief } from './teide'
import { withRevermont } from './revermont'
import { desertRelief, RED_CENTRE_PLACES } from './red-centre'
import { MILL, plateauRelief } from './valensole'
import type { PlaceDef, RoadDef, WorldDef } from '../world-map'

type Point = [number, number]
type Region = Pick<WorldDef, 'id' | 'name' | 'title' | 'lng' | 'lat' | 'palette' | 'terrain' | 'hillside' | 'waterLevel'> & {
  roads: [string, Point[]][]
  stops: [string, number, number, boolean?][]
  landmarks: PlaceDef[]
  extraRoutes?: WorldDef['routes']
}

// Clockwise loop with a through-road between two intermediate junctions.
// Each road is authored in metres. Only the order and connections are shared.
function region({ roads, stops, landmarks, extraRoutes = [], ...def }: Region): WorldDef {
  const links: RoadDef[] = roads.map(([name, pts], i) => ({
    id: ['valley', 'east', 'ridge', 'west', 'pass', 'link'][i], name, pts,
    ...(def.id === 'dales' && i !== 1 ? { half: 2.45, unmarked: true } : {}),
    maxGrade: def.id === 'alps' ? 0.095 : 0.08,
  }))
  const [valley, , ridge, , pass] = links
  return {
    ...def, kit: def.id,
    bounds: { x0: -6000, x1: 6000, z0: -4800, z1: 3600 },
    roads: links,
    stops: stops.map(([name, x, z, viewpoint]) => ({ name, x, z, viewpoint })),
    places: landmarks,
    routes: [
      { id: 'loop', name: def.title + ' · Grand Tour', legs: links.slice(0, 4).map(r => ({ road: r.id })) },
      { id: 'pass', name: pass.name, format: 'itt', legs: [{ road: 'pass' }] },
      { id: 'west', name: valley.name, legs: [{ road: 'valley', to: 'pass' }, { road: 'pass' }, { road: 'ridge', from: 'pass' }, { road: 'west' }] },
      { id: 'east', name: ridge.name, legs: [{ road: 'ridge', to: 'pass' }, { road: 'pass', from: 'end', to: 'start' }, { road: 'valley', from: 'pass' }, { road: 'east' }] },
      ...extraRoutes,
    ],
  }
}

const bump = (x: number) => Math.exp(-x * x)
const wave = (x: number, z: number) => Math.sin(x / 430 + z / 618) + 0.55 * Math.cos(z / 320 - x / 780)
const hill = (x: number, z: number) => Math.sin(x / 115 + z / 210) * Math.cos(z / 148)
const lake = (x: number, z: number) => Math.hypot((x - 250) / 2800, (z - 2500) / 1160)

// Road and waterline follow the same coves. Vary their separation to open
// a landing below Chalain, then pull the shore back against the second bend.
const chalain: Point[] = [
  [-1320, 1510], [-1160, 1410], [-1080, 1358], [-1010, 1361], [-956, 1350],
  [-882, 1306], [-810, 1290], [-733, 1294], [-638, 1260], [-570, 1261],
  [-455, 1295], [-393, 1286], [-263, 1220], [-159, 1218], [-76, 1160], [0, 1120],
]

function lakeside(x: number) {
  let i = 1
  while (i < chalain.length - 1 && x > chalain[i][0]) i++
  const [a, u] = chalain[i - 1]
  const [b, v] = chalain[i]
  return u + (v - u) * (x - a) / (b - a)
}

export const JURA = withRevermont(region({
  id: 'jura', title: 'Jura', name: 'Jura · Lacs & Sapins', lng: 5.79, lat: 46.66,
  waterLevel: 495,
  palette: ['#9abb72', '#79a36a', '#578e66', '#357763', '#32665b', '#a8ab81'],
  terrain(x, z) {
    const d = lake(x, z) - 1
    const upland = Math.max(0, 1200 - z)
    const land = 503 + Math.min(42, 94 * d) + upland * 0.042 + 15 * wave(x, z) + 3 * hill(x, z)
      + 105 * bump((z + 2200 + 300 * Math.sin(x / 820)) / 500) * bump((x + 2100) / 1100)
    // A scalloped shore under the balcony road. Keep the high bank on
    // the inland side so the rider can see down to the boats.
    const bank = 1186 + 0.000113 * (x - 340) ** 2 + 30 * Math.cos((x + 390) / 135)
    const inlet = Math.min(z - bank, 3480 - z, 2070 - Math.abs(x))
    const natural = Math.min(land, 507 - Math.min(50, inlet * 0.52))
    if (x <= -1320 || x >= 0 || z < 520 || z > 1660) return natural
    const dRoad = z - lakeside(x)
    const blend = Math.min(1, (x + 1320) / 170, -x / 120, (z - 520) / 520, (1660 - z) / 130)
    const road = 506 + 20 * bump(x / 190) - 4.3 * Math.sin((x + 964) / 136) + 1.8 * Math.cos((x + 410) / 73)
    const pasture = Math.max(0, -dRoad - 12) * (0.089 + 0.014 * Math.sin(x / 86))
    const slope = 0.37 + 0.13 * Math.sin((x + 680) / 59)
    const bankY = road + pasture - Math.max(0, dRoad - 9) * slope
    const floor = 470 + 8 * Math.cos(x / 110 + z / 48)
    return natural + (Math.max(floor, bankY) - natural) * blend * blend * (3 - 2 * blend)
  },
  roads: [
    ['Route des Lacs', [[-4730, 500], [-3820, 1020], [-3030, 1740], [-2600, 1870], [-1860, 1520], ...chalain, [500, 1180], [1170, 1060], [2000, 1340], [2650, 1720], [3560, 1460], [4270, 810]]],
    ['Belvédère', [[4270, 810], [4650, 420], [4410, -180], [4750, -610], [3760, -1510], [3960, -2370]]],
    ['Les Hautes-Combes', [[3960, -2370], [2730, -2770], [1300, -2600], [300, -3430], [-1090, -3290], [-2410, -3740], [-3550, -2980]]],
    ['Combe des Prés', [[-3550, -2980], [-4360, -2520], [-4250, -1720], [-4900, -1250], [-4540, -520], [-4730, 500]]],
    ['Montée des Sapins', [[-810, 1290], [-815, 1218], [-851, 1146], [-852, 1070], [-803, 982], [-805, 905], [-870, 660], [-200, 320], [-40, 100], [-360, -280], [-650, -920], [-300, -1650], [640, -2150], [240, -2900], [300, -3430]]],
    ['Forêt de la Joux', [[4270, 810], [3220, 410], [2470, -180], [1880, -1030], [2200, -1950], [2730, -2770]]],
  ],
  stops: [['Chalain', -810, 1290], ['Cascade des Sapins', -865, 650, true], ['Balcon de la Joux', -150, -1755, true], ['Le Frasnois', 4270, 810], ['Chaux-du-Dombief', 300, -3430], ['Crêt des Pins', -3550, -2980], ['Doucier', -4550, -500]],
  landmarks: [
    { kind: 'escarpment', x: 1200, z: 4200, scale: 2.8 },
    { kind: 'escarpment', x: -1800, z: -2420, scale: 1.4 },
    { kind: 'jura-bluff', x: 80, z: 2100, yaw: Math.PI / 2 },
    { kind: 'jura-bluff', x: 1190, z: 2350, yaw: 1.13, scale: 1.28 },
    { kind: 'comtois', x: -763, z: 1221, yaw: -0.5 },
    { kind: 'hayloft', x: -975, z: 1319, yaw: -0.42 },
    { kind: 'pontoon', x: -558, z: 1304, yaw: 0.23 },
  ],
}))

export const ALPS = region({
  id: 'alps', title: 'Alpes', name: 'Alpes · Col des Aiguilles', lng: 6.72, lat: 45.68,
  palette: ['#8dae6a', '#628c62', '#3c7161', '#827e76', '#adb2bb', '#e3ecec'],
  terrain(x, z) {
    const climb = Math.max(0, 1580 - z)
    return 1230 + climb * 0.068 + 15 * wave(x, z) + hill(x, z) * 3
      + 64 * bump((x - 150) / 1350) * bump((z + 3100) / 1200)
      + (0.24 + 0.10 * Math.sin(x / 375 + z / 291) + 0.05 * wave(x, z))
        * Math.max(0, Math.abs(x) - 4810, -z - 3870, z - 2200)
  },
  // Lateral moraines and a hollow under the ridge. The normal road
  // cut blends these banks into the existing, grade-limited switchbacks.
  hillside(x, z) {
    const above = Math.min(1, Math.max(0, (850 - z) / 1600))
    const ribs = Math.sin(x / 190 + z / 144) + .47 * Math.cos(x / 81 - z / 93)
    const hollow = bump((z + 2370) / 560) * bump((x + 450) / 1960)
    return above * (17 * ribs + 5 * hill(x, z) - 78 * hollow)
      + 92 * bump((x + 1720) / 470) * bump((z + 650) / 970)
      + 73 * bump((x - 1640) / 435) * bump((z + 1160) / 1040)
      + 46 * bump((x - 3900) / 900) * bump((z + 1750) / 460)
  },
  roads: [
    ['Val des Glaciers', [[-4540, 1230], [-3900, 1730], [-3080, 1570], [-2260, 1090], [-1420, 1010], [-980, 1290], [-700, 1660], [190, 1710], [900, 1910], [1860, 1570], [2760, 1790], [3560, 1160], [4380, 610]]],
    ['Lacets des Mélèzes', [[4380, 610], [4530, -200], [4120, -950], [2950, -1110], [2830, -1200], [2940, -1300], [4250, -1540], [4460, -1720], [4090, -1990], [3340, -2600], [3000, -3330]]],
    ['Route des Crêtes', [[3000, -3330], [2290, -3550], [1340, -3040], [0, -3320], [-760, -3650], [-1520, -3260], [-2880, -3210], [-3670, -3500]]],
    ['Descente du Refuge', [[-3670, -3500], [-4400, -2820], [-4080, -1810], [-2830, -1370], [-2630, -1010], [-3350, -680], [-4260, -280], [-4540, 1230]]],
    ['Col des Aiguilles', [[-700, 1660], [-390, 920], [390, 700], [510, 560], [370, 430], [-1040, 150], [-1160, 20], [-1020, -100], [820, -510], [980, -640], [830, -760], [-650, -1280], [-830, -1480], [-650, -1650], [910, -2040], [1180, -2320], [20, -2700], [0, -3320]]],
  ],
  stops: [
    ['Pont du Torrent', -4071, 1649, true], ['Saint-Laurent', -3811, 1744],
    ['Val Fleuri', -700, 1660], ['Les Mélèzes', 4120, -950], ['Les Aiguilles', 0, -3320],
    ['Le Refuge', -3670, -3500], ['Les Arcs', -3350, -680],
  ],
  landmarks: [
    { kind: 'aiguilles', x: -2100, z: 3270, scale: 2.45, rise: 1.36, yaw: -2.72 },
    { kind: 'snowrange', x: 1800, z: 3700, scale: 2.6 },
    { kind: 'aiguilles', x: 6150, z: 320, scale: 2.85, rise: 1.84, yaw: -1.57 },
    // Leave the full toe of both background massifs beyond the high road.
    { kind: 'aiguilles', x: 350, z: -5510, scale: 2.8, rise: 1.6 },
    { kind: 'snowrange', x: -3200, z: -5440, scale: 2.5 },
    { kind: 'aiguilles', x: -5890, z: -470, scale: 2.55, rise: 1.8, yaw: 1.57 },
    { kind: 'aiguilles', x: 2270, z: 130, scale: 1.15, rise: .84, yaw: -1.47 },
    { kind: 'snowrange', x: -2090, z: -190, scale: 1.04, rise: .71, yaw: 1.4 },
  ],
})

export const DALES = region({
  id: 'dales', title: 'Yorkshire', name: 'Yorkshire · The Dales', lng: -2.13, lat: 54.23,
  palette: ['#b2b65f', '#91a95a', '#7b9b59', '#658853', '#79794e', '#977f73'],
  terrain(x, z) {
    // The railway crosses a hanging valley. Its banks rise over the ends of the deck.
    const u = x + 1230
    const v = z - 1610
    const t = Math.max(0, Math.min(1, u < 0 ? (900 + u) / 330 : (1350 - u) / 920, (630 - Math.abs(v)) / 340))
    const side = Math.max(0, Math.abs(v) - 24)
    const banks = (19 + 38 * bump(u / 232)) * (1 - bump(side / (v < 0 ? 123 : 171)))
    const scar = 26 * bump((u + 416) / 135) * bump((v + 95) / 62)
    const valley = 218 - 0.037 * Math.min(350, u) + banks + scar + 1.8 * Math.sin(v / 39 + u / 87)
    const fell = 215 + 26 * wave(x, z) + 6 * hill(x, z) + 0.023 * Math.abs(z)
      + 78 * bump((x - 810) / 500) * bump((z - 1860) / 680)
      + 78 * bump((x + 2500) / 830) * bump((z + 1030) / 500)
      + 0.105 * Math.max(0, Math.abs(x) - 5050, Math.abs(z) - 3400)
    return fell + t * t * (3 - 2 * t) * (valley - fell)
  },
  roads: [
    ['Wharfedale', [[-4630, 1230], [-3460, 1570], [-2910, 2250], [-2030, 2160], [-1880, 1760], [-1775, 1640], [-1700, 1612], [-1658, 1610], [-1603, 1615], [-1535, 1600], [-1460, 1610], [-1420, 1610], [-1340, 1595], [-1260, 1610], [-1200, 1610], [-1110, 1590], [-990, 1620], [-850, 1550], [-690, 1570], [-300, 1270], [120, 1320], [910, 1160], [1890, 1640], [2830, 1600], [3790, 2290], [4660, 1530]]],
    ['Fell Road', [[4660, 1530], [4770, 820], [4300, 380], [4700, -360], [4310, -1460], [3240, -2020]]],
    ['Moorland Way', [[3240, -2020], [2320, -1870], [1200, -2510], [-400, -2910], [-1600, -3320], [-3100, -2480], [-4320, -1820]]],
    ['The Buttertubs', [[-4320, -1820], [-4540, -930], [-4040, -540], [-4200, 370], [-4630, 1230]]],
    ['Ribblehead', [[-1420, 1610], [-1760, 930], [-1160, 330], [-1420, -380], [-300, -710], [860, -1250], [1200, -2510]]],
    ['Shepherd Lane', [[-4040, -540], [-3040, -810], [-2560, -460], [-2200, 150], [-1160, 330]]],
  ],
  stops: [['Grassington', -690, 1570], ['Wharfedale Viaduct', -1230, 1610, true], ['Mill Beck', -1057, 1605, true], ['Ribblehead Brow', 1064, -1722, true], ['Hawes', 3790, 2290], ['Malham', 3240, -2020], ['Ribblehead', 1200, -2510], ['Kettlewell', -4320, -1820]],
  landmarks: [
    { kind: 'viaduct', x: -1230, z: 1610 },
    { kind: 'dale-church', x: -1174, z: 1800, scale: 1.14, yaw: -1.11 },
    { kind: 'dale-church', x: 3710, z: 2340, scale: 0.74, yaw: 0.28 },
    { kind: 'field-barn', x: -1580, z: 1651, scale: 1.08, yaw: -1.15 },
    { kind: 'escarpment', x: -2720, z: -1320, scale: 1.14 },
  ],
})

export const OUTBACK = region({
  id: 'outback', title: 'Outback', name: 'Australia · Red Centre', lng: 131.04, lat: -25.34,
  palette: ['#e7aa5d', '#da8546', '#c97040', '#b65637', '#974735', '#783d35'],
  hillside: desertRelief,
  terrain: (x, z) => 412 + 9 * wave(x, z) + 2.5 * hill(x, z) + 104 * bump((x - 1750) / 1170) * bump((z + 900) / 1020) + 65 * bump((x + 2050) / 800) * bump(z / 970),
  roads: [
    ['Ochre Highway', [[-4710, 320], [-3840, 1740], [-2930, 2200], [-2120, 1980], [-810, 1800], [-280, 1660], [430, 1750], [1200, 2150], [2760, 2290], [4210, 1350]]],
    ['Gum Creek', [[4210, 1350], [4820, 710], [4580, -820], [3710, -1460], [3830, -2680]]],
    ['Kings Rim', [[3830, -2680], [2420, -3020], [1190, -2790], [-710, -2460], [-1910, -2900], [-2880, -2610]]],
    ['The Olgas', [[-2880, -2610], [-3840, -1950], [-4600, -1630], [-5010, -860], [-4710, 320]]],
    ['Red Rock Drive', [[430, 1750], [1090, 990], [850, 410], [570, 0], [30, -220], [-220, -1110], [-710, -2460]]],
    ['Station Trail', [[-2930, 2200], [-3050, 1610], [-3550, 420], [-3350, -950], [-2820, -2020], [-2880, -2610]]],
  ],
  stops: [['Ochre Lookout', -4237, 1201, true], ['Yulara', 430, 1750], ['Gum Creek', 4210, 1350], ['Ghost Gum Ford', 4860, 340, true], ['Kings Rim', 2420, -3020], ['Red Rock', -220, -1110], ['Kata Tjuta', -3840, -1950]],
  landmarks: RED_CENTRE_PLACES,
})

export const CANARIES = region({
  id: 'canaries', title: 'Tenerife', name: 'Tenerife · Mar y Volcán', lng: -16.64, lat: 28.27,
  waterLevel: 0,
  palette: ['#9c9b57', '#b07d50', '#a65e44', '#815347', '#62454b', '#4b414d'],
  terrain(x, z) {
    const coast = 2180 + 360 * Math.sin(x / 610) - z
    return coast * 0.062 + 10 * wave(x, z) + 4 * hill(x, z)
  },
  hillside: teideRelief,
  extraRoutes: [{ id: 'caldera', name: 'Mar de Nubes', legs: [{ road: 'link' }] }],
  roads: [
    ['Costa de Lava', [[-4440, 550], [-3390, 1710], [-2720, 1860], [-1650, 1250], [-950, 1270], [-310, 1610], [80, 1750], [470, 1680], [870, 2020], [1680, 1920], [2550, 1390], [3450, 1200], [4250, 850]]],
    ['Las Cañadas', [[4250, 850], [4660, -290], [3910, -1340], [3980, -2360], [3180, -3120]]],
    ['Mirador del Teide', [[3180, -3120], [2120, -3410], [1180, -3010], [-680, -3170], [-2080, -3700], [-3690, -2610]]],
    ['Bosque de Pinos', [[-3690, -2610], [-4720, -1850], [-4090, -1300], [-4300, -480], [-4440, 550]]],
    ['Boca Tauce', [[-310, 1610], [-60, 1010], [-660, 650], [-740, 330], [-320, -430], [0, -1120], [-590, -1710], [-280, -2490], [-680, -2770], [-680, -3170]]],
    ['Mar de Nubes', CALDERA],
  ],
  stops: [['Mar de Nubes', 505, -2100, true], ['Observatorio de Izaña', 2530, -2480, true], ['Los Abrigos', -310, 1610], ['Las Cañadas', 3980, -2360], ['El Teide', 1180, -3010], ['Boca Tauce', 0, -1120], ['Vilaflor', -4300, -480]],
  landmarks: TEIDE_PLACES,
})

export const PROVENCE = region({
  id: 'provence', title: 'Provence', name: 'Provence · Plateau de Valensole', lng: 5.97, lat: 43.84,
  palette: ['#e2bf7b', '#c8b663', '#a69c59', '#988169', '#86709b', '#75618a'],
  hillside: plateauRelief,
  terrain: (x, z) => 515 + 23 * wave(x, z) + 3 * hill(x, z) + 0.022 * (1500 - z) + 65 * bump((x - 2300) / 1350) * bump(z / 650),
  roads: [
    ['Route de la Lavande', [[-4760, 1420], [-3630, 1890], [-2420, 1340], [-1210, 1640], [-850, 1810], [-420, 1830], [130, 1700], [560, 1830], [1860, 1320], [2970, 1840], [3820, 1730], [4740, 620]]],
    ['Les Oliviers', [[4740, 620], [4200, -270], [4070, -1340], [4560, -2310]]],
    ['Balcon du Verdon', [[4560, -2310], [3200, -3260], [1790, -3020], [780, -2120], [-210, -2200], [-1060, -2800], [-2380, -2560], [-4010, -3140]]],
    ['Les Cyprès', [[-4010, -3140], [-4410, -2650], [-3890, -1320], [-4760, -710], [-4270, 370], [-4760, 1420]]],
    ['Col du Soleil', [[-420, 1830], [-540, 920], [330, 410], [1190, -290], [1120, -820], [450, -1360], [820, -1730], [780, -2120]]],
    ['Bastide Blanche', [[2970, 1840], [2810, 810], [3420, -140], [3170, -1160], [3200, -3260]]],
  ],
  stops: [
    ['Moulin de la Lavande', -3416, 1844, true], ['Valensole', -420, 1830],
    ['Aqueduc des Pins', 854, 1736, true], ['Riez', 3820, 1730],
    ['Moustiers', 3200, -3260], ['Le Soleil', 780, -2120], ['Oraison', -4410, -2650],
  ],
  landmarks: [
    { kind: 'moulin', ...MILL }, { kind: 'campanile', x: -632, z: 1752 },
    { kind: 'aqueduct', x: 854, z: 1736 },
    { kind: 'monastery', x: 1830, z: 1100, scale: 1.8 }, { kind: 'snowrange', x: -1200, z: -5350, scale: 2.4 },
  ],
})
