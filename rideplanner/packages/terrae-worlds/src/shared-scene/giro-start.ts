import { garigliano } from './garigliano'
import type { Passage, PassageKit } from './tour-passage'

// Project the named feature on the GPX centreline, in order of travel.
// Tracks: https://cdn.cyclingstage.com/images/giro-italy/2027/stage-1-route.gpx
// through stage-11-route.gpx. Notes give distance along the track, followed
// by the real perpendicular offset. Landmarks set well back from the road
// are compressed into the middle distance, on their original side.
export const giroStart: Record<number, Passage[]> = {
  1: [
    // 31.0 km, 284 m right to centre of terraces. https://www.openstreetmap.org/way/965272675
    { at: 0.18019, name: 'Redipuglia', scene: 'park', side: 1, build: redipuglia },
    // 98.1 km, 55 m left. https://www.openstreetmap.org/way/362391123
    { at: 0.57096, name: 'Lokev · Tabor', scene: 'village', side: -1, build: tabor },
  ],
  2: [
    // 39.4 km, 182 m left. https://www.openstreetmap.org/way/430341031
    { at: 0.23714, name: 'Planina · Ravbarjev stolp', scene: 'forest', side: -1, build: ravbar },
    // 94.9 km, 104 m left. https://www.openstreetmap.org/way/485864393
    { at: 0.57136, name: 'Črni Kal', scene: 'cliff', side: -1, build: crniKal },
  ],
  3: [
    // 49.1 km, 110 m right. https://www.openstreetmap.org/way/1103154994
    { at: 0.30458, name: 'Concordia Sagittaria', scene: 'town', side: 1, build: concordia, wall: '#e8c39b' },
    // 108.4 km, 173 m left. https://www.openstreetmap.org/way/1482210809
    { at: 0.67229, name: 'Nervesa della Battaglia', scene: 'vineyard', side: -1, build: nervesa },
  ],
  4: [
    // 28.2 km, 57 m left. https://www.openstreetmap.org/way/64097811
    { at: 0.18422, name: 'Bagnara di Romagna', scene: 'village', side: -1, build: bagnara },
    // 59.5 km, 24 m left. https://www.openstreetmap.org/way/304377643
    {
      at: 0.3893,
      name: 'Forlì · Porta Schiavonia',
      scene: 'city',
      side: -1,
      build: schiavonia,
      wall: '#e5b68b',
    },
  ],
  5: [
    // 32.8 km, 41 m right. https://www.openstreetmap.org/way/304167807
    { at: 0.23433, name: 'Tolentino', scene: 'town', side: 1, build: tolentino, wall: '#ecd39a' },
    // 85.7 km, 98 m right. https://www.openstreetmap.org/relation/17685720
    { at: 0.61324, name: 'Caldarola', scene: 'park', side: 1, build: pallotta },
  ],
  6: [
    // 30.1 km, 29 m left. https://www.openstreetmap.org/way/60543115
    { at: 0.20668, name: 'Torre del Cerrano', scene: 'coast', side: -1, build: cerrano },
    // 66.4 km, 13 m right. https://www.openstreetmap.org/way/137602015
    { at: 0.45587, name: 'Chieti · Fonte dei Cannelli', scene: 'town', side: 1, build: cannelli },
  ],
  7: [
    // 5.9 km. Distant Pacentro, 1.17 km left of the valley road.
    // https://www.openstreetmap.org/node/70992501 and /way/380092454
    { at: 0.30404, name: 'Pacentro · Valle Peligna', scene: 'fields', side: -1, build: pacentro },
    // 13.3 km, 107 m left to Via Civitella. https://www.openstreetmap.org/way/120652450
    { at: 0.68174, name: 'Cansano', scene: 'village', side: -1, build: cansano },
  ],
  8: [
    // 53.1 km, 75 m left. https://www.openstreetmap.org/way/390607929
    { at: 0.24246, name: 'Sora · Valleradice', scene: 'fields', side: -1, build: valleradice },
    // 126.9 km, parallel span 26 m right. https://www.openstreetmap.org/way/301072718
    { at: 0.57968, name: 'Ponte Real Ferdinando', scene: 'bridge', side: 1, build: garigliano },
  ],
  9: [
    // 21.5 km, 379 m right on Monte Sant’Angelo. https://www.openstreetmap.org/way/73050979
    { at: 0.12022, name: 'Terracina · Giove Anxur', scene: 'cliff', side: 1, build: anxur },
    // 84.8 km, 145 m left. https://www.openstreetmap.org/way/322239812
    { at: 0.47325, name: 'Velletri · Torre del Trivio', scene: 'town', side: -1, build: velletri },
  ],
  10: [
    // 22.1 km, 171 m left across the gorge. https://www.openstreetmap.org/way/432883964
    { at: 0.10194, name: 'Tivoli · Tempio di Vesta', scene: 'park', side: -1, build: tivoli },
    // 53.6 km, 68 m right on the Sabina olive road. https://www.openstreetmap.org/node/535380219
    { at: 0.2474, name: 'Sabina · Museo dell’Olivo', scene: 'fields', side: 1, build: oliveMill },
  ],
  11: [
    // 45.5 km, 104 m right of the Tiber crossing. https://www.openstreetmap.org/way/83389468
    { at: 0.20687, name: 'Umbertide · La Rocca', scene: 'town', side: 1, build: umbertide },
    // 63.4 km, 15 m left beside Villa Garavelle. https://www.openstreetmap.org/node/8951079012
    { at: 0.28831, name: 'Città di Castello', scene: 'park', side: -1, build: garavelle },
  ],
}

type Box = PassageKit['box']
const ivory = '#f3e7d0',
  sand = '#d6b38d',
  slate = '#414952',
  ink = '#253441',
  wood = '#754634'
const tile = '#ae553d',
  brick = '#ab694d',
  pearl = '#ddd4bf',
  leaf = '#557048'
const stone = '#aaa18c',
  iron = '#38484a',
  gold = '#d6a646',
  rose = '#c34943'

// Build round drums out of chords parallel to travel. Every chord of a
// drum is sampled at the same station, even on a steep ramp.
function drum(box: Box, x: number, d: number, base: number, r: number, h: number, c: string, n = 5) {
  const pitch = r / (n + 0.5)
  for (let i = -n; i <= n; i++)
    box(x, d + i * pitch, base + h / 2, 2 * Math.sqrt(r * r - i * i * pitch * pitch), h, pitch * 1.025, c)
}
function disc(box: Box, x: number, d: number, y: number, r: number, c: string) {
  for (let i = -4; i <= 4; i++) box(x, d, y + (i * r) / 4.5, 2 * r * Math.sqrt(1 - (i / 4.5) ** 2), r * 0.23, 0.17, c)
}
function beam(box: Box, x: number, y: number, u: number, v: number, d: number, t: number, c: string, depth = t) {
  box((x + u) / 2, d, (y + v) / 2, Math.hypot(u - x, v - y) + 0.045, t, depth, c, Math.atan2(v - y, u - x))
}
function cross(box: Box, x: number, d: number, y: number, h: number, c: string) {
  box(x, d, y + h / 2, h * 0.103, h, h * 0.108, c)
  box(x, d, y + h * 0.68, h * 0.62, h * 0.105, h * 0.116, c)
}
// A true opening with a curved soffit. The caller supplies the piers.
function vault(box: Box, x: number, d: number, spring: number, r: number, depth: number, c: string) {
  for (let i = -4; i <= 4; i++) {
    const h = r * (1.17 - Math.sqrt(1 - (i / 4.5) ** 2))
    box(x + (i * r) / 4.5, d, spring + r * 1.17 - h / 2, r * 0.227, h, depth, c)
  }
}
function light(box: Box, x: number, d: number, bottom: number, w: number, h: number, c = ink) {
  box(x, d, bottom + h / 2, w, h, 0.28, c)
  box(x, d, bottom + h + 0.105 * w, w * 0.89, w * 0.24, 0.27, c)
  box(x, d, bottom + h + 0.324 * w, w * 0.59, w * 0.22, 0.27, c)
  box(x, d, bottom - 0.09, w + 0.26, 0.19, 0.41, ivory)
}
function gable(box: Box, x: number, d: number, y: number, w: number, h: number, l: number, c: string, roof = tile) {
  for (let i = 0; i < 7; i++) box(x, d, y + (h * (i + 0.5)) / 7, w * (1 - i / 7), h / 6.81, l, c)
  for (const s of [-1, 1]) beam(box, x, y + h + 0.28, x + s * (w / 2 + 0.63), y - 0.07, d, 0.41, roof, l + 1.1)
}
function hip(box: Box, x: number, d: number, y: number, w: number, l: number, h: number, c = tile) {
  const step = Math.min(l, w) / 9
  for (let i = 0; i < 9; i++) box(x, d, y + (h * (i + 0.5)) / 9, w - i * step, h / 8.6, l - i * step, c)
}
function approach({ prop }: PassageKit, side: -1 | 1, kind: 'cypress' | 'olive' | 'poplar' | 'spruce' | 'broadleaf') {
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) prop(kind, s * (26 + i * 7), side * (23 - i * 2), 1 + i * 0.14, 1, i)
    prop('walker', s * 16, side * 7.2, 0.96, s === 1 ? '#356a7d' : '#964635', s * 0.4, 0.1)
    prop('shrub', s * 19, side * 11, 1.58)
    prop('blooms', s * 17, side * 10, 1.34)
  }
}

// Turn the principal elevation into the approach view. Keep the verge
// furniture in road space, outside the rotated building footprint.
function frontage(place: Box, pivot: number, angle: number, ahead: number, setback = 0): Box {
  const s = Math.sin(angle),
    c = Math.cos(angle)
  return (u, d, y, w, h, l, color, lean = 0, turn = 0, shape) =>
    place(
      ahead + u * c + (d - pivot) * s,
      pivot + setback + (d - pivot) * c - u * s,
      y,
      w,
      h,
      l,
      color,
      lean,
      turn + angle,
      shape,
    )
}
function archivolt(box: Box, x: number, d: number, y: number, r: number, t: number, c: string) {
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) * Math.PI) / 12
    box(x + r * Math.cos(a), d, y + r * Math.sin(a), r * 0.28, t, t * 1.3, c, a - Math.PI / 2)
  }
}

// https://sacrarioredipuglia.it/il-sacrario.html
// Keep the forecourt quiet. Bronze bands distinguish the 22 Karst stone terraces.
function redipuglia({ box: local, prop }: PassageKit) {
  const box = frontage(local, 21, 0.63, 9)
  for (let i = -3; i <= 4; i++) local(i * 5, 13, -0.28, 5.08, 0.72, 13, pearl)
  for (let i = 0; i < 22; i++) {
    const y = 0.73 + i * 0.69,
      d = 21 + i * 0.89
    box(0, d, y / 2 - 0.55, 37, y + 1.1, 0.95, '#e6dfce')
    box(0, d - 0.45, y - 0.36, 36.73, 0.26, 0.13, '#796650')
    box(0, d - 0.42, y - 0.05, 37, 0.13, 0.22, ivory)
    for (const x of [-10, 10]) box(x, d, y - 0.36, 1.31, 0.76, 1.13, stone)
  }
  for (const x of [-4.25, 0, 4.25]) cross(box, x, 39.66, 15.14, x === 0 ? 5.7 : 4.71, '#bbb3a7')
  for (let i = -3; i <= 3; i++)
    box(i * 3.93, 17, 0.87, i ? 3.16 : 4.27, i ? 1.46 : 2.28, 3.55, i ? '#bfb5a4' : '#775241')
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) prop('cypress', s * (26 + i * 3), 24 + i * 4, 1.48)
    local(s * 17 + 2, 10, 0.49, 1.5, 1.16, 7, leaf)
    local(s * 17 + 2, 10, 5.4, 0.15, 11, 0.15, iron)
    for (let i = 0; i < 3; i++)
      local(s * 17 + 2 + 0.58 + i * 1.1, 10, 9.79, 1.11, 1.98, 0.09, ['#297357', ivory, rose][i])
  }
}

// https://www.vojaskimuzejtabor.eu/EN/index.html
// Parish precinct and circular late-medieval fortified museum.
function tabor(kit: PassageKit) {
  const { box, prop } = kit
  drum(box, 0, -18, -2, 6.45, 15, '#af9f85')
  drum(box, 0, -18, 12.79, 6.97, 0.51, wood)
  for (let i = 0; i < 9; i++) drum(box, 0, -18, 13.21 + i * 0.47, 7.12 - i * 0.77, 0.49, tile, 3)
  for (const h of [3.8, 7.9, 10.96]) {
    for (let j = 0; j < 7; j++) {
      const a = j * 0.49
      box(-6.48 * Math.cos(a), -18 + 6.48 * Math.sin(a), h, 0.23, 1.27, 0.45, ink, 0, a)
    }
  }
  light(box, 0, -11.55, 0, 2.52, 2.85, wood)
  box(16, -22, 3.35, 12, 10.35, 9, ivory)
  gable(box, 16, -22, 8.52, 12, 3, 9, ivory)
  light(box, 16, -17.4, 0.08, 2.67, 3.49)
  prop('campanile', 23, -25, 1.18)
  for (const x of [-19, 18]) box(x, -9, 0.45, 29, 1.45, 0.71, sand)
  for (const u of [-15, -10, -5, 4, 9, 14]) {
    box(u, -9, 0.74, 0.91, 2.1, 0.94, pearl)
    box(u, -9, 1.83, 1.13, 0.21, 1.15, ivory)
    prop('blooms', u + 1.42, -8, 1.36)
  }
  archivolt(box, 0, -11.39, 2.85, 1.44, 0.38, pearl)
  drum(box, 0, -18, 12.32, 6.69, 0.31, pearl)
  prop('locanda', -23, -26, 1.19)
  prop('olive', 11, -13, 1.35)
  prop('bench', -10, -7.3)
  prop('walker', -4, -7.35, 1, '#745343')
}

// https://postojnsko.si/poi/ravbarjev-stolp/
// The Planina tower is behind the first line of trees. Its projecting
// steel spiral and glass-covered landing distinguish it from the Tabor.
function ravbar(kit: PassageKit) {
  const { box: local, prop } = kit
  const box = frontage(local, -26, -0.64, 4)
  for (let i = -4; i <= 4; i++) {
    prop('rock', i * 3, -23, 3.12, '#ada79b', i, 0.81)
    prop('shrub', i * 4.4, -20, 1.21)
  }
  drum(box, 0, -26, -1, 6.32, 21, '#c7b59d')
  drum(box, 0, -26, 19.92, 6.93, 0.7, slate)
  for (const y of [6.8, 11.3, 18.02])
    for (let i = 0; i < 7; i++) {
      const a = i * 0.47
      box(-6.48 * Math.cos(a), -26 + 6.48 * Math.sin(a), y, 0.41, 0.81, 0.62, ink, 0, a)
    }
  box(0, -17.36, 7, 0.28, 13, 0.28, iron)
  for (let i = 0; i < 45; i++) {
    const a = i * 0.49,
      x = 1.09 * Math.cos(a),
      d = -1.09 * Math.sin(a),
      y = 1.29 + i * 0.26
    box(x, -17.36 + d, y, 2.14, 0.14, 0.95, stone, 0, a)
    box(x * 1.85, -17.36 + d * 1.85, y + 0.49, 0.12, 1.12, 0.12, tile)
  }
  box(-0.4, -18.54, 12.87, 4, 0.34, 4.21, iron)
  box(-0.4, -18.54, 15.46, 4.33, 0.25, 4.51, '#668b8a')
  for (const x of [-2.27, 1.52]) box(x, -16.59, 14.23, 0.13, 2.55, 0.13, iron)
  light(box, -0.5, -19.57, 12.94, 1.46, 1.84)
  for (let i = -4; i <= 4; i++) {
    prop('spruce', i * 6, -37, 1.43 + 0.4 * Math.sin(i))
    if (Math.abs(i) > 1) {
      local(4 * i, -11, 0.14, 4.18, 1.69, 0.91, stone)
      prop('gorse', 4 * i, -10, 1.23)
    }
  }
  approach(kit, -1, 'spruce')
}

// https://visitkoper.si/en/sight/leaning-bell-tower-of-st-valentines-church/
function crniKal({ box, prop }: PassageKit) {
  // Dry-stone terraces and Karst scrub opposite the leaning tower.
  for (let j = -6; j <= 6; j++) {
    const x = j * 7.3
    box(x, 8.3, 0.22, 7.41, 1.17, 0.61, j % 3 ? '#a59b84' : '#b0a68d')
    box(x, 8.3, 0.86, 7.46, 0.15, 0.76, pearl)
    prop('shrub', x + 2.4, 9.41, 1.52, 1, j, -0.15)
    if (j % 3 !== 0) prop('olive', x, 12.63, 1.36, 1, j, -0.24)
    else prop('blooms', x, 7.35, 1.25, 1, j)
  }
  const plaster = '#e6d3ad'
  for (let i = -5; i <= 5; i++) {
    const x = i * 7
    prop('rock', x, -38, 8.52 + 1.3 * Math.cos(i), '#c3c0ac', i, 3.6)
    prop('rock', x + 2, -34, 5.5 + Math.cos(i * 1.53), '#a6a18a', i * 2, 1.5)
    if (i % 2) prop('cypress', x, -28, 1.44)
    if (Math.abs(i) > 1) {
      box(x, -13, 0.36, 7.14, 2, 0.81, stone)
      box(x, -13, 1.4, 7.15, 0.22, 1.04, pearl)
      prop('blooms', x, -12, 1.36)
    }
  }
  box(9, -21, 4, 13, 10, 11, plaster)
  gable(box, 9, -21, 9, 13, 3.79, 11, plaster)
  light(box, 9, -15.4, 0, 2.91, 3.96, wood)
  const lean = 0.056
  const x = (h: number) => -6 - h * Math.sin(lean)
  box(x(8), -17, 8, 4.43, 18.37, 4.43, ivory, lean)
  for (const y of [3, 12.43, 16.8]) box(x(y), -17, y, 4.86, 0.45, 4.88, sand, lean)
  for (const j of [-1, 1]) {
    box(x(14.55) + j * 0.84, -14.74, 14.55, 1.14, 2.99, 0.23, ink, lean)
    box(x(14.55) - 2.27, -17 + j * 0.84, 14.55, 0.24, 2.99, 1.15, ink, lean)
  }
  for (const [i, w] of [4.1, 3.65, 4.1, 3.71, 2.71, 1.67, 1.31, 0.72].entries()) {
    const y = 17.33 + 0.65 * i
    box(x(y), -17, y, w, 0.71, w, i % 2 ? slate : '#667984', lean)
  }
  cross(box, x(22.2), -17, 22.07, 1.82, iron)
  prop('house', 27, -23, 1.06)
  disc(box, 9, -15.37, 7.39, 1.08, pearl)
  disc(box, 9, -15.25, 7.39, 0.82, ink)
  for (const d of [-18, -21, -24]) box(2.42, d, 6, 0.22, 2.9, 1.17, wood)
  for (const i of [1, 2]) prop('olive', i * 12, -10.51, 0.91)
  prop('walker', -9, -8, 0.98, '#a04d33')
}

// https://www.museionline.info/tipologie-museo/battistero-di-concordia
// Three rounded apses and a deep brick porch below a circular lantern.
function concordia(kit: PassageKit) {
  const { box: local, prop } = kit
  const box = frontage(local, 20, 0.54, 4, 1)
  const buff = '#c79b80'
  box(0, 20, 3.54, 10, 9.52, 10, buff)
  for (const s of [-1, 1]) {
    drum(box, 5 * s, 20, -1.34, 3.92, 8.35, buff)
    drum(box, 5 * s, 20, 6.94, 4.14, 0.42, tile)
    box(5 * s, 16, 3.57, 0.79, 2.1, 0.38, ink)
  }
  drum(box, 0, 25, -1, 3.98, 8.24, buff)
  drum(box, 0, 20, 7.9, 5.78, 4.03, buff)
  drum(box, 0, 20, 11.81, 6.25, 0.39, tile)
  for (let i = 0; i < 7; i++) drum(box, 0, 20, 12.12 + i * 0.32, 5.79 - 0.81 * i, 0.35, brick, 3)
  for (let i = 0; i < 9; i++) {
    const a = i * 0.39
    box(-5.83 * Math.cos(a), 20 - 5.83 * Math.sin(a), 10.18, 0.34, 1.79, 0.65, ink, 0, -a)
  }
  box(0, 14.23, 2.52, 8.62, 7.81, 5.62, buff)
  gable(box, 0, 14.23, 6.36, 8.62, 2.26, 5.62, buff)
  light(box, 0, 11.33, -0.1, 3.21, 4.16, ink)
  for (const x of [-3.02, 3.02]) light(box, x, 11.34, 0.61, 1.18, 3.28, '#865c48')
  cross(box, 0, 20, 14.22, 1.56, iron)
  archivolt(box, 0, 11.1, 4.09, 1.86, 0.37, pearl)
  for (let i = 0; i < 3; i++) box(0, 11 - i * 0.51, 0.32 - i * 0.14, 9 + i * 0.41, 0.37, 0.64, pearl)
  prop('campanile', -12, 32, 1.51)
  for (const x of [-14, -9, -5, 6, 12]) prop('pot', x, 6.5, 1.2)
  for (const s of [-1, 1]) {
    prop('broadleaf', s * 32, 16, 1.2)
    prop('bench', s * 11, 9)
    prop('walker', s * 7, 8, 0.95, '#505973')
    prop('lamp', s * 17, 6.8)
  }
}

// https://www.abbaziasanteustachio.com/
// Broken gables and empty arches above the Montello vineyards.
function nervesa({ box: local, prop }: PassageKit) {
  const box = frontage(local, -24, -0.62, 5)
  const rubble = '#b08b77'
  for (let j = 0; j < 4; j++) {
    const x = -12 + 6 * j
    box(x, -24, 3.53, 1.42, 11.28, 1.92, rubble)
    box(x, -24, 6.03, 1.95, 0.49, 2.32, pearl)
    if (j < 3) {
      vault(box, x + 3, -24, 6.31, 2.36, 1.76, rubble)
      archivolt(box, x + 3, -23.07, 6.31, 2.58, 0.44, pearl)
      box(x + 3, -24, 9.36, 5.12, 0.78, 1.73, rubble)
    }
    box(x, -24, 9.36 + (j % 3) * 0.52, 1.46, 1.47 + (j % 3), 1.73, rubble)
  }
  for (let i = 0; i < 8; i++) {
    const h = 14.32 - i * 1.52
    box(9 + i, -28, h / 2 - 0.54, 1.27, h + 1.67, 5.46, rubble)
  }
  light(box, 11, -25.23, 6, 1.21, 2.76)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const d = -10 - i * 3
      local(side * 15, d, 1.1, 25, 0.92, 1, leaf)
      local(side * 15, d, 1.77, 25, 0.07, 0.07, iron)
      for (let j = 0; j < 5; j++) local(side * (3 + j * 6), d, 1, 0.19, 2, 0.19, wood)
    }
    prop('cypress', side * 26, -29, 1.32)
    prop('walker', side * 2, -8, 1, rose)
    prop('olive', side * 27, -20, 1.15)
    prop('locanda', side * 37, -29, 1.09)
  }
}

// https://www.visitemiliaromagna.com/it/cosa-fare/castelli/rocca-sforzesca-di-bagnara
// The round keep looks over a long brick curtain and the grassy ditch.
function bagnara(kit: PassageKit) {
  const { box: local, prop } = kit
  const box = frontage(local, -20, -0.26, 6, -3)
  box(4, -22, 4.71, 31, 13.43, 10, brick)
  box(4, -22, 11.48, 31.54, 0.8, 10.48, '#814b38')
  hip(box, 4, -22, 11.88, 32, 11, 2.85)
  for (const x of [-9, -6, -3, 0, 3, 6, 9, 12, 15, 18]) {
    light(box, x, -16.93, 6.71, 1.09, 2.19)
    box(x, -16.79, 10.67, 0.88, 1.4, 0.69, sand)
  }
  for (const [x, r, h] of [
    [-12, 5.11, 18.3],
    [19, 3.78, 11.76],
  ]) {
    drum(box, x, -17, -2, r, h + 2, brick)
    for (let j = 0; j < 4; j++) drum(box, x, -17, j * 0.84, r + 1.42 - j * 0.44, 0.9, brick, 4)
    drum(box, x, -17, h - 2.46, r + 0.84, 2.49, '#b67250')
    for (let i = 0; i < 11; i++) {
      const a = i * 0.31
      box(x - r * Math.cos(a), -17 + r * Math.sin(a), h - 2.74, 1.04, 1.54, 0.59, '#91543b', 0, a)
      if (i % 2) box(x - r * Math.cos(a), -17 + r * Math.sin(a), h - 1.11, 1.94, 0.72, 0.47, ink, 0, a)
    }
    for (const a of [0.23, 0.93, 1.63, 2.33]) {
      const u = x - (r + 0.08) * Math.cos(a),
        d = -17 + (r + 0.08) * Math.sin(a)
      box(u, d, h - 6.1, 0.37, 2.31, 0.53, ink, 0, a)
      box(u, d, h - 7.26, 0.59, 0.22, 1.04, sand, 0, a)
    }
    drum(box, x, -17, h - 3.33, r + 0.22, 0.31, sand)
    drum(box, x, -17, h, r + 0.95, 0.36, brick)
  }
  light(box, 6, -16.89, -0.21, 3.82, 4.29, wood)
  box(6, -11.65, 0.18, 4.35, 0.49, 10.94, wood)
  for (let j = 0; j < 7; j++) box(6, -7.41 - j * 1.31, 0.45, 4.32, 0.08, 0.14, sand)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) box(6 + s * 2, -7 - i * 1.72, 0.89, 0.16, 1.28, 0.15, wood)
    box(6 + s * 2, -11.36, 1.5, 0.18, 0.18, 9.21, sand)
    prop('shrub', s * 12, -8.7, 1.7)
  }
  archivolt(box, 6, -16.71, 4, 2.11, 0.36, sand)
  prop('walker', 9, -7, 0.99, '#40646d')
  prop('poplar', 32, -17, 1.31)
  prop('poplar', -32, -19, 1.11)
}

// https://scopriforli.it/servizi/turismo_cultura/dettaglio.aspx?ID=808
// The route passes the arch on the left. Keep the opening unobstructed.
function schiavonia({ box: local, prop }: PassageKit) {
  const box = frontage(local, -17, -0.96, 9, -2)
  const stonework = '#cc9366'
  for (const s of [-1, 1]) {
    box(5 * s, -17, 5, 4, 13.85, 4, stonework)
    for (const dx of [3.58, 5.87]) {
      box(s * dx, -14.79, 5.12, 0.84, 10.52, 0.88, sand)
      for (const h of [0.72, 9.8]) box(s * dx, -14.64, h, 1.25, 1.12, 1, ivory)
    }
    const length = s < 0 ? 19 : 5
    box(s * (7 + length / 2), -18, 2, length, 8.72, 2.33, brick)
    box(s * (7 + length / 2), -18, 6.42, length, 0.41, 2.51, sand)
    for (let j = 0; j < (s < 0 ? 7 : 2); j++) box(s * (8 + j * 2.6), -16.71, 5.41, 0.84, 0.83, 0.44, wood)
    box(s * 6.14, -17, 17.22, 0.66, 1.91, 0.73, ivory)
  }
  vault(box, 0, -17, 6.5, 3.02, 4, stonework)
  box(0, -17, 10.48, 14.42, 1.17, 4.52, pearl)
  box(0, -17, 13.79, 14.04, 5.53, 4, stonework)
  box(0, -17, 16.56, 14.71, 0.56, 4.61, sand)
  gable(box, 0, -17, 16.8, 9.35, 2.47, 3.71, stonework, sand)
  disc(box, 0, -14.92, 13.72, 1.62, brick)
  disc(box, 0, -14.78, 13.72, 1.27, sand)
  drum(box, -20, -18, -2, 5, 10, brick)
  drum(box, -20, -18, 8, 5.31, 0.32, sand)
  archivolt(box, 0, -14.82, 6.5, 3.18, 0.43, ivory)
  box(0, -14.72, 9.56, 0.74, 1.01, 0.71, sand)
  for (const x of [-5.8, -4.24, 4.24, 5.8]) box(x, -14.91, 13.71, 0.56, 4.78, 0.53, sand)
  for (let i = 0; i < 3; i++) box(0, -14.66, 13.33 + i * 0.51, 1.73, 0.52, 0.24, [rose, ivory, '#497658'][i])
  for (const s of [-1, 1]) prop('pot', s * 6, -7.41, 1.4)
  for (const x of [-15, -3, 26]) {
    prop('lamp', x, -8)
    prop('bench', x + 2, -10)
    prop('walker', x - 2, -7, 1, '#324e64')
  }
}

// https://www.comune.tolentino.mc.it/vivere-il-comune/luoghi/torre-degli-orologi/
// Calendar, astronomical, Italian hours and moon phase, bottom to top.
function tolentino({ box: local, prop }: PassageKit) {
  const box = frontage(local, 17, 0.71, 10, 5)
  const x = -6
  box(x, 19, 13.34, 6.77, 29.3, 6.77, '#c09b7e')
  for (const y of [10.26, 23.37, 27.56, 28.28]) box(x, 19, y, 7.61, 0.51, 7.61, pearl)
  hip(box, x, 19, 28.54, 7.74, 7.74, 1.32, slate)
  cross(box, x, 19, 29.88, 2.09, iron)
  for (const i of [-1, 1]) {
    light(box, x + 1.39 * i, 15.52, 24.25, 1.88, 1.84)
    box(x - 3.49, 19 + 1.39 * i, 25.51, 0.27, 2.44, 1.82, ink)
  }
  for (const [y, r] of [
    [12.72, 1.74],
    [16.65, 2.08],
    [20.33, 1.43],
    [22.56, 0.68],
  ]) {
    disc(box, x, 15.6, y, r, iron)
    disc(box, x, 15.45, y, r * 0.89, r < 1 ? '#354e75' : ivory)
    if (r < 1) {
      disc(box, x - 0.18, 15.33, y, 0.35, gold)
      continue
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      box(x + 0.72 * r * Math.cos(a), 15.31, y + 0.72 * r * Math.sin(a), 0.21, 0.12, 0.15, slate, a)
    }
    beam(box, x, y, x - 0.64 * r, y + 0.16 * r, 15.21, 0.12, ink)
    beam(box, x, y, x + 0.21 * r, y + 0.47 * r, 15.19, 0.12, ink)
  }
  box(3, 14, 7.12, 24, 4.55, 6.83, '#d7af73')
  for (let i = 0; i < 6; i++) {
    const u = -9 + i * 4
    box(u, 14, 1.08, 0.72, 4.94, 6.83, brick)
    vault(box, u + 2, 14, 2.95, 1.68, 6.83, '#deb67e')
    archivolt(box, u + 2, 10.48, 2.95, 1.79, 0.22, pearl)
    box(u + 2, 10.46, 6.47, 1.1, 2.39, 0.38, ink)
    box(u + 2, 10.47, 6.47, 1.65, 2.38, 0.29, wood)
    box(u + 2, 10.3, 7.84, 2.28, 0.26, 0.56, pearl)
  }
  box(15, 14, 1.08, 0.72, 4.94, 6.83, brick)
  for (const h of [4.88, 8.4, 9.36]) box(3, 14, h, 25, 0.32, 7.71, brick)
  for (let i = 0; i <= 30; i++) box(-9 + i * 0.8, 10.4, 9, 0.14, 0.95, 0.18, iron)
  for (const s of [-1, 1]) {
    box(-9.13, 14 + s * 1.71, 6.81, 0.23, 2.18, 1.46, wood)
    box(-9.23, 14 + s * 1.71, 5.68, 0.46, 0.24, 1.89, pearl)
    prop('pot', -11 + s * 3, 8.19, 1.31)
  }
  prop('stall', -7, 14, 1.16, '#9b5447')
  prop('walker', -8, 11, 1.08, iron)
  prop('locanda', 30, 19, 1.19)
  prop('stall', 24, 9, 1.26, '#994632')
  prop('lamp', -13, 7.48)
  prop('walker', -1, 8.3, 0.96, '#ba5345')
  prop('walker', 1, 7.6, 1.04, iron)
}

// https://www.comune.caldarola.mc.it/vivere-il-comune/luoghi/castello-pallotta/
function pallotta({ box, prop }: PassageKit) {
  for (const [x, w, h, d] of [
    [-11, 11, 17, 26],
    [0, 12, 21, 24],
    [13, 14, 16, 25],
  ]) {
    box(x, d, h / 2 - 1, w, h + 2, 11, '#aa785c')
    box(x, d, 6.41, w + 0.43, 0.39, 11.52, sand)
    for (let j = -1; j <= 1; j++) {
      light(box, x + j * 3.13, d - 5.63, 8.21, 1.32, 1.98)
      light(box, x + j * 3.13, d - 5.63, 12.45, 1.13, 1.65)
    }
    if (x === 0) for (let i = -3; i <= 3; i++) box(i * 1.87, d - 5.1, h + 0.49, 0.94, 1.08, 0.95, brick)
    else hip(box, x, d, h, w + 0.8, 12, 2.55)
  }
  light(box, 0, 18.43, 4.51, 3.22, 3.37, wood)
  archivolt(box, 0, 18.28, 7.88, 1.85, 0.44, pearl)
  for (const d of [23, 26, 29]) for (const y of [9.18, 13.22]) box(-16.56, d, y, 0.25, 1.82, 1.2, ink)
  box(0, 17, 2, 36, 6, 0.83, '#ae8268')
  for (let i = 0; i < 16; i++) box(0, 16.6 - i * 0.59, 2.3 - 0.16 * i, 5.93, 5.46 - i * 0.32, 0.64, pearl)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const y = 5.94 - i * 0.32
      box(3.21 * s, 16.6 - i * 0.59, y * 0.5 - 0.34, 0.52, y + 0.71, 0.62, stone)
      box(3.21 * s, 16.6 - i * 0.59, y, 0.69, 0.19, 0.68, ivory)
    }
    for (let i = 0; i < 4; i++) prop('cypress', s * (20 + i * 4), 20 + i * 1.8, 1 + i * 0.12)
    for (let i = 0; i < 3; i++) prop('shrub', s * (7 + i * 3), 14, 1.45)
    prop('walker', s * 5, 7, 1.1, tile)
  }
}

// https://cultura.gov.it/luogo/torre-del-cerrano
// Raise the headland above the Adriatic water ribbon before planting pines.
function cerrano({ box, prop }: PassageKit) {
  for (let i = 0; i < 4; i++)
    box(0, -19, -1.52 + i * 0.85, 58 - i * 6, 1.13, 28 - i * 3, i === 3 ? '#8a9657' : '#dbc99a')
  for (let i = 0; i < 7; i++) box(0, -19, 1.39 + i * 0.94, 14.14 - i * 0.42, 1.02, 14.14 - i * 0.42, brick)
  box(0, -19, 8.57, 14.16, 2.12, 14.16, '#bd7751')
  for (let i = -3; i <= 3; i++) {
    box(i * 1.91, -12.58, 7.52, 0.76, 1.42, 1.52, '#965033')
    box(-6.48, -19 + i * 1.91, 7.52, 1.52, 1.42, 0.76, '#965033')
  }
  box(0, -19, 11.75, 7.53, 4.37, 7.53, '#bf815e')
  box(0, -19, 14.09, 8.41, 0.57, 8.41, sand)
  box(0, -19, 16.67, 7.61, 4.77, 7.61, '#bd7955')
  disc(box, 0, -15.12, 16.5, 0.74, ink)
  box(0, -19, 19.3, 8.61, 0.67, 8.61, sand)
  for (let i = -2; i <= 2; i++) {
    box(i * 1.77, -15.26, 20.02, 0.86, 0.91, 0.9, brick)
    box(-3.74, -19 + i * 1.77, 20.02, 0.9, 0.91, 0.86, brick)
    box(i * 1.77, -15.15, 18.63, 0.42, 0.87, 0.84, sand)
  }
  for (const s of [-1, 1]) {
    light(box, s * 1.54, -15.13, 10.44, 1.42, 1.92)
    box(-3.78, -19 + s * 1.54, 11.75, 0.28, 2.38, 1.45, ink)
    prop('palm', s * 14, -22, 1.03, 1, 0, 1.11)
    if (s > 0) prop('holm-oak', s * 19, -18, 1.37, 1, 0, 1.06)
    for (let j = 0; j < 7; j++) {
      prop('rock', s * (22 + 2 * Math.cos(j)), -11 - j * 3, 2.86, '#c7b796', j, 0.1)
      if (j % 2) prop('shrub', s * (19 + Math.sin(j)), -11 - j * 3, 1.27, 1, j, 1)
    }
    box(-3.87, -19 + s * 1.93, 16.41, 0.22, 1.51, 0.64, ink)
    box(-6.43, -19 + s * 2, 5.12, 0.47, 1.54, 0.71, ink)
    box(s * 2, -12.58, 5.12, 0.81, 1.54, 0.47, ink)
    prop('shrub', s * 10, -14, 1.66, 1, 0, 1.29)
  }
}

// https://fondoambiente.it/il-fai/grandi-campagne/i-luoghi-del-cuore/aggiungi-luogo?slug=fontana-dei-cannelli
// Three spouts below the crowned shield in the centre of the old wash-house.
function cannelli({ box: local, prop }: PassageKit) {
  const box = frontage(local, 14, 0.54, 7, 6)
  box(0, 15, 1.08, 42, 6.47, 3, '#b48164')
  box(0, 15, 4.43, 42, 0.37, 3.5, pearl)
  gable(box, 0, 15, 4.59, 12, 2.61, 3, brick, sand)
  box(0, 13.41, 5.38, 1.18, 1.37, 0.37, pearl)
  for (let i = -2; i <= 2; i++) box(i * 0.32, 13.32, 6.16, 0.19, 0.47, 0.23, pearl)
  for (const x of [-11, 0, 11]) {
    box(x, 11.38, 0.22, 10.48, 0.93, 4.2, sand)
    box(x, 11.36, 0.71, 9.97, 0.11, 3.62, '#52888a')
    box(x, 9.29, 0.89, 10.53, 0.39, 0.45, pearl)
    for (const s of [-1, 1]) box(x + s * 5.04, 11.41, 0.86, 0.46, 0.54, 4.36, pearl)
  }
  for (const x of [-2.84, 0, 2.84]) {
    archivolt(box, x, 13.37, 2.59, 1.18, 0.32, sand)
    for (const s of [-1, 1]) box(x + s * 1.18, 13.36, 1.61, 0.3, 2.1, 0.35, sand)
    box(x, 12.09, 0.79, 0.78, 0.05, 0.57, '#c5ede5')
    disc(box, x, 13.44, 2.36, 0.62, pearl)
    box(x, 12.78, 2.36, 0.22, 0.21, 1.41, iron)
    box(x, 12.17, 1.53, 0.14, 1.62, 0.14, '#a1cfcc')
  }
  for (const s of [-1, 1]) {
    if (s > 0) prop('locanda', 30, 21, 1.15)
    prop('casa-tall', s * 9, 36, 1.27)
    for (const x of [5, 10, 15, 20]) box(s * x, 13.37, 2.06, 0.47, 4.52, 0.62, sand)
    prop('pot', s * 13, 7.2, 1.29)
    prop('bench', s * 16, 8)
    prop('broadleaf', s * 23, s < 0 ? 32 : 17, 1.11)
    prop('walker', s * 9, 7, 1, s === 1 ? tile : iron)
  }
}

// https://www.cdp.it/sitointernet/page/it/restaurato_castello_caldora_a_pacentro_la_valle_peligna_ha_di_nuovo_la_sua_sentinella?contentId=TRG30618
// Valley view, not a detour through Pacentro. Three uneven Caldora
// towers stand above a belt of rooflines and the lower olive groves.
function pacentro({ box, prop }: PassageKit) {
  for (let i = 0; i < 5; i++) {
    box(0, -29 - i * 1.41, 0.2 + 1.05 * i, 49 - i * 4, 2.38, 16 - i * 1.12, i % 2 ? stone : '#7b854e')
    for (const s of [-1, 1]) prop('rock', s * (24 - i * 2), -25 - i, 2.98, '#a4a184', i, 1.05 * i)
  }
  box(0, -34, 8.35, 27, 6.31, 7.36, '#b8a489')
  for (const [x, h, w] of [
    [-11, 14, 6],
    [1.8, 22, 6.5],
    [11, 17, 5],
  ]) {
    box(x, -34, (6 + h) / 2, w, h - 6, w, '#b1a38d')
    for (const y of [10.33, h - 3.74]) {
      box(x, -34 + w * 0.5, y, 0.47, 1.33, 0.26, ink)
      box(x - w * 0.5, -34, y, 0.26, 1.33, 0.47, ink)
    }
    if (x > 0) {
      box(x, -34, h, w + 0.81, 0.88, w + 0.81, sand)
      for (let j = -2; j <= 2; j++) {
        box(x + j * w * 0.21, -34 + w * 0.5, h - 0.79, 0.34, 0.94, 0.62, stone)
        box(x + j * w * 0.21, -34 + w * 0.5, h + 0.71, 0.68, 0.86, 0.54, pearl)
      }
    }
  }
  for (const [i, x] of [-18, -11, -4, 3, 10, 17].entries()) {
    const y = 7 + (i % 3)
    box(x, -23, y / 2, 7.12, y, 5.45, i % 2 ? pearl : sand)
    hip(box, x, -23, y, 7.3, 5.92, 1.49)
    for (const s of [-1, 1]) box(x + s * 1.71, -20.21, y - 1.42, 0.97, 1.38, 0.18, ink)
    box(x, -20.21, 1.42, 1.71, 2.84, 0.22, wood)
    box(x, -10, 0.13, 7.1, 1.68, 0.68, stone)
    box(x, -10, 0.99, 7.17, 0.23, 0.87, pearl)
    prop('gorse', x + 2, -9, 1.47)
    prop('rock', x + 2, -17, 2.61, '#b09f85', i, 0.33)
    prop('olive', x, -13, i % 2 ? 1.18 : 0.82)
  }
}

// https://www.inabruzzo.it/cansano/
// SP12 approach. Overlapping stone houses give way to a little open
// terrace looking down the valley from the turn into Via Civitella.
function cansano({ box, prop }: PassageKit) {
  for (let i = 0; i < 6; i++) {
    const x = -19 + i * 7.61,
      d = -18 - (i % 2) * 2,
      h = 7.1 + (i % 3) * 2.35
    box(x, d, h / 2 - 0.91, 7.68, h + 1.82, 8.14, [pearl, '#ae9983', '#d7bd98'][i % 3])
    gable(box, x, d, h, 7.66, 2.19, 8.21, sand, i % 2 ? tile : wood)
    box(x + 1.78, d, h + 1.55, 0.93, 2.19, 0.86, brick)
    light(box, x, d + 4.18, -0.18, 2.23, 2.96, wood)
    for (const s of [-1, 1]) {
      const u = x + s * 1.85
      box(u, d + 4.15, h - 1.89, 1.24, 2.02, 0.18, ink)
      for (const q of [-1, 1]) box(u + q * 0.85, d + 4.21, h - 1.89, 0.44, 2.04, 0.21, '#537566')
    }
    box(x, d + 4.86, h - 2.95, 6.33, 0.21, 1.9, stone)
    box(x, d + 5.73, h - 1.94, 6.33, 0.13, 0.14, iron)
    for (let j = -4; j <= 4; j++) box(x + j * 0.76, d + 5.71, h - 2.48, 0.11, 1.11, 0.12, iron)
    if (i === 0) {
      for (const q of [-1, 1]) {
        box(x - 3.89, d + q * 1.93, 4.94, 0.27, 2.18, 1.31, ink)
        box(x - 3.92, d + q * 1.93, 3.81, 0.42, 0.18, 1.68, pearl)
        for (const j of [-1, 1]) box(x - 3.91, d + q * 1.93 + j * 0.98, 4.94, 0.21, 2.22, 0.52, '#537566')
      }
      prop('umbrella', -24, -11, 0.96, ivory, 0, 0.09)
      prop('bench', -21, -9)
      prop('walker', -23, -8, 1.12, rose)
    }
    if (i % 2 === 0)
      for (let j = -4; j <= 4; j++) {
        box(x + j * 0.57, d + 5.23, 3.18, 0.59, 0.21, 2.43, j % 2 ? ivory : tile)
        box(x + j * 0.57, d + 6.37, 3.01, 0.59, 0.34, 0.15, j % 2 ? ivory : tile)
      }
    for (const s of [-1, 1]) {
      box(x + s * 2, d + 5.8, h - 2.37, 1.44, 0.32, 0.49, tile)
      box(x + s * 2, d + 5.8, h - 2.1, 1.38, 0.27, 0.54, leaf)
      for (const q of [-1, 0, 1]) box(x + s * 2 + q * 0.45, d + 6, h - 2.04, 0.28, 0.26, 0.23, i % 2 ? rose : ivory)
    }
    if (i % 2) prop('pot', x, -10, 1.31)
  }
  prop('campanile', 10, -28, 1.27)
  prop('bench', -10, -9)
  prop('walker', -8, -7, 1, '#945336')
  prop('fan', 0, -6, 1.07, '#366954')
  prop('fan', 2, -6.18, 1, '#dc6832')
  prop('broadleaf', -30, -26, 1.29)
}

// https://comune.sora.fr.it/luoghi/3270882/maria-ss-valleradice
// Rock-backed Marian sanctuary with a forecourt opening onto farmland.
function valleradice(kit: PassageKit) {
  const { box, prop } = kit
  for (let i = -4; i <= 4; i++) {
    const y = 9.11 + 2.21 * Math.cos(i)
    box(i * 5, -33, y / 2 - 1, 5.71, y + 2, 7, stone)
    prop('rock', i * 5, -30, 3.8, '#aaa591', i, y)
    prop('holm-oak', i * 5, -27, 1.36, 1, i)
  }
  box(0, -24, 3.52, 17, 10.36, 12, '#e3cfaa')
  gable(box, 0, -24, 8.63, 17, 4.21, 12, pearl)
  box(0, -18, 8.58, 17.69, 0.55, 0.92, ivory)
  cross(box, 0, -21, 12.86, 2.26, iron)
  disc(box, 0, -17.85, 6.48, 1.14, ivory)
  disc(box, 0, -17.71, 6.48, 0.86, ink)
  light(box, 0, -17.84, 0.06, 3.39, 3.52, wood)
  for (const s of [-1, 1]) {
    for (const u of [2.77, 7.76]) box(s * u, -17.69, 4.02, 0.65, 8.76, 0.83, ivory)
    light(box, s * 5.2, -17.74, 2.96, 1.49, 2.61)
  }
  for (let i = 0; i < 5; i++) box(0, -17.22 + i * 0.68, 0.55 - i * 0.14, 19 + i * 0.25, 0.41, 0.81, pearl)
  prop('campanile', 12, -24, 1.21)
  approach(kit, -1, 'cypress')
}

// https://terracinaturismo.it/contenuti/49704/tempio-giove-anxur
// Twelve barrel vaults support the long sanctuary terrace on Monte Sant'Angelo.
function anxur({ box: local, prop }: PassageKit) {
  const box = frontage(local, 28, 0.26, 6, 2)
  for (let i = -6; i <= 6; i++) {
    const u = i * 4.12
    // The foundation retreats into a broken, shrub-covered limestone spur.
    const x = 6 + u * 0.966,
      d = 30 - u * 0.257
    box(u, 30, 4.43, 4.44, 14.54, 8.48, '#968c74')
    box(u, 29, 11.38, 4.35, 0.76, 9.12, '#ba9b75')
    prop('rock', x, d - 3, 5.57 + Math.cos(i * 0.9) * 0.39, '#aba796', i, 6.46)
    prop('rock', x + 1.3, d - 6, 6.17 + Math.sin(i * 2.7), '#b7af93', i * 0.66, 2.67)
    prop('rock', x - 1.6, d - 10, 3.13 + Math.cos(i * 1.6), '#938b75', i, 0.57)
    prop('gorse', x - 2.1, d - 12, 1.26 + Math.sin(i) * 0.53)
    if (i === -5 || i === -2 || i === 4) prop('holm-oak', x, d - 11, 0.88)
    box(u, 28, 13.91, 1.11, 4.91, 6.1, sand)
    if (i < 6) {
      vault(box, u + 2.06, 28, 16.2, 1.54, 6.1, '#c7af8e')
      box(u + 2.06, 30.75, 14.41, 3.21, 6.13, 0.53, '#544a3b')
      archivolt(box, u + 2.06, 24.87, 16.2, 1.67, 0.27, sand)
      box(u, 24.91, 16.21, 1.37, 0.27, 0.39, pearl)
      if (i < -2 || i === 3) box(u, 30, 18.79, 4.13, 1.15 + 0.7 * Math.cos(i), 5.24, stone)
    }
  }
  box(0, 29, 18.33, 51, 0.88, 8.28, '#c3ac89')
  for (const x of [29, 34]) prop('palm', x, 10, 1.11)
  for (const s of [-1, 1]) {
    const x = 6 + 25 * s,
      d = 30 - 6 * s
    prop('rock', x + s * 2, d + 1, 7.88, '#a59880', s, 4.28)
    prop('rock', x + s * 7, d - 3, 5.92, '#948d78', s, 0.94)
    prop('holm-oak', x + s * 9, d - 7, 1.32)
  }
}

// https://www.visitcastelliromani.it/guida/santa-maria-del-trivio-e-torre-del-trivio/
// Three tiers of paired Gothic lights below the open belfry.
function velletri({ box: local, prop }: PassageKit) {
  const box = frontage(local, -19, -0.37, 9, -2)
  box(9, -23, 6, 16, 15.43, 11, ivory)
  gable(box, 9, -23, 13.66, 16, 3.62, 11, sand, ivory)
  cross(box, 9, -23, 17.31, 2.16, iron)
  light(box, 9, -17.43, 0.04, 3.9, 6.27, wood)
  for (const x of [2.1, 5.33, 12.67, 15.9]) box(x, -17.33, 6.65, 0.71, 13.4, 0.74, sand)
  box(-5, -19, 13.74, 7.28, 31.12, 7.28, '#a86c53')
  for (let j = 0; j < 4; j++) {
    const y = 10 + j * 4.8
    box(-5, -19, y - 0.52, 7.61, 0.44, 7.62, pearl)
    for (const s of [-1, 1]) {
      light(box, -5 + s * 1.74, -15.27, y, 1.93, 2.64)
      box(-8.68, -19 + s * 1.74, y + 1.62, 0.31, 3.27, 1.93, ink)
      if (j < 3) {
        box(-5 + s * 1.74, -15.07, y + 1.44, 0.21, 3.16, 0.19, ivory)
        box(-8.87, -19 + s * 1.74, y + 1.44, 0.21, 3.16, 0.19, ivory)
      }
    }
  }
  hip(box, -5, -19, 29.24, 8.03, 8.03, 2.53)
  disc(box, 9, -17.38, 10.48, 1.62, sand)
  disc(box, 9, -17.23, 10.48, 1.34, ink)
  for (const y of [8.52, 13.43]) box(9, -17.3, y, 16.33, 0.54, 0.88, pearl)
  for (let i = 0; i < 4; i++) box(9, -17 + i * 0.57, 0.47 - 0.12 * i, 16.6 + i * 0.34, 0.41, 0.69, pearl)
  prop('casa-tall', -16, -35, 1.32)
  for (const u of [-12, -3, 8]) prop('pot', u, -10.51, 1.19)
  prop('walker', -8, -7, 1.03, tile)
  prop('stall', -7, -9, 1.16, '#a74531')
  prop('walker', -4, -8, 0.98, iron)
  prop('bench', 6, -8.6)
  prop('lamp', 9, -7)
  prop('olive', 19, -11, 1.29)
}

// https://turismo.tivoli.lazio.it/tivoli/monumenti_chiese_piazze_tivoli.asp
// Ten surviving columns around the broken travertine cella on the
// Villa Gregoriana promontory. The missing half of the ring stays open.
function tivoli({ box, prop }: PassageKit) {
  const cream = '#e1c49b'
  for (let i = -4; i <= 4; i++) {
    const x = i * 3.71,
      y = 7.65 - 0.36 * i * i
    box(x, -26, y / 2 - 0.84, 4.05, y + 1.96, 12, stone)
    prop('rock', x, -20, 5.68 + 0.72 * Math.cos(i), '#ad9381', i, y - 4.39)
    prop('rock', x + 2.35, -17, 4.11 + 0.42 * Math.cos(i * 1.7), '#b2a287', i * 0.43, 0.49)
    prop('gorse', x, -12 + Math.sin(i * 1.7), 1.53)
    if (i === -4 || i === 2 || i === 4) prop('holm-oak', x, -15, 0.93)
  }
  drum(box, 0, -25, 7.44, 9.78, 1.33, sand)
  drum(box, 0, -25, 8.73, 9.21, 0.64, ivory)
  drum(box, 0, -25, 9.26, 5.25, 8.73, '#ad8b71')
  for (const a of [0.39, 1.38, 2.38]) {
    const x = -5.29 * Math.cos(a),
      d = -25 + 5.29 * Math.sin(a)
    box(x, d, 13.1, 0.38, 4.55, 1.65, ink, 0, a)
    box(x, d, 15.46, 0.63, 0.36, 2.15, cream, 0, a)
  }
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 9,
      x = -7.55 * Math.cos(a),
      d = -25 + 7.55 * Math.sin(a)
    box(x, d, 9.62, 1.83, 0.48, 1.83, cream)
    drum(box, x, d, 9.81, 0.69, 9.74, ivory, 2)
    box(x, d, 19.41, 1.91, 0.73, 1.91, cream)
    box(x, d, 18.84, 1.58, 0.44, 1.58, sand)
    box(x, d, 10.01, 1.53, 0.39, 1.53, cream)
    if (i === 9) continue
    const b = a + Math.PI / 18
    box(-7.55 * Math.cos(b), -25 + 7.55 * Math.sin(b), 20.31, 2.97, 1.28, 1.92, sand, 0, b - Math.PI / 2)
    box(-7.55 * Math.cos(b), -25 + 7.55 * Math.sin(b), 21.06, 3.24, 0.39, 2.59, ivory, 0, b - Math.PI / 2)
  }
  for (const s of [-1, 1]) {
    prop('cypress', 21 * s, s < 0 ? -34 : -23, 1.63)
    prop('rock', s * 12, -28, 6.99, '#ab9a84', s, 1.73)
    prop('walker', s * 5, -5.91, 1.02, s < 0 ? rose : iron)
  }
  for (let i = -3; i <= 3; i++) box(i * 7.61, -7, 0.61, 1.08, 1.59, 1.06, pearl)
  box(0, -7, 0.47, 47, 1.38, 0.68, stone)
  box(0, -7, 1.19, 47.41, 0.2, 0.96, pearl)
}

// Museo dell’Olivo waypoint. Interpret the olive-growing district with a
// traditional stone mill on a working farm, rather than a museum replica.
function oliveMill({ box: local, prop }: PassageKit) {
  const box = frontage(local, 13.5, 0.66, 5, 1.5)
  prop('locanda', 10, 24, 1.54)
  for (const x of [-4, 4]) {
    for (const d of [10, 17]) box(x, d, 2.13, 0.37, 4.91, 0.37, wood)
    for (const s of [-1, 1]) beam(box, x, 3.02, x + s * 1.52, 4.57, 10, 0.23, wood)
  }
  box(0, 13.55, 4.59, 11.31, 0.39, 7.84, wood)
  for (const s of [-1, 1]) beam(box, 0, 7.36, s * 6.67, 4.55, 13.67, 0.43, tile, 9.13)
  drum(box, 0, 13.46, -0.22, 3.41, 1.32, stone)
  drum(box, 0, 13.46, 1.06, 3.53, 0.39, pearl)
  box(0, 13.46, 2.6, 0.38, 3.6, 0.47, wood)
  box(0, 13.46, 2.79, 7.31, 0.33, 0.32, wood)
  for (const x of [-1.6, 1.6]) {
    for (let i = -4; i <= 4; i++)
      box(x, 13.46, 2.79 + i * 0.3, 2.71 * Math.sqrt(1 - (i / 4.5) ** 2), 0.34, 1.12, '#b3a896')
    disc(box, x, 12.86, 2.79, 0.31, iron)
  }
  for (let row = 0; row < 3; row++)
    for (let j = 0; j < 5; j++) prop('olive', -16 - j * 7, 20 + row * 7, 1.15 + 0.09 * ((row + j) % 3))
  for (const i of [-1, 0, 1]) {
    const x = i * 1.23 - 5
    local(x, 9.4, 0.31, 1.13, 0.77, 1.04, wood)
    local(x, 9.4, 0.73, 1.01, 0.22, 0.93, leaf)
    for (const y of [0.29, 0.63]) local(x, 9.4, y, 1.18, 0.13, 1.12, sand)
    prop('pot', x, 11.41, 1.34)
  }
  prop('walker', -6, 7.8, 1.04, rose)
  prop('stall', 14, 10, 1.28, '#798b3f')
  prop('walker', 10, 7, 1.08, iron)
  prop('van', 25, 13, 1.08, '#efdbc2')
}

// https://www.umbriatourism.it/it/w/rocca-di-umbertide
// Square keep, one square turret and two circular towers.
function umbertide({ box: local, prop }: PassageKit) {
  const box = frontage(local, 19, 0.29, 5, 2)
  const tufa = '#ba9678'
  box(1, 21, 5, 24, 13.85, 13, tufa)
  for (const s of [-1, 1]) {
    const x = 1 + s * 12
    drum(box, x, 15, -2, 4.51, 16.33, tufa)
    drum(box, x, 15, 12.36, 5.09, 2.2, sand)
    for (let j = 0; j < 14; j++) {
      const a = (j * Math.PI) / 7
      box(x + 4.64 * Math.cos(a), 15 + 4.64 * Math.sin(a), 15.19, 1.08, 1.42, 0.97, tufa)
    }
    for (const a of [0.23, 0.93, 2.48]) {
      const u = x - 4.56 * Math.cos(a),
        d = 15 - 4.56 * Math.sin(a)
      for (const y of [5, 9]) {
        box(u, d, y, 0.32, 1.83, 0.51, ink, 0, -a)
        box(u, d, y - 1, 0.49, 0.28, 0.96, sand, 0, -a)
      }
    }
    drum(box, x, 15, 11.85, 4.8, 0.56, stone)
    for (const h of [5, 9]) box(x, 10.39, h, 0.59, 1.89, 0.34, ink)
    prop('lamp', s * 17, 8)
    prop('walker', s * 14, 7, 0.96, s === 1 ? rose : iron)
  }
  for (const [x, h] of [
    [-5, 31.6],
    [10, 18],
  ]) {
    box(x, 23, h / 2 - 0.69, 7.6, h + 1.42, 7.6, tufa)
    box(x, 23, h - 0.91, 8.46, 2.12, 8.46, sand)
    for (let i = -2; i <= 2; i++)
      for (const s of [-1, 1]) {
        box(x + i * 1.83, 23 + 3.74 * s, h + 0.72, 0.91, 1.53, 0.93, tufa)
        if (Math.abs(i) < 2) box(x + 3.74 * s, 23 + i * 1.83, h + 0.72, 0.91, 1.53, 0.93, tufa)
      }
    for (let y = 13; y < h - 2; y += 5) {
      light(box, x, 19.14, y, 1.47, 1.66)
      box(x - 3.94, 23, y + 1.02, 0.37, 2, 0.61, ink)
    }
  }
  light(box, 0, 14.4, -0.14, 3.77, 4.29, wood)
  for (let j = -4; j <= 4; j++) box(j * 1.94, 14.89, 12.53, 1.04, 1.39, 1.24, sand)
  prop('broadleaf', 24, 18, 1.38)
  archivolt(box, 0, 14.16, 4.15, 2.21, 0.38, pearl)
  prop('locanda', -30, 32, 1.09)
  for (const x of [-9, -3, 3]) prop('pot', x, 8, 1.26)
  prop('bench', -6, 8.6)
  prop('walker', 1, 7, 1.09, slate)
}

// https://commons.wikimedia.org/wiki/Category:FCL_411_at_Raccolta_fermodellistica_Gioacchino_Capelletti
// The narrow-gauge tank engine beside Villa Garavelle. Face the smoke
// box upstream so the buffer beam and lamp appear before the cab.
function garavelle({ box: local, prop }: PassageKit) {
  const box = frontage(local, -15, -0.56, 4, -1)
  const engine = '#384e4c',
    wheel = '#292e31',
    rust = '#be4536'
  prop('locanda', 3, -28, 1.63)
  for (const s of [-1, 1]) {
    box(0, -15 + s * 1.19, 0.67, 25, 0.23, 0.17, iron)
    for (let i = 0; i < 4; i++) {
      const u = -4.89 + i * 3.1,
        d = -15 + s * 1.38
      disc(box, u, d, 1.88, 1.19, wheel)
      disc(box, u, d + s * 0.12, 1.88, 0.89, rust)
      for (let j = 0; j < 5; j++) box(u, d + s * 0.23, 1.88, 1.88, 0.13, 0.14, iron, (j * Math.PI) / 5)
      disc(box, u, d + s * 0.32, 1.88, 0.34, stone)
    }
    box(-0.23, -15 + s * 1.82, 1.71, 10.25, 0.25, 0.19, pearl)
    box(s * 8, -15, 2.71, 0.56, 0.67, 4.48, rust)
    for (const q of [-1, 1]) box(s * 8.46, -15 + q * 1.48, 2.69, 0.42, 0.49, 0.59, iron)
  }
  for (let i = -8; i <= 8; i++) box(i * 1.42, -15, 0.21, 0.76, 0.72, 4.77, wood)
  box(0, -15, 2.95, 15.77, 0.57, 3.36, engine)
  for (let i = -5; i <= 5; i++)
    box(-2.2, -15 + i * 0.26, 4.68, 10.78, 2.82 * Math.sqrt(1 - (i / 5.5) ** 2), 0.29, engine)
  box(-0.99, -15, 4.16, 7.74, 2.18, 3.97, '#566253')
  box(5.28, -15, 5.07, 5.1, 4.3, 4.52, engine)
  box(5.28, -15, 7.36, 5.71, 0.46, 5.42, wheel)
  for (const d of [-17.32, -12.68]) {
    for (const x of [4.08, 6.52]) box(x, d, 6.05, 1.41, 1.48, 0.21, '#92a6a0')
    box(5.31, d, 4.37, 1.56, 0.64, 0.21, '#b0905d')
  }
  drum(box, -5.81, -15, 5.91, 0.62, 2.14, wheel)
  drum(box, -5.81, -15, 7.89, 0.78, 0.42, engine)
  drum(box, -1.69, -15, 5.71, 1, 1.32, iron)
  box(-7.71, -15, 5.27, 0.41, 0.69, 0.79, gold)
  // Sleepers bedded into a gravel display track, brass bands and valve rods.
  box(0, -15, -0.22, 25.39, 1.03, 5.42, stone)
  for (const s of [-1, 1]) {
    box(-1, -15 + s * 2.01, 4.98, 7.74, 0.17, 0.13, gold)
    box(-1, -15 + s * 2.01, 3.37, 7.74, 0.11, 0.13, rose)
    beam(box, -5.8, 2.52, -2.14, 1.72, -15 + s * 1.99, 0.23, pearl)
    box(5.28, -15 + s * 2.31, 5.14, 5.02, 0.16, 0.13, gold)
  }
  drum(box, -1.69, -15, 6.92, 1.03, 0.22, gold)
  drum(box, -5.81, -15, 7.73, 0.69, 0.19, gold)
  box(-7.93, -15, 5.27, 0.13, 0.46, 0.54, ivory)
  // Semaphore clear of the smokestack from the approach.
  local(-10, -13, 4.46, 0.31, 9.35, 0.32, iron)
  local(-10, -13, 5.09, 0.34, 4.09, 0.35, ivory)
  local(-10, -13, 8.41, 0.63, 0.63, 0.66, iron)
  local(-10, -12.97, 8.42, 3.72, 0.63, 0.19, rose, 0, 0.98)
  local(-10, -12.97, 8.42, 2.93, 0.19, 0.24, ivory, 0, 0.98)
  for (let j = 0; j <= 7; j++) {
    local(-20 + 4 * j, -6.8, 0.57, 0.17, 1.46, 0.17, wood)
    if (j < 7) for (const y of [0.51, 1.03]) local(-18 + 4 * j, -6.8, y, 4.06, 0.14, 0.13, sand)
  }
  prop('walker', -6, -5.63, 1.06, iron)
  prop('fan', -4, -5.81, 0.94, tile)
  prop('lamp', 16, -7.2)
  prop('bench', 15, -9)
  prop('walker', 12, -8, 0.97, rose)
  prop('broadleaf', -23, -32, 1.49)
  prop('poplar', 27, -20, 1.71)
}
