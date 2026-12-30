import type { PassageKit as Kit } from './tour-passage'

// Details use the same local metres and road tangent as PassageKit. Depth is
// signed. All masonry and ironwork are batched by the existing scenery pass.
type Box = Kit['box']
const ash = '#a69884',
  ivory = '#fff0d4',
  slate = '#454b5c',
  brick = '#ae553b'
const iron = '#323544',
  glass = '#284151',
  oak = '#74432b',
  copper = '#48817c'
const gold = '#e8b648',
  stone = '#e0cfac'
const ends = [-1, 1]

function beam(box: Box, x: number, y: number, u: number, v: number, d: number, w: number, c: string, depth = w) {
  box((x + u) / 2, d, (y + v) / 2, Math.hypot(u - x, v - y) + 0.045, w, depth, c, Math.atan2(v - y, u - x))
}

// The gable closes the volume. Two continuous pitched faces cover its steps.
function gable(
  box: Box,
  u: number,
  d: number,
  base: number,
  span: number,
  rise: number,
  depth: number,
  wall: string,
  roof = slate,
) {
  for (let i = 0; i < 8; i++)
    box(u, d, base + ((i + 0.45) * rise) / 8, span * (1 - i / 8), rise / 8 + 0.04, depth, wall)
  for (const s of ends)
    beam(
      box,
      u,
      base + rise + 0.27,
      u + s * (span * 0.5 + 0.52),
      base + 0.27 - rise / span,
      d,
      0.44,
      roof,
      depth + 1.12,
    )
}

function arch(box: Box, u: number, d: number, base: number, w: number, h: number, c = glass) {
  box(u, d, base + h * 0.5, w, h, 0.29, c)
  for (let j = 0; j < 4; j++)
    box(u, d, base + h + ((j + 0.46) * w) / 8, w * Math.sqrt(1 - ((j + 0.5) / 4) ** 2), w / 8 + 0.04, 0.29, c)
}

function disc(box: Box, u: number, d: number, y: number, r: number, c: string) {
  for (let j = -3; j <= 3; j++)
    box(u, d, y + j * r * 0.28, 2 * r * Math.sqrt(1 - (j * 0.28) ** 2), r * 0.28 + 0.015, 0.13, c)
}

// Crossed slabs give an octagonal plan without separate meshes.
function round(box: Box, u: number, d: number, y: number, r: number, h: number, c: string) {
  for (let i = 0; i < 4; i++) box(u, d, y, 2 * r, h, 0.82 * r, c, 0, (i * Math.PI) / 4)
}

function flag(box: Box, u: number, d: number, y: number) {
  box(u, d, y + 1.62, 0.09, 3.54, 0.09, iron)
  for (const [j, c] of ['#31508e', ivory, '#c23b32'].entries())
    box(u + 0.35 + j * 0.69, d, y + 2.42, 0.71, 1.35, 0.1, c)
}

// Scott Crescent, 46 m right of the trace. The tall spire, buttresses
// and tracery distinguish this kirk from the ruins in the next town.
// https://www.openstreetmap.org/way/810487223
// https://www.scotlandschurchestrust.org.uk/church/galashiels-old-parish-st-pauls/
export function gala({ box, prop }: Kit) {
  const grit = '#988673',
    trim = '#c4aa8d'
  box(2, 20, 4, 21, 12, 10, grit)
  gable(box, 2, 20, 10, 21, 7, 10, grit)
  box(-7, 15, 8.5, 6.1, 21, 6.1, grit)
  for (const y of [6.8, 12.4, 18.75]) box(-7, 15, y, 6.57, 0.48, 6.57, trim)
  for (let i = 0; i < 14; i++) {
    const w = 6.17 - i * 0.43
    box(-7, 15, 19.5 + i * 1.14, w, 1.21, w, slate)
  }
  for (const s of ends) {
    beam(box, -7, 35, -7 + s * 3.1, 19, 15, 0.19, trim)
    box(-7 + s * 2.85, 11.94, 9, 0.69, 22, 0.86, trim)
    box(-7 + s * 2.85, 11.94, 20.72, 0.38, 1.6, 0.49, slate)
    arch(box, -7 + s * 1.03, 11.89, 13.43, 1.19, 3.31)
    box(-10.09, 15 + s * 1.18, 15.46, 0.21, 4, 1.02, iron)
  }
  disc(box, 4.2, 14.93, 10.72, 2.52, trim)
  disc(box, 4.2, 14.79, 10.72, 2.15, glass)
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 4
    beam(box, 4.2, 10.72, 4.2 + 2.1 * Math.cos(a), 10.72 + 2.1 * Math.sin(a), 14.66, 0.16, trim)
  }
  disc(box, 4.2, 14.58, 10.72, 0.56, '#ac663c')
  for (const u of [0, 4.2, 8.4]) {
    arch(box, u, 14.88, 0.18, 2.69, 4.37, iron)
    for (const s of ends) beam(box, u, 7.15, u + s * 1.86, 5.32, 14.59, 0.32, trim)
  }
  for (const s of ends) {
    box(20 * s, 9, 0.71, 21, 1.82, 0.8, grit)
    prop('broadleaf', s * 19, 15, 1.35)
    prop('lamp', s * 8, 7.14)
  }
}

// Williamson Park rises to the left. The Ashton Memorial is on the skyline,
// 286 m into the park, so its garden and steps are compressed in this view.
// https://historicengland.org.uk/listing/the-list/list-entry/1288429
// https://www.openstreetmap.org/way/470632481
export function ashton({ box, prop }: Kit) {
  const pale = '#ebe2d4'
  for (let i = 0; i < 6; i++) box(0, -16 - i, 1.11, 18 - i * 0.54, 2.7 + 0.61 * i, 2, ash)
  box(0, -26, 1, 29, 6, 13, ash)
  box(0, -26, 9, 18, 11, 9, pale)
  box(0, -21.45, 8.52, 12.64, 8.82, 0.25, '#837360')
  for (const u of [-7, -5.7, -3.3, 3.3, 5.7, 7]) {
    box(u, -20, 8.64, 0.86, 9.43, 1.12, ivory)
    for (const y of [4.67, 13.1]) box(u, -20, y, 1.43, 0.68, 1.53, pale)
  }
  arch(box, 0, -21.25, 4, 4.5, 5)
  for (const y of [13.66, 15.22]) box(0, -25, y, 20, 0.78, 12.7, ivory)
  for (const s of ends) {
    round(box, 7.78 * s, -21.2, 16.3, 2, 2.3, pale)
    round(box, 7.78 * s, -21.2, 17.92, 1.6, 1.09, stone)
    box(s * 7.78, -21.2, 18.99, 0.39, 1.25, 0.4, iron)
    prop('broadleaf', s * 18, -18, 1.62)
    prop('broadleaf', s * 24, -16, 1.17)
    prop('bench', s * 10, -9)
  }
  round(box, 0, -25, 17.46, 5.61, 5.5, pale)
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    box(5.41 * Math.cos(a), -25 + 5.41 * Math.sin(a), 17.59, 0.81, 3.62, 0.81, glass)
  }
  round(box, 0, -25, 20.06, 6.29, 0.68, ivory)
  for (let i = 0; i < 8; i++) round(box, 0, -25, 20.71 + i * 0.89, 6.15 * Math.sqrt(1 - (i / 8) ** 2), 0.93, copper)
  round(box, 0, -25, 28.46, 1.54, 2.27, pale)
  round(box, 0, -25, 29.89, 1.81, 0.76, copper)
  box(0, -25, 31, 0.18, 1.87, 0.18, gold)
}

// Llandrindod No. 1. Locking room beneath the glazed operating floor,
// semaphore beside the platform. https://coflein.gov.uk/en/sites/43059
// https://www.openstreetmap.org/way/864094497
export function signalBox({ box, prop }: Kit) {
  const paint = '#862f2b'
  box(0, 14, 1.31, 11, 5.27, 5.8, brick)
  box(0, 14, 5.69, 11.57, 3.65, 6.04, ivory)
  gable(box, 0, 14, 7.5, 11.57, 2.45, 6.04, ivory)
  for (const y of [3.91, 4.62, 7.33]) box(0, 14, y, 11.95, 0.31, 6.42, paint)
  for (let i = -5; i <= 5; i++) {
    box(i, 10.94, 5.96, 0.89, 2.1, 0.19, glass)
    box(i, 10.81, 6.5, 0.93, 0.12, 0.1, ivory)
  }
  for (const s of ends) {
    box(2.84 * s, 11.07, 2.23, 1.71, 1.76, 0.2, iron)
    for (let i = -2; i <= 2; i++) box(5.78 * s, 14 + i, 5.96, 0.18, 2.1, 0.86, glass)
  }
  box(-6.62, 13.24, 3.74, 2.12, 0.28, 4.78, oak)
  for (let i = 0; i < 10; i++) box(-7.74 - i * 0.52, 11.63, 3.62 - i * 0.37, 0.56, 0.25, 1.48, oak)
  for (const y of [1.01, 2.1]) beam(box, -12.68, y - 1.11, -7.31, y + 2.73, 10.87, 0.19, paint)
  box(10, 9, 4.71, 0.32, 10.52, 0.32, ivory)
  box(8.67, 9, 9, 3.06, 0.68, 0.23, '#bc3433')
  box(7.85, 8.87, 9, 0.46, 0.71, 0.12, ivory)
  box(0, 13, 0.1, 49, 0.56, 10, '#736d67')
  for (const d of [6.1, 7.52]) box(0, d, 0.08, 52, 0.21, 0.17, iron)
  for (let i = -21; i <= 21; i++) box(i * 1.19, 6.82, 0.01, 0.28, 0.18, 2.48, oak)
  for (const u of [-17, 16, 19]) prop('walker', u, 9.42, 0.98, 1, u, 0.39)
}

// La Pernelle. Retain the old saddleback belfry and put the low former
// guardhouse beside it. Both lie left of the turning road above the grotto.
// https://www.openstreetmap.org/way/39113179
// https://www.openstreetmap.org/way/262429394
export function pernelle({ box, prop }: Kit) {
  const granite = '#918779'
  box(5, -20, 3.9, 17, 10, 10, '#c6ba9d')
  for (let i = 0; i < 8; i++) box(5, -20, 9.12 + i * 0.49, 18, 0.54, 11 - i * 1.33, slate)
  box(-5, -17, 7, 6, 17, 7, granite)
  gable(box, -5, -17, 15.5, 6, 3.62, 7, granite)
  for (const y of [8.14, 15.09]) box(-5, -17, y, 6.41, 0.4, 7.42, stone)
  for (const s of ends) {
    arch(box, -5 + 1.11 * s, -13.43, 10.1, 1.15, 3.06, iron)
    box(-5 + 2.58 * s, -13.23, 4, 0.9, 11, 1.35, ash)
  }
  for (let i = 0; i < 4; i++) arch(box, 1 + i * 3.21, -14.91, 2.66, 1.41, 3.61)
  box(-19, -13, 1.63, 7.49, 4.83, 6.14, granite)
  gable(box, -19, -13, 4, 7.49, 2.84, 6.14, granite)
  arch(box, -19, -9.82, 0, 1.65, 2.09, oak)
  flag(box, -15.86, -9.21, 2.81)
  for (const u of [0, 12, 22]) {
    box(u, -10, 0.57, 9, 1.48, 0.81, granite)
    prop('gorse', u, -8, 1.31)
  }
  prop('broadleaf', 19, -17, 1.4)
}

// Brother Bernardin's ten dials and orrery are enlarged and turned towards
// the street. The clock actually sits inside the brothers' courtyard.
// https://patrimoine.bzh/gertrude-diffusion/dossier/IM56001430
// https://www.openstreetmap.org/node/4306276596
export function orrery({ box: site, prop }: Kit) {
  // Put the ten dials across the rider's sight line. A recessed
  // cloister and glazed walk join the clock to the college.
  const box = elevation(site, 10.5, 14, 0.86, 6, 1.08)
  for (const x of [-14, -11, -8, 8, 11, 14]) {
    box(x, 14.4, 2.52, 0.38, 5.4, 0.51, stone)
    box(x, 14.4, 4.91, 0.73, 0.31, 0.89, ivory)
    box(x, 15.28, 5.36, 3.2, 0.51, 3.47, slate)
  }
  for (const u of [-15, -10, -5]) {
    site(u, 9.43, 0.44, 4.95, 1.18, 1.22, ash)
    prop('blooms', u, 9.44, 1.15, '#af3754', 0, 1.03)
  }

  box(0, 20, 4, 29, 12, 7, '#c8af91')
  box(0, 20, 10.46, 30, 1, 8, slate)
  for (let i = -4; i <= 4; i++) for (const y of [2.78, 7.43]) box(i * 3.16, 16.44, y, 1.53, 2.58, 0.2, glass)
  box(0, 10.5, 1.03, 12, 2.52, 4.44, ash)
  box(0, 10.5, 4.29, 11.37, 5.23, 3.88, '#23474a')
  for (let i = 0; i < 10; i++) {
    const x = ((i % 5) - 2) * 2.09,
      y = i < 5 ? 3.29 : 5.54
    disc(box, x, 8.46, y, 0.91, ivory)
    const a = i * 2.1
    beam(box, x, y, x + 0.72 * Math.cos(a), y + 0.72 * Math.sin(a), 8.36, 0.1, iron)
    beam(box, x, y, x - 0.41 * Math.sin(a), y + 0.41 * Math.cos(a), 8.36, 0.13, iron)
  }
  for (const y of [2.07, 6.76]) box(0, 10.5, y, 11.9, 0.18, 4.21, gold)
  box(0, 10.5, 8.29, 0.17, 3.23, 0.17, gold)
  disc(box, 0, 10.3, 8.6, 0.72, gold)
  for (let j = 0; j < 4; j++) {
    const x = (j % 2 ? 1 : -1) * (2.12 + j * 0.82),
      y = 7.6 + j * 0.61
    beam(box, 0, y, x, y, 10.5, 0.09, gold)
    disc(box, x, 10.42, y, 0.24 + j * 0.05, j % 2 ? '#689fc9' : brick)
  }
  for (const s of ends) {
    box(s * 5.77, 10.5, 5.12, 0.23, 10.62, 0.23, copper)
    beam(box, 0, 12.32, s * 6.49, 10.21, 10.5, 0.38, slate, 5.05)
    prop('walker', s * 7, 8)
    prop('pot', s * 9, 8.11)
  }
}

// Place du Puits, 14 m from the route.
// https://www.openstreetmap.org/way/168580200
export function stoneWell({ box, prop }: Kit) {
  for (const i of [-1, 0, 1]) {
    const x = 11.2 * i,
      h = i === 0 ? 10 : 8
    box(x, -19, h / 2 - 0.74, 11.17, h + 1.48, 8, i ? '#b4a28a' : '#d7c6a9')
    gable(box, x, -19, h, 11.17, 5.63, 8, ash)
    for (const s of ends) {
      const u = x + 2.64 * s
      box(u, -14.95, h - 2.21, 1.75, 2.61, 0.3, glass)
      box(u, -14.79, h - 2.1, 0.14, 2.71, 0.12, ivory)
      box(u, -14.63, h - 3.52, 2.33, 0.46, 0.85, '#435e36')
      for (let j = -1; j <= 1; j++) box(u + 0.71 * j, -14.43, h - 3.15, 0.63, 0.36, 0.63, j ? '#b82044' : '#ec6889')
    }
    arch(box, x, -14.95, 0.04, 2.31, 2.48, oak)
    prop('pot', x - 3.11, -12)
  }
  round(box, 0, -8.84, 0.56, 1.46, 1.45, ash)
  round(box, 0, -8.84, 1.37, 1.59, 0.23, stone)
  round(box, 0, -8.84, 1.51, 1.08, 0.12, iron)
  for (const s of ends) {
    box(s * 1.24, -8.84, 2.66, 0.15, 3.31, 0.15, iron)
    beam(box, 0, 5.19, s * 1.98, 4.14, -8.84, 0.18, slate, 3.06)
    prop('umbrella', s * 9, -10, 1.3, ivory)
    prop('walker', s * 6, -9)
  }
  box(0, -8.84, 3.62, 2.81, 0.18, 0.18, oak)
  box(0, -8.84, 3.06, 0.07, 1.27, 0.07, oak)
  box(0, -8.84, 2.44, 0.54, 0.67, 0.54, copper)
}

// Troussay estate. Its manor lies south of the vineyard road. Compress the
// view through the vines, retaining the stair turret and mullioned windows.
// https://www.bloischambord.com/decouvrir-la-destination/nos-chateaux-de-la-loire/le-chateau-de-troussay/
export function troussay({ box, prop }: Kit) {
  box(0, 26, 4.1, 23, 10, 9, '#d7b592')
  for (let j = 0; j < 7; j++) box(0, 26, 9.41 + j * 0.69, 24 - j * 0.63, 0.72, 10 - j * 1.37, slate)
  for (const u of [-9, -5, 2, 6, 10]) {
    for (const y of [2.14, 6.9]) {
      box(u, 21.42, y, 1.67, 2.73, 0.27, glass)
      box(u, 21.24, y, 0.13, 2.77, 0.16, ivory)
      box(u, 21.24, y + 0.19, 1.74, 0.14, 0.16, ivory)
    }
    if (u !== 10) {
      box(u, 22, 10.3, 2.31, 2.83, 2, stone)
      box(u, 20.95, 10.31, 1.25, 1.82, 0.14, glass)
      gable(box, u, 22, 11.74, 2.29, 1, 2, stone)
    }
  }
  round(box, -1.7, 21.21, 5.78, 2.24, 13.3, stone)
  for (let i = 0; i < 8; i++) round(box, -1.7, 21.21, 12.79 + 0.76 * i, 2.68 - 0.33 * i, 0.81, slate)
  arch(box, -1.7, 18.9, 0, 1.63, 2.62, oak)
  for (let j = 0; j < 3; j++) box(-1.7, 18.9, 5.3 + j * 2.71, 0.68, 1.65, 0.21, glass)
  for (const s of ends) {
    prop('broadleaf', s * 19, 23, 1.38)
    for (let j = 0; j < 3; j++) {
      const d = 8.33 + j * 3.46
      box(14 * s, d, 0.98, 20, 0.81, 0.94, j % 2 ? '#637839' : '#879849')
      for (let i = 0; i < 5; i++) box(s * (4 + i * 5), d, 0.76, 0.14, 1.87, 0.14, oak)
    }
  }
}

// Autun theatre on Place du Champ de Mars, 21 m left. The purple paired
// doors, flag balcony and three arched windows follow the municipal survey.
// https://patrimoine.bourgognefranchecomte.fr/documents/Fiche_theatre_Autun.pdf
// https://www.openstreetmap.org/way/124226121
export function theatre({ box, prop }: Kit) {
  box(0, -20, 6.6, 22, 16, 12, stone)
  for (const [y, w] of [
    [0.62, 22],
    [6.06, 22.58],
    [12.35, 22.61],
    [14.5, 23.24],
  ])
    box(0, -20, y, w, 0.49, 13, ivory)
  for (let i = 0; i < 5; i++) box(0, -20, 15 + 0.62 * i, 22.5 - i * 2.07, 0.68, 12.76 - 2.41 * i, slate)
  for (const u of [-5, 0, 5]) {
    arch(box, u, -13.91, 0.24, 3.54, 3.01, '#633657')
    arch(box, u, -13.91, 6.55, 3.19, 3.28)
    for (const y of [2.07, 8.74]) box(u, -13.71, y, 0.16, 3.56, 0.19, ivory)
    for (const y of [3.32, 9.89]) box(u, -13.71, y, 3.2, 0.18, 0.18, ivory)
    box(u, -13.69, 5.21, 0.68, 0.78, 0.62, ivory)
    disc(box, u, -13.89, 13.43, 0.67, '#b39056')
  }
  for (const u of [-9, -7.42, -2.5, 2.5, 7.42, 9]) {
    box(u, -13.61, 8.99, 0.64, 5.67, 1, ivory)
    box(u, -13.61, 11.86, 1.21, 0.45, 1.32, ivory)
  }
  box(0, -12.52, 6, 16.33, 0.57, 3.42, stone)
  box(0, -10.93, 7.56, 16.32, 0.19, 0.21, iron)
  for (let i = -16; i <= 16; i++) box(i * 0.49, -10.93, 6.87, 0.095, 1.45, 0.12, iron)
  flag(box, -1.05, -11.39, 6.23)
  for (const s of ends) {
    prop('lamp', s * 10.47, -9.6)
    prop('walker', s * 4, -8)
    prop('broadleaf', s * 18, -16, 1.32)
  }
}

// Chalamont's restored timber-framed houses stand above the market street.
// https://mairie-chalamont.fr/sites/default/files/2022-03/RAPPORT%20DE%20PRESENTATION.pdf#page=134
// https://www.openstreetmap.org/way/187237746
export function hallesQuarter({ box, prop }: Kit) {
  for (const i of [-1, 0, 1]) {
    const x = 11 * i,
      h = i === 0 ? 10 : 9,
      plaster = i === 0 ? '#ead4ad' : '#cd895a'
    box(x, 15, 1.41, 10.94, 4.92, 8, ash)
    box(x, 14.61, h / 2 + 1.93, 10.94, h - 3.85, 8.95, plaster)
    gable(box, x, 14.61, h, 10.94, 3.82, 8.95, plaster, brick)
    for (const y of [3.96, h]) box(x, 10.02, y, 11.05, 0.34, 0.52, oak)
    for (let j = -2; j <= 2; j++) {
      const u = x + j * 2.41
      box(u, 10.03, (h + 4) / 2, 0.23, h - 3.9, 0.38, oak)
      if (j === 2) continue
      if (j === -1 || j === 0) {
        box(u + 1.22, 10.08, 6.49, 1.38, 2.61, 0.3, glass)
        box(u + 1.22, 9.86, 6.72, 1.42, 0.15, 0.15, ivory)
      } else {
        for (const s of ends) beam(box, u + 1.21 - s * 1.14, 4.18, u + 1.21 + s * 1.14, h - 0.16, 9.91, 0.21, oak)
      }
    }
    beam(box, x - 5.22, h + 0.16, x, h + 3.74, 10, 0.34, oak)
    beam(box, x + 5.22, h + 0.16, x, h + 3.74, 10, 0.34, oak)
    arch(box, x - 2.72, 10.91, 0, 2.24, 2.19, oak)
    box(x + 1.62, 10.91, 1.78, 4.51, 2.69, 0.2, glass)
    prop('pot', x - 4.56, 8.66)
    prop('walker', x + 2.42, 7.52)
  }
  prop('stall', 22, 11, 1.15, '#af3531')
}

// In Mont-Saxonnex the Belvédère du Faucigny is by the existing church.
// https://www.intramuros.org/mont-saxonnex/decouvrir/14345
export function faucigny({ box, prop }: Kit) {
  box(-10, -13, 0.04, 12, 0.64, 5, ash)
  for (let i = 0; i < 7; i++) box(-15.68 + i * 1.91, -15.34, 1, 0.14, 1.53, 0.14, iron)
  for (const y of [0.82, 1.74]) box(-10, -15.34, y, 11.82, 0.14, 0.12, iron)
  round(box, -10, -12.24, 1.03, 0.82, 1.48, '#897a69')
  round(box, -10, -12.24, 1.82, 1.56, 0.3, stone)
  round(box, -10, -12.24, 2, 1.48, 0.11, '#468884')
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6
    box(-10 + Math.cos(a), -12.24 + Math.sin(a), 2.09, 0.57, 0.07, 0.17, ivory, 0, -a)
  }
  prop('walker', -12, -12.24, 1.04, '#ba4c36', 1.73, 0.37)
  prop('bench', -6.49, -13.8, 1, 1, 0, 0.37)
}

// Serraval's orchards supply the Biscantin cider press.
// https://saveurs-des-aravis.fr/decouvrez-avec-nous/ou-partager-nos-saveurs/commercants-petite-restauration/maison-de-la-pomme-et-du-biscantin
export function biscantin({ box: site, prop }: Kit) {
  // Shed with exposed rafters above the apple press. A gap in the
  // orchard gives a clear approach to the basket and handles.
  const box = elevation(site, 10.2, 14.2, 0.51, 3, 1.31)
  for (const x of [-7, 6]) {
    box(x, 13.4, 3.43, 0.35, 7.44, 0.34, oak)
    box(x, 8.32, 3.39, 0.33, 7.35, 0.33, oak)
    beam(box, x, 5.13, x - Math.sign(x) * 2, 6.81, 8.32, 0.19, oak)
  }
  box(-0.5, 8.32, 6.84, 14, 0.46, 0.39, oak)
  for (const k of ends) beam(box, -0.5, 9.46, -0.5 + k * 8, 6.84, 10.71, 0.41, slate, 7.19)
  box(-0.5, 8.28, 8, 0.21, 2.88, 0.21, oak)

  for (const s of ends)
    for (let i = 0; i < 5; i++) {
      const x = s * (10 + i * 6)
      prop('broadleaf', x, s < 0 ? 28 + (i % 2) * 4 : 17 + (i % 2) * 4, 0.86, 1, i)
      site(x, 8.71, 0.66, 0.23, 1.64, 0.21, oak)
      if (i < 4) for (const y of [0.44, 1.22]) site(x + 3 * s, 8.71, y, 6.1, 0.19, 0.17, '#956f50')
    }
  prop('field-barn', 1, 31, 1.4)
  // Stave basket, cast iron hoops, pressure plate and screw handle.
  for (const s of ends) {
    box(1.86 * s, 10.2, 1.87, 0.37, 4.3, 0.51, oak)
    box(1.86 * s, 10.2, 0.22, 0.52, 0.52, 2.71, oak)
  }
  for (const y of [0.57, 3.72]) box(0, 10.2, y, 4.46, 0.44, 0.74, oak)
  round(box, 0, 10.2, 1.53, 1.43, 1.65, '#bf7944')
  for (const y of [0.91, 1.8, 2.17]) round(box, 0, 10.2, y, 1.48, 0.14, iron)
  round(box, 0, 10.2, 2.49, 1.24, 0.24, oak)
  box(0, 10.2, 3.86, 0.24, 2.81, 0.24, iron)
  beam(box, -1.96, 4.68, 1.96, 5.35, 10.2, 0.17, iron)
  for (let i = 0; i < 3; i++) {
    const x = -4.31 - i * 1.7
    box(x, 9, 0.46, 1.51, 0.94, 1.32, oak)
    for (let j = -1; j <= 1; j++)
      for (const s of ends)
        box(x + j * 0.43, 9 + s * 0.33, 1.05, 0.36, 0.33, 0.41, (j + s + i) % 2 ? '#c53827' : '#e0ad3c')
  }
  prop('stall', -16, 12, 1.09, '#436f55')
  prop('walker', 3, 7.85, 1.07, '#e7d384')
}

// Roybon's small Liberty stands atop the Saint-Romme monument. Enlarge the
// bronze for recognition across the square, keeping the torch arm raised.
// https://www.alpes-isere.com/sit/statue-de-la-liberte-et-monument-saint-romme-79621/
// https://www.openstreetmap.org/node/2150105132
export function roybon({ box: site, prop }: Kit) {
  // Bronze on a planted roundabout. Leave the torch and crown free
  // of the plane trees when arriving from Tullins.
  const box = elevation(site, 14, 13, 1.06, 5, 1.18)
  round(site, 5, 13, 0.27, 6.71, 0.61, ash)
  round(site, 5, 13, 0.66, 6.4, 0.25, '#659044')
  for (let i = 0; i < 14; i++) {
    const a = (2 * i * Math.PI) / 14
    prop('blooms', 5 + 5.88 * Math.cos(a), 13 + 5.88 * Math.sin(a), 1.14, i % 2 ? '#ffcd57' : '#b83732', 0, 0.78)
  }

  const patina = '#327064'
  for (let j = 0; j < 4; j++) box(0, 14, 0.18 + 0.37 * j, 8 - j, 0.39, 8 - j, ash)
  box(0, 14, 3.57, 3.76, 4.48, 3.76, '#c7b497')
  box(0, 14, 5.74, 4.51, 0.57, 4.51, stone)
  box(0, 14, 6.23, 3.47, 0.46, 3.47, ash)
  box(0, 12.08, 3.29, 2.41, 2.37, 0.19, '#6d5f51')
  disc(box, 0, 11.91, 3.36, 0.88, patina)
  for (let i = 0; i < 6; i++) round(box, 0, 14, 6.83 + i * 0.67, 1.29 - 0.11 * i, 0.76, patina)
  beam(box, -0.99, 6.63, 0.37, 10.29, 13, 0.29, copper, 0.38)
  beam(box, -0.69, 9.86, -1.49, 13.26, 14, 0.46, patina)
  box(-1.5, 14, 13.4, 0.22, 1.23, 0.31, patina)
  round(box, -1.5, 14, 13.91, 0.56, 0.27, patina)
  round(box, -1.5, 14, 14.37, 0.28, 0.74, gold)
  beam(box, 0.55, 10.04, 1.29, 8.68, 14, 0.45, patina)
  box(1.14, 13.35, 9.36, 1.03, 1.79, 0.33, copper, 0.34)
  round(box, 0, 14, 10.86, 0.55, 1.27, patina)
  round(box, 0, 14, 11.27, 0.68, 0.25, copper)
  for (let j = -3; j <= 3; j++)
    beam(box, 0, 11.24, 1.11 * Math.sin(j * 0.47), 11.24 + 1.11 * Math.cos(j * 0.47), 14, 0.12, patina)
  for (const s of ends) {
    prop('broadleaf', s * 17, s < 0 ? 35 : 26, 1.26)
    prop('bench', s * 9, 8)
    prop('lamp', s * 16, 9)
    prop('casa-tall', s * 26, s < 0 ? 32 : 21, 1.11)
    prop('walker', s * 5, 8)
  }
}

// Square Argentaria tower and twin turrets above the double staircase.
// https://www.tourisme-valdeligne.fr/musee-village-monument/chateau-de-largentiere/
export function argentaria({ box: site, prop }: Kit) {
  const box = elevation(site, 25, 26, 0.55, 6, 0.94)
  // Layer the masonry over local red rock. The high corner that faced
  // the camera now steps down into a lower garden wall.
  for (const s of ends) {
    for (let i = 0; i < 4; i++) {
      const x = s * (19.62 + i * 2.52),
        h = 7.07 - i * 1.72
      box(x, 24.5, h * 0.45 - 1, 4.41, h + 2, 15 - i * 1.76, i % 2 ? ash : '#a68a72', -s * 0.19)
      box(x, 23, h - 0.23, 3.71, 0.71, 12 - i * 1.41, '#868647', -s * 0.19)
    }
    for (const y of [10.26, 14.76])
      for (const d of [22.15, 25.09, 28.05]) {
        box(s * 16.02, d, y, 0.27, 2.38, 1.32, glass)
        box(s * 16.09, d, y - 1.28, 0.45, 0.21, 1.71, stone)
      }
    for (let i = 0; i < 4; i++) {
      const x = s * (11.31 + i * 2.49)
      box(x, 15.14, 2.93, 2.54, 6.84, 2.07, i % 2 ? '#ab8669' : '#bb977d')
      box(x, 15.14, 6.46, 2.52, 0.31, 2.35, stone)
    }
  }

  const sandstone = '#cda37d'
  box(0, 25, 2.41, 39, 9.21, 17, '#967662')
  box(0, 25, 12.4, 32, 12.4, 11, sandstone)
  box(-9, 27, 17, 9, 21.64, 9, '#b99373')
  for (let j = 0; j < 5; j++) {
    box(-9, 27, 27.8 + j * 0.52, 9.73 - j * 1.86, 0.61, 9.73 - j * 1.86, brick)
    box(0, 25, 18.75 + j * 0.49, 33 - j * 1.68, 0.56, 12 - j * 2.21, brick)
  }
  for (const s of ends) {
    round(box, 4.14 * s, 19.51, 12.67, 2.38, 14.11, '#b88e68')
    round(box, 4.14 * s, 19.51, 19.64, 2.57, 0.46, stone)
    for (let j = 0; j < 5; j++) round(box, 4.14 * s, 19.51, 20.05 + j * 0.67, 2.68 - 0.51 * j, 0.73, brick)
    for (const y of [9.56, 15.51]) box(4.14 * s, 17.04, y, 0.72, 2.41, 0.2, iron)
    for (let j = 0; j < 3; j++)
      for (const y of [9.71, 15.24]) {
        const x = s * (8.1 + 3 * j)
        box(x, 19.36, y, 1.42, 2.73, 0.32, glass)
        box(x, 19.16, y + 0.22, 1.54, 0.18, 0.18, stone)
      }
    for (let j = 0; j < 8; j++) box(s * (3 + j), 14.84, 3.19 - j * 0.39, 1.04, 6.88 - 0.76 * j, 3, stone)
    beam(box, 2.51 * s, 7.38, 11 * s, 1.09, 13.38, 0.49, stone)
    prop('cypress', 17.2 * s, s < 0 ? 28 : 10.4, 1.16)
    for (let j = 0; j < 4; j++) prop('rock', s * (12 + j * 4), 15, 1.9, '#ae8364', j)
  }
  arch(box, 0, 19.41, 6.55, 3.42, 4.87, oak)
  box(0, 16.61, 3.16, 5.18, 7.22, 6, stone)
  for (const u of [-11, -9, -7]) arch(box, u, 22.43, 23.53, 1.26, 2.23)
}

// The former forestry house now hosts Terres d'Aigoual, the local producers'
// shop, on the left of the col. https://www.openstreetmap.org/way/228758120
export function serreyrede({ box, prop }: Kit) {
  const granite = '#918779'
  box(0, -17, 3.47, 28, 8.8, 9, granite)
  for (let i = 0; i < 7; i++) box(0, -17, 8.07 + 0.53 * i, 29.3, 0.59, 10.28 - i * 1.53, slate)
  for (const u of [-10.5, 9.2]) box(u, -17, 11.23, 0.91, 4.41, 1.21, granite)
  for (let j = -3; j <= 3; j++) {
    const x = j * 3.79
    box(x, -12.45, 5.96, 1.56, 2.12, 0.32, glass)
    for (const s of ends) box(x + 0.97 * s, -12.36, 5.96, 0.41, 2.19, 0.25, '#4c6755')
    box(x, -12.32, 1.68, j === 0 ? 2.84 : 1.75, 3.49, 0.38, j === 0 ? oak : glass)
  }
  box(0, -11.25, 3.86, 10.62, 0.24, 3.11, '#668449')
  for (const s of ends) {
    box(s * 4.86, -10, 1.89, 0.23, 4.08, 0.24, oak)
    prop('stall', s * 8.34, -8.56, 0.98, s > 0 ? '#c49d42' : '#a44f35')
    prop('walker', s * 6.53, -6.59)
    for (let i = 0; i < 6; i++) prop('spruce', s * (17 + i * 3.61), -19 + 5 * Math.sin(i), 1.1 + 0.2 * (i % 3))
  }
  prop('van', 18, -10, 1.15, '#f9e3b4', Math.PI / 2)
  box(-17, -8, 1.31, 3.29, 2.49, 0.34, oak)
  box(-17, -7.79, 1.5, 2.95, 1.79, 0.14, '#89a485')
  for (const s of ends) beam(box, -17, 3.33, -17 + s * 2.09, 2.63, -8, 0.29, slate, 1.55)
}

// Porte des Anglais. The high tower is gone. Leave just the two stone
// arches, short wall and the slots for the arms of the old drawbridge.
// https://pop.culture.gouv.fr/notice/merimee/IA12002777
// https://www.openstreetmap.org/node/5169426911
export function anglais({ box, prop }: Kit) {
  const grit = '#bb8e69',
    voussoir = '#d9b78c'
  for (const s of ends) {
    box(s * 4.62, -14, 3.98, 3.86, 9.97, 4.2, grit)
    box(s * 5.49, -11.76, 3.48, 1.31, 9.21, 1.46, ash)
    box(s * 4.22, -11.83, 6.11, 0.34, 4.74, 0.35, iron)
    for (let i = 0; i < 8; i++) {
      const radius = 2.69 * Math.sqrt(1 - ((i + 0.5) / 8) ** 2)
      box(s * (2.69 + radius) * 0.5, -14, 3.78 + 0.34 * i, 2.73 - radius, 0.38, 4.19, grit)
    }
    for (const d of [-11.74, -15.86]) {
      box(s * 2.83, d, 1.68, 0.64, 3.91, 0.54, voussoir)
      for (let j = 0; j < 7; j++) {
        const a = (j * Math.PI) / 14,
          b = a + Math.PI / 14
        beam(
          box,
          s * 2.81 * Math.cos(a),
          3.61 + 2.81 * Math.sin(a),
          s * 2.81 * Math.cos(b),
          3.61 + 2.81 * Math.sin(b),
          d,
          0.55,
          voussoir,
          0.57,
        )
      }
    }
    // Flanking houses on the Ségala street, projecting timber upper storey.
    const u = s * 12
    box(u, -15, 2.71, 10.76, 7.36, 7, grit)
    box(u, -14.53, 7.92, 10.92, 4.47, 8, '#efd5ae')
    gable(box, u, -14.53, 10.15, 10.93, 4.15, 8, grit)
    for (const y of [5.93, 10.01]) box(u, -10.51, y, 11.06, 0.31, 0.41, oak)
    for (const k of ends) {
      box(u + k * 2, -10.48, 7.93, 1.54, 2.19, 0.24, glass)
      beam(box, u + k * 2.97, 6.01, u + k * 5, 10, -10.28, 0.29, oak)
    }
    prop('pot', s * 6.66, -9.41)
    prop('walker', s * 3.59, -8.56)
  }
  box(0, -14, 7.56, 5.46, 2.83, 4.22, grit)
  box(0, -14, 9.11, 12.99, 0.41, 4.65, ash)
  box(0, -14, 0, 5.34, 0.16, 14, ash)
  prop('broadleaf', -21, -16, 1.32)
}

// Side view of the old iron crossing from the modern Ariège approach.
// The old span is closed, with a central pier, pale lattice and rusted deck.
// https://www.lacroixfalgarde.fr/files/gazettes/2024/Gazette-11-24_version-finale_bis.pdf#page=6
// https://www.openstreetmap.org/way/128982231
export function lacroix({ box: site, prop }: Kit) {
  // Open the river bank at the approach to expose the lattice. Keep
  // the parapet flush with the road while the truss recedes diagonally.
  const box = elevation(site, 19, 21, 0.29, 5)

  const rivet = '#709689'
  for (let i = -5; i <= 5; i++) {
    site(5.41 * i + 4, 25, 0.11, 5.57, 0.28, 32, '#467e83')
    site(5.41 * i + 4, 8.48, 0.46, 5.58, 1.24, 0.99, ash)
    site(5.41 * i + 4, 8.48, 1.13, 5.59, 0.17, 1.09, stone)
  }
  for (const u of [-21, 0, 21]) {
    box(u, 19, 1.51, 2.74, 4.36, 7, ash)
    box(u, 19, 3.76, 3.21, 0.43, 7.85, stone)
    box(u, 19, 4.24, 2.84, 0.58, 6.85, iron)
  }
  box(0, 19, 4.77, 47, 0.65, 6, '#864e35')
  for (const d of [16, 22]) {
    for (const y of [5.12, 9.38]) box(0, d, y, 46, 0.38, 0.53, rivet)
    for (let j = -5; j <= 5; j++) {
      const u = j * 4.42
      box(u, d, 7.2, 0.36, 4.69, 0.45, rivet)
      if (j < 5) for (const s of ends) beam(box, u + 2.21 + s * 2.18, 5.16, u + 2.21 - s * 2.18, 9.33, d, 0.22, rivet)
    }
  }
  for (let j = -5; j <= 5; j++) {
    box(4.42 * j, 19, 9.32, 0.37, 0.31, 6.2, rivet)
    if (j < 5) box(4.42 * j + 2.21, 19, 9.33, 7.52, 0.17, 0.17, rivet, 0, j % 2 ? 0.94 : -0.94)
  }
  for (const s of ends) {
    box(s * 25, 19, 1.26, 6, 6.78, 10, '#89775c')
    for (let j = 0; j < 4; j++)
      prop('broadleaf', 5 + s * (26 + 3.26 * j), s < 0 ? 35 + j : 24 + j, 1.02 + 0.14 * Math.sin(j))
    for (let i = 0; i < 4; i++) {
      const x = s * (25.85 + i * 1.64)
      box(x, 18.75, 1.37 - 0.26 * i, 3.81, 6.36 - 0.61 * i, 11.44, '#998368', -s * 0.19)
      box(x, 18.75, 4.33 - 0.56 * i, 3.98, 0.44, 10.32, '#748246', -s * 0.21)
    }
    prop('rock', s * 22, 12, 2.12)
  }
}

// The cylindrical 18 m keep stands on the ridge above the walled town.
// https://destination-commingespyrenees.com/essentiels/aurignac/
// https://www.openstreetmap.org/node/4665453379
export function comtal({ box: site, prop }: Kit) {
  const box = elevation(site, 24, 24, 0.47, 5)
  for (let i = -5; i <= 5; i++) {
    const x = i * 3.92
    box(x, 19.34, 2.91, 4.1, 7.97, 2.86, i % 2 ? '#af9473' : '#bfa37e')
    box(x, 19.34, 7.01, 4.1, 0.42, 3.23, stone)
  }
  for (const s of ends) {
    for (let i = 0; i < 5; i++) {
      const u = s * (19.7 + i * 2.3)
      box(u, 27.7, 2.16 - i * 0.53, 3.16, 9 - i * 1.1, 17.33 - i * 1.44, '#ae9674', -s * 0.21)
      box(u, 27.7, 6.71 - i * 1.08, 3.3, 0.52, 17.41 - i * 1.37, '#87804e', -s * 0.21)
    }
    for (const z of [13, 15, 17]) {
      box(s * 17.14, z, 3.84, 0.22, 1.91, 0.93, glass)
      box(s * 17.26, z, 2.79, 0.32, 0.24, 1.22, stone)
    }
  }

  const local = '#c7aa83'
  box(0, 28, 2.03, 39, 10.64, 16, '#9b856a')
  box(0, 24, 9.27, 29, 6, 5, local)
  for (let j = -7; j <= 7; j++) box(j * 1.94, 22.07, 12.73, 1.09, 1.01, 1.11, local)
  round(box, -5, 24, 16, 4.5, 18, local)
  for (const y of [10.26, 16.33, 24.81]) round(box, -5, 24, y, 4.62, 0.39, stone)
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6
    box(-5 + 4.05 * Math.cos(a), 24 + 4.05 * Math.sin(a), 25.48, 0.91, 1.07, 1.31, local, 0, -a)
    if (j % 2 === 0)
      for (const y of [14.08, 20.56])
        box(-5 + 4.5 * Math.cos(a), 24 + 4.5 * Math.sin(a), y, 0.27, 2.03, 0.31, iron, 0, -a)
  }
  for (const s of ends) {
    round(box, s * 14, 22, 10.15, 2.44, 8.39, local)
    round(box, s * 14, 22, 14.18, 2.71, 0.42, stone)
    const u = s * 12.16
    box(u, 15, 2.31, 9.88, 6.98, 7, ivory)
    gable(box, u, 15, 5.77, 9.88, 2.09, 7, ivory, brick)
    for (let j = -1; j <= 1; j++) {
      box(u + j * 3, 11.4, 3.56, 1.21, 2.22, 0.19, glass)
      box(u + j * 3 - 1, 11.38, 3.56, 0.55, 2.22, 0.28, copper)
    }
    prop('cypress', s * 6, 15, 1.07)
    prop('broadleaf', s * 25, s < 0 ? 31 : 14, 1.14)
  }
  for (let i = -2; i <= 2; i++) prop('rock', i * 2.19, 19, 2.21, '#967c61', i)
}

// The bastide of Nay. Open the street arcade to show the Renaissance
// galleries of the Maison Carrée. https://www.openstreetmap.org/node/9349132628
// https://www.tourisme-bearn-paysdenay.com/fr/patrimoine-culturel/maison-carree-pcuaqu064fs000ac
export function nay({ box: site, prop }: Kit) {
  const box = elevation(site, 17, 24, 0.85, 5)
  // Open the arcades onto market day instead of presenting a blank
  // side wall. The two stalls leave the middle bays visible.
  for (const s of ends) {
    prop('stall', s * 16, 10.6, 1.26, s > 0 ? '#384f74' : '#b75538')
    for (const y of [2.4, 7.68])
      for (const d of [13.41, 17.5, 21.6]) {
        box(s * 15.05, d, y, 0.23, 2.49, 1.48, glass)
        box(s * 15.17, d, y + 0.23, 0.19, 0.15, 1.66, ivory)
        box(s * 15.17, d, y - 1.35, 0.41, 0.26, 1.99, ash)
      }
  }

  const plaster = '#e6ca9e'
  box(0, 23, 5.16, 22, 13.21, 6, plaster)
  for (const u of [-12, 12]) {
    box(u, 18, 5, 6, 13.15, 14, plaster)
    for (let j = 0; j < 6; j++) box(u, 18, 11.84 + j * 0.6, 6.91 - j * 1.09, 0.68, 15 - j * 1.13, slate)
    for (const y of [3.16, 7.68]) arch(box, u, 10.97, y - 1.6, 2.41, 2.29)
  }
  box(0, 17, 11.79, 18, 1.27, 7.36, slate)
  for (let j = 0; j < 3; j++) {
    const y = 3.54 * j
    box(0, 16.76, y + 0.22, 18, 0.38, 7.36, stone)
    for (let k = -2; k <= 2; k++) {
      const u = k * 3.62
      box(u, 13.34, y + 1.93, 0.48, 3.54, 0.48, ash)
      box(u, 13.34, y + 2.78, 0.78, 0.26, 0.81, stone)
      if (k === 2) continue
      for (const s of ends) beam(box, u + 1.81 + s * 1.72, y + 2.75, u + 1.81, y + 3.61, 13.34, 0.36, ash, 0.56)
      if (j > 0) box(u + 1.81, 13.32, y + 1, 3.45, 0.17, 0.18, iron)
      box(u + 1.81, 19.92, y + 1.7, 1.34, 2.46, 0.21, glass)
    }
  }
  round(box, 7.57, 15.46, 6.86, 2.18, 14.33, '#c7ab82')
  for (let j = 0; j < 7; j++) round(box, 7.57, 15.46, 14.34 + j * 0.61, 2.54 - j * 0.35, 0.7, slate)
  for (const u of [-15, -5, 5, 15]) {
    prop('pot', u, 9)
    prop('walker', u + 1, 7.91, 1, '#904b4a')
  }
}

// The GPX follows Rue du Fronton. Arette's open pelota court sits 57 m
// left of the bridge. https://www.openstreetmap.org/way/281008059
export function pelota({ box: site, prop }: Kit) {
  const box = elevation(site, -17, -22, -0.78, 4)
  // Spectators on the stepped terrace face the court. No house between
  // the incoming rider and the fronton.
  for (let j = 0; j < 3; j++) {
    box(11.6 + 1.23 * j, -17, 0.16 + j * 0.36, 1.28, 0.59 + 0.72 * j, 14, ash)
    for (let k = 0; k < 4; k++) {
      const x = 11.6 + 1.23 * j,
        z = -5 + 2.85 * k
      prop(
        'walker',
        4 + x * Math.cos(0.78) - z * Math.sin(0.78),
        -22 + z * Math.cos(0.78) + x * Math.sin(0.78),
        0.94,
        j % 2 ? '#ad3837' : ivory,
        0.79,
        0.43 + 0.72 * j,
      )
    }
  }

  const rose = '#d5786c'
  box(0, -17, 0.08, 22, 0.31, 20, '#9a8981')
  box(0, -26, 5, 19, 11.4, 1.62, rose)
  for (let j = 0; j < 6; j++) box(0, -26, 10.95 + j * 0.46, 19 - j * 2.91, 0.48, 1.65, rose)
  box(0, -25.09, 1.2, 18.86, 0.22, 0.21, '#682936')
  box(0, -25.09, 10.31, 18.86, 0.21, 0.21, ivory)
  for (const s of ends) {
    box(s * 9.39, -26, 5.26, 0.5, 11.17, 2, ivory)
    box(s * 8.46, -16, 0.27, 0.11, 0.08, 18.15, ivory)
    box(s * 12, -20, 4.27, 0.14, 9, 0.14, slate)
    box(s * 12, -20, 8.72, 1.59, 0.78, 0.42, iron)
    box(s * 12, -19.76, 8.72, 1.35, 0.61, 0.12, ivory)
    prop('house', s * 31, s < 0 ? -34 : -21, 1.22)
    prop('bench', s * 12, -10)
    prop('walker', 4 + s * 2.96, -22 + s * 2.84, 1.1, s > 0 ? '#ab2a32' : '#205b84', -0.78, 0.23)
  }
  for (const d of [-21, -13, -7]) box(0, d, 0.26, 16.97, 0.09, 0.13, ivory)
  box(0, -10, 0.26, 0.13, 0.09, 6, ivory)
  for (let j = 0; j < 5; j++) prop('fan', 13 + j * 1.14, -7, 0.99, j % 2 ? '#eeeee1' : '#dc3731')
}

// The green Pont du Rouergue is downstream of the course. Compress the
// view over the Garonne and retain the twin steel portals and hangers.
// https://www.gironde.fr/sites/default/files/2025-12/RD9E6-ROU-BilanConcert-indD.pdf#page=20
// https://www.openstreetmap.org/way/164707315
export function rouergue({ box }: Kit) {
  const verde = '#3d7669',
    cable = '#3e5458'
  box(0, -28, 3.11, 100, 1.19, 6.3, slate)
  for (const s of ends) {
    const u = s * 22.4
    box(u, -28, 0.17, 4.08, 5.69, 10.11, ash)
    box(u, -28, 2.88, 4.49, 0.62, 10.88, stone)
    box(u, -28, 18.86, 1.37, 1.2, 8.14, verde)
    box(46 * s, -28, 0.14, 9.04, 6.2, 9.68, ash)
    for (const d of [-31.41, -24.59]) {
      box(u, d, 10.89, 1.12, 16, 1.19, verde)
      beam(box, u, 19.18, 46 * s, 4, d, 0.32, cable)
      for (let j = 1; j <= 5; j++) box(u + s * j * 3.77, d, 11.53 - 1.22 * j, 0.12, 14.82 - 2.41 * j, 0.12, cable)
    }
  }
  for (const d of [-31.41, -24.59]) {
    box(0, d, 3.89, 99, 0.63, 0.54, verde)
    box(0, d, 5.34, 99, 0.24, 0.21, verde)
    for (let j = -7; j <= 6; j++) {
      const y = 8 + 0.226 * j * j
      beam(box, 3.2 * j, y, 3.2 * (j + 1), 8 + 0.226 * (j + 1) ** 2, d, 0.32, cable)
      box(j * 3.2, d, 2 + y * 0.5, 0.13, y - 4, 0.13, verde)
    }
    for (let j = -15; j <= 14; j++) beam(box, j * 3.2, 4.04, (j + 1) * 3.2, 5.28, d, 0.16, verde)
  }
}

// Concorde's two bronze fountains flank the existing obelisk. Gilded edges,
// reclining figures and four pairs of inward water jets in each basin.
// https://www.openstreetmap.org/way/72937684
// https://www.openstreetmap.org/way/72937685
export function fountains({ box }: Kit) {
  const bronze = '#254f52',
    water = '#87c2c7'
  for (const x of [-21, 21]) {
    const d = -23
    round(box, x, d, 0.44, 8.23, 1.22, ash)
    round(box, x, d, 1.11, 8.4, 0.31, stone)
    round(box, x, d, 1.32, 7.89, 0.16, water)
    for (const [y, r, h, c] of [
      [2, 2.87, 1.31, bronze],
      [2.67, 2.61, 0.21, gold],
      [3.58, 1.71, 2.86, bronze],
      [4.74, 3.22, 0.58, bronze],
      [5.16, 4.61, 0.46, bronze],
      [5.46, 4.84, 0.14, gold],
      [5.58, 4.49, 0.11, water],
      [6.68, 0.94, 2.44, bronze],
      [7.74, 2.42, 0.51, bronze],
      [8.05, 2.61, 0.17, gold],
      [8.49, 0.72, 0.86, bronze],
      [9.14, 0.42, 0.71, gold],
    ] as const)
      round(box, x, d, y, r, h, c)
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4,
        u = x + 6.85 * Math.cos(a),
        z = d + 6.85 * Math.sin(a)
      box(u, z, 2.17, 0.77, 1.83, 0.81, bronze, -0.57, -a)
      box(u + 0.45 * Math.cos(a), z + 0.45 * Math.sin(a), 3.24, 0.63, 0.64, 0.64, bronze)
      box(u, z, 2.96, 2.18, 0.34, 0.44, gold, 0.46, -a)
      // Water arcs lie in radial planes, with the highest point near the bowl.
      for (let k = 0; k < 4; k++) {
        const r = 6.1 - k * 0.63
        const rise = 1.38 - 0.6 * k
        box(
          x + r * Math.cos(a),
          d + r * Math.sin(a),
          3.89 + 1.38 * k - 0.3 * k * k,
          Math.hypot(0.65, rise),
          0.105,
          0.105,
          water,
          -Math.atan2(rise, 0.63),
          -a,
        )
      }
    }
  }
}

// Turn the complete elevation towards the approach rather than skewing just
// the face. The pivot stays in the same GPX passage. Plants and pedestrians
// outside the structure stay in road coordinates.
export function elevation(box: Box, pivot: number, setback: number, yaw: number, along = 0, scale = 1): Box {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return (u, d, y, w, h, l, colour, lean, turn = 0, shape) => {
    const x = along + scale * (u * c + (d - pivot) * s)
    const z = setback + scale * ((d - pivot) * c - u * s)
    box(x, z, y * scale, w * scale, h * scale, l * scale, colour, lean, turn + yaw, shape)
  }
}

// A different shoreline for Morecambe Bay than the inland water at Grasmere.
// Tidal channels, low marsh, fishing stakes and a pair of boats on the ebb.
// https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/750227/North_West_-_Seascape_character_assessment_report.pdf#page=36
export function sands({ box, prop }: Kit) {
  for (let i = -11; i <= 11; i++) {
    const u = i * 4.5,
      width = 8 + 3.1 * Math.sin(0.63 * i)
    box(u, 7.36 + width / 2, -1.62, 4.76, 1.76, width, '#bba470')
    box(u, 8.25, -1.51, 4.76, 1.88, 3.98, '#8e954f')
    if (i % 2 === 0) prop('gorse', u, 8.2, 0.65, 1, i, -0.59)
    if (i % 3 === 0) box(u, 14 + Math.cos(i) * 2, 1.4, 0.21, 5.25, 0.21, oak, 0.053 * Math.sin(i))
  }
  for (const [x, z, c] of [
    [-12, 32, '#b04b34'],
    [17, 24, '#1c5161'],
  ] as const) {
    box(x, z, -0.75, 9.5, 1.31, 3.36, c)
    box(x, z, 0.11, 10.36, 0.5, 3.93, ivory)
    box(x, z, 0.41, 9.27, 0.13, 3.16, oak)
    box(x - 1, z, 6.45, 0.18, 12.24, 0.17, ash)
    for (let i = 0; i < 13; i++) {
      const w = 4.94 - 0.365 * i
      box(x - 0.8 + w / 2, z, 2.4 + i * 0.77, w, 0.79, 0.09, i > 8 ? c : ivory)
    }
    beam(box, x - 1, 12.19, x - 5, 0.31, z, 0.08, iron)
  }
  for (let i = 0; i < 6; i++) box(6 + i * 3, 40, -0.98, 3.3, 0.52, 8 + 3 * Math.sin(i), '#c9b57e')
}

// Summer lookout on the A4061. The ice-cream van is a regular sight at
// the pull-off above Llyn Fawr.
// https://www.gps-routes.co.uk/routes/home.nsf/RoutesLinksWalks/rhigos-mountain-walking-route
export function rhigos({ box, prop }: Kit) {
  const turquoise = '#31868c'
  for (let j = -6; j <= 6; j++) {
    box(4.6 * j, 12, -0.17, 4.76, 0.49, 15, '#8b8980')
    box(4.6 * j, 19, 0.49, 4.77, 1.34, 0.93, '#776e62')
    box(4.6 * j, 19, 1.24, 4.77, 0.22, 1.07, ash)
    prop('gorse', 4.6 * j, 20.6, 1.07)
  }
  const van = elevation(box, 0, 11, 0.42, 3)
  van(0, 0, 1.57, 8.83, 2.62, 3.46, turquoise)
  van(0, 0, 2.49, 8.78, 1.95, 3.53, ivory)
  van(0, 0, 3.58, 9.01, 0.31, 3.72, turquoise)
  van(-3.3, -1.78, 2.45, 1.65, 1.17, 0.12, glass)
  van(-4.42, 0, 2.45, 0.12, 1.16, 2.92, glass)
  van(0.91, -1.78, 2.34, 4.83, 1.47, 0.15, oak)
  van(0.91, -2, 1.69, 5.1, 0.16, 0.94, ivory)
  for (let i = 0; i < 10; i++) van(-1.36 + i * 0.51, -2.36, 3.17, 0.51, 0.19, 1.5, i % 2 ? ivory : brick)
  for (const s of ends) {
    disc(van, s * 2.88, -1.81, 0.71, 0.65, iron)
    disc(van, s * 2.88, -1.9, 0.71, 0.31, ivory)
  }
  for (let i = 0; i < 4; i++) van(-2.39, 0, 3.92 + i * 0.31, 0.4 + i * 0.24, 0.34, 0.61, gold)
  disc(van, -2.39, -0.06, 5.41, 0.84, '#ee9092')
  disc(van, -2.39, -0.14, 6.14, 0.59, ivory)
  for (let i = 0; i < 6; i++)
    prop(
      i === 2 ? 'fan' : 'walker',
      i * 1.13,
      6.03 + 0.49 * Math.sin(i),
      1,
      i % 2 ? '#b5372f' : '#478764',
      Math.PI,
      0.1,
    )
  for (const u of [-15, -9, 16, 24]) prop('bench', u, 16, 1.06, 1, Math.PI, 0.1)
  prop('car', -20, 10, 1.05, '#354771', Math.PI / 2, 0.12)
}

// Redon marina. Floating pontoons end at the canal instead of stretching
// to the road. The mooring basin is on the riders' right.
// https://www.openstreetmap.org/way/174335598
export function redon({ box, prop }: Kit) {
  for (let j = -5; j <= 5; j++) {
    box(j * 7.4, 11, -0.59, 7.57, 0.96, 2.33, oak)
    box(j * 7.4, 10.14, 0.42, 0.29, 3.1, 0.29, iron)
    box(j * 7.4, 10.14, 1.88, 0.41, 0.38, 0.43, ivory)
  }
  for (let i = -2; i <= 2; i++) {
    const x = i * 14.77,
      tint = ['#28647f', '#ae573d', copper][(i + 2) % 3]
    box(x - 5.73, 22, -0.57, 1.29, 0.89, 20, ash)
    box(x, 22, -0.51, 5.68, 1.54, 16.75, tint)
    box(x, 22, 0.27, 6.1, 0.5, 17.42, ivory)
    box(x, 14.04, 0.04, 4.58, 1.16, 3.45, tint)
    box(x, 22, 1.34, 4.36, 2.07, 8.57, ivory)
    for (const s of ends) {
      for (let j = -1; j <= 1; j++) box(x + 2.21 * s, 22 + j * 2.58, 1.63, 0.13, 0.98, 2.21, glass)
      box(x + 1.14 * s, 17.66, 1.58, 1.96, 1.08, 0.14, glass)
    }
    box(x, 22, 2.48, 4.84, 0.26, 9.04, tint)
    box(x, 25, 7.14, 0.21, 11.38, 0.21, slate)
    box(x + 1.02, 25, 12.16, 2.05, 1.12, 0.09, i % 2 ? '#c94e36' : gold)
    for (const s of ends) beam(box, x, 12, x + s * 2.63, 0.57, 25, 0.07, iron)
  }
  for (let i = -5; i <= 5; i++) {
    const x = i * 9
    box(x, 48, -1.22, 9.31, 4.41, 16, ash)
    prop(i % 2 ? 'house' : 'casa-tall', x, 48, 1.13, 1, 0, 0.92)
  }
}

// The low multi-arch stone bridge in the view along the Loire at Nevers.
// Masonry sits below the parapet and leaves daylight through every arch.
export function loireBridge({ box, prop }: Kit) {
  const span = elevation(box, 0, 31, 0.41, 1)
  for (let i = -5; i <= 5; i++) {
    const x = i * 8.46,
      top = 5.8 - 0.063 * i * i
    span(x, 0, 1.23, 1.72, 6.9, 5.87, '#b5a485')
    span(x, -3.15, 0.64, 2.35, 4.09, 1.83, '#a59880')
    span(x, -3.17, 2.75, 2.55, 0.38, 1.99, stone)
    if (i === 5) continue
    const next = 5.8 - 0.063 * (i + 1) ** 2
    beam(span, x - 0.14, top, x + 8.6, next, 0, 1.13, stone, 5.98)
    beam(span, x - 0.14, top + 0.69, x + 8.6, next + 0.69, -2.9, 0.43, ivory, 0.41)
    for (const s of ends) {
      const u = x + 4.23 + s * 3.68
      beam(span, u, 2.31, u - 1.11 * s, top - 1.04, 0, 1.18, stone, 5.62)
      beam(span, u - 1.11 * s, top - 1.04, x + 4.23, top - 0.33, 0, 1.02, stone, 5.62)
    }
  }
  for (const s of ends) {
    span(s * 45, 0, -0.28, 7.35, 9.65, 10, ash)
    for (let j = -1; j <= 1; j++) prop('poplar', s * 44 + j * 2.61, 31 - s * 17, 1.09, 1, 0, 3.69)
  }
}

// A break in the Jura conifers, with sawn ends visible from the bend and
// an interpretation panel beside the pass sign.
export function berthiand({ box, prop }: Kit) {
  const shelter = elevation(box, 0, 12.6, 0.69, 3)
  for (const s of ends) {
    shelter(2.74 * s, 0, 2.41, 0.33, 5.21, 0.34, oak)
    beam(shelter, 0, 6.04, 3.92 * s, 4.77, 0, 0.38, slate, 2.93)
  }
  shelter(0, 0, 2.83, 5.48, 3.41, 0.31, oak)
  shelter(0, -0.17, 2.83, 4.98, 2.81, 0.11, ivory)
  shelter(0, -0.25, 2.71, 4.59, 2.24, 0.11, '#639272')
  for (let j = -2; j <= 2; j++)
    beam(
      shelter,
      j * 0.83 - 0.39,
      2.8 + 0.65 * Math.sin(j - 0.5),
      j * 0.83 + 0.42,
      2.8 + 0.65 * Math.sin(j + 0.5),
      -0.35,
      0.15,
      '#ecd976',
    )
  for (let j = 0; j < 3; j++)
    for (let k = 0; k < 5 - j; k++) {
      const x = -19 + k * 0.97 + j * 0.49,
        y = 0.5 + j * 0.84
      box(x, 15, y, 0.85, 0.85, 9.83, oak)
      box(x, 10.04, y, 0.72, 0.72, 0.17, '#d7ad72', 0.14 * j)
      box(x, 9.91, y, 0.36, 0.33, 0.13, '#b98b52')
    }
  for (let i = -5; i <= 5; i++) {
    prop('spruce', i * 6.16, 24 + 2 * Math.cos(i), 1.25 + 0.3 * Math.sin(i))
    prop('shrub', i * 6.32, 21, 0.93)
  }
  prop('walker', 6, 8.2, 1, '#b95832')
  prop('bench', -5, 10)
}

// A mobile copper still and oak casks in a vineyard work yard, inspired
// by the distilling equipment in the Eauze area. https://www.lagajan.com/visites
export function eauze({ box, prop }: Kit) {
  const brass = '#cd743c'
  for (const s of ends)
    for (let i = 0; i < 5; i++) {
      const z = 8 + i * 4
      box(31 * s, z, 0.96, 33, 0.98, 0.89, i % 2 ? '#799238' : '#697a3a')
      for (let j = 0; j < 6; j++) box((15.5 + j * 6.07) * s, z, 0.94, 0.18, 2.15, 0.18, oak)
    }
  prop('bastide', -1, 28, 1.86)
  prop('holm-oak', -13, 25, 1.54)
  const still = elevation(box, 0, 13, 0.44, 2)
  still(0, 0, 1.37, 9.36, 0.67, 3.52, '#823920')
  for (const s of ends) {
    disc(still, s * 3, -1.81, 0.97, 0.94, iron)
    disc(still, s * 3, -1.91, 0.97, 0.71, brick)
    disc(still, s * 3, -2, 0.97, 0.27, gold)
  }
  for (const [u, h] of [
    [-2.44, 6],
    [1.24, 4],
  ]) {
    round(still, u, 0, 1.57 + h / 2, 1.55, h, brass)
    for (let j = 0; j < 4; j++) round(still, u, 0, 1.91 + j * h * 0.29, 1.59, 0.18, gold)
    round(still, u, 0, h + 1.7, 1.29, 0.64, brass)
    round(still, u, 0, h + 2.19, 0.84, 0.59, gold)
  }
  beam(still, -2.44, 8.34, -2.44, 9.78, 0, 0.47, brass)
  beam(still, -2.44, 9.78, 1.24, 8.39, 0, 0.47, brass)
  beam(still, 1.24, 8.39, 1.24, 6.13, 0, 0.47, brass)
  for (const u of [-9, -6.76, 10]) {
    round(box, u, 11, 1.19, 1, 2.45, oak)
    for (const y of [0.37, 1.33, 2.14]) round(box, u, 11, y, 1.05, 0.14, iron)
  }
  prop('walker', 4, 8)
}
