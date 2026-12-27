import type { Track } from '@terrae/engine/routes'
import type { ProfileRacer } from '../../lib/race/race-view'

// The shape of RideProfile.tsx's elevation profile, kept apart from the component (fast refresh, tests)

/** Samples across the profile: enough for a 1,200 px bar, cheap to redraw at the HUD's 8 Hz */
export const PROFILE_SAMPLES = 240
/** The viewBox: 1000 wide, 100 high; the line keeps a little headroom */
export const PROFILE_W = 1000
export const PROFILE_H = 100
/** Adjacent racers within this fraction of profile width cluster together (~7–8 px on TV) */
export const PROFILE_CLUSTER_FRAC = 0.012
/** Steady sky-blue pill for multi-team pelotons (5+ riders) so front rotations do not flicker */
export const PELOTON_COLOUR = '#38bdf8'
const TOP = 10
/** From this grade the remaining road shows orange (the redesign's 7-11 % band) */
const STEEP = 0.07
const JERSEY_PRIORITY: readonly NonNullable<ProfileRacer['jersey']>[] = ['yellow', 'green', 'polka', 'white']

export interface ProfileMarker {
  key: string
  /** 0..1 along the track */
  frac: number
  /** 0..PROFILE_H (same percentage as CSS top) */
  y: number
  /** Number of racers represented by this marker */
  count: number
  colour: string
  jersey?: ProfileRacer['jersey']
}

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

/** Interpolate a profile height (0..PROFILE_H) at track fraction `frac` (clamped to 0..1) */
export function profileYAt(ys: Float32Array, frac: number): number {
  if (ys.length === 0) return PROFILE_H
  const f = Math.min(1, Math.max(0, frac))
  const k = f * (ys.length - 1)
  const k0 = Math.floor(k)
  const k1 = Math.min(ys.length - 1, k0 + 1)
  return ys[k0] + (ys[k1] - ys[k0]) * (k - k0)
}

/**
 * Cluster nearby racers into readable markers along the elevation profile.
 * Single-linkage with a span cap (`clusterFrac * 2.5`) avoids merging a strung-out climb into one dot.
 * Colour prioritizes stage-race jerseys (`yellow > green > polka > white`), then steady peloton blue
 * for 5+ riders, then lowest-id rider's kit for small groups so rotations never flicker.
 */
export function profileMarkers(
  racers: readonly ProfileRacer[],
  total: number,
  ys: Float32Array,
  clusterFrac = PROFILE_CLUSTER_FRAC,
): ProfileMarker[] {
  if (racers.length === 0 || !(total > 0) || ys.length === 0) return []
  const items = racers
    .map((racer) => ({ racer, frac: Math.min(1, Math.max(0, racer.atM / total)) }))
    .sort((a, b) => a.frac - b.frac || a.racer.id - b.racer.id)

  const maxSpan = clusterFrac * 2.5
  const clusters: (typeof items)[] = []
  let cur: typeof items = [items[0]]
  let anchor = items[0].frac
  let last = items[0].frac
  for (let i = 1; i < items.length; i++) {
    const it = items[i]
    if (it.frac - last <= clusterFrac && it.frac - anchor <= maxSpan) {
      cur.push(it)
      last = it.frac
    } else {
      clusters.push(cur)
      cur = [it]
      anchor = it.frac
      last = it.frac
    }
  }
  clusters.push(cur)

  return clusters.map((group) => {
    let sum = 0
    let lowest = group[0]
    let jerseyItem: (typeof items)[number] | undefined
    let jerseyRank = JERSEY_PRIORITY.length
    for (const it of group) {
      sum += it.frac
      if (it.racer.id < lowest.racer.id) lowest = it
      if (it.racer.jersey) {
        const rank = JERSEY_PRIORITY.indexOf(it.racer.jersey)
        if (rank >= 0 && rank < jerseyRank) {
          jerseyRank = rank
          jerseyItem = it
        } else if (rank === jerseyRank && jerseyItem && it.racer.id < jerseyItem.racer.id) {
          jerseyItem = it
        }
      }
    }
    const frac = sum / group.length
    const count = group.length
    const colour = jerseyItem ? jerseyItem.racer.colour : count >= 5 ? PELOTON_COLOUR : lowest.racer.colour
    return {
      key: String(lowest.racer.id),
      frac,
      y: profileYAt(ys, frac),
      count,
      colour,
      ...(jerseyItem?.racer.jersey ? { jersey: jerseyItem.racer.jersey } : {}),
    }
  })
}
