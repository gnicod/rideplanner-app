import { STEP_M, surveyPoints, type WorldDef } from '../world-map'
import { expedition } from './expeditions'
import { huy, koppenberg, kwaremont, paterberg, redoute, stockeu, type ClassicClimb } from './classic-climbs'

type Point = [number, number]
function climb(data: ClassicClimb, x: number, z: number) {
  const controls = data.pts.map(([dx, dz]): Point => [x + dx, z + dz])
  const pts = surveyPoints(controls, data.grades.length)
  const elevationsM = new Array<number>(pts.length)
  let rise = 0
  elevationsM[pts.length - 1] = data.summitM
  for (let i = data.grades.length - 1; i >= 0; i--) {
    rise += data.grades[i] * STEP_M
    elevationsM[i] = data.summitM - rise / 10_000
  }
  return { ...data, pts, elevationsM, foot: pts[0], top: pts[pts.length - 1] }
}

function smooth(t: number) {
  const u = Math.max(0, Math.min(1, t))
  return u * u * (3 - 2 * u)
}

// The climb traces keep their bends and use the race distances.
// The valleys, villages and two descents between them are a fictional circuit.
function classics(ardennes: boolean): WorldDef {
  const west = climb(ardennes ? stockeu : koppenberg, -3600, ardennes ? 0 : 480)
  const middle = climb(ardennes ? redoute : kwaremont, 0, 0)
  const east = climb(ardennes ? huy : paterberg, 3600, ardennes ? 50 : -240)
  const climbs = [west, middle, east]
  const stages = ardennes ? ['stockeu', 'pass', 'huy'] : ['koppenberg', 'pass', 'paterberg']
  const lane: Point[] = ardennes
    ? [[-1800, 1200], [-1840, 740], [-2080, 420], [-1930, 70], [-1590, -180], [-1560, -490], [-1930, -1090], [-1800, -2080]]
    : [[-1800, 1760], [-1690, 1390], [-1420, 1080], [-1730, 410], [-1780, -180], [-2010, -440], [-1790, -990], [-1800, -1610]]
  const link: Point[] = ardennes
    ? [[1900, 1340], [1720, 960], [1950, 530], [2130, 310], [1910, 20], [1640, -170], [1660, -590], [2010, -1230], [1900, -2210]]
    : [[1900, 980], [1940, 650], [1470, 140], [1560, -200], [1920, -450], [2040, -860], [1790, -1310], [1900, -2180]]
  // Face the approach at a three-quarter angle. The centres sit 12 m off the
  // surveyed road, leaving room for the mill sails and projecting shop sign.
  function landmark(index: number, metres: number, side: -1 | 1, kind: string) {
    const { pts } = climbs[index]
    const i = metres / STEP_M
    const [x, z] = pts[i]
    const [u, v] = pts[i - 8]
    const approach = Math.atan2(u - x, v - z)
    return {
      kind, climbLandmark: true, x: x + side * 12 * Math.cos(approach),
      z: z - side * 12 * Math.sin(approach), yaw: approach - side * 0.9,
    }
  }
  const w = expedition({
    id: ardennes ? 'ardennaise' : 'flandrienne',
    title: ardennes ? 'Ardennaise' : 'Flandrienne',
    name: ardennes ? 'L’Ardennaise · Ardennes' : 'La Flandrienne · Vlaanderen',
    lat: ardennes ? 50.48 : 50.78,
    lng: ardennes ? 5.71 : 3.56,
    palette: ardennes
      ? ['#aecf81', '#7cac71', '#548b64', '#366856', '#586558', '#aaa287']
      : ['#d3dd94', '#b6cf6b', '#92b859', '#81a451', '#b2a34e', '#e3bb68'],
    // Flat shelves at the six junctions pin each surveyed profile to its true
    // endpoints. Spread the relief over a longer distance on the gentler lanes.
    terrain(x, z) {
      const outer = x < 0 ? west : east
      const shelf = ardennes && x > 0 ? 950 : 450
      const t = smooth((Math.abs(x) - shelf) / (3150 - shelf))
      const mix = (a: number, b: number) => a + t * (b - a)
      const valley = mix(middle.elevationsM[0], outer.elevationsM[0])
      const ridge = mix(middle.elevationsM.at(-1)!, outer.elevationsM.at(-1)!)
      const spread = smooth((Math.min(Math.abs(x) - shelf, Math.abs(Math.abs(x) - 3600) - 450)) / 1150)
      const foot = mix(middle.foot[1], outer.foot[1]) + spread * 950
      const top = mix(middle.top[1], outer.top[1]) - spread * 850
      const roll = Math.sin(x / 330) * Math.sin(z / 460) * (ardennes ? 26 : 8)
      return valley + (ridge - valley) * smooth((foot - z - 80) / (foot - top - 160)) + spread * roll
    },
    hillside: (x, z) => (ardennes ? 39 : 8) * (Math.sin(x / 210 + z / 360) + 0.6 * Math.cos(z / 145)),
    lanes: true,
    south: [
      [-5400, 1240], [-4750, 930], [-4140, west.foot[1]], west.foot, [-3120, west.foot[1] + 170],
      [-2380, lane[0][1] - 140], lane[0], [-1130, lane[0][1] - 240], [-600, 110], [-230, -60],
      middle.foot, [720, 470], [1350, link[0][1] - 150], link[0], [2450, link[0][1] - 230],
      [3060, east.foot[1] + 110], east.foot, [4210, east.foot[1] + 80], [4880, 1160],
    ],
    east: [[5500, 1270], [5930, 650], [5600, -80], [5700, -1050], [5300, -1440], [5120, -2080]],
    north: [
      [4510, -2150], [4160, -1280], [3890, east.top[1] + 30], east.top, [3150, east.top[1] - 180],
      [2420, link.at(-1)![1] + 170], link.at(-1)!, ardennes ? [1110, -1260] : [940, -1760],
      middle.top, ardennes ? [240, -590] : [-560, -2280], [-950, lane.at(-1)![1] + 300],
      lane.at(-1)!, [-2430, lane.at(-1)![1] + 100], [-3220, west.top[1] - 130], west.top,
      [-4050, west.top[1] + 30], [-4550, -1220],
    ],
    west: [[-5140, -1840], [-5710, -1580], [-5570, -560], [-5980, 80], [-5840, 860]],
    crossings: [[west.name, west.pts], [middle.name, middle.pts], [east.name, east.pts]],
    villages: ardennes ? ['Stavelot', 'Amay', 'Huy', 'La Gleize'] : ['Melden', 'Kluisbergen', 'Berchem', 'Oudenaarde'],
    circuits: ardennes
      ? ['Vallée de l’Amblève', 'Boucle de la Meuse', 'Crêtes du Condroz', 'Forêt de Stavelot']
      : ['Vlaamse Ardennen', 'Scheldebocht', 'De Kasseien', 'Rondje Melden'],
    places: ardennes
      ? [
          landmark(0, 596, -1, 'stockeu-fermette'),
          landmark(1, 636, 1, 'redoute-keep'),
          landmark(2, 836, 1, 'huy-chapel'),
          { kind: 'stone-abbey', x: -1545, z: -165 },
        ]
      : [
          landmark(0, 244, -1, 'koppenberg-hoeve'),
          landmark(1, 1540, 1, 'kwaremont-cafe'),
          landmark(2, 300, -1, 'paterberg-mill'),
          { kind: 'windmill', x: -1730, z: -180 },
        ],
  })
  for (const [i, id] of ['grove', 'pass', 'spur'].entries()) {
    const { elevationsM, cobblesFromM, name } = climbs[i]
    const road = w.roads.find(r => r.id === id)!
    road.elevationsM = elevationsM
    road.cobblesFromM = cobblesFromM
    road.half = ardennes ? 2.55 : 2.15
    if (id !== 'pass') w.routes.push({ id: stages[i], name, format: 'itt', legs: [{ road: id }] })
  }
  function descent(id: string, name: string, pts: Point[], ascent: string) {
    w.roads.push({ id, name, pts, half: 2.55, unmarked: true })
    w.routes.push({ id, name, legs: [
      { road: 'south', from: id, to: ascent }, { road: ascent },
      { road: 'north', from: ascent, to: id }, { road: id, from: 'end', to: 'start' },
    ] })
  }
  descent('secret', ardennes ? 'Chemin de l’Abbaye' : 'Molenweg', lane, 'pass')
  descent('link', ardennes ? 'Les lacets de Huy' : 'Paterbergstraat', link, 'spur')
  w.stops.push({
    x: lane[4][0], z: lane[4][1], name: ardennes ? 'Abbaye des Bois' : 'Koutermolen',
    secret: true, viewpoint: true, stamp: ardennes ? 'keep' : 'sails',
  })
  return w
}

export const ARDENNAISE = classics(true)
export const FLANDRIENNE = classics(false)
