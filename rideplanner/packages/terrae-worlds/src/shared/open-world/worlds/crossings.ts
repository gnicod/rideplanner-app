import type { WorldDef } from '../world-map'

// Short fictional crossings between the regional maps. Compile one at a time
// so a global trip never needs a global terrain mesh or a new map projection.
export const passes = {
  siljan: ['sweden', 'lapland', 'Lake Siljan', 16.4, 63.4, 196, [-260, 90, -470, 430, 185, -530, 80, 480, -210]],
  lyngen: ['lapland', 'norway', 'Lyngen Alps', 20.2, 69.3, 338, [170, -520, 415, -205, -670, 440, 280, -460, 165]],
  firehole: ['rockies', 'utah', 'Firehole Canyon', -110.8, 44.5, 259, [410, -150, -630, 230, 610, -340, 170, 380, -420]],
  marches: ['dales', 'scotland', 'Border Abbeys', -2.7, 55.5, 165, [-450, -60, 320, -590, 220, 470, -330, -80, 380]],
  needles: ['catalunya', 'pyrenees', 'Montserrat', 1.8, 41.6, 323, [230, 510, -375, 330, -440, 180, -680, 260, 490]],
  cantabria: ['pyrenees', 'asturias', 'Costa Verde', -4.1, 43.4, 189, [450, -20, 370, 110, -370, -170, 440, -190, 130]],
  verdon: ['provence', 'alps', 'Gorges du Verdon', 6.3, 43.8, 318, [430, -320, 550, 180, -510, 400, -160, -480, 140]],
  leman: ['alps', 'jura', 'Lac Léman', 6.5, 46.4, 231, [270, -125, -350, 410, 70, -520, 310, 180, -240]],
  garda: ['tuscany', 'dolomites', 'Lago di Garda', 10.7, 45.6, 222, [-310, 440, 160, -460, 275, -30, 520, -145, 350]],
} as const
export type Crossing = keyof typeof passes
export const isCrossing = (id: string): id is Crossing => Object.hasOwn(passes, id)

export function crossingMap(id: Crossing): WorldDef {
  const [, , name, lng, lat, rise, zs] = passes[id]
  const pts: [number, number][] = zs.map((z, i) => [(i - 4) * 870, z])
  const [x, z] = pts[4]
  const lakes = ['siljan', 'leman', 'garda', 'cantabria', 'lyngen'].includes(id)
  return {
    id,
    kit: id,
    name,
    title: name,
    lng,
    lat,
    waterLevel: 0,
    places: [],
    palette: ['#287369', '#a4bc55', '#b78660', '#7c7893', '#d2e7ee'],
    bounds: { x0: -5300, x1: 5300, z0: -2900, z1: 2900 },
    terrain(x, z) {
      const col = rise * Math.exp(-((x / 2120) ** 2))
      const bank = lakes && x < -2250 ? zs[0] + 102 + Math.max(0, x + 3480) * 1.02 : 735 + 34 * Math.sin(x / 250)
      return Math.max(-65, Math.min((bank - z) * 0.71, 24 + col + 13 * Math.cos(x / 406 + z / 226)))
    },
    hillside(x, z) {
      const cliffs = Math.exp(-(((z + 970) / 642) ** 2)) * Math.max(0, Math.min(1, (380 - z) / 590))
      const height = 1 + 0.37 * Math.sin(x / 349) + 0.25 * Math.sin(x / 175 + z / 140)
      return cliffs * height * (rise * 2 + 112)
    },
    roads: [{ id: 'pass', name, pts, maxGrade: 0.088, half: 2.95 }],
    routes: [
      { id: 'out', name, legs: [{ road: 'pass' }] },
      { id: 'back', name, legs: [{ road: 'pass', from: 'end', to: 'start' }] },
    ],
    stops: [{ name, x, z, viewpoint: true }],
  }
}
