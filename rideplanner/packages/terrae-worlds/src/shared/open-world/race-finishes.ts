import { STEP_M, type CompiledWorld, type RoadDef } from './world-map'

// Short finales built on a junction of an existing world. Only a race
// itinerary (including its practice ride) adds the connecting lane.
// Bearings are clockwise from north. Interpolate through the signed
// unwrapped turns, e.g. 350 → 380 is a 30° right bend. See race-finishes.md.
type Pair = [number, number]
interface Finish {
  world: string
  name: string
  junction: [string, number]
  bearings: Pair[]
  /** End of each section in metres and its grade in percent. */
  ramps: Pair[]
  cobblesFromM?: number
}

export const raceFinishes: Record<string, Finish> = {
  willunga: {
    world: 'outback', name: 'Willunga Hill', junction: ['valley', 1900],
    bearings: [[0, 124], [40, 126], [120, 159], [160, 160], [264, 140], [360, 176],
      [440, 154], [560, 158], [640, 171], [756, 149], [796, 125], [856, 88],
      [924, 124], [1000, 99], [1084, 145], [1240, 167], [1400, 137], [1480, 89],
      [1560, 35], [1600, 55], [1680, 134], [1800, 160], [1920, 128], [1960, 148],
      [2040, 118], [2120, 148], [2220, 105], [2280, 118], [2320, 173], [2360, 178],
      [2440, 128], [2480, 79], [2520, 92], [2560, 134], [2600, 96], [2680, 146],
      [2760, 152], [2840, 132], [2920, 77], [3000, 73]],
    ramps: [[200, 9], [400, 7.8], [600, 7.5], [800, 11], [1000, 6.6], [1200, 6.7],
      [1400, 9.3], [1600, 5.9], [1800, 8.6], [2000, 5.8], [2200, 10], [2400, 8.2],
      [2600, 6.6], [2800, 5.7], [3000, 3.3]],
  },
  caterina: {
    world: 'tuscany', name: 'Via Santa Caterina', junction: ['south', 766],
    bearings: [[0, 62], [132, 28], [308, 66], [478, 57], [510, 142], [608, 155],
      [694, 104], [806, 124], [846, 206], [930, 218], [966, 134], [1000, 118]],
    ramps: [[100, 4], [272, 9.5], [392, 11], [456, 13], [512, 16], [536, 10],
      [652, 2], [824, .5], [964, -4.5], [1000, -1.5]],
    cobblesFromM: 100,
  },
  poggio: {
    world: 'catalunya', name: 'Poggio di Sanremo', junction: ['corniche', 3032],
    bearings: [[0, 325], [280, 298], [340, 448], [624, 427], [710, 280],
      [990, 254], [1070, 417], [1390, 396], [1490, 258], [1950, 311], [2100, 345],
      [2310, 296], [2530, 254], [2870, 303], [3230, 240], [3650, 276], [3720, 194],
      [3980, 223], [4090, 96], [4320, 129], [4420, 260], [4852, 243], [5012, 214], [5200, 264]],
    ramps: [[400, 4], [1200, 4.5], [1760, 3], [2400, 2], [3000, 3.5],
      [3220, 4.5], [3400, 8], [3600, 4.5], [3700, 1],
      [3852, -3.2], [4500, -6.8], [4972, -5.3], [5200, -.5]],
  },
  cauberg: {
    world: 'ardennes', name: 'Cauberg', junction: ['pass', 1129],
    bearings: [[0, 238], [125, 218], [252, 252], [360, 248], [480, 209], [636, 219],
      [800, 222], [1080, 245], [1280, 249]],
    ramps: [[120, 4], [240, 8], [320, 12.8], [440, 9], [600, 6], [720, 4.2],
      [800, 2.4], [1000, 1], [1280, -.7]],
  },
  murgil: {
    world: 'asturias', name: 'Murgil Tontorra', junction: ['south', 1371],
    bearings: [[0, 3], [190, -41], [345, 3], [488, -31], [574, 95], [676, 80],
      [804, 9], [1020, -32], [1220, -10], [1420, -61], [1560, -14], [1800, -29], [1890, 67], [2260, 86]],
    ramps: [[240, 8], [480, 10], [680, 13], [920, 9], [1120, 13], [1260, 16],
      [1320, 21], [1480, 12], [1660, 11], [1800, 9], [1952, -2.6], [2260, -6]],
  },
  montagne: {
    world: 'rockies', name: 'Côte de la Montagne', junction: ['west', 1316],
    bearings: [[0, 306], [88, 294], [142, 172], [225, 168], [276, 300],
      [376, 310], [412, 235], [590, 248], [780, 205]],
    ramps: [[100, 7.5], [264, 13], [376, 7.75], [480, 2], [628, 0], [780, 1.5]],
  },
  houde: {
    world: 'rockies', name: 'Côte Camillien-Houde', junction: ['skyline', 2537],
    bearings: [[0, 280], [202, 247], [382, 221], [556, 239], [730, 190],
      [870, 180], [970, 319], [1120, 312], [1352, 244], [1490, 273], [1690, 226],
      [1800, 219], [2112, 217], [2432, 277]],
    ramps: [[224, 6], [472, 8], [824, 9], [1056, 7], [1344, 10],
      [1624, 9], [1800, 5], [1992, -2], [2432, -5]],
  },
}

export function finishRoad(w: CompiledWorld, id: string): RoadDef {
  const { name, junction: [from, index], bearings, ramps, cobblesFromM } = raceFinishes[id]
  const entry = w.roads.get(from)!.track
  let x = entry.x[index], z = entry.z[index]
  const pts: Pair[] = [[x, z]]
  const elevationsM = [entry.y[index]]
  let bend = 1, sector = 0
  for (let d = STEP_M / 2; d < ramps.at(-1)![0]; d += STEP_M) {
    while (d > bearings[bend][0]) bend++
    const [s, a] = bearings[bend - 1], [end, b] = bearings[bend]
    const angle = (a + (b - a) * (d - s) / (end - s)) * Math.PI / 180
    x += Math.sin(angle) * STEP_M
    z -= Math.cos(angle) * STEP_M
    pts.push([x, z])
    while (d > ramps[sector][0]) sector++
    elevationsM.push(elevationsM.at(-1)! + ramps[sector][1] * STEP_M / 100)
  }
  // Round the changes of pitch over four road samples. Each rounded
  // joint preserves its climb's total rise and leaves sustained ramps.
  for (let n = 0; n < 4; n++) {
    let previous = elevationsM[0]
    for (let i = 1; i < elevationsM.length - 1; i++) {
      const current = elevationsM[i]
      elevationsM[i] = (previous + 2 * current + elevationsM[i + 1]) / 4
      previous = current
    }
  }
  return { id, name, pts, elevationsM, cobblesFromM, half: 2.7, unmarked: true }
}
