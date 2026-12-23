// Wind and rain in a race: the weather the rider picked (or the live weather) along the road's
// headings. Pure. The same numbers move the AI riders and the user (race.ts passes the user's
// air factor and speed cap to the world), so their physics never disagree.
//
// - Head and tail wind change the air speed: the drag goes with (v + head)², folded into the CdA
//   as a factor at the rider's speed (windCdaK), as the draft factor is.
// - A side wind moves the shelter behind a rider to his lee side (leeShift): ride straight on his
//   wheel and you catch the wind; ride a little to the side and you're sheltered. On an exposed
//   flat road with a strong side wind a group forms an echelon across the road, and the riders
//   who find no room in it ride in the gutter, half sheltered: that is where splits happen.
// - Exposure: the profile knows no hedges or towns, so each 500 m of road is open or sheltered
//   by a seeded draw (about 60 % open, like a rural course); a sheltered stretch has 60 % of the wind.

import { WIND_HEIGHT_FACTOR } from '../ride-time'
import { makeRng, next } from './rng'

/** The weather a race is ridden in (from the world's weather mood) */
export interface RaceWeather {
  /** km/h at 10 m, and where it blows from (degrees, meteorological) */
  windKmh: number
  windFromDeg: number
  /** Wet road: rain now or just before */
  wet: boolean
}

/** The wind table's step along the course, m (the headings are sampled at the same step) */
export const WIND_STEP_M = 100
const EXPOSURE_STEP_M = 500
const EXPOSED_SHARE = 0.6
const SHELTERED_WIND = 0.6
/** The shelter spot behind a rider sits this far behind him (wheel to wheel), m */
const SHELTER_BEHIND_M = 2.2
/** ...and at most this far to the side */
const LEE_MAX_M = 1.4

/** The wind along a course at rider height, m/s, by WIND_STEP_M cell */
export interface WindTable {
  /** Along the road: positive is a headwind */
  head: Float32Array
  /** Across: positive blows from the rider's right */
  cross: Float32Array
  /** Open road (1) or sheltered (0) */
  exposed: Uint8Array
  /** Mean head component over the course, m/s (a headwind day is positive) */
  meanHead: number
}

/**
 * The wind along the course: `headingDeg` the direction of travel every WIND_STEP_M (one value:
 * the same all along), null without headings or wind
 */
export function buildWindTable(lengthM: number, headingDeg: readonly number[] | undefined, w: RaceWeather | undefined, seed: number): WindTable | null {
  if (!w || !headingDeg || headingDeg.length === 0 || !(w.windKmh >= 1)) return null
  const n = Math.max(1, Math.ceil(lengthM / WIND_STEP_M) + 1)
  const head = new Float32Array(n)
  const cross = new Float32Array(n)
  const exposed = new Uint8Array(n)
  const r = makeRng(seed * 977 + 31)
  const open: boolean[] = []
  for (let k = 0; k <= Math.ceil(lengthM / EXPOSURE_STEP_M); k++) open.push(next(r) < EXPOSED_SHARE)
  const base = (w.windKmh / 3.6) * WIND_HEIGHT_FACTOR
  let sum = 0
  for (let i = 0; i < n; i++) {
    const heading = headingDeg[Math.min(i, headingDeg.length - 1)]
    const rel = ((w.windFromDeg - heading) * Math.PI) / 180
    const isOpen = open[Math.floor((i * WIND_STEP_M) / EXPOSURE_STEP_M)] ?? true
    const speed = base * (isOpen ? 1 : SHELTERED_WIND)
    head[i] = speed * Math.cos(rel)
    cross[i] = speed * Math.sin(rel)
    exposed[i] = isOpen ? 1 : 0
    sum += head[i]
  }
  return { head, cross, exposed, meanHead: sum / n }
}

/** The table cell at `d` metres */
export function windCell(t: WindTable, d: number): number {
  const i = Math.floor(Math.max(0, d) / WIND_STEP_M)
  return i >= t.head.length ? t.head.length - 1 : i
}

/** The CdA factor a head (+) or tail (-) wind makes at speed `v`: (air speed / road speed)² */
export function windCdaK(v: number, head: number): number {
  if (head === 0) return 1
  const vv = Math.max(3, v)
  const air = Math.max(0.5, vv + head)
  const k = (air / vv) ** 2
  return k < 0.2 ? 0.2 : k > 4 ? 4 : k
}

/**
 * Where the shelter behind a rider is, m to the side of his line (lat, positive to the right): a
 * wind from the right puts it on the left. The yaw of the air the rider meets sets how far
 */
export function leeShift(v: number, head: number, cross: number): number {
  if (cross === 0) return 0
  const air = Math.max(3, v + head)
  const s = (-SHELTER_BEHIND_M * cross) / air
  return s < -LEE_MAX_M ? -LEE_MAX_M : s > LEE_MAX_M ? LEE_MAX_M : s
}

/** Directions of travel every WIND_STEP_M from a track's x (east) and z (south) samples, from `startM` */
export function headingsFromTrack(track: { n: number; s: ArrayLike<number>; x: ArrayLike<number>; z: ArrayLike<number> }, startM: number, lengthM: number): number[] {
  const out: number[] = []
  let i = 0
  for (let d = 0; d <= lengthM + WIND_STEP_M; d += WIND_STEP_M) {
    const at = startM + d
    while (i < track.n - 2 && track.s[i + 1] < at) i++
    const j = Math.min(track.n - 1, i + 1)
    const dx = track.x[j] - track.x[i]
    const dz = track.z[j] - track.z[i]
    // Bearing clockwise from north (north is -z)
    const deg = (Math.atan2(dx, -dz) * 180) / Math.PI
    out.push(Math.round(((deg + 360) % 360) * 10) / 10)
  }
  return out
}
