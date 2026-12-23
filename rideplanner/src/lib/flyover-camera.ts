// The flyover camera, as pure maths: where the map looks at a given distance along the route.
//
// Everything is a function of the distance flown, never of time or of the previous frame,
// so a scrub bar or "fly this climb" can jump anywhere and get the same picture. The map
// code turns the result into a jumpTo; nothing here imports MapLibre.
//
// Rules (council session 2026-10-01-20):
// - zoom about 14.5, the camera aims about 1.5 km ahead so the climb is in the picture
// - the camera stays at least 150 m above the ground under it: it gains height by zooming
//   out, never by tilting (the pitch is fixed and never follows the gradient, a steeper
//   tilt on a climb makes the slope read steeper than it is)
// - the bearing is an average of the road's direction over 1.5 km, so a hairpin turns the
//   view slowly instead of snapping it round (the window's edges are soft, R38: no kicks)
// - the playback is uniform in distance (no slower climbs or faster descents, nothing that
//   implies a riding speed): about 20 s per 10 km, at least 20 s, at most 3 min

import type { ElevationPoint } from '../types'
import { tileFor, type TileId } from '@terrae/engine/core'

/** The nominal zoom: close enough to read the road, far enough to see the climb */
export const FLYOVER_ZOOM = 14.5
/** Fixed tilt. Never driven by the gradient (ruling 2026-10-01-20) */
export const FLYOVER_PITCH = 60
/** The camera aims this far ahead along the route */
export const FLYOVER_LOOK_AHEAD_M = 1500
/** The camera never comes closer than this to the ground under it */
export const FLYOVER_CLEARANCE_M = 150
/** Bearing averaging window: behind and ahead of the rider (1.5 km in total) */
export const BEARING_BACK_M = 250
export const BEARING_AHEAD_M = 1250
/**
 * The bearing window's edges are softened over this much road: each slice of road fades in
 * and out of the average instead of entering it at once, so the view turns without a jolt
 * when a sharp bend comes into the window (R38: the box window turned in small kicks)
 */
export const BEARING_SOFT_M = 250
/** The rider's position is averaged over this much road either side (calms zigzags) */
const ANCHOR_HALF_M = 250
/** Resampling step for directions and the ground fallback */
const STEP_M = 25
/** Playback: seconds per 10 km, and the clamps */
export const SECONDS_PER_10KM = 20
export const MIN_DURATION_S = 20
export const MAX_DURATION_S = 180
/** Lowest zoom the clearance rule may fall back to */
const MIN_ZOOM = 10
/** MapLibre's default vertical field of view */
const DEFAULT_FOV_DEG = 36.87
const EARTH_CIRCUMFERENCE_M = 40075016.686
const M_PER_DEG_LAT = 110540
const M_PER_DEG_LNG_EQUATOR = 111320

export interface FlyoverRoute {
  /** Distance of each route point, metres */
  d: number[]
  lng: number[]
  lat: number[]
  ele: number[]
  total: number
  /** Unwrapped road direction (degrees) of each STEP_M slice, its running integral, and the integral of that */
  heading: number[]
  headingSum: number[]
  headingSum2: number[]
  /** Resampled points every STEP_M (for the ground fallback), and the running integrals of lng and lat */
  sLng: number[]
  sLat: number[]
  sEle: number[]
  lngSum: number[]
  latSum: number[]
}

export interface RoutePoint {
  lng: number
  lat: number
  ele: number
  distance: number
}

export interface CameraOptions {
  /** Map canvas height in CSS pixels (the camera distance scales with it) */
  viewportHeightPx?: number
  /** Vertical field of view in degrees (MapLibre's getVerticalFieldOfView) */
  fovDeg?: number
  /**
   * Terrain exaggeration as drawn: 1 = true relief, 0 = flat map (3D off).
   * Elevations from the route are multiplied by it so they match the drawn ground
   */
  exaggeration?: number
  /**
   * Drawn ground height at a point (metres, already exaggerated), or null when unknown.
   * MapLibre's queryTerrainElevation fits; it may read 0 while tiles load, so the route
   * fallback below is kept as a floor
   */
  groundAt?: (lng: number, lat: number) => number | null
  zoom?: number
  pitch?: number
  lookAheadM?: number
  clearanceM?: number
  /** Where the rider sits below the centre, as a share of the half height (0 = centre) */
  riderScreenY?: number
}

export interface FlyoverCamera {
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
  /**
   * Height of the point the camera looks at (drawn metres). Pass it to jumpTo as
   * `elevation`: after any animated move with terrain on, MapLibre 5 stops following the
   * ground under the centre by itself, and the camera would keep a stale height
   */
  centerElevation: number
  /** Camera height in metres (drawn, so exaggerated like the terrain) */
  altitude: number
  /** Ground point under the camera, and the drawn ground height there */
  cameraLngLat: [number, number]
  groundUnderCamera: number
  /** The rider's point on the route at this distance */
  rider: RoutePoint
  /** The point the camera aims at: 1.5 km ahead, clamped to the finish */
  aim: RoutePoint
  /** The rider's averaged position, and how far ahead of it (along the bearing) the centre is */
  anchor: [number, number]
  aheadM: number
  distanceM: number
}

export interface FlightSpan {
  startM: number
  endM: number
}

/** Index of the last point at or before d (binary search) */
function indexAt(d: number[], x: number): number {
  let lo = 0
  let hi = d.length - 1
  if (x <= d[0]) return 0
  if (x >= d[hi]) return hi
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1
    if (d[mid] <= x) lo = mid
    else hi = mid
  }
  return lo
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x))
}

function rawPointAt(d: number[], lng: number[], lat: number[], ele: number[], x: number): RoutePoint {
  const last = d.length - 1
  const t0 = clamp(x, d[0], d[last])
  const i = indexAt(d, t0)
  if (i >= last) return { lng: lng[last], lat: lat[last], ele: ele[last], distance: d[last] }
  const span = d[i + 1] - d[i]
  const t = span > 0 ? (t0 - d[i]) / span : 0
  return {
    lng: lng[i] + (lng[i + 1] - lng[i]) * t,
    lat: lat[i] + (lat[i + 1] - lat[i]) * t,
    ele: ele[i] + (ele[i + 1] - ele[i]) * t,
    distance: t0,
  }
}

/** Compass bearing (0 = north, clockwise) of a local east/north vector */
function bearingOf(east: number, north: number): number {
  return ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360
}

function lngScale(lat: number): number {
  return M_PER_DEG_LNG_EQUATOR * Math.cos((lat * Math.PI) / 180)
}

/** Move a point `meters` along a compass bearing (local flat approximation, fine under 20 km) */
export function offsetPoint(lng: number, lat: number, bearingDeg: number, meters: number): [number, number] {
  const b = (bearingDeg * Math.PI) / 180
  const east = Math.sin(b) * meters
  const north = Math.cos(b) * meters
  return [lng + east / lngScale(lat), lat + north / M_PER_DEG_LAT]
}

function flatDistance(lng1: number, lat1: number, lng2: number, lat2: number): number {
  const kx = lngScale((lat1 + lat2) / 2)
  return Math.hypot((lng2 - lng1) * kx, (lat2 - lat1) * M_PER_DEG_LAT)
}

/**
 * Prepare a route for the camera: copies the points, resamples them every 25 m and
 * works out the road direction. Null when there is nothing to fly (under 2 points or 0 m)
 */
export function prepareFlyoverRoute(points: ElevationPoint[]): FlyoverRoute | null {
  if (points.length < 2) return null
  const d = points.map((p) => p.distance)
  const lng = points.map((p) => p.lng)
  const lat = points.map((p) => p.lat)
  const ele = points.map((p) => (Number.isFinite(p.elevation) ? p.elevation : 0))
  const start = d[0]
  const total = d[d.length - 1] - start
  if (!(total > 0)) return null
  // Distances from 0, whatever the first point says
  for (let i = 0; i < d.length; i++) d[i] -= start

  const sLng: number[] = []
  const sLat: number[] = []
  const sEle: number[] = []
  const n = Math.ceil(total / STEP_M)
  for (let k = 0; k <= n; k++) {
    const p = rawPointAt(d, lng, lat, ele, Math.min(k * STEP_M, total))
    sLng.push(p.lng)
    sLat.push(p.lat)
    sEle.push(p.ele)
  }

  // Direction of each 25 m slice, unwrapped so a turn never jumps by 360°. Slicing at
  // 25 m first stops a GPS back-step of a few metres from reading as a U-turn
  const heading: number[] = []
  let prev: number | null = null
  for (let k = 0; k < n; k++) {
    const kx = lngScale((sLat[k] + sLat[k + 1]) / 2)
    const east = (sLng[k + 1] - sLng[k]) * kx
    const north = (sLat[k + 1] - sLat[k]) * M_PER_DEG_LAT
    if (Math.hypot(east, north) < 0.5) {
      heading.push(prev ?? 0)
      continue
    }
    const b = bearingOf(east, north)
    const next: number = prev === null ? b : prev + (((b - (prev % 360) + 540) % 360) - 180)
    prev = next
    heading.push(next)
  }
  // A route whose first slices are all stationary: give them the first real direction
  const firstReal = heading.findIndex((_, k) => {
    const kx = lngScale(sLat[k])
    return Math.hypot((sLng[k + 1] - sLng[k]) * kx, (sLat[k + 1] - sLat[k]) * M_PER_DEG_LAT) >= 0.5
  })
  if (firstReal > 0) for (let k = 0; k < firstReal; k++) heading[k] = heading[firstReal]

  const headingSum = [0]
  const headingSum2 = [0]
  for (let k = 0; k < heading.length; k++) {
    headingSum.push(headingSum[k] + heading[k] * STEP_M)
    headingSum2.push(headingSum2[k] + headingSum[k] * STEP_M + (heading[k] * STEP_M * STEP_M) / 2)
  }
  // Position integrals (trapezoids on the 25 m grid) for an exact sliding average of the rider
  const lngSum = [0]
  const latSum = [0]
  for (let k = 0; k < n; k++) {
    lngSum.push(lngSum[k] + ((sLng[k] + sLng[k + 1]) / 2) * STEP_M)
    latSum.push(latSum[k] + ((sLat[k] + sLat[k + 1]) / 2) * STEP_M)
  }

  return { d, lng, lat, ele, total, heading, headingSum, headingSum2, sLng, sLat, sEle, lngSum, latSum }
}

/** The route point at a distance (clamped to the route) */
export function pointAt(route: FlyoverRoute, distanceM: number): RoutePoint {
  return rawPointAt(route.d, route.lng, route.lat, route.ele, distanceM)
}

/** Integral of the unwrapped heading from 0 to x */
function headingIntegral(route: FlyoverRoute, x: number): number {
  const n = route.heading.length
  if (n === 0) return 0
  const t = clamp(x, 0, n * STEP_M)
  const k = Math.min(n - 1, Math.floor(t / STEP_M))
  return route.headingSum[k] + route.heading[k] * (t - k * STEP_M)
}

/** Integral of headingIntegral from 0 to x (x within the sliced road) */
function headingIntegral2(route: FlyoverRoute, x: number): number {
  const n = route.heading.length
  if (n === 0) return 0
  const t = clamp(x, 0, n * STEP_M)
  const k = Math.min(n - 1, Math.floor(t / STEP_M))
  const u = t - k * STEP_M
  return route.headingSum2[k] + route.headingSum[k] * u + (route.heading[k] * u * u) / 2
}

/**
 * The camera bearing at a distance: the road's average direction from 250 m behind to
 * 1.25 km ahead, the window's edges softened over 250 m (a box average, averaged again over
 * 250 m). A U-turn swings the view by at most 180° over 1.5 km of road, and the turn rate
 * changes gradually instead of in kicks each time a sharp slice enters or leaves the window
 */
export function bearingAt(route: FlyoverRoute, distanceM: number): number {
  const segEnd = route.heading.length * STEP_M
  if (segEnd === 0) return 0
  const half = BEARING_SOFT_M / 2
  let a = distanceM - BEARING_BACK_M
  let b = distanceM + BEARING_AHEAD_M
  // Keep the window whole at the ends of the route (it slides back, never shrinks)
  if (a - half < 0) { b += half - a; a = half }
  if (b + half > segEnd) { a -= b + half - segEnd; b = segEnd - half }
  let avg: number
  if (a - half >= 0 && b - a > 1e-6) {
    const H2 = (x: number) => headingIntegral2(route, x)
    avg = (H2(b + half) - H2(b - half) - H2(a + half) + H2(a - half)) / ((b - a) * BEARING_SOFT_M)
  } else {
    // A route shorter than the window: the plain average of all of it
    if (segEnd < 1e-6) return ((route.heading[0] % 360) + 360) % 360
    avg = headingIntegral(route, segEnd) / segEnd
  }
  return ((avg % 360) + 360) % 360
}

/** The rider's position averaged over 250 m either side: the camera follows this, not each zigzag */
function anchorAt(route: FlyoverRoute, distanceM: number): [number, number] {
  const end = (route.sLng.length - 1) * STEP_M
  const a = clamp(distanceM - ANCHOR_HALF_M, 0, end)
  const b = clamp(distanceM + ANCHOR_HALF_M, 0, end)
  if (b - a < 1e-6) {
    const p = pointAt(route, distanceM)
    return [p.lng, p.lat]
  }
  // The exact average over [a, b] (not a sum of samples, which rippled as they crossed the
  // route's points): the anchor moves at an even pace
  return [
    (gridIntegral(route.sLng, route.lngSum, b) - gridIntegral(route.sLng, route.lngSum, a)) / (b - a),
    (gridIntegral(route.sLat, route.latSum, b) - gridIntegral(route.sLat, route.latSum, a)) / (b - a),
  ]
}

/** Integral from 0 to x of the 25 m grid values v (linear between grid points), sum = running trapezoids */
function gridIntegral(v: number[], sum: number[], x: number): number {
  const last = v.length - 1
  if (last < 1) return 0
  const t = clamp(x, 0, last * STEP_M)
  const k = Math.min(last - 1, Math.floor(t / STEP_M))
  const u = t - k * STEP_M
  return sum[k] + v[k] * u + ((v[k + 1] - v[k]) * u * u) / (2 * STEP_M)
}

/**
 * Highest route elevation within `radiusM` of a point, looking only at the road within
 * 10 km of `nearM` (so a far part of a loop doesn't count). Null when no road is that close
 */
function routeGroundNear(route: FlyoverRoute, lng: number, lat: number, nearM: number, radiusM: number): number | null {
  const from = Math.max(0, Math.floor((nearM - 10000) / STEP_M))
  const to = Math.min(route.sLng.length - 1, Math.ceil((nearM + 10000) / STEP_M))
  let best: number | null = null
  for (let k = from; k <= to; k++) {
    if (flatDistance(lng, lat, route.sLng[k], route.sLat[k]) <= radiusM) {
      if (best === null || route.sEle[k] > best) best = route.sEle[k]
    }
  }
  return best
}

/** Metres per pixel at a zoom and latitude (512 px world tiles, as MapLibre draws) */
export function metersPerPixel(zoom: number, lat: number): number {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((lat * Math.PI) / 180)) / (512 * Math.pow(2, zoom))
}

/**
 * Where the camera is at a distance along the route.
 * Pure: the same route, distance and options always give the same camera
 */
export function cameraAt(route: FlyoverRoute, distanceM: number, opts: CameraOptions = {}): FlyoverCamera {
  const pitch = opts.pitch ?? FLYOVER_PITCH
  const lookAhead = opts.lookAheadM ?? FLYOVER_LOOK_AHEAD_M
  const clearance = opts.clearanceM ?? FLYOVER_CLEARANCE_M
  const exaggeration = opts.exaggeration ?? 1
  const fov = opts.fovDeg ?? DEFAULT_FOV_DEG
  const heightPx = opts.viewportHeightPx ?? 800
  const riderScreenY = clamp(opts.riderScreenY ?? 0.5, 0, 0.9)

  const dist = clamp(distanceM, 0, route.total)
  const rider = pointAt(route, dist)
  const aim = pointAt(route, Math.min(dist + lookAhead, route.total))
  const bearing = bearingAt(route, dist)
  const [anchorLng, anchorLat] = anchorAt(route, dist)

  const pitchRad = (pitch * Math.PI) / 180
  const halfFov = ((fov / 2) * Math.PI) / 180
  // Camera to centre distance in pixels, as MapLibre computes it
  const cameraToCenterPx = heightPx / 2 / Math.tan(halfFov)
  // The rider's ray: below the horizon by (90° - pitch) plus a share of the half field of view
  const riderAngle = Math.PI / 2 - pitchRad + riderScreenY * halfFov

  const query = (lng: number, lat: number): number | null => {
    if (!opts.groundAt || exaggeration === 0) return null
    const v = opts.groundAt(lng, lat)
    return v !== null && Number.isFinite(v) ? v : null
  }
  const riderGround = rider.ele * exaggeration

  /** Lay out centre and camera for one zoom */
  const frame = (zoom: number) => {
    const meters = cameraToCenterPx * metersPerPixel(zoom, rider.lat)
    const above = meters * Math.cos(pitchRad)
    const behind = meters * Math.sin(pitchRad)
    let centerGround = riderGround
    let ahead = 0
    let center: [number, number] = [anchorLng, anchorLat]
    for (let i = 0; i < 2; i++) {
      // How far in front of the camera the rider's ray meets the rider's ground
      const riderBelow = Math.max(1, above + centerGround - riderGround)
      const riderFromCamera = riderBelow / Math.tan(riderAngle)
      ahead = clamp(behind - riderFromCamera, 0, lookAhead)
      center = offsetPoint(anchorLng, anchorLat, bearing, ahead)
      const alongEle = pointAt(route, dist + ahead).ele * exaggeration
      // The map reads 0 while a DEM tile loads: take the road's height then
      const q = query(center[0], center[1])
      centerGround = q !== null && q > 0 ? q : alongEle
    }
    const cameraLngLat = offsetPoint(center[0], center[1], bearing, -behind)
    const altitude = centerGround + above
    // Ground under the camera: the map's terrain where known, never below the road
    // within 500 m of it (the map reads 0 while a DEM tile loads)
    const fromRoute = routeGroundNear(route, cameraLngLat[0], cameraLngLat[1], dist, 500)
    const fromMap = query(cameraLngLat[0], cameraLngLat[1])
    let ground = riderGround
    if (fromRoute !== null) ground = Math.max(ground, fromRoute * exaggeration)
    if (fromMap !== null) ground = Math.max(ground, fromMap)
    return { center, cameraLngLat, altitude, centerGround, above, ground, ahead }
  }

  let zoom = opts.zoom ?? FLYOVER_ZOOM
  let f = frame(zoom)
  for (let i = 0; i < 6; i++) {
    const need = f.ground + clearance
    if (f.altitude >= need - 0.5 || zoom <= MIN_ZOOM) break
    // Zooming out by one level doubles the camera's height over the centre
    const wantAbove = Math.max(1, need - f.centerGround)
    zoom = Math.max(MIN_ZOOM, zoom - Math.log2(wantAbove / f.above) - 0.02)
    f = frame(zoom)
  }

  return {
    center: f.center,
    zoom,
    pitch,
    bearing,
    centerElevation: f.centerGround,
    altitude: f.altitude,
    cameraLngLat: f.cameraLngLat,
    groundUnderCamera: f.ground,
    rider,
    aim,
    anchor: [anchorLng, anchorLat],
    aheadM: f.ahead,
    distanceM: dist,
  }
}

/** Flight length in seconds for a distance: 20 s per 10 km, at least 20 s, at most 3 min */
export function durationFor(distanceM: number): number {
  const s = (Math.max(0, distanceM) / 10000) * SECONDS_PER_10KM
  return clamp(s, MIN_DURATION_S, MAX_DURATION_S)
}

/** The stretch to fly: the whole route, or [startM, endM] clamped to it (ends swapped if reversed) */
export function flightSpan(route: Pick<FlyoverRoute, 'total'>, segment?: [number, number] | null): FlightSpan {
  if (!segment) return { startM: 0, endM: route.total }
  const a = clamp(Math.min(segment[0], segment[1]), 0, route.total)
  const b = clamp(Math.max(segment[0], segment[1]), 0, route.total)
  if (b - a < 1) return { startM: 0, endM: route.total }
  return { startM: a, endM: b }
}

/** Metres flown per second at 1× playback: the same everywhere, climbs and descents alike */
export function metersPerSecond(span: FlightSpan): number {
  const len = span.endM - span.startM
  return len / durationFor(len)
}

/** Distance reached after `elapsedS` seconds at a playback rate (1 = normal), clamped to the span */
export function distanceAt(span: FlightSpan, elapsedS: number, playback = 1): number {
  return clamp(span.startM + Math.max(0, elapsedS) * playback * metersPerSecond(span), span.startM, span.endM)
}

export type { TileId }
export { tileFor }

/**
 * Tiles along the road from `distanceM` to `distanceM + aheadM` at zoom z, in the order the
 * camera reaches them, each once. Used to warm the next stretch before the camera gets there
 */
export function tilesAhead(route: FlyoverRoute, distanceM: number, aheadM: number, z: number, stepM = 200): TileId[] {
  const out: TileId[] = []
  const seen = new Set<string>()
  const end = Math.min(route.total, distanceM + aheadM)
  for (let x = Math.max(0, distanceM); ; x += stepM) {
    const at = Math.min(x, end)
    const p = pointAt(route, at)
    const t = tileFor(p.lng, p.lat, z)
    const key = `${t.z}/${t.x}/${t.y}`
    if (!seen.has(key)) {
      seen.add(key)
      out.push(t)
    }
    if (at >= end) break
  }
  return out
}
