import { addDiscovery } from './discovery'
import { expedition } from './expeditions'
import type { WorldDef } from '../world-map'

type Point = [number, number]
interface Region {
  title: string
  name: string
  anchor: Point
  water: number
  gain: number
  palette: string[]
  villages: [string, string, string, string]
  circuits: [string, string, string, string]
  passes: [string, string, string]
  lane: string
  secret: string
  // Each connector runs from its own shore junction to its ridge junction.
  // The fifth control of the first two is also an end of the hidden road.
  grove: Point[]
  pass: Point[]
  spur: Point[]
  cut: Point[]
  east: Point[]
  west: Point[]
}

const regions = {
  peru: {
    title: 'Peru', name: 'Peru · Valley of the Sun', anchor: [-72.19, -13.31], water: 2650, gain: 1084,
    palette: ['#9ea452','#d3ac61','#b28053','#8e5842','#685d65','#e6e2d9'],
    villages: ['Coya', 'Pisac', 'Puna Alta', 'Chinchero'],
    circuits: ['Urubamba terraces', 'Condor balcony', 'Vilcanota ridge', 'Salt pans'],
    passes: ['Abra del Sol', 'Paso del Cóndor', 'Camino de la Luna'],
    lane: 'Camino de Piedra', secret: 'Inti Punku',
    grove: [[-5140,2020],[-5210,1120],[-6360,460],[-5760,-1080],[-5080,-2130],[-4690,-3580],[-6060,-4470],[-5570,-5890],[-6510,-7210],[-5450,-8820],[-5020,-10300]],
    pass: [[-380,2020],[-720,940],[610,130],[-1060,-1210],[-730,-2450],[-390,-3300],[1240,-3670],[1350,-3980],[-680,-4460],[-920,-4830],[970,-5340],[1210,-5690],[-860,-6100],[-1080,-6610],[1390,-7370],[840,-8100],[-680,-8780],[-260,-10120]],
    spur: [[4890,2010],[4770,880],[3570,-460],[5040,-1590],[4110,-3030],[5550,-4090],[6080,-5550],[4130,-6790],[5050,-8220],[4420,-9440],[4540,-10760]],
    cut: [[-4300,-2180],[-3470,-1510],[-2770,-1860],[-2380,-2810],[-1560,-2500]],
    west: [[-8220,-10110],[-9390,-7800],[-8310,-6170],[-9640,-4590],[-8550,-2630],[-9310,-1130],[-8270,780]],
    east: [[8290,1560],[9470,320],[8140,-1460],[9360,-2930],[8020,-4360],[8810,-5750],[7770,-7700],[9320,-8760]],
  },
  bali: {
    title: 'Bali', name: 'Bali · Water temples', anchor: [115.28,-8.4], water: 0, gain: 828,
    palette: ['#aacc60','#65a444','#3f813a','#21624b','#464b5f','#978879'],
    villages: ['Sanur', 'Candidasa', 'Kintamani', 'Munduk'],
    circuits: ['Jukung coast', 'Agung foothills', 'Batur caldera', 'Water gardens'],
    passes: ['Jatiluwih', 'Gunung Batur', 'Sidemen'],
    lane: 'Bamboo road', secret: 'Moonlit Meru',
    grove: [[-5710,2080],[-5350,1110],[-4180,270],[-4950,-1070],[-5980,-1690],[-6460,-2740],[-4350,-3970],[-5200,-5230],[-4290,-6210],[-5950,-7250],[-6160,-8630],[-5230,-10220]],
    pass: [[920,2030],[760,810],[-640,60],[610,-890],[920,-2090],[-230,-3220],[-1230,-3740],[-460,-4910],[-1440,-6670],[260,-7720],[-380,-8550],[940,-10360]],
    spur: [[5570,2060],[5860,1070],[4590,110],[5650,-920],[5300,-2120],[3670,-3230],[4960,-4070],[4380,-5190],[6070,-5850],[5210,-7320],[4800,-8590],[4760,-9900]],
    cut: [[-5110,-2010],[-4520,-2870],[-3640,-2570],[-2720,-1280],[-1600,-1630],[-960,-2440],[70,-2180]],
    west: [[-8600,-10520],[-9530,-8850],[-7760,-7780],[-9090,-6330],[-7490,-5060],[-8720,-3480],[-7980,-1330],[-9130,260]],
    east: [[8440,1770],[8080,60],[9620,-1750],[7940,-2750],[8770,-4380],[8150,-6600],[9260,-8490]],
  },
  patagonia: {
    title: 'Patagonia', name: 'Patagonia · Icefields', anchor: [-72.91,-49.35], water: 212, gain: 955,
    palette: ['#c5af64','#8e953d','#50744e','#536266','#8990a4','#edf5ff'],
    villages: ['Bahía Azul', 'El Chaltén', 'Cerro Norte', 'Puesto Viejo'],
    circuits: ['Viedma shore', 'Pampa winds', 'Icefield traverse', 'Valley of the spires'],
    passes: ['Laguna Torre', 'Paso del Viento', 'Cuesta del Puma'],
    lane: 'Glacier trail', secret: 'Blue ice cave',
    grove: [[-4640,1960],[-4720,950],[-5730,130],[-6230,-1490],[-5360,-3100],[-4160,-4240],[-5390,-5280],[-5800,-6680],[-4440,-8020],[-5010,-9630],[-5070,-10850]],
    pass: [[-1040,2060],[-970,890],[320,-40],[1090,-1440],[490,-3170],[-1100,-4440],[-770,-5380],[1360,-5950],[1180,-6540],[-650,-7030],[-1440,-8400],[680,-9390],[380,-10690]],
    spur: [[5390,2010],[5240,830],[4110,-220],[3410,-2030],[5430,-3220],[4450,-4770],[5940,-6320],[5480,-7310],[4020,-8750],[4580,-10320]],
    cut: [[-4750,-2700],[-3810,-2030],[-2260,-2170],[-1460,-3240],[-300,-2740]],
    west: [[-8830,-9890],[-8010,-8060],[-9390,-6950],[-9380,-5400],[-7620,-3910],[-8550,-1920],[-9270,110]],
    east: [[8660,1610],[9230,-320],[7290,-2160],[9160,-3810],[8930,-6000],[7760,-7120],[8650,-8400]],
  },
  newzealand: {
    title: 'New Zealand', name: 'New Zealand · Southern Alps', anchor: [168.47,-44.85], water: 310, gain: 1020,
    palette: ['#a5bf5b','#739f3d','#287358','#355969','#928e9d','#eef5fa'],
    villages: ['Glenorchy', 'Kingston', 'The Divide', 'Paradise'],
    circuits: ['Wakatipu shore', 'Shepherd’s run', 'Aoraki skyline', 'Fern valley'],
    passes: ['Routeburn', 'Crown Saddle', 'Kawarau gorge'],
    lane: 'Beech track', secret: 'Silver Fern Falls',
    grove: [[-5280,2050],[-5620,1020],[-4570,-240],[-5610,-1510],[-4720,-2510],[-4080,-3860],[-5520,-4490],[-6150,-6370],[-4970,-7250],[-6110,-8640],[-5500,-9950]],
    pass: [[370,1990],[160,1070],[-1260,50],[-1040,-1410],[-380,-2350],[1350,-3410],[970,-4790],[-1130,-5520],[-830,-6600],[620,-7310],[1310,-8400],[-720,-9390],[-690,-10610]],
    spur: [[4670,2070],[4920,920],[6190,-120],[4600,-1530],[4810,-3160],[3430,-4120],[5500,-4940],[3670,-5680],[4130,-6530],[6460,-7400],[5330,-8760],[5540,-10440]],
    cut: [[-3840,-2530],[-3180,-3270],[-2430,-3010],[-1930,-1970],[-1140,-2780]],
    west: [[-8200,-10080],[-9290,-8220],[-7860,-6650],[-8580,-5650],[-8040,-4230],[-9320,-2770],[-7760,-1260],[-9070,440]],
    east: [[8540,1900],[7910,80],[9430,-690],[8590,-2280],[9510,-4570],[7630,-5750],[9360,-7030],[7960,-8590]],
  },
} satisfies Record<string, Region>

export type SouthernRegion = keyof typeof regions
export const isSouthern = (id: string): id is SouthernRegion => Object.hasOwn(regions, id)
const bump = (a: number) => Math.exp(-a*a)
const unit = (a: number) => Math.max(0, Math.min(1, a))

// The crater is east of the cone, just inside the Gunung Batur hairpin.
// Its outer bank stops short of the road so the stage profile stays intact.
export const BATUR = {
  x: -2600, z: -6580, level: 555, hand: 1 as const,
  radius(x: number, z: number) {
    const dx = (x + 2600) / 1060
    const dz = (z + 6580) / 755
    const r = Math.hypot(dx, dz)
    return r + .042 * unit(-dx) * Math.sin(z/102 + x/188)
  },
}

// Pin the centre line at the chosen scene so riders can stop there from
// either direction. The pass is ridden in reverse on the ridge stage.
const landmarks: Record<SouthernRegion, WorldDef['stops']> = {
  peru: [
    { name: 'Andenes de Coya', x: -2770, z: 1872, stamp: 'terraces' },
    { name: 'Puerta del Inca', x: 1273, z: -3702, stamp: 'gate' },
    { name: 'Torre del Sol', x: 858, z: -10011, stamp: 'observatory' },
  ],
  bali: [
    { name: 'Tirta Falls', x: -4630, z: 1843, stamp: 'waterfall' },
    { name: 'Sawah Batur', x: -834, z: -4315, stamp: 'rice' },
    { name: 'Jalan Penjor', x: -1547, z: -11197, stamp: 'penjor' },
  ],
  patagonia: [
    { name: 'Teleférico Sur', x: -2876, z: 1848, stamp: 'gondola' },
    { name: 'Bóveda Azul', x: -990, z: -5098, stamp: 'glacier' },
    { name: 'Tres Agujas', x: 2036, z: -10337, stamp: 'needles' },
  ],
  newzealand: [
    { name: 'Kepler Falls', x: 35, z: 2003, stamp: 'cascade' },
    { name: 'Crown Bridge', x: 1098, z: -4630, stamp: 'bridge' },
    { name: 'Balloon Field', x: 9309, z: -543, stamp: 'balloon' },
  ],
}

function southern(id: SouthernRegion): WorldDef {
  const d: Region = regions[id]
  const { grove, pass, spur, west, east, water } = d
  const head = (line: Point[]) => line[line.length-1]
  const phase = d.anchor[0]
  const coast = (x: number) => 2210 + 92*Math.sin(x/539+phase) + 35*Math.sin(x/127)
  const base = expedition({
    id, title: d.title, name: d.name, lng: d.anchor[0], lat: d.anchor[1],
    palette: d.palette, villages: d.villages, circuits: d.circuits, waterLevel: water, places: [],
    south: [[-8610,1820],[-8060,1960],[-7350,1850],[-6670,1990],grove[0],[-3650,1660],[-2710,1880],
      [-1840,1870],pass[0],[1990,1610],[3230,1910],spur[0],[6860,1660],[7520,1750]],
    east, west,
    north: [[8360,-10150],[6930,-11200],head(spur),[2770,-11170],[1820,-10200],head(pass),
      [-2030,-11200],[-3780,-9940],head(grove),[-7060,-11140]],
    crossings: [[d.passes[0],grove],[d.passes[1],pass],[d.passes[2],spur]],
    terrain(x,z) {
      const t = Math.max(0, 1870-z)
      const climb = t*d.gain/12400 + 14*Math.sin(t/680+phase) + 9*Math.cos(x/330+z/461)
      const height = 13 + Math.max(0,climb-8) + 7*Math.cos(x/390+phase) + 2.8*Math.sin(x/129+z/235)
      const waterline = 4+(coast(x)-z)*.26
      if (id === 'bali' && z < -5550 && z > -7610) {
        const r = BATUR.radius(x,z)
        if (r < 1.27) {
          const bowl = BATUR.level + (r-1)*131
          const bank = Math.max(height, BATUR.level + 9 - 60*unit((r-1.09)/.18))
          return bowl + (bank-bowl)*unit((r-1.045)/.025)
        }
      }
      return water + Math.max(-65, Math.min(height,waterline))
    },
    hillside(x,z) {
      if (z > 2110) return 0
      const mass = (cx: number, cz: number, rx: number, rz: number) => bump((x-cx)/rx)*bump((z-cz)/rz)
      const fold = .98 + .16*Math.cos(z/135+x/113) + .09*Math.sin(x/71-z/89)
      const ranges = 680*mass(-7080,-3320,1250,2200) + 740*mass(2620,-6500,1020,2200)
        + 630*mass(-3050,-7040,1240,2100) + 580*mass(7040,-4700,1060,3020)
        + 450*mass(-7280,520,1260,590) + 580*mass(2810,-850,1650,1250)
      const wall = 970*mass(-460,-12500,7400,1360)
      const volcano = 1080*mass(-3920,-6850,760,1240) - 430*mass(-3920,-6850,310,350)
      const fjord = 1070*mass(-3350,-430,480,1840) + 770*mass(6840,-2500,530,2880)
      const spires = 1120*mass(-6800,-2000,525,930) + 910*mass(-6050,-2510,440,1080)
      const relief = id === 'peru' ? 32*Math.floor((ranges+wall)/32)
        : id === 'bali' ? ranges*.48 + volcano : id === 'patagonia' ? ranges+wall+spires : ranges+wall*.74+fjord
      if (id === 'bali') {
        const rim = unit((BATUR.radius(x,z)-1.04)/.34)
        return Math.max(0, relief*fold) * rim*rim*(3-2*rim) * unit((2110-z)/900)
      }
      // Cut the valleys across Crown Saddle after profiling the pass.
      // Ground under the suspension deck still follows the exact road bed.
      if (id === 'newzealand') {
        const lower = bump((.56*(x-1097)+.83*(z+4629))/86)*mass(1097,-4629,540,540)
        const upper = bump((.16*(x+764)-.99*(z+10245))/93)*mass(-764,-10245,515,515)
        return relief*fold*unit((2110-z)/900) - 145*(lower+upper)
      }
      return Math.max(0, relief*fold) * unit((2110-z)/900)
    },
  })
  const middle = d.cut[Math.floor(d.cut.length/2)]
  base.bounds = { x0:-10500, x1:10500, z0:-12000, z1:3500 }
  for (const road of base.roads) road.maxGrade ??= .096
  base.roads.push({ id:'secret', name:d.lane, pts:[grove[4], ...d.cut, pass[4]], half:2.5,
    unmarked:true, maxGrade:.093, destination:{ x:middle[0], z:middle[1] } })
  base.stops.push(...landmarks[id])
  base.stops.push({ name:d.secret, x:middle[0], z:middle[1], secret:true })
  // A short, low shore option for recovery days, before the climbing stages.
  base.routes.splice(1,0,{
    id:'shore', name:d.villages[0] + ' · ' + d.circuits[0],
    legs:[{road:'south',to:'pass'}],
  })
  base.routes.push({
    id:'secret', name:d.lane,
    legs:[{road:'secret'}, {road:'pass',from:'secret'}, {road:'north',from:'pass',to:'grove'},
      {road:'grove',from:'end',to:'secret'}],
  })
  // Join the lower slopes without moving any previously explored road.
  const shortcuts: Record<SouthernRegion, [string, Point[]]> = {
    peru: ['Coya circuit',[grove[1],[-4610,810],[-3490,1120],[-2220,470],[-1350,700],pass[1]]],
    bali: ['Tirta circuit',[grove[1],[-4890,1370],[-3420,1160],[-1710,1220],[170,1080],pass[1]]],
    patagonia: ['Bahía circuit',[grove[1],[-4140,720],[-3390,1140],[-2680,150],[-1870,650],[-1490,610],pass[1]]],
    newzealand: ['Kepler circuit',[grove[1],[-4960,1300],[-3830,740],[-2350,1060],[-1390,380],[-460,1340],pass[1]]],
  }
  addDiscovery(base,...shortcuts[id])
  return base
}

export const SOUTHERN_WORLDS = (Object.keys(regions) as SouthernRegion[]).map(southern)
