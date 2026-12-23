import { vinePose } from '@terrae/engine/scene-kit'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import type { OpenWorldApi, OpenWorldShape } from './open-world-landscape'

type Tile = Pick<OpenWorldApi, 'w' | 'H' | 'prop'>
const vines = ['#385f2a', '#50782e', '#496e29', '#588039']
// Each parcel starts with a headland (the first two points). The last
// vector runs up the slope from it, shared by every row in the parcel.
const vineyards = [
  [-5560, 847, -5670, 856, 24, -65],
  [-5696, 855, -5825, 822, 11, -60],
  [-5883, 820, -6038, 845, -36, -86],
  [-6068, 850, -6205, 768, -49, -93],
  [-6230, 755, -6378, 711, -42, -101],
  [-6411, 702, -6544, 702, -19, -108],
  [-6595, 704, -6728, 692, -38, -111],
  [-6785, 672, -6893, 644, 17, -83],
  // Across the road, leave gaps for the stone walls and farm tracks.
  [-5610, 877, -5730, 860, -20, 72],
  [-5780, 844, -5884, 833, 7, 64],
  [-5960, 869, -6114, 858, -31, 66],
  [-6140, 832, -6231, 764, -51, 82],
  [-6274, 746, -6457, 724, -20, 66],
  [-6490, 723, -6670, 718, -60, 98],
  [-6710, 713, -6840, 674, -75, 96],
  // The upper bend and the smaller plots below the belvédère.
  [-6908, 648, -6967, 591, -63, 54],
  [-6981, 572, -6968, 514, -72, -15],
  [-6950, 552, -6940, 503, 94, 2],
  [-6925, 454, -6815, 450, -23, -55],
  [-6871, 461, -6806, 468, -5, 16],
  [-6795, 468, -6742, 476, -1, 9],
  [-6729, 479, -6618, 481.8, -0.5, 5.6],
  [-6336, 549, -6175, 581, 30, -85],
  [-6220, 639, -6116, 689, 36, -52],
]

const stone = ['#ecd2ab', '#efbe98', '#fff2cd', '#dabb97']

export function revermontTile(x0: number, z0: number, size: number, { w, H, prop }: Tile) {
  if (x0 > -5400 || x0 + size < -7100) return
  const owns = (x: number, z: number) => x >= x0 && x < x0 + size && z >= z0 && z < z0 + size
  const at = (shape: OpenWorldShape, x: number, z: number, yaw: number, k = 1, ink = '#ffffff') => {
    if (owns(x, z)) prop(shape, x, H(x, z) - 0.08, z, k, k, k, ink, yaw)
  }
  const t = w.roads.get('vignoble')!.track
  const street = (s: number, side: number, shape: OpenWorldShape, k = 1, ink = '#ffffff') => {
    const p = trackAt(t, s)
    const [dx, dz] = tangentAt(t, s)
    at(shape, p.x - dz * side, p.z + dx * side, Math.atan2(-dz, dx) + (side > 0 ? Math.PI : 0), k, ink)
  }
  const copse = (cx: number, cz: number, n: number, radius: number, spruce = false) => {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + cx,
        r = radius * Math.sqrt(i / n)
      const x = cx + r * Math.cos(a),
        z = cz + r * Math.sin(a)
      if (!owns(x, z) || w.roadNear(x, z).d < 12) continue
      // Keep trunks off the exposed limestone under Château-Chalon.
      if (z > 0 && Math.hypot(H(x + 2, z) - H(x - 2, z), H(x, z + 2) - H(x, z - 2)) > 1.5) continue
      const k = 0.74 + 0.36 * Math.cos(i * 2.7 + cz)
      const evergreen = spruce ? i % 4 !== 0 : i % 5 === 0
      prop(
        evergreen ? 'fir' : 'beech',
        x,
        H(x, z) - 0.48,
        z,
        k,
        k * 1.14,
        k,
        evergreen ? '#395743' : i % 2 ? '#78803c' : '#576e37',
        a,
      )
    }
  }
  const wall = (from: number, to: number, side: number) => {
    const end = (s: number) => {
      const p = trackAt(t, s)
      const [dx, dz] = tangentAt(t, s)
      return { x: p.x - dz * side, z: p.z + dx * side }
    }
    for (let s = from; s < to; s += 4) {
      const a = end(s),
        b = end(s + 4)
      const x = (a.x + b.x) / 2,
        z = (a.z + b.z) / 2
      if (!owns(x, z)) continue
      const d = Math.hypot(b.x - a.x, b.z - a.z)
      const ya = H(a.x, a.z),
        yb = H(b.x, b.z)
      prop(
        'fell-wall',
        x,
        (ya + yb) / 2 - 0.06,
        z,
        d / 4,
        0.76,
        0.9,
        '#e8d5af',
        Math.atan2(a.z - b.z, b.x - a.x),
        Math.atan2(yb - ya, d),
      )
    }
  }

  if (z0 < 960 && z0 + size > 130) {
    for (const [ax, az, bx, bz, dx, dz] of vineyards) {
      if (Math.min(ax, bx) + Math.min(dx, 0) >= x0 + size || Math.max(ax, bx) + Math.max(dx, 0) < x0 ||
          Math.min(az, bz) + Math.min(dz, 0) >= z0 + size || Math.max(az, bz) + Math.max(dz, 0) < z0) continue
      const length = Math.hypot(dx, dz)
      const yaw = Math.atan2(-dz, dx)
      // Measure spacing perpendicular to the row, including skewed plots.
      const rows = Math.round(Math.abs((bx - ax) * dz - (bz - az) * dx) / length / 3.65)
      const count = Math.ceil(length / 9)
      const span = length / count
      for (let j = 0; j < rows; j++) {
        const u = (j + 0.5) / rows
        for (let i = 0; i < count; i++) {
          const v = (i + 0.5) / count
          const x = ax + u * (bx - ax) + dx * v
          const z = az + u * (bz - az) + dz * v
          if (!owns(x, z) || w.roadNear(x, z).d < 7.5 + span / 2) continue
          const pose = vinePose(x, z, yaw, H, span)
          if (!pose) continue
          const height = 0.96 + 0.08 * Math.sin(3 * x + z)
          prop('savagnin', x, pose.y, z, pose.scale, height, 1, vines[j % vines.length], yaw, pose.tilt)
        }
      }
    }
    // Field shelters in the breaks between parcels.
    street(1662, -18, 'cabane-vigneronne', 1)
    street(1669, -19, 'ash', 0.89, '#75873c')
    street(1968, 24, 'cabane-vigneronne', 1.07)
    street(1976, 28, 'oak', 0.96, '#6d7f33')
    wall(1949, 1981, 6)
    // Village against the lip of the reculée. The downhill side of the
    // main street is kept open for the belvédère over the vineyards.
    for (const [i, s] of [
      2680, 2715, 2730, 2744, 2785, 2800, 2813, 2827, 2858, 2871, 2930, 2944, 2960, 3018, 3032,
    ].entries()) {
      street(
        s,
        -12 - (i % 3),
        i % 4 === 2 ? 'maison-comtoise' : 'maison-vigneronne',
        0.91 + 0.06 * (i % 4),
        stone[i % 4],
      )
    }
    for (const [i, x] of [-6730, -6716, -6701, -6665, -6647, -6613, -6575, -6547, -6528].entries()) {
      at('maison-vigneronne', x, 430 + 5 * Math.sin(i), i * 0.1, 1.09, stone[i % 4])
    }
    for (const [i, [x, z]] of [
      [-6548, 485],
      [-6532, 483],
      [-6515, 484],
      [-6497, 478],
      [-6440, 493],
      [-6424, 465],
      [-6410, 446],
      [-6412, 424],
    ].entries()) {
      at(i % 2 ? 'maison-comtoise' : 'maison-vigneronne', x, z, i < 5 ? -0.12 : 0.91, 1.16, stone[i % 4])
    }
    // Keep a gap beside the church for the fountain, with front gardens
    // and a few trees between the different rooflines.
    for (const s of [2715, 2780, 2827, 2935, 3010]) {
      street(s, -6.5, 'hedge', 0.85, '#647937')
      street(s + 2, -6.2, 'flower-bush', 0.72, '#e38181')
    }
    street(2765, -9, 'ash', 0.93, '#72813c')
    street(2918, -8, 'ash', 0.68, '#90903f')
    street(2980, 12, 'heath', 2.4, '#748642')
    street(2998, 16, 'beech', 1, '#697d42')
    street(2899, -22, 'comtois', 1.04)
    street(2843, -10, 'comtois-fountain', 0.77)
    street(2986, 17, 'donjon-chalon', 1.14)
    street(2871, 8.5, 'bench', 1.15)
    street(2857, 8, 'walker', 1, '#47617c')
    wall(2708, 2852, 5.7)
    wall(2852, 2900, 11)
    wall(2900, 2968, 5.7)
    wall(1510, 1638, -5.7)
    wall(1800, 1896, 5.7)
    for (const s of [2670, 2720, 2763, 2836, 2920, 3048]) street(s, -21, 'ash', 1.08, '#808947')
    for (const [x, z] of [
      [-6285, 634],
      [-6764, 623],
      [-6430, 819],
      [-6070, 746],
      [-6928, 738],
      [-6350, 400],
    ]) {
      at('oak', x, z, 0.4, 1.12, '#767f3e')
      at('ash', x + 11, z + 6, 1.5, 0.9, '#929c4d')
    }
    for (const [x, z] of [
      [-5850, 763],
      [-5920, 890],
      [-6300, 870],
      [-6410, 563],
      [-6590, 579],
      [-6740, 543],
      [-6900, 315],
      [-6795, 369],
      [-6360, 416],
      [-6460, 358],
    ]) {
      copse(x, z, 24, 36)
    }
    // A fractured band of pale limestone immediately below the village.
    for (let i = 0; i < 38; i++) {
      const x = -6780 + i * 10.4
      const z = 542 + (x + 6500) * 0.17 + 7 * Math.cos(x / 29)
      if (!owns(x, z) || w.roadNear(x, z).d < 30) continue
      const k = 7 + 2 * Math.sin(i * 3.4)
      prop('boulder', x, H(x, z) - 1, z, k * 1.6, k * 1.34, k, '#c3ac8f', i)
    }
  }
  if (z0 < -805 && z0 + size > -2250) {
    // Small groups break up the grass at the foot of the two scarps.
    for (const [x, z] of [
      [-6870, -1380],
      [-6730, -1340],
      [-6640, -1550],
      [-6920, -1590],
      [-6690, -1870],
      [-6900, -1970],
    ]) {
      for (let j = 0; j < 7; j++)
        at(j % 3 ? 'beech' : 'fir', x + 19 * Math.sin(j * 3), z + j * 6, j, 0.79 + 0.09 * (j % 4), '#698040')
    }
    for (let i = 0; i < 190; i++) {
      const side = i % 2 ? 1 : -1
      const x = -6790 + side * (42 + ((i * 73) % 213)),
        z = -1780 + 230 * Math.cos(i * 13.4)
      const k = 0.74 + 0.36 * Math.cos(i * 2.7)
      if (!owns(x, z) || H(x, z) > 561 || w.roadNear(x, z).d < 26) continue
      at(i % 3 ? 'beech' : 'fir', x, z, i, k, i % 3 ? '#667a3c' : '#395743')
    }
    for (const [x, z] of [
      [-6835, -1220],
      [-6710, -1320],
      [-6880, -1480],
      [-6695, -1530],
      [-6850, -1640],
      [-6731, -1810],
      [-6890, -1960],
      [-6620, -1800],
      [-6990, -1870],
      [-6680, -1640],
      [-6960, -1700],
      [-6720, -2140],
    ]) {
      copse(x, z, 48, 42, true)
    }
    wall(4890, 5030, -5.65)
    wall(5060, 5196, 5.65)
    for (const s of [5060, 5100, 5260, 5320, 5418, 5460]) {
      street(s, -9, 'heath', 1.8, '#697d42')
      street(s, 11, 'ash', 0.8, '#747f34')
    }
    street(5552, 19, 'grande-saline')
    street(5603, -24, 'comtois', 1.05)
    street(5570, -10, 'comtois-fountain', 0.93)
    for (const [i, s] of [5478, 5494, 5509, 5524, 5540, 5554, 5621, 5636, 5670, 5686, 5723].entries()) {
      street(
        s,
        -13 - (i % 3),
        i % 3 ? 'maison-comtoise' : 'maison-vigneronne',
        0.95 + 0.07 * (i % 3),
        stone[(i + 2) % 4],
      )
    }
    for (const [i, s] of [5485, 5500, 5515, 5585, 5600, 5614, 5640, 5655, 5668, 5704, 5718].entries()) {
      street(
        s,
        13 + (i % 3),
        i % 3 === 1 ? 'maison-vigneronne' : 'maison-comtoise',
        0.96 + 0.04 * (i % 4),
        stone[i % 4],
      )
    }
    street(5570, -6.1, 'walker', 1, '#b14b30')
    street(5610, -8, 'bench')
    for (const s of [5420, 5445, 5501, 5536, 5569, 5678, 5691, 5734, 5756]) {
      street(s, 8, 'ash', 0.74, '#75873c')
      street(s + 5, -6.8, 'flower-bush', 0.96, '#bc4a39')
    }
    street(5519, -7, 'bench')
    street(5540, -8, 'ash', 0.7, '#597c3e')
    street(5585, -8.2, 'ash', 0.83, '#647c31')
  }
  if (z0 < -5350 && z0 + size > -5850) {
    const ridge = w.roads.get('poupet')!.track
    const lookout = (s: number, d: number, k: OpenWorldShape, scale: number, angle: number, colour?: string) => {
      const p = trackAt(ridge, s)
      const [dx, dz] = tangentAt(ridge, s)
      at(k, p.x - dz * d, p.z + dx * d, Math.atan2(-dz, dx) + angle, scale, colour)
    }
    lookout(5734, 9.5, 'croix-du-poupet', 1, -1.05)
    lookout(5690, 9, 'bench', 1.18, 0)
    lookout(5696, 11, 'walker', 1, 0, '#964134')
    for (let s = 5660; s < 5760; s += 8) lookout(s, 16, 'rail', 1, 0, '#c59861')
    for (const s of [5430, 5460, 5562, 5605, 5798, 5850]) lookout(s, -24, 'silver-fir', 1.1, s, '#477545')
    for (const [x, z] of [
      [-6350, -5680],
      [-6330, -5570],
      [-6270, -5680],
      [-6170, -5700],
      [-6070, -5715],
      [-5990, -5685],
      [-5910, -5648],
      [-5890, -5750],
      [-5840, -5580],
    ]) {
      copse(x, z, 48, 54, true)
    }
    for (let s = 5480; s < 5820; s += 8) {
      const k = 1.4 + 0.68 * Math.sin(s)
      lookout(s, -9 - k, 'heath', k, s, '#657930')
      if (s < 5630 || s > 5780) lookout(s, 10 + k, 'boulder', k, s, '#b3a68e')
    }
  }
}
