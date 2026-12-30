import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { Place, RoadsideProp } from './tour-roadside'

// The two short bridge crossings at Chambord and the gallery below the
// Portet summit retain their distance from the line on all three rides.
export function stageCrossings(
  site: 'gt-chambord' | 'gt-portet',
  track: Track,
  finish: number,
  start: number,
  end: number,
  place: Place,
) {
  const estate = site === 'gt-chambord'
  const low = estate ? -1260 : -1110,
    high = estate ? 84 : -918
  for (let u = low; u <= high; u += 3) {
    const s = finish + u
    if (s < start || s >= end) continue
    const p = trackAt(track, s),
      [tx, tz] = tangentAt(track, s)
    const yaw = -Math.atan2(tz, tx),
      slope = Math.atan2(trackAt(track, s + 1.5).y - trackAt(track, s - 1.5).y, 3)
    function box(d: number, y: number, w: number, h: number, l: number, c: string) {
      place('box', p.x - tz * d, p.y + y, p.z + tx * d, w, h, l, c, yaw, slope)
    }
    function prop(k: RoadsideProp, d: number, y: number, size: number, tint: string | number = 1) {
      place(k, p.x - tz * d, p.y + y, p.z + tx * d, size, size, size, tint, yaw + u)
    }
    if (!estate) {
      if (u < -1056 || u >= -948) continue
      for (const dir of [-1, 1]) {
        box(dir * 5.96, 2, 3.55, 9, 1.58, '#666664')
        box(dir * 5.17, 1.05, 3.47, 0.19, 0.12, '#dad6c8')
        box(dir * 6.28, 5.95, 3.55, 2.1, 3.1, '#878884')
        if (u % 12 === 0) box(dir * 5.07, 1.04, 0.21, 0.45, 0.1, '#e7d773')
        if (u === -1056 || u === -951) {
          box(dir * 5.95, 2.61, 1.1, 8.52, 1.62, '#adafa9')
          box(dir * 5.02, 3.08, 1.14, 6.37, 0.19, '#ebe6d9')
        }
      }
      box(0, 6.58, 3.47, 1.47, 12.9, '#75746d')
      for (let d = -16; d <= 16; d += 4) prop('rock', d, 10.64 + 0.65 * Math.cos(u * 0.3), 1.63, '#8e9282')
      if (u === -1056 || u === -951) box(0, 6.73, 1.13, 1.67, 13.55, '#c7c6ba')
      continue
    }
    // Tree belt beyond the lawns, and the low willows at the Cosson.
    // Place the belt from a fixed road axis so a tight bend cannot sweep it
    // across the approach to the estate.
    if (u === -345) {
      for (let i = -43; i <= 49; i++) {
        const size = 1.77 + 0.47 * Math.cos(i * 13.9)
        place('broadleaf', p.x + i * 8, p.y - 1, p.z + 349 + 15 * Math.cos(i), size, size, size, 1, i)
        if (i > 0 && i < 39) place('broadleaf', p.x + i * 8, p.y - 1, p.z - 127 + 12 * Math.sin(i), size, size, size, 1, i)
      }
    }
    if (u >= -261 && u <= -123 && u % 12 === 0) {
      for (const dir of [-1, 1]) {
        prop('broadleaf', dir * (14 + Math.cos(u) * 4), -0.32, 1.3 + 0.14 * Math.cos(u))
        prop('shrub', dir * 9, -0.22, 1.54)
      }
    }
    if (u >= -432 && u < -390) {
      prop('hedge', -8, 0.06, 1.07)
      if (u % 12 === 0) prop('broadleaf', -17, -0.41, 1.29)
    }
    if (u > -432 && u < -249 && u % 6 === 0) {
      prop('shrub', 7 + 0.31 * Math.sin(u), 0.13, 2.28)
      if (u % 18 === 0) prop('broadleaf', 13 + Math.cos(u) * 3, -0.24, 1.18)
    }
    if (u >= -612 && u <= -444 && u % 9 === 0) prop('broadleaf', -75 + Math.cos(u) * 7, -0.23, 1.49)
    const bridge = Math.abs(u + 232) < 18 || Math.abs(u + 174) < 12
    for (const dir of [-1, 1]) {
      if (u < -647) {
        if (u % 6 === 0) {
          prop('broadleaf', dir * (11.2 + Math.sin(u * 1.38) * 2.1), -0.28, 1.3 + 0.38 * Math.cos(u))
          prop('broadleaf', dir * (18 + Math.cos(u) * 4), -0.52, 1.78)
        }
        prop('shrub', dir * (6.73 + Math.cos(u * 0.67)), 0.03, 1.23)
      } else if (bridge) {
        box(dir * 4.86, -0.55, 3.31, 2.97, 0.83, '#a69b84')
        box(dir * 4.86, 1.03, 3.31, 0.21, 1, '#e4d7ba')
        if (u % 9 === 0) box(dir * 4.86, 1.05, 0.86, 0.54, 1.07, '#b5a68e')
        box(dir * 16, 0.02, 3.4, 0.13, 22, '#548583')
      } else if (u < -480) {
        box(dir * 5.1, 0.2, 0.14, 0.54, 0.14, '#605342')
        if (dir < 0) box(dir * 5.1, 0.4, 3.25, 0.075, 0.07, '#51493b')
        if (dir > 0 && u < -533 && u % 6 === 0) {
          prop('broadleaf', 14+Math.cos(u), -.6, 1.14+.24*Math.cos(u))
          prop('shrub', 8+Math.sin(u), -.1, 1.52)
        }
        if (dir < 0 && u % 15 === 0) prop('broadleaf', dir * 15, -0.31, 1.11)
      } else if (u > -125 && u % 9 === 0) prop('broadleaf', dir * 14, -0.38, 1.12)
    }
    // The Relais closes the village side of Place Saint-Louis. Leave
    // the lawns to the right unobstructed all the way to the château.
    if (u >= -390 && u < -273 && u % 15 === 0) {
      box(-27, 3, 15.46, 10, 14, '#dbc9ac')
      if (u === -390) {
        for (const d of [-31, -27, -23]) {
          for (const y of [2.4, 5.51]) {
            place('box', p.x - 7.81 * tx - d * tz, p.y + y, p.z - 7.81 * tz + d * tx, 0.27, 2.1, 1.63, '#494649', yaw)
            place(
              'box',
              p.x - 7.99 * tx - d * tz,
              p.y + y - 1.11,
              p.z - 7.99 * tz + d * tx,
              0.41,
              0.18,
              2.13,
              '#fff0d9',
              yaw,
            )
          }
        }
        box(-27, 9.3, 1.95, 3.8, 1.75, '#ad755e')
      }
      box(-27, 8.4, 15.7, 1.36, 14.61, '#524e51')
      box(-27, 9.78, 15.7, 1.77, 10.72, '#555258')
      for (let a = -4; a <= 4; a += 2) box(-19.94, 4.2 + a * 0.7, 15.3, 0.16, 0.28, '#f1e5c7')
      for (let j = -6; j <= 6; j += 3) {
        const offset = (d: number, y: number, w: number, h: number, l: number, c: string) =>
          place('box', p.x + tx * j - tz * d, p.y + y, p.z + tz * j + tx * d, w, h, l, c, yaw)
        for (const h of [1.71, 5.61]) {
          offset(-19.76, h, 1.35, 2.1, 0.12, '#454341')
          offset(-19.63, h, 0.07, 2.1, 0.12, '#f1e5c7')
          offset(-19.63, h + 0.29, 1.36, 0.1, 0.12, '#f1e5c7')
        }
        offset(-21.05, 9.3, 1.55, 2.2, 2.24, '#dbc9ac')
        offset(-21.05, 10.48, 1.83, 0.24, 2.5, '#524e51')
        offset(-19.9, 9.52, 0.94, 1.45, 0.15, '#454341')
        if (j % 6 === 0) {
          offset(-13, 1.24, 0.088, 2.5, 0.088, '#72605a')
          offset(-13, 2.44, 4.76, 0.2, 3.4, '#f2ebde')
          offset(-13, 2.7, 3.14, 0.32, 2.83, '#f2ebde')
        }
      }
      box(-9, 0.51, 15.52, 1.19, 0.67, '#958773')
      if (u % 30 === 0) prop('broadleaf', -17, -0.27, 0.94)
      prop('walker', -6, 0.04, 0.96, '#72605a')
    }
  }
}
