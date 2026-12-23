import { haversineDistance, pointToLineDistance } from '../shared/geo/geo.utils'

type LngLat = [number, number]

const M_PER_DEG_LAT = 110_574
const M_PER_DEG_LNG_EQUATOR = 111_320
/** Grid cells never get smaller than this (degrees): bounds the grid for tiny radii */
const MIN_CELL_DEG = 0.002

/**
 * Distance from a place to the route, and along it, without scanning the whole route per
 * place. getDistanceFromRoute / getDistanceAlongRoute are O(route points) each: a 500 km
 * ride (10k points) with 1,600 places took ~8 s of CPU in Node, which the local POI
 * source (a ~200 ms query) can't hide the way a slow Overpass did.
 *
 * Segments are bucketed in a grid of cells at least `maxDistance` wide. Any segment within
 * `maxDistance` of a place is found in the 5x5 cells around it (the segments are sampled
 * every half cell, hence ±2), so for places within `maxDistance`:
 * - distanceFrom() equals getDistanceFromRoute() (same segment formula, same minimum)
 * - distanceAlong() equals getDistanceAlongRoute() whenever the nearest route vertex is
 *   on a nearby segment, which it is for routed or recorded tracks (dense points)
 * Farther places get Infinity: callers drop them anyway.
 */
export class RouteProximity {
  private readonly cells = new Map<string, number[]>()
  /** Cumulative distance to each vertex, metres (haversine, like getDistanceAlongRoute) */
  private readonly cumulative: Float64Array
  private readonly cellLat: number
  private readonly cellLng: number
  /** Per-segment stamp, so a segment found in several cells is measured once per query */
  private readonly seen: Uint32Array
  private stamp = 0

  constructor(
    private readonly coords: LngLat[],
    maxDistance: number,
  ) {
    const n = coords.length
    this.cumulative = new Float64Array(n)
    for (let i = 1; i < n; i++)
      this.cumulative[i] = this.cumulative[i - 1] + haversineDistance(coords[i - 1], coords[i])
    this.seen = new Uint32Array(Math.max(0, n - 1))

    // Cells at least maxDistance wide everywhere on the route: size the longitude step for
    // the latitude where a degree of longitude is shortest
    let maxAbsLat = 0
    for (const c of coords) maxAbsLat = Math.max(maxAbsLat, Math.abs(c[1]))
    const cosLat = Math.max(0.01, Math.cos((Math.min(maxAbsLat, 89) * Math.PI) / 180))
    this.cellLat = Math.max(MIN_CELL_DEG, maxDistance / M_PER_DEG_LAT)
    this.cellLng = Math.max(MIN_CELL_DEG, maxDistance / (M_PER_DEG_LNG_EQUATOR * cosLat))

    for (let i = 0; i < n - 1; i++) {
      const [ax, ay] = coords[i]
      const [bx, by] = coords[i + 1]
      // Samples at most half a cell apart along the segment
      const steps = Math.max(
        1,
        Math.ceil(Math.max(Math.abs(bx - ax) / this.cellLng, Math.abs(by - ay) / this.cellLat) * 2),
      )
      let lastKey = ''
      for (let s = 0; s <= steps; s++) {
        const t = s / steps
        const key = this.key(ax + (bx - ax) * t, ay + (by - ay) * t)
        if (key === lastKey) continue
        lastKey = key
        const list = this.cells.get(key)
        if (!list) this.cells.set(key, [i])
        else if (list[list.length - 1] !== i) list.push(i)
      }
    }
  }

  private key(lng: number, lat: number): string {
    return `${Math.floor(lng / this.cellLng)}:${Math.floor(lat / this.cellLat)}`
  }

  /** Segments that may lie within maxDistance of the point */
  private candidates(point: LngLat): number[] {
    this.stamp++
    if (this.stamp === 0xffffffff) {
      this.seen.fill(0)
      this.stamp = 1
    }
    const cx = Math.floor(point[0] / this.cellLng)
    const cy = Math.floor(point[1] / this.cellLat)
    const out: number[] = []
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const list = this.cells.get(`${cx + dx}:${cy + dy}`)
        if (!list) continue
        for (const i of list) {
          if (this.seen[i] === this.stamp) continue
          this.seen[i] = this.stamp
          out.push(i)
        }
      }
    }
    return out
  }

  /**
   * Distance to the route in metres and the distance along it of the nearest nearby
   * vertex, or null when no segment is within reach (farther than maxDistance)
   */
  measure(point: LngLat): { from: number; along: number } | null {
    if (this.coords.length === 1) {
      return { from: haversineDistance(point, this.coords[0]), along: 0 }
    }
    const segments = this.candidates(point)
    if (segments.length === 0) return null
    let from = Infinity
    let nearestVertex = -1
    let nearestVertexDist = Infinity
    for (const i of segments) {
      const d = pointToLineDistance(point, this.coords[i], this.coords[i + 1])
      if (d < from) from = d
      for (const v of [i, i + 1]) {
        const dv = haversineDistance(point, this.coords[v])
        // Ties go to the first vertex along the route, like getDistanceAlongRoute
        if (dv < nearestVertexDist || (dv === nearestVertexDist && v < nearestVertex)) {
          nearestVertexDist = dv
          nearestVertex = v
        }
      }
    }
    return { from, along: this.cumulative[nearestVertex] }
  }
}
