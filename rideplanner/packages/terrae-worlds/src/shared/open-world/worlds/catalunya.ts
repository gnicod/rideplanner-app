// Catalunya: the Costa Brava and the cingles. Sea to the south (+z): a rocky coast with a walled fishing village in a
// cove, a beach town, a headland with its lighthouse and the islets off it. Inland: pine hills, the riera's valley up to
// a farming plain and its town, then the cingles: a pale limestone escarpment across the whole map, a col climbing it
// in hairpins through a break in the wall, a gorge cutting it further east, and the plateau above with its sanctuary.
import type { RoadDef, WorldDef } from '../world-map'

const h = (x: number, z: number) => {
  const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return v - Math.floor(v)
}
/** Value noise 0..1 */
function vn(x: number, z: number): number {
  const ix = Math.floor(x)
  const iz = Math.floor(z)
  const fx = x - ix
  const fz = z - iz
  const u = fx * fx * (3 - 2 * fx)
  const v = fz * fz * (3 - 2 * fz)
  return (h(ix, iz) * (1 - u) + h(ix + 1, iz) * u) * (1 - v) + (h(ix, iz + 1) * (1 - u) + h(ix + 1, iz + 1) * u) * v
}
export function fbm(x: number, z: number, oct = 4): number {
  let a = 0
  let k = 0.5
  let w = 0
  for (let o = 0; o < oct; o++) {
    a += vn(x * 2 ** o + o * 17.3, z * 2 ** o - o * 9.1) * k
    w += k
    k *= 0.5
  }
  return a / w
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const g = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2))

/** The coast without the headland: the corniche follows it */
// Pocket coves scallop the limestone face. The road follows the same
// shoreline, so it never cuts straight across the sea between headlands.
const coves = (x: number) => cliffCoast(x) * (26 * Math.sin(x / 88) + 10 * Math.sin(x / 47))
export const coastBase = (x: number) => coves(x) + 1200 + 330 * Math.sin(x / 900) + 210 * Math.sin(x / 370 + 1) - 260 * g(x, -2500, 260) - 300 * g(x, 1800, 500)
/** The harbour (the concept frame 'default', Port de la Selva): a quay along the town, the shore turning north at the bay's
 * head, then the headland south to the lighthouse, its breakwater closing the bay */
export const quayZ = (x: number) => 1160 + 34 * Math.sin((x - 1300) / 116) - 260 * smooth(1630, 2350, x)
const HEAD_TIP = 1460
function harbourShore(x: number, orig: number): number {
  let q: number
  if (x < 2350) q = quayZ(x)
  else if (x < 2520) q = quayZ(2350) + (HEAD_TIP - quayZ(2350)) * smooth(2350, 2520, x)
  else q = HEAD_TIP + (orig - HEAD_TIP) * smooth(2800, 3300, x)
  return orig + (q - orig) * smooth(700, 1050, x) * (1 - smooth(3250, 3300, x))
}
/** The cliff coast west of the walled village: 1 there, 0 from the village on */
export const cliffCoast = (x: number) => 1 - smooth(-4300, -3500, x)
/** The cliff road's stretch */
export const CLIFF_ROAD = { from: -6700, to: -3700 }
/** The town's waterfront, west to east */
export const HARBOUR = { from: 960, to: 2360 }
export const BREAKWATER: [number, number][] = [[2480, 1480], [2380, 1452], [2260, 1428], [2140, 1402], [2040, 1386]]
export const FARO = { x: 2060, z: 1388 }
/** The shoreline: south of it is sea */
// These spurs project beyond the cliff road. Their progressively wider
// shelves overlap in perspective when looking east down the corniche.
export const spurs = (x: number) => x < -3150
  ? (104 * g(x, -6150, 98) + 175 * g(x, -5530, 130) + 248 * g(x, -4920, 145)
    + 318 * g(x, -4240, 170) + 410 * g(x, -3640, 180)) * smooth(-3150, -3400, x)
  : 0
const shoreline = (x: number) => harbourShore(x, coastBase(x) + 1300 * g(x, 5300, 420))
export const coastZ = (x: number) => shoreline(x) + spurs(x)
/** The riera's thalweg */
export const rieraX = (z: number) => -2500 + 200 * Math.sin(z / 700)
/** The cingles' rim */
/** The cingles' rim, with a tongue of plateau pushed south round the gorge (so the gorge runs long and opens on the plain) */
export const rimZ = (x: number) => -3950 + 160 * Math.sin(x / 1300) + 80 * Math.sin(x / 470) + 1050 * Math.exp(-(((x - 4250) / 750) ** 2))
/** The gorge's thalweg */
export const gorgeX = (z: number) => 4200 + 210 * Math.sin(z / 190)
const PLAIN = 185
const PLATEAU = 520
/** The marl's foot under the wall, and the talus foot 170 m out (the Blender cingles piece's own profile) */
const WALL_FOOT = 430
export const TALUS_FOOT = 330
/** The gorge's floor: from the plateau's edge down to the plain */
const gorgeFloor = (z: number) => 190 + (505 - 190) * Math.max(0, Math.min(1, (-2450 - z) / 3150))

export function terrain(x: number, z: number): number {
  const u = shoreline(x) - z
  if (u < 12 && x < -3150 && u + spurs(x) > 0) {
    const depth = u + spurs(x)
    const shoulder = 58 - 0.095 * Math.max(0, -u) + 19 * (fbm(x / 65, z / 95) - 0.5)
    const rock = shoulder * smooth(0, 32, depth)
    const inland = 88 * (1 - Math.exp(-Math.max(0, u) / 20)) + 9 * fbm(x / 90, z / 90)
    return rock + (inland - rock) * smooth(0, 12, u)
  }
  // The sea floor, with the islets off the headland's west
  if (u < 0) {
    const mole = Math.hypot((x - FARO.x) / 37, (z - FARO.z) / 28)
    if (mole < 1) return 8 * Math.min(1, (1 - mole) * 1.8) - 0.6
    let y = -3 - Math.min(40, -u * 0.12)
    // The harbour basin: a pale sandy floor a couple of metres down (turquoise), deepening past the breakwater
    const basin = smooth(850, 1100, x) * (1 - smooth(2430, 2520, x)) * (1 - smooth(1380, 1520, z))
    y = y + (-1.4 - Math.min(10, -u * 0.045) - y) * basin
    for (const [cx, cz, r, top] of [[-400, 2500, 170, 58], [260, 2690, 105, 34], [-760, 2440, 60, 18]]) {
      const d = Math.hypot(x - cx, z - cz) / r
      if (d < 1.4) y = Math.max(y, top * Math.max(0, 1 - d * d) ** 0.7 + (fbm(x / 60, z / 60) - 0.5) * 8 - 2)
    }
    return y
  }
  // Coastal hills: a cliff off the sea, pine hills rising inland
  const cove = Math.max(g(x, -2500, 230), smooth(800, 1100, x) * (1 - smooth(2280, 2420, x)))
  const cliff = 34 * (1 - Math.exp(-u / (28 + 160 * cove))) * (1 - 0.75 * cove) + u * 0.02 * cove
  // The west coast (the concept frame 'med-coast', the Garraf): limestone cliffs 80 m high, the hills climbing behind
  const wc = cliffCoast(x)
  const cliffW = 88 * (1 - Math.exp(-u / 20)) + 9 * fbm(x / 90, z / 90)
  // Hills grow with the distance from the main coast, not the headland's: the cape stays a low tableland
  const uB = Math.max(0, coastBase(x) - z)
  const hillAmp = 50 + 200 * smooth(0, 2400, uB)
  let y = cliff + hillAmp * fbm(x / 1500, z / 1500) * smooth(40, 600, u) + 50 * smooth(200, 1800, uB)
  y = y + (cliffW + 45 * smooth(31, 85, u) + 110 * smooth(95, 600, u) + 0.6 * hillAmp * fbm(x / 1500, z / 1500) * smooth(200, 800, u) - y) * wc
  const cape = g(x, 5300, 420) * smooth(0, -300, coastBase(x) - z)
  // The harbour's headland: a low point of ochre rock and pines under the lighthouse
  const head = smooth(2380, 2520, x) * (1 - smooth(2850, 3050, x)) * smooth(950, 1150, z)
  y = y + (Math.min(y, 16 + 22 * fbm(x / 140, z / 140)) - y) * head
  y = y + (34 + 18 * fbm(x / 300, z / 300) - y) * cape
  // Terraced pine hill behind the last row of whitewashed houses.
  y += 124 * g(x, 2120, 490) * g(z, 720, 245) * smooth(40, 205, u)
  // The riera's valley, from the cove up to the plain
  const vk = g(x, rieraX(z), 420) * smooth(-3300, -2800, z)
  y = y * (1 - 0.8 * vk) + (8 + Math.max(0, u) * 0.035) * vk
  // The plain
  const plainY = PLAIN + 28 * fbm(x / 900, z / 900)
  y = y + (plainY - y) * smooth(-2200, -2800, z)
  // The cingles: talus, wall, plateau (a break for the col at x 0..1000, the gorge at x ~4200)
  const e = rimZ(x) - z
  const gap = smooth(-350, 0, x) * (1 - smooth(1150, 1500, x))
  const plateau = PLATEAU + 45 * fbm(x / 1100, z / 1100)
  let c: number
  if (e > 25) c = plateau
  else if (e > 0) c = WALL_FOOT + ((plateau - WALL_FOOT) * e) / 25
  else if (e > -170) c = TALUS_FOOT + (WALL_FOOT - TALUS_FOOT) * Math.pow(1 + e / 170, 1.4)
  else c = plainY + (TALUS_FOOT - plainY) * Math.pow(smooth(-560, -170, e), 1.3)
  // The col's ramp: a long wooded slope in place of the wall
  // A steady ramp the hairpins can climb at 7 % (a smoothstep is twice as steep in its middle)
  const rt = Math.max(0, Math.min(1, (e + 520) / 1000))
  const ramp = plainY + (plateau - plainY) * (rt * 0.85 + rt * rt * (3 - 2 * rt) * 0.15)
  c = c + (ramp - c) * gap
  const tc = Math.max(smooth(-860, -560, e), gap * smooth(-800, -520, e))
  y = y + (c - y) * tc
  // The gorge through the plateau and the wall
  if (z < -2300 && z > -5800) {
    const v = gorgeFloor(z) + Math.max(0, Math.abs(x - gorgeX(z)) - 30) * 1.1
    y = Math.min(y, v)
  }
  return y
}

// --- Roads ---------------------------------------------------------------------------------------------------------
const corniche: [number, number][] = []
for (let x = -6800; x <= 6600; x += x < -3500 ? 50 : 300) {
  if (x >= 700 && x < 3100) {
    // Through the harbour town: along the quay, then left round the bay's head and over the headland's neck
    if (x === 700) {
      corniche.push([700, coastBase(700) - 120 - 40 * Math.sin(700 / 600)])
      for (let h = HARBOUR.from; h <= HARBOUR.to; h += 60) corniche.push([h, quayZ(h) - 4.9])
      corniche.push([2440, 872], [2540, 858], [2660, 866], [2800, 905], [2950, 990])
    }
    continue
  }
  const inCove = g(x, -2500, 260)
  const wc = cliffCoast(x)
  // Along the cliffs the road runs close to the edge, above the sea
  corniche.push([x, coastBase(x) - (120 + 40 * Math.sin(x / 600)) * (1 - wc) - (25 + 5 * Math.sin(x / 450)) * wc + 70 * inCove])
}
const riera: [number, number][] = [[-2500, coastBase(-2500) - 120 + 70 * g(-2500, -2500, 260) - 40 * Math.sin(-2500 / 600)]]
for (let z = 700; z >= -3000; z -= 300) riera.push([rieraX(z) + 40 * Math.sin(z / 230), z])
const town: [number, number] = riera[riera.length - 1]
// The col: along the plain, then hairpins up the ramp through the break in the wall, then over the plateau
const coll: [number, number][] = [town, [-1600, -3120], [-700, -3260], [50, -3380]]
{
  // Five legs across the ramp, 160 m apart up the slope, turned in tight hairpins
  let z = -3420
  let left = true
  for (let k = 0; k < 5; k++) {
    const xa = left ? 100 : 1000
    const xb = left ? 1000 : 100
    coll.push([xa, z], [(xa + xb) / 2, z - 60], [xb, z - 125])
    const s = left ? 1 : -1
    coll.push([xb + s * 32, z - 138], [xb + s * 40, z - 160], [xb + s * 26, z - 178])
    z -= 160
    left = !left
  }
  coll.push([500, z - 140], [250, -4700], [0, -4950])
}
const pla: [number, number][] = [[0, -4950], [1200, -5150], [2400, -5350], [3300, -5650], [gorgeX(-5750) - 60, -5750]]
for (let z = -5600; z <= -2450; z += 60) pla.push([gorgeX(z), z])
pla.push([4250, -1900], [4380, -1100], [4600, -350], [4700, 300])
const cxp = 4700
pla.push([cxp, coastBase(cxp) - 120 - 40 * Math.sin(cxp / 600)])
const capX = 5300
const cap: [number, number][] = [[capX, coastBase(capX) - 120 - 40 * Math.sin(capX / 600)], [5260, 1600], [5340, 2000], [5290, 2280], [5310, coastZ(capX) - 150]]

/** Points along the rim, every 100 m, between two x */
function rimLine(x0: number, x1: number): [number, number][] {
  const out: [number, number][] = []
  for (let x = x0; x <= x1; x += 100) out.push([x, rimZ(x)])
  return out
}

const roads: RoadDef[] = [
  { id: 'corniche', name: 'Carretera de la costa', pts: corniche, maxGrade: 0.075 },
  { id: 'riera', name: 'Camí de la riera', pts: riera, maxGrade: 0.06 },
  { id: 'coll', name: 'Coll dels Cingles', pts: coll, maxGrade: 0.085 },
  { id: 'pla', name: 'Pla i Gorja', pts: pla, maxGrade: 0.09 },
  { id: 'cap', name: 'Camí del Far', pts: cap, maxGrade: 0.07 },
]

export const CATALUNYA: WorldDef = {
  id: 'catalunya',
  name: 'Catalunya · Costa Brava & Cingles',
  title: 'Catalunya',
  palette: ['#9ca965', '#839c58', '#618957', '#487861', '#476659', '#dbb789'],
  waterLevel: 0,
  stops: [
    { name: 'Garraf', x: -5450, z: 1072 },
    { name: 'Mirador de la Cala', x: -4627, z: 1649, viewpoint: true },
    { name: 'Vinyes de la Riera', x: -2629, z: -1864, viewpoint: true },
    { name: 'Port de la Selva', x: 1500, z: 1189 },
    { name: 'Far del Cap', x: 5300, z: 2700 },
    { name: 'Coll dels Cingles', x: 0, z: -4950 },
    { name: 'La Gorja', x: 4200, z: -3700 },
  ],
  lng: 2.93,
  lat: 41.73,
  bounds: { x0: -7600, z0: -7200, x1: 7600, z1: 3400 },
  terrain,
  roads,
  routes: [
    { id: 'corniche', name: 'Corniche de la Costa Brava', blurb: 'The coast road from end to end: coves, the walled village, the beach town', legs: [{ road: 'corniche' }] },
    { id: 'cingles', name: 'Volta dels Cingles', blurb: 'Up the riera, the col through the cingles, across the plateau, down the gorge, home by the sea', legs: [{ road: 'riera' }, { road: 'coll' }, { road: 'pla' }, { road: 'corniche', from: 'pla', to: 'riera' }] },
    { id: 'far', name: 'Far del Cap', blurb: 'From the village along the cliffs and out to the lighthouse', format: 'itt', legs: [{ road: 'corniche', from: 'riera', to: 'cap' }, { road: 'cap' }] },
    { id: 'coll', name: 'Coll dels Cingles', blurb: 'The climb: up the valley and the hairpins to the sanctuary', legs: [{ road: 'riera' }, { road: 'coll' }] },
    { id: 'gorja', name: 'La Gorja', blurb: 'Along the sea to the beach town, then up the gorge to the plateau', legs: [{ road: 'corniche', from: 'riera', to: 'pla' }, { road: 'pla', from: 'end', to: 'start' }] },
    { id: 'platja', name: 'Platges', blurb: 'The west coast: coves and the walled village', legs: [{ road: 'corniche', from: 'start', to: 'riera' }] },
  ],
  places: [
    { kind: 'village', x: -2500, z: coastZ(-2500) - 170, n: 46, r: 280, style: 'coast' },
    { kind: 'keep', x: -2830, z: coastZ(-2830) - 70 },
    { kind: 'port', x: 1650, z: quayZ(1650) - 40, road: 'corniche', from: HARBOUR.from, to: HARBOUR.to },
    { kind: 'village', x: rieraX(-3060), z: -3080, n: 32, r: 230, style: 'inland' },
    { kind: 'village', x: -120, z: -5080, n: 14, r: 150, style: 'inland' },
    { kind: 'lighthouse', x: capX + 10, z: coastZ(capX) - 90 },
    { kind: 'boats', x: -2500, z: coastZ(-2500) + 160, n: 9, r: 220 },

    { kind: 'cingles', x: -3600, z: rimZ(-3600), line: rimLine(-6900, -400) },
    { kind: 'cingles', x: 2650, z: rimZ(2650), line: rimLine(1550, 3950) },
    { kind: 'cliffroad', x: -5200, z: coastBase(-5200) - 40, road: 'corniche', from: CLIFF_ROAD.from, to: CLIFF_ROAD.to },
    { kind: 'monastery', x: -4700, z: coastBase(-4700) - 640 },
    { kind: 'sails', x: -5200, z: coastBase(-5200) + 900, n: 7, r: 1400 },
    { kind: 'towers', x: -5300, z: -5000, k: 1.25 },
    { kind: 'towers', x: -4600, z: -5600, k: 1 },
  ],
  kit: 'catalan',
}
