import { BATUR } from './southern'
import type { CompiledRoad, RoadDef, WorldDef } from '../world-map'

type Point = [number, number]
interface District {
  // Both entry points are original controls of the northern road. The sign
  // turns the watershed east or west without changing the existing roads.
  entry: Point
  exit: Point
  hand: 1 | -1
  datum: number
  grade: number
  relief: number
  names: [waterfront: string, summit: string, switchbacks: string, shortcut: string, secret: string, circuit: string]
  stops: [port: string, high: string, refuge: string, balcony: string, fork: string]
  // Authored approaches between the shared junctions, in metres east/north.
  ridge: Point[]
  bends: Point[]
  woods: Point[]
}

const districts: Record<string, District> = {
  china: {
    entry: [-4290,-3410], exit: [-1590,-3240], hand: 1, datum: 516, grade: .093, relief: 1,
    names: ['Jade Canal · Water Town', 'Temple of the Clouds', 'Nine Dragon Bends', 'Bamboo Gorge', 'Lantern Road', 'The Celestial Circuit'],
    stops: ['Jade Canal', 'Cloud Temple', 'Lantern Town', 'Bamboo Gate', 'Tea Wharf'],
    ridge: [[-6920,9520],[-7310,10320],[-6950,10740],[-5970,10590],[-5550,11070],[-5730,11620],[-5140,12080],[-4020,11680],[-3310,11910],[-3380,12550],[-2790,12910],[-1860,12320],[-1130,12450]],
    bends: [[5630,9140],[6760,9420],[6950,9640],[6830,9800],[5530,9850],[5170,10110],[5420,10380],[7070,10560],[7290,10840],[7090,11080],[5400,11270],[5170,11510],[5340,11700],[6490,11930],[6920,12470]],
    woods: [[-5510,9020],[-5190,9600],[-4510,9780],[-3990,9070],[-3550,8440],[-2910,8070]],
  },
  norway: {
    entry: [-4100,-3490], exit: [-1300,-3860], hand: 1, datum: 446, grade: .091, relief: 1.24,
    names: ['Fishermen’s Islands', 'Trollstigen Heights', 'The Troll Ladder', 'Hanging Valley', 'The Ferry Road', 'Fjord to Summit'],
    stops: ['Red Quay', 'Troll Wall', 'Ferry Point', 'Hanging Valley', 'Island Pier'],
    ridge: [[-6590,9660],[-6150,10020],[-6400,10460],[-7150,10980],[-7220,11800],[-6750,12220],[-6030,12000],[-5510,12630],[-4960,13220],[-3910,12470],[-3120,13080],[-1870,13530],[-950,12930]],
    bends: [[5670,9020],[7190,9270],[7370,9480],[7160,9650],[5160,9710],[4980,9890],[5180,10140],[7120,10180],[7350,10390],[7170,10570],[5380,10600],[5190,10790],[5350,10990],[6990,11150],[7220,11360],[6980,11540],[5450,11620],[5250,11840],[5470,12040],[6640,12240],[7030,12570]],
    woods: [[-5400,8740],[-5000,8370],[-4240,8400],[-3610,8790],[-3080,8600],[-2810,8190]],
  },
  rockies: {
    entry: [4790,-3420], exit: [1590,-3120], hand: -1, datum: 1614, grade: .094, relief: 1.38,
    names: ['Emerald Lake', 'Glacier Divide', 'Timberline Parkway', 'The Railway Cut', 'Wilderness Lodges', 'Icefields Circuit'],
    stops: ['Emerald Bay', 'Glacier Pass', 'Log Lodge', 'Railway Cut', 'Canoe Point'],
    ridge: [[-6150,9730],[-6460,10480],[-7120,10980],[-6800,11870],[-5930,12600],[-5040,12160],[-4180,12690],[-3810,13660],[-2890,13950],[-2210,13370],[-1510,13710],[-880,13220]],
    bends: [[5700,9150],[6840,9250],[7550,10060],[7250,10870],[6070,10800],[5300,11130],[5460,11610],[6410,11640],[7280,12150],[7090,12610]],
    woods: [[-5300,8800],[-4830,9240],[-4490,10030],[-3840,9990],[-3250,9410],[-3170,8760],[-2800,8160]],
  },
  iceland: {
    entry: [4270,-2890], exit: [1720,-3250], hand: -1, datum: 215, grade: .088, relief: .94,
    names: ['Black Sand Lagoon', 'The Ice Cap', 'Basalt Staircase', 'Caldera Rim', 'Geyser Valley', 'Fire and Ice Circuit'],
    stops: ['Black Beach', 'Ice Cap', 'Hot Springs', 'Caldera Rim', 'Glacier Pier'],
    ridge: [[-6920,9390],[-7210,10250],[-6560,11040],[-5900,10980],[-5200,11560],[-4340,13210],[-3620,13500],[-3010,13410],[-2660,12610],[-1640,12010],[-1020,12420]],
    bends: [[5890,9020],[6770,9270],[7080,9930],[6580,10200],[5650,10490],[5110,11010],[5250,11780],[6130,11920],[6770,12450]],
    woods: [[-5600,9080],[-5400,9540],[-4750,9650],[-4250,9320],[-3720,9620],[-3120,9230],[-2920,8510],[-2620,8120]],
  },
  tuscany: {
    entry: [-4760,-3550], exit: [-980,-2720], hand: 1, datum: 302, grade: .086, relief: .57,
    names: ['Lago dei Girasoli', 'Fortezza Alta', 'Strada del Marmo', 'Via degli Ulivi', 'Borgo Segreto', 'Anello delle Torri'],
    stops: ['Girasoli', 'La Fortezza', 'Borgo Alto', 'Cava Bianca', 'Oliveto'],
    ridge: [[-6890,9420],[-7160,10140],[-6800,10910],[-5680,10890],[-4950,11670],[-3900,11490],[-3040,10970],[-2440,11760],[-2390,12580],[-1580,13080],[-970,12780]],
    bends: [[6040,9110],[7070,9550],[6860,10090],[5880,10340],[5590,11100],[6160,11470],[7370,11630],[7470,12160],[6890,12570]],
    woods: [[-5230,9190],[-4710,9030],[-4490,8550],[-3950,8420],[-3290,8920],[-2860,8790],[-2600,8200]],
  },
  utah: {
    entry: [-4000,-3810], exit: [-1720,-3770], hand: 1, datum: 1420, grade: .09, relief: .9,
    names: ['Red Reservoir', 'Monument Plateau', 'The Switchback Wall', 'Slot Canyon', 'The Lost Mine', 'Red Mesa Circuit'],
    stops: ['Red Basin', 'Mesa Arch', 'Lost Mine', 'The Narrows', 'Dry Gulch'],
    ridge: [[-7030,9460],[-7190,10220],[-6980,10930],[-6330,11200],[-5730,12320],[-4650,12890],[-3980,12280],[-3440,12480],[-3360,13230],[-2480,13780],[-1700,13260],[-850,12820]],
    bends: [[6000,8860],[7380,9240],[7200,9530],[5350,9960],[5130,10250],[5460,10440],[6980,10480],[7380,10900],[7080,11330],[5880,11580],[5670,12010],[6710,12470]],
    woods: [[-5710,8750],[-5060,8460],[-4460,8630],[-3950,9120],[-3360,8890],[-2960,8470],[-2680,8030]],
  },
  asturias: {
    entry: [4210,-3500], exit: [1650,-3660], hand: -1, datum: 1144, grade: .092, relief: 1.04,
    names: ['Lagos de la Vega', 'Santuario de las Cumbres', 'Los Lagos Altos', 'Garganta del Río', 'Camino de la Ermita', 'Vuelta al Macizo'],
    stops: ['Lago Azul', 'Santuario', 'La Ermita', 'La Garganta', 'La Vega'],
    ridge: [[-6580,9550],[-7020,10050],[-6900,11180],[-6270,11310],[-5790,11890],[-5900,12510],[-5310,12890],[-4230,12270],[-3640,11640],[-2840,12030],[-2530,13160],[-1820,13330],[-1080,12780]],
    bends: [[6150,9220],[6690,9600],[6040,9910],[5140,10120],[4860,10630],[5370,11050],[6990,11140],[7180,11570],[5940,11900],[5820,12190],[6710,12450]],
    woods: [[-5280,8740],[-4960,9080],[-4400,9230],[-3970,8780],[-3430,8600],[-3090,8190],[-2520,8070]],
  },
  mexico: {
    entry: [3970,-3180], exit: [1620,-3600], hand: -1, datum: 1295, grade: .089, relief: .79,
    names: ['Lago de las Flores', 'Pirámide del Sol', 'Camino de la Sierra', 'Cascadas de la Selva', 'Calle de los Arcos', 'Vuelta del Volcán'],
    stops: ['Las Flores', 'Pirámide', 'Los Arcos', 'Cascadas', 'El Mercado'],
    ridge: [[-6660,9690],[-6090,10140],[-6250,10900],[-7110,11680],[-6990,12210],[-6040,12850],[-4960,12540],[-3990,12750],[-3290,13710],[-2600,14060],[-2160,13430],[-1350,12960]],
    bends: [[5660,9250],[5890,9870],[7280,9980],[7460,10550],[6610,10980],[5870,11210],[6010,11740],[7160,11880],[7410,12350],[6900,12610]],
    woods: [[-5300,8920],[-4870,8460],[-4470,8590],[-3930,9310],[-3710,9730],[-3190,9600],[-2850,8840],[-2630,8080]],
  },
}

// In local coordinates north is positive. Both sides of the climb reach
// the same peak. Keep the two valley junctions and the upper cut-through
// on explicit control points so road compilation welds all four arms.
const quay: Point = [-5720,6000]
const fork: Point = [-2030,6430]
const west: Point = [-6320,8840]
const east: Point = [-1910,8060]
const ridge: Point = [0,12750]
const spur: Point = [5320,8100]
const peak: Point = [6800,13800]
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => x * x * (3 - 2 * x)

export function reservoirDistance(x: number, north: number) {
  const r = Math.hypot((x + 4200) / 1350, (north - 7140) / 810)
    + .024 * Math.sin(x / 133 + north / 101) + .018 * Math.sin(x / 51 - north / 116)
  // Bring the central inlet up to the quay, leaving a dry strip on the
  // road side. The same contour drives the map and the lake's depth.
  const quay = smooth(clamp(1 - Math.abs(x + 4200) / 640)) * smooth(clamp((6800 - north) / 340))
  return r + (1 + (6251 - north) / 600 - r) * quay
}

// Below the ridge is a perched lake. Its datum is independent of the sea
// and of the lower lakes. Never change the inputs to the older profiles.
export function districtLake(def: WorldDef) {
  if (def.id === 'bali') return BATUR
  const d = districts[def.id]
  if (!d) return
  return { x: -4200 * d.hand, z: -7140, level: d.datum - 4, hand: d.hand,
    radius: (x: number, z: number) => reservoirDistance(x*d.hand,-z) }
}

export function districtWaterAt(def: WorldDef, x: number, z: number) {
  if (def.id === 'bali' && z < -5550 && z > -7610 && BATUR.radius(x,z) <= 1.07) return BATUR.level
  const d = districts[def.id]
  if (d && z < -6150 && z > -8100 && Math.abs(x * d.hand + 4200) < 1520
    && reservoirDistance(x * d.hand, -z) <= 1.07) return d.datum - 4
  return def.waterLevel ?? 0
}

function uplands(d: District, x: number, north: number) {
  const lake = reservoirDistance(x, north)
  const radius = Math.hypot(peak[0] - x, peak[1] - north)
  const climb = Math.max(0, 12180 - radius)
  const roll = 6 * Math.sin(x / 356 + north / 487) + 4 * Math.cos(x / 235 - north / 306)
  const height = climb * d.grade + roll + 7 * Math.sin(climb / 430)
  if (lake >= 1.65) return d.datum + height
  const rim = Math.min(4, (lake - 1) * 55) - 4
  return d.datum + rim + smooth(clamp((lake - 1.12) / .53)) * (height - rim)
}

// Relief off the riding line. The narrow divide between the two
// ascents opens into a saddle at the balcony road.
function divide(id: string, d: District, x: number, n: number) {
  const mound = (u: number, v: number) => Math.exp(-u*u - v*v)
  const rib = 1 + .13 * Math.sin(x / 111 + n / 148) + .075 * Math.sin(n / 54 - x / 69)
  const north = 780 * mound((x + 2900) / 3750, (n - 14920) / 1100)
  const centre = 870 * mound((x - 2950) / 1420, (n - 11150) / 1540)
  const west = 425 * mound((x + 4280) / 1880, (n - 10510) / 850)
  const east = 665 * mound((x - 8220) / 820, (n - 9800) / 2900)
  const basin = 260 * mound((x + 4130) / 1830, (n - 5110) / 410)
  const approach = 430 * mound((x - 1500) / 1320, (n - 7440) / 850)
  const cone = Math.hypot(x - 3070, n - 11140)
  const volcano = id === 'iceland' || id === 'mexico'
    ? 390 * Math.exp(-(((cone - 515) / 465) ** 2)) - 370 * Math.exp(-((cone / 450) ** 2)) : 0
  const ridge = north + centre + west + east + basin + approach + volcano
  const relief = id === 'utah' ? 45 * Math.floor(ridge / 45) : ridge
  return d.relief * relief * rib * smooth(clamp((reservoirDistance(x, n) - 1.09) / .32))
}

/** Match each pin to a sampled station. Allow a clear run-out before a summit junction. */
export function districtStation({ def, track }: CompiledRoad) {
  const pin = def.destination
  if (!pin) return -1
  let best = Infinity
  let station = 0
  for (let i = 0; i < track.n; i++) {
    const d = (track.x[i] - pin.x) ** 2 + (track.z[i] - pin.z) ** 2
    if (d < best) {
      best = d
      station = track.s[i]
    }
  }
  return Math.min(station, track.total - 130)
}

// Discoverable landmarks on the hidden lanes. Keep the public destinations
// as they were and only reveal these names after a ride crosses the site.
const secrets: Record<string, [string,number,number]> = {
  china: ['Pagoda of the Pines',-3621,-8513],
  norway: ['Forest stave church',-4867,-8337],
  rockies: ['Larch lookout',3193,-8861],
  asturias: ['Ermita del Monte',3390,-8567],
  mexico: ['Cascada Escondida',3158,-9569],
  iceland: ['Red chapel',3086,-9175],
  utah: ['Whisper Arch',-2289,-8065],
  tuscany: ['Badia degli Ulivi',-4599,-8783],
}

export function expandDistrict(def: WorldDef): WorldDef {
  const d = districts[def.id]
  if (!d) return def
  const { hand, names, stops } = d
  const [name, x, z] = secrets[def.id]
  const map = ([x, n]: Point): Point => [x * hand, -n]
  const [a, az] = d.entry
  const [b, bz] = d.exit
  const lane = def.roads[0].unmarked
  const road = (id: string, i: number, line: Point[], narrow = false): RoadDef => ({
    id, name: names[i], pts: line.map(map), half: narrow || lane ? 2.55 : 3.08,
    maxGrade: .096, unmarked: narrow || lane,
  })
  // The valley and mountain roads see a different alignment in each
  // district. Hold the junction tangents as the curves open out.
  const roll = 310 * Math.sin(d.datum)
  const bend = 420 * Math.sin(d.datum * .23)
  const shore = road('shore', 0, [
    [a*hand,-az],[a*hand-20,-az+310],[-4860,4470],[-5490,4670+roll*.41],[-5930,5120],[-6000,5680],
    [-5910,5930],quay,[-5410,6010],[-5090,6050],[-4680,6170],[-4390,6220],[-4140,6220],
    [-3780,6190],[-3450,6150],[-3170,6250],[-2790,6500],[-2390,6520],fork,[-1660,6320],
    [-1250,6050],[-1490+roll,5550],[-1170+roll,4940],[b*hand,-bz+400],[b*hand,-bz],
  ])
  const high = road('skyline', 1, [
    quay,[-5730,6300],[-5820,6840],[-5770,7420],[-6090,7730],[-6430,7950],[-6440,8460],west,
    ...d.ridge,[-490,12790],ridge,[450,12760],[1160,12900+roll],[1700,13300+roll],[2160,13100],
    [2720,13420+bend],[3200,14100+bend],[3890,14060],[4230,13520+roll],[4920,13310+roll],
    [5600,13710],[6340,13880],peak,
  ])
  const bends = road('switchbacks', 2, [
    fork,[-1970,6880],[-2120,7390],[-1940,7790],east,[-1800,8410],[-1350,8660],[-640,8290+roll],
    [-320,7600],[70,6830+bend],[680,5940+bend],[1720,5740],[2280,6080+roll],[3130,5650+roll],
    [3800,5960],[3860,6400],[4400,6720+bend*.55],[5290,7100],[5400,7650],spur,
    [5340,8580],...d.bends,[6680,13260],peak,
  ])
  const mid = road('balcony', 3, [
    ridge,[-40,12330],[-410+roll,11540],[-250,10900],[470,10350+bend],[1230,10420+roll],
    [1620,9620],[2230,9130+bend],[2990,8920+roll],[3070,8380],[3830,8020+roll],[4660,8070],spur,
  ], true)
  const secret = road('hidden', 4, [west,[-6000,8850],...d.woods,[-2240,8070],east], true)
  const summitLoop = [
    { road: 'skyline' }, { road: 'switchbacks', from: 'end', to: 'start' },
    { road: 'shore', from: 'switchbacks', to: 'skyline' },
  ]
  const crossLoop = (via: string) => [
    { road: via }, { road: 'switchbacks', from: via, to: 'start' },
    { road: 'shore', from: 'switchbacks', to: 'skyline' }, { road: 'skyline', to: via },
  ]
  function pin(road: RoadDef, name: string, [x, z]: Point, viewpoint = false) {
    road.destination = { x, z }
    return { name, x, z, viewpoint }
  }
  return {
    ...def,
    bounds: { x0: -8650, x1: 8650, z0: -15200, z1: def.bounds.z1 },
    terrain(x, z) {
      if (z >= -4000) return def.terrain(x, z)
      const y = uplands(d, x * hand, -z)
      if (z <= -6000) return y
      const start = def.terrain(x, -4000)
      return start + smooth((-z - 4000) / 2000) * (y - start)
    },
    hillside(x, z) {
      if (z >= -4000) return def.hillside?.(x, z) ?? 0
      const mix = smooth(clamp((-z-4000)/1400))
      return (1-mix) * (def.hillside?.(x, z) ?? 0) + mix * divide(def.id, d, x*hand, -z)
    },
    roads: [...def.roads, shore, high, bends, mid, secret],
    stops: [...def.stops, pin(shore, stops[0], map([-4140,6220])), pin(high, stops[1], map(peak), true),
      pin(secret, stops[2], secret.pts[Math.floor(secret.pts.length/2)]), pin(mid, stops[3], mid.pts[6], true),
      { name: stops[4], x: fork[0] * hand, z: -fork[1] }, { name, x, z, secret:true, viewpoint:true }],
    routes: [...def.routes,
      { id: 'shore', district: true, name: names[0], legs: [{ road: 'shore' }] },
      { id: 'summit', district: true, name: names[1], legs: [{ road: 'skyline' }] },
      { id: 'hidden', district: true, name: names[4], legs: crossLoop('hidden') },
      { id: 'balcony', district: true, name: names[3], legs: crossLoop('balcony') },
      { id: 'circuit', district: true, name: names[5], legs: summitLoop },
    ],
  }
}
