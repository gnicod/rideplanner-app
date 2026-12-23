import type { Coordinate } from '../shared/types'
import { haversineDistance } from '../shared/geo/geo.utils'

/**
 * Waypoint shapes for the loop builder. Only waypoints: BRouter picks every road, and every
 * figure a rider sees is measured on the routed line (loop-receipt.ts), never on these
 */

const EARTH_RADIUS_M = 6371000

/** The point `distanceM` from `from` on initial bearing `bearingDeg` (great circle) */
export function destination(from: Coordinate, bearingDeg: number, distanceM: number): Coordinate {
  const d = distanceM / EARTH_RADIUS_M
  const b = (bearingDeg * Math.PI) / 180
  const lat1 = (from.lat * Math.PI) / 180
  const lng1 = (from.lng * Math.PI) / 180
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b))
  const lng2 =
    lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2))
  return {
    lat: Math.round(((lat2 * 180) / Math.PI) * 1e6) / 1e6,
    lng: Math.round(((((lng2 * 180) / Math.PI + 540) % 360) - 180) * 1e6) / 1e6,
  }
}

/** Initial bearing from a to b, degrees 0..360 */
export function bearingBetween(a: Coordinate, b: Coordinate): number {
  const lat1 = (a.lat * Math.PI) / 180
  const lat2 = (b.lat * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  return ((((Math.atan2(y, x) * 180) / Math.PI) % 360) + 360) % 360
}

export function metres(a: Coordinate, b: Coordinate): number {
  return haversineDistance([a.lng, a.lat], [b.lng, b.lat])
}

/** Straight-line length of a waypoint list, metres */
export function polylineM(points: readonly Coordinate[]): number {
  let m = 0
  for (let i = 1; i < points.length; i++) m += metres(points[i - 1], points[i])
  return m
}

/**
 * A loop shape: `vias` waypoints on an ellipse through the start. The ellipse's far end lies
 * on `bearingDeg`; `radiusM` is its half-length along that bearing and `aspect` its width over
 * its length (1 = a circle, 0.5 = a loop twice as long as it is wide, reaching further out).
 * The vias are spread evenly round the ellipse, so start -> vias -> start goes round it once
 */
export interface LoopShape {
  bearingDeg: number
  radiusM: number
  aspect: number
  vias: number
}

/** Straight-line perimeter of a shape over its radius (no roads), for a first radius guess */
export function shapePerimeterFactor(shape: Pick<LoopShape, 'aspect' | 'vias'>): number {
  const start = { lat: 45, lng: 6 }
  const pts = shapeWaypoints(start, { bearingDeg: 0, radiusM: 10_000, ...shape })
  return polylineM(pts) / 10_000
}

/** start, the vias, start */
export function shapeWaypoints(start: Coordinate, shape: LoopShape): Coordinate[] {
  const { bearingDeg, radiusM, aspect, vias } = shape
  const centre = destination(start, bearingDeg, radiusM)
  const out: Coordinate[] = [start]
  for (let i = 1; i <= vias; i++) {
    // Angle round the ellipse from the start's side (180 deg = the start, 0 = the far end)
    const t = Math.PI + (2 * Math.PI * i) / (vias + 1)
    const along = radiusM * Math.cos(t)
    const across = radiusM * aspect * Math.sin(t)
    const dist = Math.hypot(along, across)
    const angle = (Math.atan2(across, along) * 180) / Math.PI
    out.push(dist < 1 ? centre : destination(centre, bearingDeg + angle, dist))
  }
  out.push(start)
  return out
}

/**
 * A waypoint off the middle of leg a -> b that makes the straight path a -> w -> b
 * `extraM` longer (to the right of a -> b when `side` is 1, left when -1). A very short leg
 * (the start at the foot of the col) turns into a lollipop of the same extra length
 */
export function detourVia(a: Coordinate, b: Coordinate, extraM: number, side: 1 | -1): Coordinate {
  const leg = metres(a, b)
  const half = leg / 2
  // 2 * sqrt(half^2 + h^2) = leg + extra
  const h = Math.sqrt(Math.max(0, ((leg + extraM) / 2) ** 2 - half * half))
  const mid = leg < 1 ? a : destination(a, bearingBetween(a, b), half)
  const heading = leg < 1 ? 0 : bearingBetween(a, b)
  return destination(mid, heading + 90 * side, h)
}
