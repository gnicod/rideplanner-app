import { addDiscovery } from './discovery'
import type { LandmarkStamp } from '../landmark-stamps'
import type { WorldDef } from '../world-map'
import { expedition } from './expeditions'

type Point = [number, number]
interface Region {
  title: string
  name: string
  origin: Point
  water: number
  gain: number
  palette: string[]
  towns: [string, string, string, string]
  perimeter: [string, string, string, string]
  climbs: [string, string, string]
  lanes: [string, string]
  seals: [string, LandmarkStamp][]
  hidden: string
  grove: Point[]
  pass: Point[]
  spur: Point[]
  link: Point[]
  secret: Point[]
  coast: Point[]
  east: Point[]
  west: Point[]
}

const regions = {
  lapland: {
    title: 'Lapland', name: 'Lapland · Arctic lights', origin: [27.03,68.62], water: 118, gain: 455,
    palette: ['#9ec9da','#83a7bd','#587998','#7885af','#b4c6e7','#f9fbff'],
    towns: ['Inari','Ivalo','Kaunispää','Lemmenjoki'],
    perimeter: ['Inari lakeside','Pine river','White fells','Reindeer trail'],
    climbs: ['Tunturitie','Aurora pass','Snow ghost ridge'],
    lanes: ['Lantern lake','Ice road'], hidden: 'Crystal chapel',
    seals: [['Glass igloos','igloos'],['Reindeer fell','antlers'],['Midnight camp','lavvu']],
    grove: [[-5070,1850],[-5120,800],[-4460,110],[-4910,-930],[-5480,-1910],[-4510,-3090],[-5580,-4140],[-4900,-5740],[-6120,-7110],[-5010,-8160],[-4830,-10020]],
    pass: [[-460,1950],[-540,700],[170,110],[-420,-910],[-820,-2380],[640,-3420],[-530,-4620],[780,-5850],[-1280,-7270],[230,-8060],[740,-9010],[250,-10520]],
    spur: [[4890,1720],[5110,810],[3780,-460],[5010,-1920],[4210,-2960],[4900,-3930],[5360,-4790],[4040,-6280],[5830,-7570],[4820,-8510],[4930,-10150]],
    link: [[-3930,110],[-2810,-570],[-1950,90],[-1130,-360],[-520,190]],
    secret: [[1390,-4480],[2440,-5480],[3650,-4570],[4270,-4740]],
    coast: [[1280,1760],[2170,1940],[3240,1510],[4020,1580]],
    east: [[8450,1660],[9270,340],[7610,-1210],[8370,-2350],[7630,-3790],[9030,-5180],[7330,-6940],[9010,-8510]],
    west: [[-8300,-10320],[-9270,-8350],[-7790,-6620],[-9510,-5420],[-8040,-3920],[-8850,-2200],[-7590,-1250],[-9000,410]],
  },
  jordan: {
    title: 'Jordan', name: 'Jordan · Rose city', origin: [35.44,30.31], water: 0, gain: 914,
    palette: ['#edc981','#e39a61','#c66044','#b4544d','#88445a','#72506a'],
    towns: ['Aqaba','Rum','Wadi Musa','Dana'],
    perimeter: ['Red Sea escarpment','Seven Pillars','Kings’ road','Copper valley'],
    climbs: ['Little Petra','The Siq','Jabal Rum'],
    lanes: ['Caravan road','Nabataean track'], hidden: 'Monastery of the Sun',
    seals: [['Bedouin encampment','tent'],['The Treasury','treasury'],['Sandstone bridge','rockbow']],
    grove: [[-5030,1850],[-4810,720],[-5590,110],[-4980,-830],[-4380,-1650],[-5690,-3180],[-3940,-4120],[-5640,-5320],[-4580,-6310],[-5860,-7530],[-4970,-8750],[-5220,-10510]],
    pass: [[-90,1740],[70,920],[-680,-30],[-30,-1050],[-530,-2120],[1260,-3420],[-300,-4470],[-90,-4850],[-540,-5460],[1320,-6180],[1450,-6720],[-880,-7420],[-1100,-7980],[-210,-8890],[-210,-10480]],
    spur: [[5140,1790],[5230,810],[3950,-370],[4910,-1650],[4410,-2910],[6020,-3820],[4760,-4590],[3660,-5640],[4960,-6990],[6150,-7730],[4710,-9220],[4900,-10050]],
    link: [[-5090,40],[-3810,-410],[-3020,280],[-2080,-240],[-1240,50]],
    secret: [[375,-4650],[2020,-4820],[3000,-3810],[4110,-3800]],
    coast: [[960,1430],[2280,1940],[3090,1620],[4400,1920]],
    east: [[8510,1920],[9400,290],[7620,-960],[9140,-2770],[7750,-4300],[9240,-5810],[8270,-7120],[9530,-8620]],
    west: [[-8270,-10380],[-9560,-8490],[-8070,-7450],[-9470,-6160],[-7600,-5130],[-8980,-3780],[-7850,-2160],[-9400,170]],
  },
  egypt: {
    title: 'Egypt', name: 'Egypt · Nile of gold', origin: [31.15,29.98], water: 18, gain: 335,
    palette: ['#739b50','#c2ad61','#f1cd83','#edb363','#d69458','#b77950'],
    towns: ['Giza','Aswan','Saqqara','Dahshur'],
    perimeter: ['Felucca quay','Eastern desert','White desert','Date groves'],
    climbs: ['Temple road','Valley of the Kings','Alabaster hill'],
    lanes: ['Sphinx circuit','Oasis track'], hidden: 'Temple of the falcon',
    seals: [['Giza plateau','giza'],['Temple of the Nile','pylons'],['Obelisks of Ra','obelisk']],
    grove: [[-5390,1850],[-5260,960],[-4640,130],[-5340,-1040],[-5720,-2280],[-4230,-3540],[-5710,-5160],[-4440,-6060],[-5750,-7430],[-5250,-8600],[-5270,-10410]],
    pass: [[-440,1900],[-540,960],[-1250,-10],[-670,-1360],[480,-2730],[-690,-3570],[420,-4980],[980,-6030],[-1130,-7400],[-140,-8660],[-320,-10040]],
    spur: [[4540,1910],[4390,870],[5740,-370],[4160,-1200],[5670,-2850],[4400,-3780],[5760,-5140],[4750,-6480],[5990,-7730],[5280,-9300],[5210,-10430]],
    link: [[-4030,120],[-3380,-600],[-2530,390],[-1840,-20]],
    secret: [[1170,-4390],[2410,-4290],[3530,-5320],[4830,-5150]],
    coast: [[1150,1770],[2170,1930],[3020,1670],[3900,1840]],
    east: [[8650,1840],[8360,230],[9250,-1690],[7550,-2900],[9150,-4720],[7240,-6670],[9100,-8650]],
    west: [[-8560,-10460],[-7830,-8680],[-9400,-7510],[-8060,-6410],[-9280,-5090],[-7710,-3590],[-9140,-2050],[-8340,-700],[-9140,560]],
  },
  sweden: {
    title: 'Sweden', name: 'Sweden · Midsummer islands', origin: [11.28,58.59], water: 0, gain: 358,
    palette: ['#b2c865','#89ad50','#498358','#337160','#738478','#d7aea0'],
    towns: ['Fjällbacka','Smögen','Mora','Bohuslän'],
    perimeter: ['Boathouse lane','Pink granite coast','Birch ridge','Herring harbour'],
    climbs: ['Juniper hill','Dala road','Mill ridge'],
    lanes: ['Midsummer loop','Spruce lane'], hidden: 'Valley of the mills',
    seals: [['Midsummer green','wreath'],['Dala horse','dala'],['Windmill hill','sails']],
    grove: [[-4940,1850],[-5080,1030],[-5630,290],[-4820,-1060],[-4070,-2080],[-5910,-3230],[-4610,-4280],[-6120,-5380],[-4990,-6910],[-6100,-7860],[-5060,-8770],[-5350,-10430]],
    pass: [[-220,1920],[-420,1030],[670,140],[340,-920],[-860,-2260],[380,-3090],[-920,-4300],[1040,-5740],[-710,-6600],[1180,-7760],[-470,-8720],[280,-10520]],
    spur: [[4790,1730],[5010,860],[3940,-330],[5530,-1640],[4070,-2880],[5900,-3630],[4720,-4810],[5640,-5770],[4200,-7410],[5310,-8820],[4780,-10440]],
    link: [[-4810,160],[-3590,-230],[-2520,270],[-1460,-420],[-120,210]],
    secret: [[-130,-4110],[1370,-4850],[2410,-3880],[3820,-5010]],
    coast: [[1030,1450],[1940,1850],[3220,1560],[3870,1920]],
    east: [[8610,1720],[9270,130],[7850,-1490],[9160,-2480],[7570,-4330],[9550,-5400],[7970,-7060],[9320,-8840]],
    west: [[-8650,-10220],[-9240,-8900],[-7610,-7130],[-8920,-6040],[-7910,-4590],[-9140,-2940],[-7620,-1640],[-9290,260]],
  },
  scotland: {
    title: 'Scotland', name: 'Scotland · Lochs and glens', origin: [-5.51,57.27], water: 12, gain: 883,
    palette: ['#acb547','#84923f','#577149','#8b637b','#64596b','#b2b3be'],
    towns: ['Dornie','Plockton','Torridon','Shieldaig'],
    perimeter: ['Loch Duich','Glen of the stags','Quiraing skyline','Sea lochs'],
    climbs: ['Glenfinnan','Bealach na Bà','Pass of the cattle'],
    lanes: ['Castle circuit','Old drove road'], hidden: 'The lost broch',
    seals: [['Island keep','keep'],['Highland fold','highland'],['Standing stones','stones']],
    grove: [[-5140,1850],[-4900,780],[-5130,70],[-4980,-1150],[-5310,-2300],[-4260,-3430],[-5870,-4410],[-4620,-6240],[-5760,-7200],[-5100,-8530],[-4980,-10350]],
    pass: [[-530,1930],[-760,620],[-80,110],[-710,-970],[-370,-2460],[980,-3200],[610,-4210],[-1170,-4990],[-1350,-5350],[1180,-6210],[1420,-6720],[-850,-7480],[-1210,-8090],[620,-8930],[-60,-10640]],
    spur: [[4790,1880],[4960,900],[3720,-20],[5210,-1530],[4280,-3000],[5930,-3690],[5170,-4620],[3950,-5940],[5270,-6850],[4000,-7720],[5530,-9050],[4970,-10460]],
    link: [[-4770,-90],[-3480,340],[-2090,-90],[-890,380],[-140,110]],
    secret: [[1280,-4260],[2490,-4040],[3590,-4810],[4450,-3880]],
    coast: [[960,1640],[2090,1900],[3570,1480],[4080,1750]],
    east: [[8330,1600],[9460,10],[7490,-1430],[9050,-2160],[7410,-3720],[9260,-5460],[7730,-6410],[9320,-8050]],
    west: [[-8330,-10410],[-9380,-8540],[-7550,-7050],[-9120,-5520],[-7400,-4140],[-8850,-2650],[-7840,-1190],[-9280,200]],
  },
} satisfies Record<string, Region>

export type Latitude = keyof typeof regions
export const isLatitude = (id: string): id is Latitude => Object.hasOwn(regions, id)
const bump = (a: number) => Math.exp(-a*a)
const unit = (a: number) => Math.max(0, Math.min(1, a))

// A low shore follows the village road closely. Opposite banks, islands and
// the Scottish castle outcrop are part of the ground, including on the map.
export function coastZ(id: Latitude, x: number) {
  const close = unit(1 - Math.max(0, Math.abs(x+3640)-450)/470)
  const open = 2200 + 100*Math.sin(x/490+regions[id].origin[0]) + 46*Math.sin(x/117)
  return open + (1888+6*Math.cos(x/78)-open)*close
}

function latitude(id: Latitude): WorldDef {
  const d: Region = regions[id]
  const { water, grove, pass, spur } = d
  const head = (line: Point[]) => line[line.length-1]
  const phase = d.origin[0]
  const arctic = id === 'lapland', isles = id === 'sweden'
  const nile = id === 'egypt', desert = id === 'jordan'
  const shore: Point = [-3650,1850], ridge: Point = [2420,-10780]
  const world = expedition({
    id, name:d.name, title:d.title, lat:d.origin[1], lng:d.origin[0],
    palette:d.palette, villages:d.towns, circuits:d.perimeter, waterLevel:water, places:[],
    south:[[-8450,1740],[-7420,1950],[-6430,1580],[-5870,1850],grove[0],[-4340,1770],[-3890,nile ? 1870 : 1810],
      shore,[-3450,1840],[-2910,nile ? 1850 : 1640],[-1760,1860],pass[0],...d.coast,spur[0],[6010,1530],[7270,1880]],
    east:d.east, west:d.west,
    north:[[8440,-10300],[7040,-11070],head(spur),[3410,-11320],ridge,head(pass),
      [-1730,-11300],[-3470,-9910],head(grove),[-6870,-11170]],
    crossings:[[d.climbs[0],grove],[d.climbs[1],pass],[d.climbs[2],spur]],
    terrain(x,z) {
      const t = Math.max(0, 1740-z)
      const grade = d.gain*t/12200
      const roll = 13*Math.sin(t/501+phase) + 8*Math.cos(x/371+t/360) + 3*Math.sin(x/128-z/217)
      const height = 6 + Math.max(0, grade+roll-8) + 3*(1+Math.sin(x/305+phase))
      if (z < 1280) return water + height
      const sea = (coastZ(id,x)-z)*.27
      let bank = (z-(nile ? 2680 : 3790)-130*Math.sin(x/800))*.14
      if (id === 'scotland') bank = Math.max(bank, 5 - .0027*((x+3650)**2 + (z-1964)**2))
      if (isles) bank = Math.max(bank, 12*Math.sin(x/114+z/103)+7*Math.cos(x/72-z/82)-6-Math.abs(z-2580)*.023)
      return water + Math.max(-35, Math.min(height, Math.max(sea,bank)))
    },
    hillside(x,z) {
      if (z>1600) return 0
      const inland = unit((1600-z)/790)
      const mass = (cx:number,cz:number,rx:number,rz:number) => bump((x-cx)/rx)*bump((z-cz)/rz)
      const ridges = 630*mass(-6970,-3490,1120,2550)+760*mass(-2760,-6680,1060,2950)
        + 540*mass(3090,-2310,1380,2640)+690*mass(6900,-5930,1160,3120)+870*mass(430,-12220,6800,1480)
      const folds = Math.sin(x/134+z/197)+.46*Math.cos(z/69-x/76)
      if (nile) return inland*(ridges*.21+18*(1+Math.sin(x/204+z/330+folds*.3)))
      if (desert) return (1-unit((mass(1260,-3420,284,364)-.08)*2.5))*inland*(Math.min(485,ridges*1.6)+Math.min(270,Math.max(0,ridges-410)*5)
        + 175*mass(-470,-4460,610,1370))*(.94+.08*folds)
      if (arctic) return inland*(ridges*.65+48*(1+Math.sin(x/537-z/391)))*(.97+.03*folds)
      if (isles) return inland*(ridges*.27+18*(1+Math.sin(x/212+z/151)))*(.91+.09*folds)
      const glen = 342*mass(-4160,980,810,350)+245*mass(-3030,890,550,340)
      return inland*(ridges+glen+620*mass(2160,-6610,520,1530)+890*mass(-2810,-1880,770,1850))*(1+.14*folds)
    },
  })
  world.bounds = { x0:-10300,x1:10300,z0:-11900,z1:3650 }
  const middle = d.secret[2]
  world.roads.push({ id:'secret',name:d.lanes[1],pts:[pass[6],...d.secret,spur[6]],half:2.55,
    unmarked:true,destination:{x:middle[0],z:middle[1]} })
  addDiscovery(world,d.lanes[0],[grove[2],...d.link,pass[2]],arctic || id==='scotland')
  for (const road of world.roads) road.maxGrade ??= .095
  for (const [i,[name,stamp]] of d.seals.entries()) {
    const [x,z] = [shore,pass[5],ridge][i]
    world.stops.push({ name, stamp, x, z })
  }
  world.stops.push({name:d.hidden,x:middle[0],z:middle[1],secret:true})
  world.routes.push({ id:'secret', name:d.lanes[1], legs:[
    {road:'secret'},{road:'spur',from:'secret'},{road:'north',from:'spur',to:'pass'},
    {road:'pass',from:'end',to:'secret'},
  ] })
  return world
}

export const LATITUDE_WORLDS = (Object.keys(regions) as Latitude[]).map(latitude)
