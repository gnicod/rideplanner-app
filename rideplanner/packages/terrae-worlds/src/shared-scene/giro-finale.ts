import type { Passage, PassageKit } from './tour-passage'

// Racing distances measured on https://www.cyclingstage.com/giro-2027-gpx/
// stages 12–21. Fractions use the nearest GPX segment to the mapped building,
// crossing or shore. Distant skylines are drawn closer on the miniature route.
// https://www.giroditalia.it/en/the-route/
const cream = '#fff1cd'
const ochre = '#e7bf83'
const stone = '#b7a787'
const brick = '#ae6447'
const terra = '#9b4831'
const slate = '#464753'
const glass = '#30404b'
const timber = '#734536'
const green = '#286459'
const brass = '#efc269'
const pink = '#d94878'
const cross = -Math.PI / 2

export const giroFinale: Record<number, Passage[]> = {
  12: [
    { at: 0.21914, name: 'Ponte della Maddalena', scene: 'river', side: 1, build: maddalena }, // 38.13 km
    { at: 0.396826, name: 'Castelnuovo di Garfagnana', scene: 'town', side: 1, build: rocca }, // 69.05 km
  ],
  13: [
    { at: 0.277445, name: 'Collecchio', scene: 'town', side: -1, build: bargello }, // 48.43 km
  ],
  14: [
    { at: 0.1412, name: 'Madonna del Ghisallo', scene: 'village', side: 1, build: ghisallo }, // 26.37 km
    { at: 0.289928, name: 'Lecco', scene: 'bridge', side: -1, build: lecco }, // 54.15 km
    { at: 0.43442, name: 'Culmine di San Pietro', scene: 'pass', side: -1, build: culmine },
    { at: 0.53837, name: 'Forcella di Bura', scene: 'forest', side: 1, build: bura },
    { at: 0.69542, name: 'Miragolo San Salvatore', scene: 'pass', side: 1, build: miragolo },
    { at: 0.80467, name: 'Alino', scene: 'pass', side: -1, build: alino },
  ],
  15: [
    { at: 0.137001, name: 'Monza · Parabolica', scene: 'park', side: 1, build: parabolica }, // 5.36 km
    { at: 0.602063, name: 'Cernusco sul Naviglio', scene: 'town', side: 1, build: alari }, // 23.55 km
  ],
  16: [
    { at: 0.232992, name: 'Passo del Mortirolo', scene: 'pass', side: -1, build: mortirolo }, // 44.81 km
    { at: 0.479236, name: 'Passo di Gavia', scene: 'pass', side: -1, build: bonetta }, // 92.16 km
    { at: 0.83147, name: 'Passo del Mortirolo (2)', scene: 'pass', side: -1, build: mortirolo }, // 159.90 km
  ],
  17: [
    { at: 0.40003, name: 'Ponte Visconteo', scene: 'bridge', side: -1, build: visconteo }, // 77.41 km
    { at: 0.548314, name: 'Isola della Scala', scene: 'town', side: 1, build: isola }, // 106.10 km
  ],
  18: [
    { at: 0.194002, name: 'Lago di Tenno', scene: 'river', side: 1, build: tenno }, // 29.88 km
    { at: 0.65933, name: 'Stenico', scene: 'village', side: 1, build: stenico }, // 101.56 km
  ],
  19: [
    { at: 0.23075, name: 'Borgo Valsugana', scene: 'town', side: -1, build: telvana }, // 45.69 km
    { at: 0.30457, name: 'Passo della Forcella', scene: 'pass', side: 1, build: forcella }, // 60.31 km
  ],
  20: [
    { at: 0.454704, name: 'Pinzano al Tagliamento', scene: 'town', side: 1, build: pinzano }, // 81.66 km
    { at: 0.595676, name: 'Lago di Cavazzo', scene: 'river', side: 1, build: cavazzo }, // 106.98 km
  ],
  21: [
    { at: 0.161696, name: 'Lido di Ostia', scene: 'coast', side: 1, build: ostia }, // 21.54 km, return
    { at: 0.379413, name: 'Piazza Venezia', scene: 'city', side: -1, build: vittoriano }, // 50.54 km, first lap
  ],
}

type Box = PassageKit['box']

// A plaza set obliquely to the compressed road gives an arriving cyclist
// a view of the principal elevation. Rotate the details with the masonry.
function forecourt(kit: PassageKit, original: number, offset: number, yaw: number, advance = 0): PassageKit {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const along = (u: number, d: number) => advance + u * c + (d - original) * s
  const side = (u: number, d: number) => offset + (d - original) * c - u * s
  return {
    box(u, d, y, w, h, t, col, lean = 0, turn = 0, shape) {
      kit.box(along(u, d), side(u, d), y, w, h, t, col, lean, turn + yaw, shape)
    },
    prop(key, u, d, k, ink, turn = 0, rise) {
      kit.prop(key, along(u, d), side(u, d), k, ink, turn + yaw, rise)
    },
  }
}

// Recessed windows, pale architraves, side shutters and stone drip ledges.
function returnBay(box: Box, u: number, d: number, y: number, shade: string) {
  box(u, d, y, 0.28, 2.38, 1.66, cream)
  box(u - 0.16, d, y, 0.24, 2.14, 1.38, glass)
  for (const s of [-1, 1]) box(u - 0.14, d + s, y, 0.21, 2.11, 0.48, shade)
  box(u - 0.31, d, y, 0.11, 2.07, 0.08, stone)
  box(u - 0.21, d, y - 1.11, 0.46, 0.21, 1.86, stone)
}

// Round voussoirs in the wall facing the road, or across the line of sight.
function arch(
  box: Box,
  u: number,
  d: number,
  sill: number,
  r: number,
  t: number,
  depth: number,
  c: string,
  facing = false,
  rise = r,
) {
  const count = Math.max(10, Math.ceil(r * 2))
  for (let j = 0; j < count; j++) {
    const a = ((j + 0.5) * Math.PI) / count
    const x = r * Math.cos(a)
    const dx = r * Math.sin(a)
    const dy = -rise * Math.cos(a)
    const span = ((Math.hypot(dx, dy) + t / 2) * Math.PI) / count
    box(
      u + (facing ? 0 : x),
      d + (facing ? x : 0),
      sill + rise * Math.sin(a),
      span * 1.04,
      t,
      depth,
      c,
      Math.atan2(dy, dx),
      facing ? cross : 0,
    )
  }
}

function roof(box: Box, u: number, d: number, y: number, w: number, depth: number, rise: number, colour = terra) {
  const span = w / 2
  for (const sign of [-1, 1]) {
    const slope = Math.atan2(rise, span)
    box(u + (sign * span) / 2, d, y + rise / 2, Math.hypot(rise, span) + 0.28, 0.4, depth, colour, -sign * slope)
  }
  for (let j = 0; j < 6; j++)
    box(u, d, y + ((j + 0.5) * rise) / 6, w * (1 - (j + 0.45) / 6), rise / 6 + 0.04, depth - 0.92, colour)
}

function tricolore(box: Box, u: number, d: number, h: number) {
  box(u, d, h / 2 - 0.3, 0.11, h + 0.72, 0.11, slate)
  for (let j = 0; j < 3; j++)
    box(u, d + Math.sign(d) * (0.44 + 0.86 * j), h - 0.88, 0.12, 1.62, 0.89, [green, cream, '#cc3040'][j])
}

function windows(box: Box, u: number, d: number, y: number, shade: string) {
  const s = Math.sign(d)
  box(u, d, y, 1.48, 2.32, 0.25, cream)
  box(u, d - s * 0.13, y, 1.23, 2.11, 0.26, glass)
  box(u, d - s * 0.27, y, 0.09, 2.13, 0.08, stone)
  box(u, d - s * 0.23, y - 1.12, 1.69, 0.18, 0.41, cream)
  for (const sign of [-1, 1]) box(u + sign * 0.96, d - s * 0.11, y, 0.45, 2.1, 0.16, shade)
}

function belfry(box: Box, u: number, d: number, h: number, c: string) {
  box(u, d, h / 2 - 1, 4.2, h + 2, 4.2, c)
  for (const y of [h - 4.5, h]) box(u, d, y, 4.75, 0.43, 4.75, cream)
  for (const sign of [-1, 1]) {
    box(u + sign * 2.11, d, h - 2.21, 0.22, 3.13, 1.9, glass)
    box(u, d + sign * 2.11, h - 2.21, 1.9, 3.13, 0.22, glass)
  }
  box(u - 2.21, d, h - 2.45, 0.26, 1.41, 1.21, brass)
  box(u - 2.21, d, h - 3.22, 0.26, 0.21, 1.65, brass)
  for (let j = 0; j < 9; j++) box(u, d, h + 0.5 + j * 0.63, 4.64 - j * 0.51, 0.65, 4.64 - j * 0.51, slate)
  box(u, d, h + 6.46, 0.14, 2, 0.14, glass)
  box(u, d, h + 6.87, 0.14, 0.14, 1.14, glass)
}

// https://www.openstreetmap.org/way/571110257 — the road stays west of
// the Serchio. One steep arch and three smaller spans run away to the right.
// https://commons.wikimedia.org/wiki/File:Diavolo_z01.JPG
function maddalena({ box, prop }: PassageKit) {
  const ash = '#ab9781'
  const deck = (x: number) => (x < 22 ? 14.46 + (x - 22) * 0.85 : 14.46 - (x - 22) * 0.246)
  for (const [d, r] of [
    [22, 13],
    [43, 5.6],
    [55.2, 4.7],
    [65, 3.4],
  ]) {
    const rise = d === 22 ? 10.37 : r
    arch(box, 3, d, -1.72, r, 1.28, 4.42, ash, true, rise)
    arch(box, 0.72, d, -1.72, r + 0.09, 0.48, 0.41, '#ead5aa', true, rise + 0.12)
    const n = Math.ceil(2 * r + 2)
    for (let i = 0; i < n; i++) {
      const x = d - r - 1 + ((i + 0.5) * (2 * r + 2)) / n
      const base = (rise / r) * Math.sqrt(Math.max(0, r * r - (x - d) ** 2)) - 1.67
      const top = deck(x)
      box(3, x, (base + top) / 2, 4.11, Math.max(0.15, top - base), 1.1, ash)
      box(3, x, top + 0.11, 4.51, 0.35, 1.43, cream, x < 22 ? 0.705 : -0.241, cross)
    }
  }
  for (const d of [7.6, 36, 49.5, 60.9, 69.2]) {
    const cap = deck(d) - 0.43
    box(3, d, (cap - 3.1) / 2, 4.7, cap + 3.1, 3.4, stone)
  }
  for (const d of [36, 49.5, 60.9]) {
    box(0.16, d, 0.47, 1.76, 4.76, 3.54, stone)
    box(-0.23, d, 2.88, 1.85, 0.56, 3.78, cream)
  }
  for (const d of [17, 21, 24, 29, 39]) {
    const h = deck(d)
    box(3, d, h + 1, 0.52, 1.58, 0.46, d % 2 ? pink : green)
    box(3, d, h + 2, 0.45, 0.46, 0.44, ochre)
  }
  for (let i = 0; i < 5; i++) {
    prop('casa-red', -24 + 12 * i, 79, 1.13, 1, 0, -0.8)
    prop('rock', -23 + 12 * i, 65, 3.65, stone, i, -1.12)
  }
  for (let j = 0; j < 7; j++) prop('poplar', -32 + j * 10, 74, 1.6, 1, j, -2.8)
}

// https://www.openstreetmap.org/way/181420744 — Rocca Ariostesca, curved
// stone flanks, projecting corbels, open brick gallery and clock over the gate.
function rocca(kit: PassageKit) {
  const { box, prop } = forecourt(kit, 17, 26, 0.83, -5)
  box(1, 21, 5.8, 25, 15, 12, stone)
  box(1, 21, 15.2, 24, 4.5, 12.5, brick)
  for (let u = -9; u <= 11; u += 4) {
    box(u, 14.7, 14.92, 3.07, 3.16, 0.33, glass)
    arch(box, u, 14.44, 15.1, 1.42, 0.25, 0.3, ochre)
  }
  for (const u of [-11, 13]) {
    for (let i = -5; i <= 5; i++) {
      const depth = 2 * Math.sqrt(35 - i * i)
      box(u + i, 17, 5.45, 1.04, 14, depth, stone)
      box(u + i, 17, 12.41, 1.12, 0.52, depth + 1.12, cream)
      box(u + i, 17 - depth / 2, 11.69, 0.55, 1.58, 1.06, stone)
      box(u + i, 17, 14.71, 1.06, 4.36, depth + 0.72, ochre)
    }
    for (let j = 0; j < 5; j++) box(u, 17, 16.98 + j * 0.34, 12.9 - 2.4 * j, 0.4, 12.9 - 2.4 * j, terra)
  }
  box(-4, 22, 10, 7, 23, 7, stone)
  box(-4, 22, 21.6, 8, 0.56, 8, terra)
  box(-7.65, 22, 19.04, 0.26, 2.83, 2.83, cream)
  box(-7.82, 22, 19.53, 0.14, 1.02, 0.16, glass)
  box(-7.82, 22.51, 19.02, 0.14, 0.16, 1.1, glass)
  for (const u of [-11, 13]) {
    for (const i of [-4, -2, 0, 2, 4]) {
      const d = 17 - Math.sqrt(35 - i * i)
      box(u + i, d - 0.44, 14.89, 0.83, 2.39, 0.24, glass)
      box(u + i, d - 0.61, 13.77, 1.06, 0.21, 0.25, cream)
      box(u + i, d - 0.08, 7.44, 0.32, 1.48, 0.21, slate)
    }
    for (const y of [2.41, 8.5]) box(u - 5.62, 17, y, 0.38, 1.92, 0.47, glass)
  }
  box(1, 14.81, 3.54, 5.46, 7.12, 0.51, timber)
  arch(box, 1, 14.32, 5.06, 2.81, 0.68, 0.88, cream)
  for (const sign of [-1, 1]) box(1 + sign * 2.83, 14.32, 2.45, 0.68, 5.28, 0.88, cream)
  kit.prop('stall', -29, 13, 1.37, terra)
  kit.prop('stall', -23, 13, 1.37, cream)
  kit.prop('walker', -26, 10)
  for (const u of [-18, 0, 18]) kit.prop('lamp', u, 8)
  prop('walker', -8, 8.5)
}

// https://www.openstreetmap.org/way/179290886 and /way/652843613.
// The crenellated garden arch and pale triple loggia of Villa Paveri Fontana.
function bargello(kit: PassageKit) {
  const { box, prop } = forecourt(kit, -15, -26, -0.93, 1)
  for (const u of [-11, -3]) {
    box(u, -15, 3.6, 2.46, 9.2, 4.38, stone)
    box(u, -15, 1, 2.83, 2.4, 4.72, cream)
    box(u, -15, 6.1, 2.96, 0.68, 4.74, cream)
  }
  arch(box, -7, -15, 5.35, 3.25, 0.99, 4.25, stone)
  box(-7, -15, 10.41, 10.66, 3.52, 4.48, stone)
  box(-7, -15, 12.15, 11.04, 0.48, 4.85, cream)
  for (let j = -4; j <= 4; j++) box(-7 + j * 1.17, -15, 12.76, 0.59, 1.06, 4.32, stone)
  for (const u of [-10, -7, -4]) box(u, -12.7, 10.49, 1.24, 1.73, 0.19, '#918068')
  box(13, -23, 4.6, 21, 11.3, 11, '#efd0a0')
  box(13, -23, 10.44, 22, 0.55, 12, terra)
  box(18, -23, 11.31, 3.44, 5.1, 3.6, cream)
  box(18, -21.13, 12.39, 1.7, 2.19, 0.17, glass)
  roof(box, 18, -23, 13.8, 4.5, 4.72, 1.24)
  for (const u of [9, 13, 17]) {
    box(u, -17.4, 2.76, 3.6, 5.77, 0.35, glass)
    arch(box, u, -17.08, 4.1, 1.83, 0.48, 0.61, cream)
    windows(box, u, -17.45, 8.02, timber)
  }
  for (const u of [7, 11, 15, 19]) box(u, -17.04, 2.21, 0.56, 4.83, 0.77, cream)
  for (const d of [-26, -23, -20]) returnBay(box, 2.48, d, 7.83, green)
  for (const u of [-11, -3]) {
    box(u, -12.68, 3.57, 1.12, 2.8, 0.34, brick)
    box(u, -12.46, 3.57, 0.82, 2.41, 0.2, ochre)
    prop('cypress', u - 4, -23, 1.33)
  }
  for (let u = -24; u < 28; u += 6) kit.prop('pot', u, -8.71)
  for (const u of [-27, -20]) {
    kit.prop('broadleaf', u, -32, 1.24)
    kit.prop('bench', u, -12)
  }
  kit.box(-2, -18, -0.21, 52, 0.51, 17, '#d7be98')
  prop('broadleaf', -14, -24, 1.23)
  prop('walker', -15, -9)
}

// https://www.openstreetmap.org/way/71834575 — the cyclists' chapel is
// to the right from Magreglio. Three arcades, framed paintings and stone bell tower.
function ghisallo({ box, prop }: PassageKit) {
  box(6, 16, 3.54, 10, 8.52, 10, cream)
  box(-0.97, 16, 6.37, 3.26, 3.05, 10, cream)
  box(0.89, 16, 2.38, 0.26, 4.91, 2.31, glass)
  for (const d of [11.2, 14.4, 17.6, 20.8]) {
    box(-2.51, d, 2.05, 0.63, 4.75, 0.43, cream)
    box(-2.51, d, 0.43, 0.83, 1.05, 0.79, stone)
    box(-2.51, d, 3.49, 0.77, 0.33, 0.79, stone)
  }
  for (const d of [12.8, 16, 19.2]) {
    arch(box, -2.51, d, 3.47, 1.6, 0.38, 0.63, cream, true)
    box(-2.67, d, 6.23, 0.32, 2.47, 2.86, stone)
    box(-2.88, d, 6.23, 0.13, 2.17, 2.56, d === 16 ? '#626880' : '#a4674b')
    box(-2.99, d, 6.23, 0.14, 1.37, 0.78, ochre)
  }
  for (let j = 0; j < 6; j++) box(4.2, 16, 8.03 + j * 0.38, 13.7, 0.45, 10 - j * 1.63, cream)
  for (const sign of [-1, 1]) box(4, 16 + sign * 2.9, 9.01, 6.61, 0.44, 14.42, slate, -sign * 0.412, cross)
  box(-3.01, 16, 10.87, 0.14, 1.97, 0.14, glass)
  box(-3.01, 16, 11.23, 0.14, 0.14, 1.18, glass)
  belfry(box, 7, 10, 12.48, '#98897c')
  // Stone plinths at the roadside, ahead of the sanctuary.
  for (const u of [-15, -11, -7]) {
    box(u, 8.2, 0.74, 0.98, 1.62, 1.01, stone)
    box(u, 8.2, 1.84, 0.67, 0.67, 0.82, green)
    box(u, 8.2, 2.29, 0.43, 0.59, 0.45, green)
    box(u, 7.65, 1.08, 0.61, 0.41, 0.13, brass)
  }
  for (let j = 0; j < 8; j++) box(-6 - j * 2.2, 11.1, 0.45, 0.26, 1.12, 0.26, stone)
  prop('broadleaf', -19, 23, 1.21)
  prop('broadleaf', 21, 19, 1.6)
  tricolore(box, 17, 9, 7)
  prop('walker', -8, 11)
  for (const u of [-15, -12, -9]) {
    prop('fan', u, 14, 1.04, u === -15 ? pink : green)
    prop('walker', u + 1.16, 15)
  }
  for (const u of [-27, -22, 23]) prop('cypress', u, 18, 1.23)
  for (const u of [-18, -14]) prop('bench', u, 19)
}

// https://www.openstreetmap.org/way/39364005 — north across the Adda
// on Ponte Kennedy, looking out across the lake on the left.
function lecco({ box, prop }: PassageKit) {
  for (const [u, d, h] of [
    [-2, -15, 13],
    [14, -25, 16],
    [28, -38, 12],
  ]) {
    box(u, d, -0.99, 7.4, 1.07, 2.55, cream)
    box(u, d, -0.47, 7.38, 0.16, 2.58, '#32546e')
    box(u, d, 1.02, 2.98, 2.87, 1.97, cream)
    box(u, d, 1.96, 3, 0.75, 2.03, glass)
    box(u, d, h / 2, 0.14, h, 0.13, glass)
    for (let j = 0; j < 14; j++) {
      const width = (14 - j) * 0.27
      box(
        u,
        d - width / 2,
        2.83 + (j * (h - 3)) / 14,
        width,
        (h - 3) / 14 + 0.06,
        0.12,
        j === 3 ? pink : cream,
        0,
        cross,
      )
      box(
        u,
        d + width * 0.39,
        2.41 + (j * (h - 3)) / 14,
        width * 0.71,
        (h - 3) / 14 + 0.06,
        0.12,
        j < 3 ? '#3884ae' : '#f5bc57',
        0,
        cross,
      )
    }
  }
  // The waterfront of Lecco and San Nicolò's lone tall spire beyond the sails.
  box(47, -43, -1.3, 17, 3.24, 51, stone)
  box(38.26, -43, 0.24, 0.68, 0.59, 51, cream)
  for (const d of [-24, -36, -48, -60]) {
    prop('casa-tall', 48, d, 1.22, 1, cross, 0.3)
    prop('broadleaf', 41, d, 1.02, 1, d, 0.3)
  }
  belfry(box, 51, -42, 24, brick)
  for (const u of [-42, -30, -18, -6, 6, 18, 30, 42]) {
    prop('lamp', u, -5.91, 1.26)
    prop('lamp', u, 5.91, 1.26)
  }
}

// https://www.openstreetmap.org/way/194457681 — inside stand on the
// northbound exit from the Parabolica. Open tiers, mesh fence and kerbs.
function parabolica({ box, prop }: PassageKit) {
  for (let j = 0; j < 26; j++) {
    const u = -50 + j * 4
    box(u, 5.25, 0.04, 4.03, 0.15, 1.01, j % 2 ? '#ce3d3a' : cream)
    box(u, 7.4, 0.46, 4.09, 1.11, 0.63, '#adb3b4')
    box(u, 7.4, 2.15, 0.09, 3.48, 0.13, glass)
    for (const y of [2.4, 3.74]) box(u, 7.4, y, 4.1, 0.064, 0.073, glass)
  }
  for (const u of [-15, 15]) {
    for (let row = 0; row < 8; row++) {
      const d = 10.4 + row * 1.14,
        h = 1.43 + row * 0.84
      box(u, d, h / 2 - 0.38, 29.3, h + 0.76, 1.18, '#98979b')
      box(u, d, h, 29.4, 0.29, 1.18, row % 2 ? '#ac332e' : '#c44c37')
      for (let j = 0; j < 10; j++)
        if ((row * 11 + j) % 4 !== 2)
          prop('fan', u - 13 + j * 2.79, d, 0.82, [cream, '#d94c44', pink, '#387591'][(row + j) % 4], 0, h + 0.16)
    }
    for (const x of [-13, -5, 5, 13]) {
      box(u + x, 19, 5.2, 0.54, 12, 0.51, glass)
      box(u + x, 14.7, 10.46, 0.31, 0.51, 10.6, slate)
    }
    box(u, 14.7, 10.85, 29.7, 0.51, 11.2, '#d5e0e2')
    box(u, 9.02, 10.68, 29.77, 0.67, 0.33, '#b52e30')
  }
  tricolore(box, 34, 11, 8)
  for (const u of [-42, -36, 42, 48]) {
    tricolore(box, u, 9, 7)
    prop('fan', u, 11, 1.08, '#b52e30')
  }
  for (const u of [-15, 15]) {
    for (let j = 0; j < 3; j++) box(u + 4 * (j - 1), 8.86, 9.86, 4.01, 1.12, 0.14, [green, cream, '#cb3d3a'][j])
  }
}

// https://www.openstreetmap.org/way/59536283 — ochre Villa Alari,
// with the five central bays and the two long garden wings shortened.
function alari(kit: PassageKit) {
  const { box, prop } = forecourt(kit, 21, 27, 0.67, -4)
  for (const [u, w, h] of [
    [-15, 12, 10.4],
    [0, 18, 13.24],
    [15, 12, 10.4],
  ]) {
    box(u, 21, h / 2 - 1, w, h + 2, 11, ochre)
    box(u, 21, h, w + 0.69, 0.44, 11.6, cream)
    box(u, 21, h + 0.54, w + 0.91, 0.71, 12.1, terra)
    for (const x of [-4, 4]) box(u + x, 21, h + 1, 0.89, 2.6, 0.87, stone)
    box(u, 15.46, 5.18, w, 0.31, 0.43, stone)
  }
  for (let j = -5; j <= 5; j++) {
    const u = j * 3.65
    windows(box, u, 15.43, 7.54, stone)
    if (Math.abs(j) <= 2) {
      box(u, 15.46, 2.38, 2.79, 4.66, 0.35, glass)
      arch(box, u, 15.16, 3.34, 1.43, 0.24, 0.31, cream)
      box(u, 15.43, 11.14, 1.44, 1.49, 0.35, glass)
    } else windows(box, u, 15.46, 2.29, stone)
  }
  for (const s of [-1, 1]) {
    prop('cypress', s * 24, 15, 1.45)
    for (const y of [2.46, 7.56]) returnBay(box, -21.04, 21 + s * 2.53, y, green)
    kit.prop('broadleaf', s * 34, 18, 1.05)
    kit.prop('walker', s * 8, 6.45)
    kit.box(s * 5, 10, 1.46, 1.12, 3, 1.12, stone)
    kit.box(s * 5, 10, 2.94, 1.53, 0.39, 1.53, cream)
    kit.prop('pot', s * 5, 10, 0.87, 1, 0, 3.1)
    kit.box(s * 12, 9, 0.49, 18, 1.03, 1.42, '#607338')
    for (let i = 0; i < 5; i++) kit.prop('blooms', s * (4 + i * 3.1), 8.1, 0.88)
  }
}

// https://www.openstreetmap.org/node/6594302563 — first ascent from Mazzo.
// https://commons.wikimedia.org/wiki/File:Passo_del_Mortirolo.JPG
function mortirolo({ box, prop }: PassageKit) {
  for (const u of [-2, 2]) box(u, -7.2, 1.67, 0.26, 3.68, 0.31, timber)
  box(0, -7.2, 2.2, 4.26, 2.21, 0.34, '#593e32')
  for (const s of [-1, 1]) box(0, -7.2 + s * 0.51, 3.57, 1.39, 0.21, 5.19, slate, -s * 0.45, cross)
  for (let j = -1; j <= 1; j++) box(0, -7, 2.18 + j * 0.36, 2.58 - j * 0.3, 0.12, 0.08, cream)
  tricolore(box, 6, -9, 6.3)
  // Spectators camping on the wooded side of the hairpin.
  for (const u of [-28, -17, 22]) {
    prop('van', u, -13, 1.31, cream, Math.PI * 0.5)
    prop('fan', u - 1.6, -8, 1.12, green)
    prop('fan', u + 1.6, -9, 1.06, cream)
    tricolore(box, u + 2.7, -10, 5.25)
    for (const d of [-11, -9]) {
      box(u + 1.36, d, 1.42, 0.09, 3, 0.12, slate)
      box(u - 1.36, d, 1.42, 0.09, 3, 0.12, slate)
    }
    box(u, -10, 2.88, 3.55, 0.27, 2.86, u < 0 ? pink : cream)
  }
  for (let j = 0; j < 16; j++) {
    const u = -41 + j * 5.25
    prop('rock', u, -16 - (j % 3), 1.61 + (j % 3) * 0.69, '#aea492', j, -0.48)
    if (j % 3 !== 0) prop('spruce', u, -27 - (j % 2) * 5, 1.55, 1, j)
    if (Math.abs(u) > 7) prop('fan', u, -6.11, 1, j % 2 ? pink : cream)
  }
  for (let j = 0; j < 7; j++) {
    box(15 + j * 2.91, -8, 0.53, 0.17, 1.32, 0.21, timber)
    if (j < 6) box(16.46 + j * 2.91, -8, 0.94, 3, 0.19, 0.25, timber)
  }
}

// https://www.openstreetmap.org/node/6590208123 — Rifugio Bonetta on
// the left from Ponte di Legno. Red shutters, timber balcony and flag line.
function bonetta(kit: PassageKit) {
  const { box, prop } = forecourt(kit, -21, -20.6, -0.51)
  box(2, -21, 3.15, 24, 8.4, 10.3, '#f1dcc7')
  for (const s of [-1, 1]) box(2, -21 + s * 2.89, 8.77, 6.63, 0.37, 25.44, slate, -s * 0.49, cross)
  for (let j = 0; j < 5; j++) box(2, -21, 7.61 + j * 0.58, 24, 0.64, 10.42 - 2.02 * j, '#e3cfb8')
  for (const u of [-8, -4, 0, 4, 8, 12]) {
    windows(box, u, -15.78, 5.49, '#b5302a')
    if (u !== -4) windows(box, u, -15.78, 1.95, '#b5302a')
  }
  box(-4, -15.72, 1.54, 1.7, 3.31, 0.45, timber)
  box(-4, -14.88, 3.69, 12, 0.35, 2.41, timber)
  box(-4, -13.7, 4.86, 12, 0.21, 0.17, timber)
  for (let i = -9; i <= 9; i++) box(-4 + i * 0.62, -13.7, 4.29, 0.15, 1.17, 0.23, timber)
  for (const d of [-24.22, -21, -17.78]) for (const y of [1.95, 5.49]) returnBay(box, -10.03, d, y, '#b5302a')
  box(-10.16, -21, 8.31, 0.31, 1.29, 1.16, timber)
  box(-10.44, -21, 8.31, 0.3, 0.81, 0.76, glass)
  box(4, -22, 9.58, 1.04, 4.77, 1.09, stone)
  box(4, -22, 12.01, 1.44, 0.46, 1.39, slate)
  for (const u of [-18, -14, -10]) {
    kit.prop('umbrella', u, -13, 1.17, u === -14 ? cream : '#b03231')
    kit.prop('bench', u, -11)
    kit.prop('walker', u + 1, -9)
  }
  for (const u of [-11, 5]) prop('bench', u, -10)
  kit.prop('van', 22, -16, 1.18, '#919997')
  tricolore(box, -14, -9, 8.8)
  for (let j = 0; j < 12; j++) {
    const u = -37 + j * 6.58
    kit.prop('rock', u, -31, 2.46 + (j % 4), '#aea392', j, -1)
    kit.prop('fan', u, -6.43, 1, [cream, pink, '#cc4638'][j % 3])
  }
}

// https://www.openstreetmap.org/way/1205272022 — the trace passes between
// the ruined brick gate towers of the fortified dam over the Mincio.
// https://commons.wikimedia.org/wiki/File:2013-05-04_Borghetto_ponte_Visconteo.jpg
function visconteo({ box, prop }: PassageKit) {
  for (const s of [-1, 1]) {
    // Mincio floodplain beyond the arches. Keep a visible channel on
    // both sides and give the gatehouses a continuous brick causeway.
    for (let i = -10; i <= 10; i++) {
      const u = i * 10
      const edge = 37.5 + 2.72 * Math.cos(i * 0.48 + s)
      box(u, s * (edge + 15), -1.84, 11.4, 3.66, 30, '#71824a')
      box(u, s * edge, -1.13, 11.6, 2.12, 1.97, '#97886c')
      prop('shrub', u + 2, s * (edge + 1), 2.1, 1, i, -0.24)
      if (i % 3) prop(i % 2 ? 'poplar' : 'broadleaf', u, s * (edge + 6), 1.64, 1, i, -0.32)
      else prop('casa-red', u, s * (edge + 12), 1.3, 1, s * 0.32, -0.31)
      box(u, s * 6.01, -1.25, 10.37, 2.5, 2.65, brick)
      box(u, s * 6.03, 0.02, 10.45, 0.18, 2.91, stone)
    }
    for (const [u, h] of [
      [-12, s < 0 ? 16 : 10],
      [23, s < 0 ? 9 : 13],
    ]) {
      const d = s * 11
      box(u, d, h / 2 - 2, 11, h + 4, 8.4, '#a47059')
      box(u, d, h, 11.8, 0.66, 9.12, stone)
      for (let j = -3; j <= 3; j++) {
        box(u + j * 1.52, s * 6.66, h - 0.92, 0.69, 1.53, 0.61, brick)
        if ((j + u) % 3 !== 0) box(u + j * 1.52, s * 7.31, h + 0.87, 0.92, 1.41, 1.42, brick)
      }
      for (const y of [h - 3.1, h - 7.3]) {
        box(u, d, y - 1.6, 11.22, 0.19, 8.64, stone)
        for (const v of [-2, 1.67]) box(u - 5.56, d + v, y, 0.23, 1.87, 0.5, glass)
        for (const v of [-3, 0, 3]) box(u + v, s * 6.73, y, 0.48, 1.91, 0.22, glass)
      }
      // Broken brick merlons and a shallow recessed arch face the rider.
      const face = u - 5.73
      for (const v of [-3.5, -1.7, 0.1, 1.9, 3.55]) {
        box(face, d + v, h - 0.98, 0.85, 1.76, 0.66, brick)
        if (v !== 0.1) box(face + 0.4, d + v, h + 0.76, 1.51, 1.48, 0.93, brick)
        box(face, d + v, 0.53, 0.85, 2.3, 0.86, stone)
      }
      for (const v of [-3.66, 3.66]) {
        box(face, d + v, h * 0.44, 0.65, h * 0.88, 0.72, '#b88369')
        box(face, d + v, h * 0.77, 0.99, 0.31, 1.11, cream)
      }
      if (h > 12) {
        box(face, d, 2.94, 0.39, 6.42, 3.08, timber)
        arch(box, face - 0.32, d, 4.77, 1.81, 0.61, 0.41, stone, true)
        for (const v of [-1.81, 1.81]) box(face - 0.32, d + v, 2.32, 0.41, 4.91, 0.61, stone)
      }
      // A broken water gate framing a secondary channel beyond the carriageway.
      arch(box, u, s * 20, 0, 5.51, 1.19, 4.29, brick, true)
      box(u, s * 26, 0.2, 5.01, 6.51, 2.1, brick)
      box(u, s * 18, 6.07, 5.31, 1.13, 13.07, stone)
    }
    for (let j = 0; j < 7; j++) {
      const u = -4 + 3.13 * j
      box(u, s * 8, -0.52, 3.3, 5.63, 2.42, brick)
      box(u, s * 8, 2.76, 1.2, 1.15, 2.36, brick)
    }
    prop('walker', -1, s * 6.13)
  }
}

// https://www.openstreetmap.org/way/195707507 — shortened glimpse of
// the abbey and brick campanile across Piazza Martiri della Libertà.
function isola(kit: PassageKit) {
  const { box, prop } = forecourt(kit, 26, 24, 0.81, -3)
  belfry(box, 7, 24, 17, brick)
  box(-4, 26, 4.6, 13, 11.7, 14, '#deac81')
  roof(box, -4, 26, 10.36, 14.4, 15, 3.51)
  for (const u of [-10, -6, -2, 2]) {
    box(u, 18.86, 5.27, 0.77, 10.81, 0.82, cream)
    box(u, 18.73, 10.39, 1.27, 0.61, 1.04, cream)
  }
  box(-4, 18.89, 2.55, 3.11, 5.1, 0.4, timber)
  box(-4, 18.6, 5.37, 3.73, 0.46, 0.76, cream)
  for (const s of [-1, 1]) {
    prop('cypress', s * 16, 18, 1.23)
    for (const d of [22, 26, 30]) {
      box(-10.62, d, 6.64, 0.27, 2.87, 1.17, glass)
      arch(box, -10.78, d, 8.01, 0.71, 0.24, 0.31, cream, true)
    }
    kit.prop('stall', s * 16, 11, 1.25, s > 0 ? green : terra)
    kit.prop('walker', s * 18, 9)
    kit.prop('stall', s * 8, 11, 1.1, s < 0 ? cream : '#c83f34')
    kit.prop('walker', s * 7, 8)
    kit.prop('lamp', s * 13, 8)
  }
}

// https://www.openstreetmap.org/way/96452962 — the lake is recessed from
// the pass road. Bring forward the wooded islet and the visitor landing.
// https://commons.wikimedia.org/wiki/File:Lago_di_Tenno_isoletta.JPG
function tenno({ box, prop }: PassageKit) {
  for (let i = 0; i < 15; i++) {
    const u = -14 + i * 2.7,
      d = 45 + 5 * Math.sin(i * 0.87)
    prop('rock', u, d, 2.91 + (i % 3) * 0.65, '#c7c0a2', i, -1.7)
    if (i > 1 && i < 12) prop('broadleaf', u, d, 1.11 + (i % 4) * 0.21, 1, i, 0.4)
    if (i % 2 === 0) prop('shrub', u, d - 3, 1.87, 1, i, -0.26)
  }
  for (const u of [-25, -20]) {
    box(u, 14, -0.27, 1.77, 0.44, 16, timber)
    for (let j = 0; j < 4; j++) box(u, 9 + j * 4, -1.18, 0.34, 4.15, 0.34, stone)
  }
  box(-22.5, 20, -0.26, 6.7, 0.45, 2.01, timber)
  prop('walker', -20, 12, 1.02, 1, 0.29, -0.06)
  prop('fan', -25, 17, 1.05, terra, 0, -0.06)
  for (const u of [-25, -20]) {
    box(u, 21, -0.19, 0.25, 6.52, 0.25, timber)
    box(u, 21.88, 2.41, 0.14, 1.28, 1.76, u === -20 ? '#f89945' : cream)
  }
  for (const u of [-15, -12]) {
    box(u, 18, -1, 1.41, 0.63, 4.45, u === -15 ? brass : '#e46438')
    box(u, 18, -0.67, 1.17, 0.08, 3.96, cream)
    box(u, 18, -0.61, 0.62, 0.09, 1.18, glass)
  }
}

// https://it.wikipedia.org/wiki/Castel_Stenico — the castle is about
// 91 m right of the route. Tiered pale palazzi above the wooded outcrop.
function stenico(kit: PassageKit) {
  const { box, prop } = forecourt(kit, 28, 32, 0.62, -5)
  for (let j = 0; j < 11; j++) {
    prop('rock', -19 + j * 3.8, 24 + (j % 3) * 2, 4.5 + (j % 3), '#999184', j, -1.1)
    if (j % 3 !== 0) prop('shrub', -18 + j * 3.8, 17, 2.15, 1, j)
    if (j % 3 === 0) prop('broadleaf', -18 + j * 3.8, 19, 0.74, 1, j)
  }
  box(1, 28, 5, 39, 14, 13, '#978f7c')
  for (const [u, w, h] of [
    [-12, 9, 16],
    [-1, 12, 19],
    [11, 12, 22],
  ]) {
    box(u, 27, h / 2, w, h, 10, '#c5bca8')
    roof(box, u, 27, h, w + 0.9, 11.1, 1.7, '#836659')
    for (let j = -1; j <= 1; j++) {
      for (const y of [h - 2.29, h - 5.6]) box(u + j * 3, 21.92, y, 1.13, 1.82, 0.24, glass)
      box(u - w / 2 - 0.05, 27 + j * 2.9, h - 2.37, 0.19, 1.84, 0.77, glass)
    }
  }
  box(4, 30, 17, 5, 15, 5, stone)
  roof(box, 4, 30, 24.5, 5.6, 5.6, 1.33, '#674f46')
  for (let u = -17; u < 19; u += 2.6) box(u, 21.44, 12.42, 1.26, 1.51, 1.44, stone)
  for (const u of [-24, 24, 31]) prop('spruce', u, 29, 1.18)
  for (const u of [-16, -9, -2, 5, 12, 19]) {
    box(u, 20.86, 5.6, 1.34, 11.46, 2.4, stone)
    box(u, 20.86, 11.38, 1.66, 0.56, 2.77, cream)
    box(u + 1.86, 21.32, 9.42, 0.43, 1.74, 0.47, glass)
  }
  box(-7, 21.21, 3.26, 4.24, 6.55, 0.77, timber)
  arch(box, -7, 20.77, 5.1, 2.23, 0.54, 0.79, cream)
  for (let i = 0; i < 9; i++) {
    kit.prop('rock', -21 + i * 4, 11 + (i % 2), 2.14, stone, i, -0.47)
    kit.prop('blooms', -22 + i * 4, 8.4, 1.34)
  }
}

// https://commons.wikimedia.org/wiki/File:Castel_Telvana.jpg
// Hilltop skyline north of Borgo, not a detour through the castle.
// Its thin keep stands above a lower round tower and the Brenta valley houses.
function telvana({ box, prop }: PassageKit) {
  box(6, -33, 6.2, 32, 14, 12, '#706c59')
  box(4, -33, 14.83, 27, 6.5, 10, stone)
  box(2, -33, 21.43, 4.78, 20.72, 4.78, '#d7c8a9')
  box(2, -30.58, 29.52, 0.68, 1.42, 0.19, glass)
  box(-0.43, -33, 29.52, 0.17, 1.42, 0.61, glass)
  for (let i = 0; i < 6; i++) box(2, -33, 32 + i * 0.49, 5.6 - i * 0.91, 0.53, 5.6 - i * 0.91, '#648583')
  for (let j = -4; j <= 4; j++) {
    const depth = 2 * Math.sqrt(21 - j * j)
    box(15 + j, -30, 10.5, 1.03, 20, depth, '#938c7c')
    box(15 + j, -30, 20.61, 1.08, 0.41, depth + 0.57, stone)
  }
  for (let j = 0; j < 12; j++) {
    prop('rock', -13 + j * 3.41, -28, 4.6 + (j % 3), stone, j, -0.56)
    if (j % 2) prop('broadleaf', -16 + j * 3.4, -23, 0.97 + 0.31 * (j % 3), 1, j)
    box(-9 + j * 2.35, -28, 18.43, 1.22, 1.31, 1.04, stone)
    if (j % 2) box(-9 + j * 2.35, -27.91, 15.46, 0.63, 1.62, 0.31, glass)
  }
  // Tile eaves and deep timber galleries along the lower street.
  for (const u of [-17, 14, 27]) {
    box(u, -13, 3.77, 11.4, 9.54, 8, u === 14 ? '#e1a775' : cream)
    roof(box, u, -13, 8.55, 12.1, 9.1, 1.61)
    for (const x of [-3, 0, 3]) windows(box, u + x, -9.03, 5.98, green)
    box(u, -8.28, 4.95, 10.8, 0.26, 1.53, timber)
    box(u, -7.51, 5.9, 10.8, 0.13, 0.14, timber)
    for (let x = -7; x <= 7; x++) box(u + x * 0.71, -7.51, 5.45, 0.12, 1, 0.14, timber)
    for (const d of [-15, -11]) returnBay(box, u - 5.75, d, 5.97, green)
    for (const d of [-15, -11]) {
      box(u - 5.76, d, 1.7, 0.34, 3.6, 2.6, timber)
      arch(box, u - 5.96, d, 2.27, 1.43, 0.34, 0.44, stone, true)
    }
    for (const x of [-3, 0, 3]) box(u + x, -8.92, 1.8, 2.52, 3.76, 0.41, glass)
    prop('walker', u, -6)
  }
}

// https://www.openstreetmap.org/node/300442527 — the Rio Solcena runs
// beside the Forcella road just above the small Pradellano basin.
function forcella({ box, prop }: PassageKit) {
  for (let j = 0; j < 25; j++) {
    const u = -48 + 4 * j
    box(u, 11, -0.03, 4.2, 0.18, 4.22, '#548e89')
    prop('rock', u, 9, 1.12 + (j % 2) * 0.48, '#aaa79a', j, -0.32)
    prop('rock', u, 13, 1.5 + (j % 3) * 0.51, '#afa390', j, -0.79)
    if (j % 3 && Math.abs(u) > 12) prop('spruce', u, 19 + (j % 6), 1.22 + (j % 4) * 0.24, 1, j)
  }
  box(0, 11, 0.59, 3.83, 0.42, 8.3, timber)
  for (const u of [-1.77, 1.77]) {
    for (let i = 0; i < 4; i++) box(u, 7.4 + i * 2.41, 1.22, 0.17, 1.41, 0.18, timber)
    box(u, 11, 1.83, 0.17, 0.21, 7.72, timber)
  }
  prop('walker', 0, 10, 1, 1, 1, 0.83)
  prop('alpage-chapel', 5, 22, 1.08)
}

// https://www.openstreetmap.org/way/36660043 — Palazzo Savorgnan-Rizzolati.
// https://commons.wikimedia.org/wiki/File:Palazzo_Savorgnan-Rizzolati.JPG
function pinzano(kit: PassageKit) {
  const { box } = forecourt(kit, 16, 23.5, 0.86, -3)
  box(0, 16, 5.58, 31, 13.52, 10, '#e1cda4')
  roof(box, 0, 16, 12.29, 32.1, 11.6, 1.36, '#785647')
  box(0, 10.92, 12, 31, 0.58, 0.66, cream)
  for (let j = -4; j <= 4; j++) {
    for (const y of [2.41, 6.24, 10.29]) {
      box(j * 3.42, 10.92, y, 1.37, 1.99, 0.24, stone)
      box(j * 3.42, 10.76, y, 1.1, 1.76, 0.18, glass)
      box(j * 3.42, 10.67, y - 0.94, 1.47, 0.15, 0.38, cream)
    }
  }
  for (const u of [-3.42, 0, 3.42]) {
    box(u, 10.65, 1.81, 2.16, 3.84, 0.51, timber)
    box(u, 10.57, 3.83, 2.71, 0.42, 0.71, cream)
  }
  box(0, 10.14, 5.13, 5.4, 0.34, 1.75, stone)
  for (let j = -5; j <= 5; j++) box(j * 0.48, 9.31, 5.72, 0.086, 1.01, 0.16, glass)
  box(0, 9.31, 6.21, 5.43, 0.14, 0.16, glass)
  tricolore(box, -6, 9, 8.19)
  kit.prop('car', 21, 7, 0.98, '#a93329', Math.PI / 2)
  for (const y of [2.41, 6.24, 10.29]) for (const d of [13, 16, 19]) returnBay(box, -15.52, d, y, green)
  for (const u of [-14.82, 14.82]) {
    box(u, 10.85, 6.13, 0.77, 12.34, 0.53, stone)
    box(u, 10.85, 11.72, 1.22, 0.39, 0.87, cream)
  }
  for (const u of [-24, -16]) {
    kit.prop('bench', u, 11)
    kit.prop('broadleaf', u - 5, 28, 1.11)
    kit.prop('walker', u + 2, 9)
  }
  kit.prop('walker', 5, 8)
}

// https://www.openstreetmap.org/node/4332672787 — sailing pontoons at
// Lago dei Tre Comuni. The A23 viaduct crosses the far end of the lake.
function cavazzo({ box, prop }: PassageKit) {
  for (let j = 0; j < 4; j++) {
    const d = 13 + 16 * j
    box(46, d, -0.1, 3.1, 7.77, 2.3, '#999183')
    box(46, d, 4.13, 10.1, 1.76, 16.3, '#c1b8a2')
    box(40.97, d, 5.41, 0.24, 0.89, 16.34, slate)
  }
  box(-7, 16, -0.46, 3.44, 0.32, 20, timber)
  box(-7, 24, -0.46, 17, 0.32, 2.34, timber)
  for (let j = -2; j <= 2; j++) {
    const u = -7 + 3.6 * j
    box(u, 24, -1.13, 0.37, 4.1, 0.36, stone)
    box(u, 29, -1, 2.19, 0.67, 6.77, cream)
    box(u, 29, -0.48, 0.13, 0.41, 6.41, glass)
    box(u, 29, 3.51, 0.1, 8.69, 0.13, glass)
    if (j % 2)
      for (let k = 0; k < 11; k++)
        box(u, 29 + 0.15 * (11 - k), 0.53 + k * 0.65, 0.3 * (11 - k), 0.69, 0.13, k === 7 ? terra : cream, 0, cross)
  }
  prop('walker', -7, 18, 1, 1, 0.5, -0.3)
  for (const u of [-24, 10, 27]) prop('rock', u, 10, 1.59, '#ada892', u, -1.23)
}

// https://www.openstreetmap.org/way/111540214 — on the first city lap,
// approach Piazza Venezia from the Fori. The Vittoriano is on the left.
// https://commons.wikimedia.org/wiki/File:Altare_della_Patria_(Roma).jpg
function vittoriano(kit: PassageKit) {
  const { box, prop } = forecourt(kit, -22, -39.5, -1.03, 4)
  const marble = '#f8efd9',
    plinth = '#ccc1a9',
    bronze = '#345353'
  box(0, -29, 3.8, 53, 10.6, 18, plinth)
  box(0, -29, 9.21, 54, 0.59, 18.86, marble)
  for (let j = 0; j < 13; j++) box(0, -10 - j * 0.86, j * 0.36, 29, 0.55, 0.92, marble)
  box(0, -24, 5.84, 25, 2.77, 11, marble)
  for (let i = -8; i <= 8; i++) {
    const u = i * 2.18,
      d = -31 + i * i * 0.066
    box(u, d, 15, 2.27, 12, 1, plinth)
    box(u, d + 2, 14.3, 1.04, 10.71, 1.08, marble)
    box(u, d + 2, 18.95, 1.56, 1.11, 1.52, marble)
    box(u, d + 1, 20.32, 2.38, 1.91, 3.73, marble)
    box(u, d + 1, 21.63, 2.44, 0.68, 4.14, plinth)
    if (i % 2 === 0) box(u, d + 1, 22.64, 0.8, 1.52, 0.88, marble)
  }
  for (const s of [-1, 1]) {
    const x = s * 22
    box(x, -23, 14.42, 11, 11.31, 5, plinth)
    for (let j = -2; j <= 2; j++) {
      box(x + j * 2.35, -18, 14.72, 1.14, 10.61, 1.14, marble)
      box(x + j * 2.35, -18, 19.74, 1.62, 1.09, 1.62, marble)
      box(x - 5, -23 + j * 2.35, 14.69, 1.14, 10.6, 1.14, marble)
    }
    box(x, -21.5, 20.97, 12.41, 2.36, 11.78, marble)
    box(x, -21.5, 22.46, 12.99, 0.67, 12.5, plinth)
    box(x, -21.5, 23.06, 5.5, 0.71, 5, bronze)
    // Paired dark winged quadrigas above the light colonnade.
    for (const v of [-1, 1]) {
      box(x + v * 1.67, -22, 26.8, 4.43, 0.93, 0.8, bronze, v * 0.96)
      box(x + v * 0.85, -20, 24.46, 0.91, 2.19, 1.27, bronze)
      box(x + v * 0.85, -19.62, 25.31, 0.84, 1.54, 0.87, bronze, -0.45)
    }
    box(x, -22, 25.12, 0.78, 3.44, 0.66, bronze)
    box(x, -22, 27.05, 0.74, 0.77, 0.71, bronze)
    box(x, -16, 4.14, 11, 9.73, 5.79, marble)
    box(x, -16, 9.3, 11.62, 0.75, 6.11, plinth)
    tricolore(box, 15.51 * s, -11, 15)
    for (let j = 0; j < 4; j++) prop('blooms', s * (19 + j * 1.6), -10, 1.15)
    prop('lamp', s * 28, -10, 1.32)
  }
  box(0, -20, 9.04, 7, 5.15, 5, plinth)
  box(0, -20, 11.64, 7.44, 0.44, 5.4, marble)
  box(0, -20, 13.47, 4.31, 1.52, 1.42, bronze)
  for (const x of [-1.6, 1.6]) box(x, -20, 12.45, 0.42, 1.59, 0.48, bronze, x * 0.17)
  box(1.95, -20, 14.17, 0.77, 2.41, 0.84, bronze, -0.34)
  box(0, -20, 15.21, 0.85, 2.58, 0.87, bronze)
  box(0, -20, 16.8, 0.73, 0.77, 0.76, bronze)
  // The broad front stairs, flanking niches and full-width square are visible from Via dei Fori.
  for (let u = -36; u < 35; u += 5) kit.box(u, -30, -0.27, 5.1, 0.69, 47, '#d8cbb1')
  for (const x of [-22, 22]) {
    box(x, -13.02, 4.67, 7.72, 7.26, 0.51, plinth)
    box(x, -12.64, 4.67, 6.72, 6.23, 0.26, marble)
    for (const v of [-4.6, 4.6]) {
      box(x + v, -12.95, 4.68, 1.13, 8.52, 1.28, marble)
      box(x + v, -12.91, 8.44, 1.68, 0.78, 1.64, plinth)
    }
    for (let i = 0; i < 5; i++) box(x, -12.35 + i * 0.41, 0.48 + i * 0.09, 9 - i * 0.29, 0.49, 1.2, plinth)
    for (const s of [-1, 1]) {
      box(x + s * 0.78, -12.21, 4.73, 0.91, 4.32, 0.93, bronze, 0.33 * s)
      box(x + s * 1.48, -12.21, 6.97, 0.94, 0.87, 1.04, bronze)
    }
  }
  for (const u of [-28, -17, 21, 31]) kit.prop('lamp', u, -8, 1.18)
  for (let u = -27; u < 28; u += 4) kit.prop('walker', u, -7, 0.99, 1, u)
}

// https://www.openstreetmap.org/way/111994846 — Lungomare Duilio, on
// the eastbound return over the Canale dei Pescatori. The sea stays right.
function ostia({ box, prop }: PassageKit) {
  box(0, 19, -1.69, 108, 3.24, 26, '#e1c595')
  for (let j = 0; j < 18; j++) {
    const u = j * 5.7 - 48
    for (const d of [14, 22]) {
      if (Math.abs(u) < 4.2 || (d === 14 && Math.abs(Math.abs(u) - 27) < 6.5)) continue
      const col = [cream, '#d64841', '#338ca7'][j % 3]
      prop('umbrella', u, d, 1.18, col, 0, -0.07)
      box(u + 1.6, d, 0.24, 1.08, 0.27, 2.31, col)
      box(u + 1.6, d + 0.82, 0.52, 1.08, 0.7, 0.25, cream)
    }
    if (j % 3 === 0 && Math.abs(Math.abs(u) - 27) > 6.5) prop('walker', u, 9, 0.97, 1, j, -0.06)
  }
  for (const s of [-1, 1]) {
    const u = 27 * s
    box(u, 11, 2.07, 8.52, 4.33, 6.52, cream)
    for (let j = -1; j <= 1; j++) {
      box(u + j * 2.62, 7.64, 1.35, 1.61, 2.86, 0.24, '#34758a')
      box(u + j * 2.62, 7.47, 2.37, 1.11, 0.45, 0.17, cream)
    }
    box(u, 11, 4.33, 9.22, 0.42, 7.5, '#c6493b')
    for (let j = -2; j <= 2; j++) box(u - 4.34, 11 + j * 1.19, 2.12, 0.23, 4.22, 0.52, '#31889d')
    box(u - 4.55, 11, 3.41, 0.17, 0.68, 5.84, cream)
    prop('palm', u + 6, 10, 1.3, 1, s, -0.17)
  }
  box(0, 31, 0.05, 4.11, 0.63, 38, timber)
  for (const x of [-1.99, 1.99]) {
    for (let j = 0; j < 9; j++) box(x, 14 + j * 4.32, -0.88, 0.21, 4.73, 0.21, cream)
    box(x, 31, 1.48, 0.21, 0.17, 38.52, cream)
  }
}

// Small groups specific to the four intervening saddles of the
// Bergamasque Prealps. Reuse the local building and foliage batches.
function culmine({ prop, box }: PassageKit) {
  prop('alpage-chapel', 4, -18, 1.1)
  prop('chalet', -19, -20, 1.19)
  tricolore(box, -6, -10, 5.4)
  for (const u of [-30, -14, 9, 18, 26]) {
    prop('spruce', u, -15.5, 1.3, 1, u)
    prop('shrub', u, -8.7, 1.2, 1, u)
  }
}

function bura({ prop, box }: PassageKit) {
  for (let j = 0; j < 20; j++) {
    const u = -46 + 4.7 * j
    prop('rock', u, 10.3, 1.57 + 0.8 * Math.cos(j), '#918779', j, -0.46)
    prop('broadleaf', u, 13 + 1.1 * Math.sin(j), 1.04, 1, j)
    box(u, 7.3, 0.39, 4.83, 1.29, 1.05, j % 3 ? '#968371' : stone)
    box(u, 7.3, 1.08, 4.84, 0.18, 1.21, cream)
  }
}

function miragolo({ prop, box }: PassageKit) {
  prop('campanile', 2, 17, 0.83)
  prop('casa-tall', 15, 17, 1.16, ochre)
  prop('house', -17, 18, 1.14, cream)
  for (const u of [-32, -9, 9, 26]) {
    prop('cypress', u, 12, 0.83, 1, u)
    prop('pot', u, 8, 1.04)
  }
  tricolore(box, 5, 9, 4.92)
}

function alino({ prop }: PassageKit) {
  prop('casa-red', -4, -18, 1.22)
  prop('field-barn', 12, -15, 1.03)
  for (let j = 0; j < 15; j++) {
    const u = -42 + j * 6.6
    if (Math.abs(u) > 15) prop('broadleaf', u, -13.1, 0.94, 1, j)
    prop('blooms', u, -8.1, 1.23, 1, j)
  }
}
