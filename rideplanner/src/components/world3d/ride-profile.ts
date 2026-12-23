import type { Track } from '@terrae/engine/routes'

// The shape of RideProfile.tsx's elevation profile, kept apart from the component (fast refresh, tests)

/** Samples across the profile: enough for a 1,200 px bar, cheap to redraw at the HUD's 8 Hz */
export const PROFILE_SAMPLES = 240
/** The viewBox: 1000 wide, 100 high; the line keeps a little headroom */
export const PROFILE_W = 1000
export const PROFILE_H = 100
const TOP = 10
/** From this grade the remaining road shows orange (the redesign's 7-11 % band) */
const STEEP = 0.07

export interface ProfileShape {
  area: string
  line: string
  steep: string
  /** Each sample's height in the viewBox, for the rider's dot */
  ys: Float32Array
}

/** The track's heights at PROFILE_SAMPLES even steps, as an area, its top line and the steep stretches */
export function profileShape(track: Pick<Track, 'n' | 's' | 'y' | 'total'>): ProfileShape {
  const alt = new Float32Array(PROFILE_SAMPLES)
  let i = 0
  for (let k = 0; k < PROFILE_SAMPLES; k++) {
    const at = (k / (PROFILE_SAMPLES - 1)) * track.total
    while (i < track.n - 2 && track.s[i + 1] < at) i++
    const span = track.s[i + 1] - track.s[i]
    const f = span > 0 ? Math.min(1, Math.max(0, (at - track.s[i]) / span)) : 0
    alt[k] = track.y[i] + (track.y[Math.min(i + 1, track.n - 1)] - track.y[i]) * f
  }
  let lo = Infinity
  let hi = -Infinity
  for (const a of alt) { lo = Math.min(lo, a); hi = Math.max(hi, a) }
  // A flat ride still reads as a ride, not a line glued to the floor: at least 40 m of range
  const range = Math.max(40, hi - lo)
  const base = lo - (range - (hi - lo)) / 2
  const ys = new Float32Array(PROFILE_SAMPLES)
  const pts: string[] = []
  for (let k = 0; k < PROFILE_SAMPLES; k++) {
    ys[k] = PROFILE_H - ((alt[k] - base) / range) * (PROFILE_H - TOP)
    pts.push(`${((k / (PROFILE_SAMPLES - 1)) * PROFILE_W).toFixed(1)},${ys[k].toFixed(1)}`)
  }
  const line = `M${pts.join('L')}`
  const step = track.total / (PROFILE_SAMPLES - 1)
  let steep = ''
  for (let k = 1; k < PROFILE_SAMPLES; k++) {
    if (step > 0 && (alt[k] - alt[k - 1]) / step >= STEEP) steep += `M${pts[k - 1]}L${pts[k]}`
  }
  return { area: `M0,${PROFILE_H}L${pts.join('L')}L${PROFILE_W},${PROFILE_H}Z`, line, steep, ys }
}
