export interface RideSample {
  /** Wall clock, ms since the Unix epoch */
  ts: number
  /** Moving time, seconds since the ride started (pauses excluded) */
  mt: number
  /** Route distance, metres */
  dist: number
  lat: number
  lon: number
  ele: number
  /** m/s */
  speed: number
  /** Real watts; absent while the power source is lost (the rider coasts, the gap is marked) */
  w?: number
  rpm?: number
  bpm?: number
}

/**
 * Moving time (s) at route distance `d`, interpolated between the two samples around it
 * (spec D5: climb times use the climb's start and end distances). Null outside the ride
 */
export function movingTimeAt(samples: readonly RideSample[], d: number): number | null {
  if (samples.length < 2 || d < samples[0].dist || d > samples[samples.length - 1].dist) return null
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]
    const b = samples[i]
    if (b.dist >= d) {
      if (b.dist === a.dist) return a.mt
      return a.mt + ((d - a.dist) / (b.dist - a.dist)) * (b.mt - a.mt)
    }
  }
  return null
}

export interface ClimbRange {
  startDist: number
  endDist: number
}

/** Climbs the ride covers in full (a partial climb never gets a lap or a time) */
export function coveredClimbs<T extends ClimbRange>(samples: readonly RideSample[], climbs: readonly T[]): T[] {
  if (samples.length < 2) return []
  const first = samples[0].dist
  const last = samples[samples.length - 1].dist
  return climbs.filter((c) => c.startDist >= first && c.endDist <= last)
}
