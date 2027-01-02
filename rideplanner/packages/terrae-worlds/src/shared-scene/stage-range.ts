import * as THREE from 'three'
import type { Season } from '@terrae/engine/simulation'
import type { Landmark } from './landmark-models'

// Hand-drawn crest lines in model metres, from the left shoulder to the
// right. These are skyline studies, not elevation data. Keep separate
// profiles even where two stages share the same landscape preset.
interface Crest {
  line: number[]
  width: number
  rock: string
  shade: string
  snow: number
  seed: number
}
const summits: Partial<Record<Landmark, Crest>> = {
  // Carnia. Long grassy shoulders and broken pale ribs below the crest.
  'gt-zoncolan': {
    line: [
      24, 92, 138, 182, 154, 196, 242, 306, 288, 238, 269, 253, 311, 339, 428, 399, 420, 332, 328, 247, 216, 231, 141,
      100, 24,
    ],
    width: 686,
    rock: '#d3b9a2',
    shade: '#574f63',
    snow: 392,
    seed: 33,
  },
  // The deep notch between the pair of dark summits above the Ossau valley.
  'gt-laruns': {
    line: [
      18, 94, 105, 159, 171, 210, 202, 233, 324, 393, 401, 352, 331, 402, 484, 475, 498, 482, 429, 272, 228, 175, 160,
      103, 23,
    ],
    width: 573,
    rock: '#aea197',
    shade: '#373a54',
    snow: 448,
    seed: 6,
  },
  // Broken steps and steep buttresses in the limestone above the plateau.
  'gt-bobbio': {
    line: [
      36, 111, 135, 166, 224, 237, 325, 318, 336, 290, 282, 353, 307, 314, 418, 426, 385, 353, 364, 317, 239, 178, 155,
      89, 29,
    ],
    width: 566,
    rock: '#d7c1ae',
    shade: '#525263',
    snow: 417,
    seed: 18,
  },
  // Brenta. Separated spires, high saddles and a warm, flat-topped bastion.
  'gt-campiglio': {
    line: [
      29, 116, 188, 200, 254, 380, 396, 377, 295, 307, 472, 483, 480, 454, 353, 321, 428, 312, 358, 287, 323, 194, 163,
      91, 21,
    ],
    width: 488,
    rock: '#e5bfa2',
    shade: '#655473',
    snow: 420,
    seed: 11,
  },
  // Beaufortain. Serrated rock gives way to a high, pale snow dome.
  'gt-saisies': {
    line: [
      32, 94, 116, 223, 174, 291, 228, 253, 238, 292, 302, 372, 403, 432, 442, 413, 357, 362, 243, 302, 254, 193, 142,
      88, 26,
    ],
    width: 651,
    rock: '#c4b8af',
    shade: '#454960',
    snow: 304,
    seed: 98,
  },
  'gt-sallanches': {
    line: [
      32, 115, 152, 250, 231, 348, 432, 399, 473, 463, 481, 475, 440, 358, 379, 322, 268, 354, 253, 290, 192, 209, 127,
      83, 23,
    ],
    width: 712,
    rock: '#b5acb6',
    shade: '#41455c',
    snow: 235,
    seed: 46,
  },
  'gt-portet': {
    line: [
      29, 90, 137, 231, 211, 289, 273, 308, 361, 376, 323, 311, 370, 422, 477, 418, 376, 314, 257, 235, 291, 225, 164,
      92, 27,
    ],
    width: 688,
    rock: '#b7a593',
    shade: '#4c4a60',
    snow: 394,
    seed: 81,
  },
  'gt-aprica': {
    line: [
      26, 101, 186, 174, 232, 247, 314, 348, 313, 365, 442, 455, 397, 356, 383, 287, 314, 389, 357, 271, 241, 208, 156,
      95, 21,
    ],
    width: 723,
    rock: '#b5a99f',
    shade: '#424455',
    snow: 326,
    seed: 69,
  },
}

// Low passes use long folded hills in place of the generic ice pinnacles.
// Ordinates are in the same model space as the high ridges above.
function upland(seed: number, width: number, rock: string, shade: string, line: number[], snow = 514): Crest {
  return { seed, width, rock, shade, line, snow }
}
// Fixed landmarks across a bay or valley. Define the view by a fraction
// of the ridden course and metre offsets in the road frame. A longer day
// changes when the landmark appears, never its proportions or its size.
interface Outlook {
  station: number
  forward: number
  lateral: number
  scale: number
  seaLevel?: boolean
}
export const outlooks: Partial<Record<Landmark, Outlook>> = {
  'gt-napoli': { station: 0.65, forward: 2150, lateral: -830, scale: 1.54, seaLevel: true },
  'gt-koper': { station: 0.32, forward: 1500, lateral: -580, scale: 1.35, seaLevel: true },
  'gt-miramare': { station: 0.537, forward: 1660, lateral: 680, scale: 1.08, seaLevel: true },
  'gt-carlisle': { station: 0.525, forward: 1590, lateral: -572, scale: 1.21 },
  'gt-mersey': { station: 0.184, forward: 1820, lateral: -535, scale: 1.12 },
  'gt-cardiff': { station: 0.536, forward: 1520, lateral: -530, scale: 1.27 },
}

const uplands: Partial<Record<Landmark, Crest>> = {
  // The second ridge beyond the Tourmalet saddle. Broad slate
  // shoulders with a shallow notch above the pastures of La Mongie.
  'gt-portet': upland(
    82, 1020, '#9ba07f', '#485b61',
    [16, 97, 158, 232, 261, 257, 308, 344, 335, 299, 249, 253, 211, 199, 242, 263, 307, 287, 274, 242, 191, 176, 113, 46, 9],
    398,
  ),
  // Vesuvius from the waterfront. Separate the broken shoulder of Somma
  // from the steeper cone and keep the shallow crater lip in silhouette.
  'gt-napoli': upland(
    15, 1070, '#988284', '#52465d',
    [4, 25, 50, 93, 150, 203, 280, 341, 416, 408, 424, 341, 260, 210, 218, 243, 264, 259, 202, 173, 132, 85, 49, 19, 4],
    590,
  ),
  // Layered Istrian headland, falling in steps towards the Adriatic.
  'gt-koper': upland(
    64, 1120, '#afb273', '#35676a',
    [3, 25, 55, 60, 109, 123, 108, 159, 177, 152, 157, 125, 97, 88, 85, 49, 31, 23, 4],
  ),
  // A pale karst shelf with short drops and a low seaward spur.
  'gt-miramare': upland(
    85, 1110, '#dbcca6', '#576962',
    [3, 47, 98, 125, 125, 139, 128, 183, 199, 186, 189, 195, 188, 132, 117, 71, 23, 6],
  ),
  // Rounded heather moors of the Borders, cut by a broad saddle.
  'gt-carlisle': upland(
    18, 1230, '#a08a78', '#52586a',
    [7, 51, 108, 146, 174, 193, 188, 155, 117, 110, 117, 148, 166, 157, 118, 93, 79, 45, 9],
  ),
  // A rocky Lakeland ridge with two subsidiary summits and a steep gill.
  'gt-mersey': upland(
    67, 1100, '#aa9e7a', '#415857',
    [10, 63, 135, 174, 239, 221, 175, 192, 254, 303, 320, 291, 316, 257, 185, 157, 163, 133, 71, 12],
    455,
  ),
  // Two flat-topped breaks in the long green scarp above the Welsh valleys.
  'gt-cardiff': upland(
    35, 1080, '#a7af5f', '#375c55',
    [5, 36, 76, 123, 142, 194, 215, 213, 178, 133, 129, 152, 217, 229, 232, 214, 141, 107, 76, 35, 10],
    497,
  ),
  // The long shoulder above Sassotetto, grassy saddles and a pale rocky crown.
  'gt-sibillini': upland(
    21,
    790,
    '#d0c493',
    '#5e664f',
    [20, 82, 145, 176, 224, 210, 187, 190, 224, 281, 307, 323, 312, 275, 252, 268, 203, 122, 24],
    374,
  ),
  // A limestone cornice, descending in low steps on the Rhône side.
  'gt-colombier': upland(
    7,
    805,
    '#c7c7b1',
    '#355d55',
    [20, 67, 133, 203, 239, 274, 278, 289, 262, 254, 213, 201, 187, 138, 131, 75, 18],
    362,
  ),
  'gt-campo': upland(
    53,
    740,
    '#d6c6ab',
    '#565763',
    [20, 103, 166, 224, 211, 291, 345, 352, 335, 320, 333, 292, 279, 204, 223, 174, 113, 28],
    378,
  ),
  'gt-livata': upland(
    28,
    908,
    '#b4b18a',
    '#3d6552',
    [16, 82, 114, 169, 211, 234, 242, 219, 207, 169, 157, 184, 197, 173, 104, 75, 19],
    407,
  ),
  'gt-due-santi': upland(
    32,
    815,
    '#87997a',
    '#335957',
    [20, 116, 132, 205, 196, 211, 179, 164, 203, 222, 266, 242, 209, 187, 121, 124, 20],
    399,
  ),
  'gt-canova': upland(
    11,
    764,
    '#c1bc9a',
    '#4a6863',
    [21, 66, 119, 164, 202, 223, 265, 261, 274, 262, 230, 188, 121, 96, 23],
    392,
  ),
  'gt-norcia': upland(
    17,
    876,
    '#b1aa77',
    '#53604b',
    [14, 84, 145, 212, 214, 238, 270, 258, 233, 196, 143, 132, 173, 157, 85, 14],
    390,
  ),
  'gt-mugello': upland(
    30,
    1040,
    '#a69b65',
    '#486343',
    [12, 52, 94, 109, 116, 139, 145, 121, 116, 90, 93, 128, 124, 82, 40, 12],
  ),
  'gt-veneto': upland(
    45,
    815,
    '#89a164',
    '#36594c',
    [12, 54, 104, 186, 154, 95, 85, 103, 180, 228, 175, 124, 86, 66, 88, 44, 12],
  ),
  'gt-forge': upland(26, 960, '#a99767', '#4b6552', [12, 52, 103, 122, 109, 84, 78, 100, 119, 129, 111, 91, 36, 13]),
}

// The high passes have two ridge lines. A broad, more distant divide
// shows through gaps in the foreground crags. Each of its 24 spans
// needs just one column of faces at this distance.
const divides: Partial<Record<Landmark, Crest>> = {
  'gt-aprica': upland(122, 1140, '#acb5c1', '#465674',
    [22, 127, 201, 246, 280, 318, 301, 399, 420, 411, 482, 493, 458, 412, 389, 326, 310, 367, 410, 431, 382, 306, 206, 113, 16], 404),
  'gt-zoncolan': upland(130, 1020, '#c6b7b0', '#54566e',
    [28, 99, 114, 173, 206, 214, 297, 327, 282, 325, 280, 243, 244, 317, 359, 373, 329, 289, 307, 271, 222, 129, 116, 87, 22], 362),
  'gt-laruns': upland(134, 1160, '#a7a29a', '#414d67',
    [23, 70, 87, 161, 197, 194, 242, 278, 316, 338, 308, 236, 208, 257, 272, 354, 406, 367, 349, 279, 235, 138, 146, 97, 21], 389),
  'gt-bobbio': upland(145, 1050, '#c9b9ae', '#545770',
    [18, 107, 146, 177, 229, 228, 283, 261, 296, 323, 301, 305, 269, 335, 342, 325, 277, 206, 249, 243, 193, 176, 120, 71, 19], 362),
  'gt-campiglio': upland(150, 1060, '#d6bcac', '#605771',
    [22, 102, 117, 204, 215, 308, 322, 304, 256, 361, 377, 351, 414, 403, 416, 332, 265, 290, 341, 303, 177, 162, 83, 75, 17], 378),
  'gt-saisies': upland(158, 1180, '#b7b1b5', '#535974',
    [24, 76, 158, 174, 202, 279, 260, 302, 336, 312, 324, 311, 358, 386, 389, 435, 460, 466, 434, 378, 241, 238, 121, 105, 17], 302),
  'gt-sallanches': upland(166, 1120, '#b8afba', '#494f72',
    [31, 123, 184, 251, 278, 366, 333, 386, 440, 477, 488, 472, 440, 384, 368, 386, 308, 339, 261, 241, 266, 176, 143, 92, 26], 263),
}

// Glacial valleys have two separate ridges. Preserve the original footprint
// for the terrain probes on either side of the road. The near wall has two
// horns above the glacier. Beyond it the divide rises to a broader dome.
const needles = upland(191, 748, '#bcb1ac', '#383f59', [
  16, 104, 189, 210, 345, 420, 562, 580, 532, 658, 785, 721, 746, 597, 550, 574, 624,
  647, 640, 684, 739, 816, 764, 682, 584, 601, 529, 425, 463, 359, 267, 124, 16,
], 553)
const iceDivide = upland(249, 640, '#a9adc0', '#485878', [
  11, 144, 234, 330, 456, 408, 532, 617, 691, 685, 721, 768, 781, 733, 674, 519, 567, 516, 646, 492, 421, 318, 202, 92, 12,
], 479)

export function glacialRange(shape: 'aiguilles' | 'snowrange', season: Season) {
  return sculpt(shape === 'aiguilles' ? needles : iceDivide, season, false, shape === 'snowrange')
}

// Centre line of the tongue on the valley side. The width tapers towards
// the terminal moraine. Keep the bed and its blue paint on the same curve.
function iceChannel(x: number, z: number) {
  const centre = 39 - .17 * z - 53 * Math.sin(z * .009)
  const width = 128 - .18 * z
  return (1 - THREE.MathUtils.smoothstep(Math.abs(x - centre), width * .39, width))
    * THREE.MathUtils.smoothstep(z, -124, -35) * (1 - THREE.MathUtils.smoothstep(z, 303, 375))
}

export function distantRange(key: Landmark, season: Season) {
  const shape = divides[key]
  if (shape) return sculpt(shape, season, false, true)
}

export function foothillRange(key: Landmark, season: Season) {
  const shape = uplands[key]
  if (shape) return sculpt(shape, season, true)
}

// Closed on both slopes so the same buttresses remain visible through
// switchbacks. Each column fans out from the crest, with a second break
// in slope at the foot of the cliff. No camera-facing geometry.
export function stageRange(key: Landmark, season: Season) {
  const shape = summits[key]
  if (shape) return sculpt(shape, season, false)
}

function sculpt(shape: Crest, season: Season, rolling: boolean, distant = false) {
  const { line, width, rock, shade, snow, seed } = shape
  const glacial = shape === needles || shape === iceDivide
  const gulf = shape === uplands['gt-napoli']
  const villages = gulf ? [4, 6, 8, 11, 12, 16] : []
  // Keep the new horizons under 4,000 vertices, including the coast.
  // The detailed crater line already contains each break in slope.
  const subdivisions = gulf || distant ? 1 : rolling && line.length > 19 ? 2 : 3
  const columns = (line.length - 1) * subdivisions
  const levels = shape === needles ? [0, .076, .18, .32, .48, .63, .81, 1]
    : gulf ? [0, 0.11, 0.23, 0.36, 0.53, 0.68, 0.86, 1] : [0, 0.082, 0.22, 0.39, 0.51, 0.68, 1]
  // Six separate groups of eight houses, four walls and a flat roof.
  const count = columns * (levels.length - 1) * 4 + villages.length * 8 * 10
  const xyz = new Float32Array(count * 9)
  // The mesher passes the same point to every triangle sharing a corner.
  // Keep the two sides of the crest separate. At a sharp break in the
  // rock start a fresh vertex instead of shading across the fold.
  const index = rolling ? null : new Uint16Array(count * 3)
  const corners = new Map<THREE.Vector3, number>()
  const normals = new Float32Array(index ? xyz.length : 0)
  const weights = new Uint8Array(index ? index.length : 0)
  let vertices = 0
  function corner(p: THREE.Vector3, n: THREE.Vector3, i: number) {
    if (!index) {
      p.toArray(xyz, i * 3)
      return
    }
    let v = corners.get(p)
    if (v !== undefined) {
      const j = v * 3
      if (normals[j] * n.x + normals[j + 1] * n.y + normals[j + 2] * n.z < .46) v = undefined
    }
    if (v === undefined) {
      v = vertices++
      p.toArray(xyz, v * 3)
      corners.set(p, v)
      n.toArray(normals, v * 3)
    }
    index[i] = v
    weights[v]++
  }
  const tint = new Float32Array(count * 3)
  const drifts = new Float32Array(count)
  const stone = new THREE.Color(rock),
    dark = new THREE.Color(shade)
  const meadow = new THREE.Color(rolling ? rock : '#a6a354'),
    wood = new THREE.Color('#2e5548')
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    pigment = new THREE.Color()
  const fissure = new THREE.Color('#4175a0'), frost = new THREE.Color('#d3f0fb'), glacier = new THREE.Color()
  let faces = 0, valleySide = false
  function face(p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, masonry?: string) {
    const n = a.subVectors(q, p).cross(b.subVectors(r, p)).normalize()
    const y = (p.y + q.y + r.y) / 3
    const x = (p.x + q.x + r.x) / 3
    const bank = Math.sin(0.042 * x + 0.018 * y + seed) * 0.5 + Math.cos(0.065 * x - 0.023 * y) * 0.5
    const ribs = THREE.MathUtils.clamp(0.53 + 0.32 * n.x + 0.23 * bank, 0, 1)
    const slope = THREE.MathUtils.smoothstep(n.y, 0.09, 0.64)
    const treeline = THREE.MathUtils.smoothstep(y + 47 * bank, 20, rolling ? 285 : 198)
    pigment.copy(dark).lerp(stone, ribs)
    if (y < (rolling ? 289 : 201)) {
      const pasture = (0.55 + 0.34 * bank + 0.11 * n.x) * slope
      pigment.lerp(wood, (1 - treeline) * 0.89).lerp(meadow, (1 - treeline) * pasture)
    }
    pigment.multiplyScalar(0.84 + 0.23 * slope + 0.08 * Math.sin(y * 0.14 + x * 0.019))
    if (gulf && y < 138) pigment.lerp(wood, 0.38 + 0.31 * bank)
    if (masonry) pigment.set(masonry).multiplyScalar(0.86 + n.y * 0.21 - n.x * 0.23)
    // Snow holds on ledges and runs down shaded gullies. Exposed
    // vertical rock remains visible even on a winter ride.
    drifts[faces] = masonry ? -Infinity : y + 88 * slope + 36 * bank - 83 * ribs
    if (glacial) {
      // Banked snow in the gullies, granite ribs on the exposed faces.
      // Blue cross beds alternate with sunlit lip edges in the icefall.
      const z = (p.z + q.z + r.z) / 3
      const channel = shape === needles && valleySide ? iceChannel(x, z) : 0
      const shelf = .5 + .5 * Math.sin(z * .069 + x * .014)
      const snowBed = y + 145 * slope - 133 * ribs + 61 * bank
      pigment.lerp(glacier.copy(fissure).lerp(frost, .23 + shelf * .7), channel)
      // Use the exposed blue of the glacier itself below the seasonal cap.
      drifts[faces] = snowBed - channel * 180
    }
    pigment.toArray(tint, faces * 3)
    const j = faces++ * 3
    corner(p, n, j)
    corner(q, n, j + 1)
    corner(r, n, j + 2)
  }

  // The waterfront of the Bay of Naples follows the volcanic apron.
  // Sink each roof block into the same sampled face. Bake them into the
  // relief so the towns and volcano share a draw, culling and fog.
  function waterfront(left: THREE.Vector3, right: THREE.Vector3, row: number) {
    for (let j = 0; j < 8; j++) {
      const t = (j + 0.5) / 8
      const { x, y, z } = left.clone().lerp(right, t)
      const w = 6 + 2 * Math.sin(row + j * 7.3)
      const front = z + 4 + Math.sin(j * row) * 3
      const h = y + 8 + 5 * Math.cos(j * 2.4 + row)
      const base = [
        new THREE.Vector3(x - w, h, front),
        new THREE.Vector3(x + w, h, front),
        new THREE.Vector3(x + w, h, front - 16),
        new THREE.Vector3(x - w, h, front - 16),
      ]
      const wall = ['#fff0c4', '#d2aa84', '#dfc7a6', '#fff6db'][(row + j) % 4]
      for (let i = 0; i < 4; i++) {
        const near = base[i], next = base[(i + 1) % 4]
        const foot = near.clone().setY(-60)
        face(foot, next.clone().setY(-60), next, wall)
        face(foot, next, near, wall)
      }
      face(base[0], base[1], base[2], '#b46851')
      face(base[0], base[2], base[3], '#b46851')
    }
  }

  for (const sign of [-1, 1]) {
    valleySide = sign === 1
    let last: THREE.Vector3[] = []
    for (let i = 0; i <= columns; i++) {
      const u = (2 * i) / columns - 1
      const k = Math.floor(i / subdivisions)
      const top =
        i % subdivisions
          ? THREE.MathUtils.lerp(line[k], line[k + 1], (i % subdivisions) / subdivisions) + Math.sin(i * 1.65 + seed) * (rolling ? 3 : 15)
          : line[k]
      const spine = Math.sin(i * 0.27 + seed) * 33 + Math.cos(i * 0.77) * 12
      const spur = Math.sin(i * 1.62 + seed) * 0.52 + Math.sin(i * 0.48 + sign) * 0.48
      const row = levels.map((t, j) => {
        const edge = 1 - u * u
        const lip = rolling ? 0 : j === 4 ? 0.14 : j === 1 ? 0.046 : 0
        const tilt = 39 * Math.sin(i * 0.184 + seed) + 42 * sign
        const bend = Math.sin(i * 3.1 + sign * j * 1.38)
        const x = width * u * (0.81 + 0.19 * t) + edge * t * (tilt + 6 * bend)
        if (glacial) {
          // A curving crest above fluted buttresses. Pull the front face
          // into a glacial trough, flatten the floor and lift both banks.
          // All displacement dies at the toe and at the two ends of the wall.
          const envelope = edge * Math.sin(Math.PI * t)
          const ridge = spine - 91 * edge
          const depth = THREE.MathUtils.lerp(ridge, sign * 420, t)
            + sign * envelope * (46 * spur + 15 * bend)
          const flow = sign > 0 ? iceChannel(x, depth) : 0
          const lipHeight = 32 * Math.sin(2.4 * i + t * 5 + seed) + 52 * spur + 17 * bend
          const wall = THREE.MathUtils.lerp(top, -40, t) + envelope * lipHeight
          const bed = (380 - depth) * 1.07 + 13 * Math.sin(.042 * depth + .009 * x)
          const carve = shape === needles ? flow * Math.min(1, t * 8) : 0
          return new THREE.Vector3(x, THREE.MathUtils.lerp(wall, bed, carve), depth)
        }
        const z = spine * (1 - t) + sign * edge * (242 * t + (lip * 148 + spur * 31 + 22 * bend) * Math.min(1, 4 * t))
        if (gulf) {
          // A shallow wooded skirt and a continuous shelf under the town.
          const apron = Math.max(8, top * 0.11 + 4 * spur)
          const dz = sign * edge * (460 * t + 11 * spur * Math.min(1, t * 5))
          const h = t <= 0.68
            ? THREE.MathUtils.lerp(top, apron, t / 0.68)
            : t < 1 ? 4 : -246
          return new THREE.Vector3(x, h, spine * (1 - t) + dz)
        }
        const foot = rolling ? 0.21 * top + 8 * spur : 107 + 31 * spur
        const h =
          t <= 0.68
            ? THREE.MathUtils.lerp(top, Math.min(top - 66, foot), t / 0.68)
            : THREE.MathUtils.lerp(Math.min(top - 66, foot), -246, (t - 0.68) / 0.32)
        return new THREE.Vector3(x, h + edge * (rolling ? 4 : 17) * bend * Math.min(t * 6, 1), z)
      })
      if (sign === 1 && villages.includes(i)) waterfront(last[5], row[5], i)
      if (i) {
        for (let j = 1; j < levels.length; j++) {
          const left = sign < 0 ? last : row,
            right = sign < 0 ? row : last
          if ((i + j) % 2) {
            face(left[j - 1], right[j - 1], left[j])
            face(left[j], right[j - 1], right[j])
          } else {
            face(left[j - 1], right[j - 1], right[j])
            face(left[j - 1], right[j], left[j])
          }
        }
      }
      last = row
    }
  }

  const geometry = new THREE.BufferGeometry()
  const points = index ? xyz.slice(0, vertices * 3) : xyz
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3))
  if (index) geometry.setIndex(new THREE.BufferAttribute(index, 1))
  const rgb = new THREE.BufferAttribute(new Float32Array(points.length), 3)
  geometry.setAttribute('color', rgb)
  geometry.computeVertexNormals()
  const ice = new THREE.Color('#eaf3ff')
  function repaint(next: Season) {
    const threshold = snow - (next === 'winter' ? 234 : next === 'spring' ? 84 : next === 'autumn' ? 28 : 0)
    // Blend snow and pigment only between faces on the same spur.
    if (index) rgb.array.fill(0)
    for (let i = 0; i < faces; i++) {
      pigment.fromArray(tint, i * 3).lerp(ice, THREE.MathUtils.smoothstep(drifts[i], threshold - 24, threshold + 30))
      if (!index) {
        for (let j = 0; j < 3; j++) pigment.toArray(rgb.array, i * 9 + j * 3)
        continue
      }
      for (let j = 3 * i; j < 3 * i + 3; j++) {
        const v = index[j]
        const base = 3 * v
        const weight = 1 / weights[v]
        rgb.array[base] += pigment.r * weight
        rgb.array[base + 1] += pigment.g * weight
        rgb.array[base + 2] += pigment.b * weight
      }
    }
    rgb.needsUpdate = true
  }
  repaint(season)
  return { geometry, repaint }
}
