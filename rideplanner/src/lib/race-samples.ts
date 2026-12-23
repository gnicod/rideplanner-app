// The bundled race lines' profiles, for the slice a rider's version keeps (RL2). The landing
// seeds the line already on screen; a restored plan (reload) reads the bundled file again, as
// the landing does, so the slice is always the race's own points, never a routed copy.

import { loadRaceFile } from './race-line-loader'
import { parseGpxFile } from './gpx-parser'
import type { ElevationPoint } from '../types'

const cache = new Map<string, Promise<ElevationPoint[]>>()

/** The race line on screen (the landing's): no second read */
export function seedRaceSamples(lineKey: string, samples: ElevationPoint[]) {
  cache.set(lineKey, Promise.resolve(samples))
}

/** The race line's profile (our DEM heights, as the landing shows it) */
export function raceSamples(lineKey: string): Promise<ElevationPoint[]> {
  const hit = cache.get(lineKey)
  if (hit) return hit
  const p = loadRaceFile(lineKey).then(async (file) => parseGpxFile(await file.text()).elevationData)
  cache.set(lineKey, p)
  // A failed read is retried on the next call, never cached
  p.catch(() => { if (cache.get(lineKey) === p) cache.delete(lineKey) })
  return p
}
