import type { OpenWorldApi, OpenWorldShape } from './open-world-landscape'
import { JURA_FIRS as firs } from '@terrae/engine/scene-kit'
import { sapinsBoards } from './sapins'
import { tangentAt, trackAt } from '@terrae/engine/simulation'

type TileApi = Omit<OpenWorldApi, 'foundation'>
type Location = [number, number, number, number]

const cattle: Location[] = [
  [-1009, 1349, 1.15, 0.9], [-1001, 1343, 1.07, 2.45], [-992, 1339, 1.12, -0.8],
  [-959, 1334, 1.13, 1.23], [-947, 1326, 1, 0.3],
]
const boats: Location[] = [
  [-947, 1407, 1.32, 0.21], [-879, 1473, 1.04, -0.44], [-621, 1362, 0.86, 0.33],
  [-514, 1341, 0.93, 0.11], [-291, 1334, 1, 0.75], [-144, 1309, 0.84, 0.16],
]
const chalets: Location[] = [
  [-862, 1268, 1.04, -0.45], [-842, 1253, 1, -0.82], [-790, 1259, 1.13, 0.38],
  [-780, 1241, 1.04, 0.52], [-744, 1246, 0.96, 0.22], [-724, 1252, 1, -0.1],
  [-751, 1272, 0.95, 0.18], [-861, 1189, 0.91, -1.3],
]
// Leave the bell tower visible from the bend. The dark edge frames the
// pasture before the fork and closes in as the climb turns north.
const groves: Location[] = [
  [-1024, 1375, 1.04, 1], [-1036, 1344, 1.16, 1], [-1017, 1315, 1.05, 6], [-987, 1305, 0.91, 8],
  [-963, 1293, 0.93, 9], [-926, 1285, 0.9, 6], [-903, 1336, 0.72, 2],
  [-875, 1239, 0.9, 6], [-737, 1205, 0.85, 6], [-784, 1198, 0.81, 5],
  [-690, 1252, 0.9, 5], [-672, 1287, 0.68, 3], [-628, 1241, 1.01, 7],
  [-533, 1230, 0.87, 11], [-484, 1265, 0.93, 7], [-417, 1306, 0.86, 4],
  [-326, 1221, 1.03, 9], [-264, 1204, 0.85, 3], [-159, 1196, 0.88, 8],
]

export function chalainTile(x0: number, z0: number, size: number, api: TileApi) {
  const { w, prop, H } = api
  const owns = (x: number, z: number) => x >= x0 && x < x0 + size && z >= z0 && z < z0 + size
  const group = (shape: OpenWorldShape, sites: Location[], drop: number, colour = '#ffffff') => {
    for (const [x, z, k, yaw] of sites) {
      if (!owns(x, z)) continue
      const y = shape === 'sailboat' ? w.def.waterLevel! : H(x, z) - drop
      prop(shape, x, y, z, k, k, k, colour, yaw)
    }
  }
  if (owns(-887, 561)) {
    for (const shape of ['sapins-cirque', 'sapins-falls'] as const) {
      prop(shape, -887, 548.95, 561, 1, 1, 1, '#ffffff')
    }
  }
  const pass = w.roads.get('pass')!.track
  for (const [s, dir] of sapinsBoards(w)) {
    const p = trackAt(pass, s)
    const [tx, tz] = tangentAt(pass, s)
    const x = p.x - tz * 6.45 * dir, z = p.z + tx * 6.45 * dir
    if (!owns(x, z)) continue
    const yaw = Math.atan2(-tx * dir, -tz * dir)
    prop('box', x + tx * dir * 0.1, p.y + 2.05, z + tz * dir * 0.1, 3.24, 1.24, 0.16, '#52463b', yaw)
    for (const side of [-1, 1]) prop('box', x + tz * side, p.y + 0.38, z - tx * side, 0.13, 2.2, 0.13, '#70503a', yaw)
  }
  // An open view through the firs from both sides of the elbow.
  for (const [cx, cz, n] of [[-926, 638, 19], [-842, 682, 13], [-791, 534, 21], [-910, 705, 16], [-778, 605, 12]]) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + cx
      const x = cx + Math.cos(a) * Math.sqrt(i) * 5
      const z = cz + Math.sin(a) * Math.sqrt(i) * 5
      const k = 1.1 + 0.31 * Math.sin(i * 19)
      if (!owns(x, z) || w.roadNear(x, z).d < 5 + 6 * k) continue
      prop(i % 3 ? 'fir' : 'silver-fir', x, H(x, z) - 0.5, z, k, k * 1.2, k, firs[i % 4], a)
    }
  }
  for (let i = 0; i < 36; i++) {
    const s = 614 + i * 4
    const p = trackAt(pass, s)
    const [tx, tz] = tangentAt(pass, s)
    const x = p.x + tz * 5.45, z = p.z - tx * 5.45
    if (!owns(x, z) || Math.abs(s - 680) < 10) continue
    prop('fell-wall', x, p.y - 0.21, z, 1.05, 0.81, 1, '#efdfb9', Math.atan2(-tz, tx))
  }
  // A timber lookout on the downhill side, with the valley left open.
  const ledge = trackAt(pass, 3936)
  const [dx, dz] = tangentAt(pass, 3936)
  const angle = Math.atan2(-dz, dx)
  if (owns(ledge.x, ledge.z)) {
    const x = ledge.x - dz * 8.6, z = ledge.z + dx * 8.6
    const y = ledge.y
    prop('box', x, y - 0.39, z, 10.4, 0.78, 7.3, '#996d48', angle)
    prop('rail', x - dz * 3.5, y, z + dx * 3.5, 1.26, 1.04, 1, '#fff0d6', angle)
    for (const sign of [-1, 1]) {
      const px = x + sign * dx * 4.95, pz = z + sign * dz * 4.95
      prop('rail', px, y, pz, 0.87, 1.04, 1, '#fff0d6', angle + Math.PI / 2)
      prop('box', px - dz * 3.2, y - 1.5, pz + dx * 3.2, 0.46, 3, 0.46, '#72503a', angle)
    }
    prop('bench', x, y, z, 1.32, 1.08, 1.1, '#ffffff', angle)
    prop('walker', x + dx * 2.5 - dz * 2.7, y, z + dx * 2.7 + dz * 2.5, 1, 1, 1, '#e78f41', angle)
  }
  // Patchy stands alternate with meadows on the rolling high section.
  for (let i = 0; i < 36; i++) {
    const s = 3280 + i * 74
    const p = trackAt(pass, s)
    if (p.x < x0 - 82 || p.x > x0 + size + 82 || p.z < z0 - 82 || p.z > z0 + size + 82) continue
    const [tx, tz] = tangentAt(pass, s)
    const offset = (s > 3750 && s < 4200 || i % 3 === 1 ? -1 : 1) * (31 + 17 * Math.cos(i * 42))
    for (let j = 0; j < 12; j++) {
      const a = i + j * 2.4
      const x = p.x - tz * offset + Math.cos(a) * Math.sqrt(j) * 7
      const z = p.z + tx * offset + Math.sin(a) * Math.sqrt(j) * 7
      const k = 1 + 0.29 * Math.sin(i + j * 5)
      if (!owns(x, z) || w.roadNear(x, z).d < 5 + 6 * k) continue
      prop(j % 4 === 0 ? 'silver-fir' : 'fir', x, H(x, z) - 0.6, z, k, k * 1.18, k, firs[j % 4], a)
    }
  }
  // The fountain court on the last bend, framed by the clock tower.
  group('comtois', [[252, -3410, 0.94, 0]], 0.28)
  group('chalet', [
    [249, -3380, 1.07, 0.2], [245, -3364, 1.13, -0.3], [246, -3346, 1, 0.2],
    [316, -3316, 1.18, 0.34], [325, -3340, 1.1, -0.12], [340, -3360, 0.95, 0.5],
    [313, -3373, 0.96, -0.35], [305, -3469, 1.1, 0.3], [282, -3477, 1.05, 0],
  ], 0.44)
  group('comtois-fountain', [[301, -3350, 1.1, 0]], 0.04)
  group('bench', [[299, -3359, 1.2, 0.4], [303, -3342, 1.2, 0.2], [-876, 649, 1.1, 0.3]], 0.05)
  group('ash', [[309, -3357, 1.2, 0.3], [266, -3365, 1.1, 1.8], [295, -3461, 1, 2.4]], 0.45, '#80964b')
  group('oak', [[253, -3310, 1.26, 1], [298, -3333, 0.95, 1.4], [262, -3346, 1.3, 2.5]], 0.46, '#698740')
  group('chalet', [
    [260, -3325, 1.06, 1.8], [250, -3300, 1.18, 1.68], [282, -3288, 0.96, -1.5],
    [287, -3304, 1.03, -1.24], [264, -3388, 1.15, 1.72], [270, -3423, 0.96, -0.07],
    [300, -3320, 1.19, -1.48], [352, -3327, 1.15, -1.3], [329, -3477, 1.04, 0.24],
  ], 0.49)
  group('stall', [[295, -3368, 1.12, -0.94], [300, -3365, 1.04, -0.78]], 0.16, '#cd7953')
  group('walker', [[294, -3365, 1.04, -0.6], [296, -3364, 1.02, 2.2], [297, -3349, 0.99, 2.1]], 0.03, '#cc6754')
  group('lamp', [[289, -3340, 1, 0], [272, -3346, 1, 0], [295, -3381, 1, 0], [265, -3314, 1, 0]], 0.12)
  group('pot', [[291, -3344, 1.2, 0], [292, -3345, 1, 0], [296, -3366, 1, 0], [265, -3326, 1.1, 0]], 0.05)
  for (let i = 0; i < 38; i++) {
    const s = 6040 + i * 4
    const p = trackAt(pass, s)
    const [tx, tz] = tangentAt(pass, s)
    for (const dir of [-1, 1]) {
      if ((dir > 0 && s > 6120) || (dir < 0 && s > 6152) || i % 9 === 0) continue
      const x = p.x - dir * tz * 5.85, z = p.z + dir * tx * 5.85
      if (!owns(x, z)) continue
      prop('fell-wall', x, p.y - 0.12, z, 1.01, 0.82, 0.94, '#ffefce', Math.atan2(-tz, tx), 0.062)
      const u = x - dir * tz * 1.35, v = z + dir * tx * 1.35
      prop('heath', u, H(u, v) - 0.12, v, 2.05, 2.6, 1.42, '#556633', Math.atan2(-tz, tx))
    }
  }
  // Soften the foot of the cliff with broken talus and groups of low shrubs.
  for (let i = 0; i < 155; i++) {
    const x = -887 + 71 * Math.sin(i * 7.8)
    const z = 604 + 25 * Math.cos(i * 2.67)
    if (!owns(x, z) || w.roadNear(x, z).d < 10 || (Math.abs(x + 887) < 15 && z < 602)) continue
    const k = 1.65 + 1.1 * Math.sin(i * 2.13)
    const stone = i % 5 === 0
    prop(stone ? 'boulder' : 'heath', x, H(x, z) - 0.19, z, k, k * 1.46, k,
      stone ? '#ac9e85' : i % 2 ? '#657635' : '#82964c', i)
  }
  group('montbeliarde', cattle, 0)
  group('chalet', chalets, 0.44)
  group('sailboat', boats, 0)
  for (const [cx, cz, scale, n] of groves) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + cx
      const x = cx + Math.cos(a) * Math.sqrt(i) * 5
      const z = cz + Math.sin(a) * Math.sqrt(i) * 5
      const k = scale * (1 + 0.24 * Math.sin(i * 19))
      if (!owns(x, z) || w.roadNear(x, z).d < 4.7 + 5.8 * k || H(x, z) < 497) continue
      prop('silver-fir', x, H(x, z) - 0.32, z, k, k, k, firs[i % 4], a)
    }
  }
  // Alternate a low rubble parapet with openings for the landing and
  // village. A bay follows the chord of the two ends of the wall, so it
  // stays continuous even on the outside of a turn.
  const t = w.roads.get('valley')!.track
  const end = (i: number) => {
    const [tx, tz] = tangentAt(t, t.s[i])
    return { x: t.x[i] - tz * 5.1, y: t.y[i], z: t.z[i] + tx * 5.1 }
  }
  for (let i = 1; i < t.n; i++) {
    if (t.x[i] < -1190 || t.x[i] > -95 || t.x[i] < x0 - 10 || t.x[i] > x0 + size + 10) continue
    const a = end(i - 1)
    const b = end(i)
    const x = (a.x + b.x) / 2
    const z = (a.z + b.z) / 2
    if (!owns(x, z) || Math.abs(x + 810) < 24 || Math.abs(x + 558) < 15 || Math.abs(x + 292) < 13) continue
    const d = Math.hypot(b.x - a.x, b.z - a.z)
    prop('fell-wall', x, (a.y + b.y) / 2 - 0.16, z, d / 4, 0.84, 0.94, '#ffefce',
      Math.atan2(a.z - b.z, b.x - a.x), Math.atan2(b.y - a.y, d))
  }
}

export function chalainReserve(x: number, z: number) {
  return (x > -1190 && x < -95 && z > 1165 && z < 1470) ||
    (x > -1000 && x < -753 && z > 480 && z < 732) ||
    (x > -300 && x < 130 && z > -1850 && z < -1410) ||
    (x > 168 && x < 402 && z > -3520 && z < -3270)
}
