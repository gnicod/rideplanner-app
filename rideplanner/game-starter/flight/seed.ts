// The seed of a world with no route (E8b). The world was born from a ride: its session frame (LocalProjection) sits on the
// route's first point, the track the vehicle follows, the route index, the soundscape, the haze floor and the sky all read
// that route. A game that starts from a place instead (the plane demo: "spawn over Mont Blanc at 300 m, heading east")
// hands in a WorldSeed; the seed becomes a short straight track from that point along the heading, with the DEM's heights,
// so every one of those readers gets the shape it knows, and the world draws no route on it (drawRoute: false).
//
// The track is plain geometry here: the host measures the heights (the ride adapter has the DEM fetcher) and passes them
// in. The points are the engine's RoutePoint (route-point.ts: lat, lng, distance, elevation).

import { metresPerDegLat, metresPerDegLng } from '@terrae/engine/streaming'
import type { RoutePoint } from '@terrae/engine'

/** Where a world with no route starts, and how the vehicle stands there */
export interface WorldSeed {
  /** Degrees north */
  lat: number
  /** Degrees east */
  lon: number
  /** Compass heading of the take-off, degrees: 0 = north, 90 = east (clockwise) */
  heading: number
  /** The plane's target height over the ground at take-off, m */
  altitude: number
}

/** One point of the seed track (the engine's RoutePoint; elevation 0 where the DEM gave nothing) */
export type SeedPoint = RoutePoint

/** The seed track's length, m: long enough for a track the follower, the matcher and the route index accept, short enough to be cheap */
export const SEED_LENGTH_M = 2000
/** One point every this many metres */
export const SEED_STEP_M = 50
/** The DEM zoom the seed's heights are read at: the far rings' own z10 tiles, so the fetch is shared with them */
export const SEED_DEM_ZOOM = 10
/** The seed's DEM read gives up after this long, ms (the track is then flat at 0 m; the ground streams in under it) */
export const SEED_DEM_TIMEOUT_MS = 8000

const DEG = Math.PI / 180

/** A RangeError for a seed the world cannot start from (NaN, off the Web Mercator band, no height) */
export function checkSeed(seed: WorldSeed): void {
  const bad = (why: string) => new RangeError(`world seed: ${why}`)
  if (!Number.isFinite(seed.lat) || Math.abs(seed.lat) > 85) throw bad(`lat ${seed.lat} outside -85..85`)
  if (!Number.isFinite(seed.lon) || Math.abs(seed.lon) > 180) throw bad(`lon ${seed.lon} outside -180..180`)
  if (!Number.isFinite(seed.heading)) throw bad(`heading ${seed.heading}`)
  if (!Number.isFinite(seed.altitude) || !(seed.altitude > 0)) throw bad(`altitude ${seed.altitude} must be > 0`)
}

/**
 * The seed track's line, [lng, lat] from the seed along its heading: a straight line in the world's own frame (the session
 * projection sits on the seed with the same metres per degree), so its distances are the frame's metres
 */
export function seedLine(seed: WorldSeed, lengthM = SEED_LENGTH_M, stepM = SEED_STEP_M): [number, number][] {
  const n = Math.max(2, Math.round(lengthM / stepM) + 1)
  const h = seed.heading * DEG
  const north = Math.cos(h)
  const east = Math.sin(h)
  const mPerLat = metresPerDegLat(seed.lat)
  const mPerLng = metresPerDegLng(seed.lat)
  const out: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const d = (lengthM * i) / (n - 1)
    out.push([seed.lon + (east * d) / mPerLng, seed.lat + (north * d) / mPerLat])
  }
  return out
}

/** The seed track: the line's points with their distance and the heights given (one per point; missing or bad ones are 0) */
export function seedPoints(seed: WorldSeed, heights?: readonly number[] | null, lengthM = SEED_LENGTH_M, stepM = SEED_STEP_M): SeedPoint[] {
  const line = seedLine(seed, lengthM, stepM)
  const n = line.length
  return line.map(([lng, lat], i) => {
    const h = heights?.[i]
    return { lat, lng, distance: (lengthM * i) / (n - 1), elevation: typeof h === 'number' && Number.isFinite(h) ? h : 0 }
  })
}

/** The seed's heading in the engine's radians (Pose.heading: 0 = north (-z), clockwise) */
export function seedHeadingRad(seed: WorldSeed): number {
  return seed.heading * DEG
}
