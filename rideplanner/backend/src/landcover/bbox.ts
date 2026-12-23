// The box form of the corridor endpoints (/landcover, /crops, /forest-type, /world-tint): the
// same answer for a lng/lat box instead of a route, so World v2 can ask per z10 tile and share the
// cache entry between riders. Copied from the J6 /built-up box (which re-exports these).

export interface Bbox {
  west: number
  south: number
  east: number
  north: number
}

/** A box asked for by its corners may be this many degrees a side at most (a z10 tile is 0.35 degrees of latitude, 0.35 of longitude) */
export const MAX_BBOX_SPAN_DEG = 0.8
/** Box answers are keyed on the box rounded to this many degrees, so a z10 tile asked twice is one cache entry */
export const BBOX_KEY_DEG = 1e-4
/** A box has no corridor to thin, so the sampled-cell cap of the polyline form is raised to at least this */
export const MIN_BBOX_CELLS = 1_500_000
/** The query's box format */
export const BBOX_PATTERN = /^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/

/** minLng,minLat,maxLng,maxLat as a box, null when malformed, inverted, outside the world or wider than MAX_BBOX_SPAN_DEG */
export function parseBbox(s: string): Bbox | null {
  const v = s.split(',').map(Number)
  if (v.length !== 4 || v.some((x) => !Number.isFinite(x))) return null
  const [west, south, east, north] = v
  if (west < -180 || east > 180 || south < -85 || north > 85) return null
  if (east <= west || north <= south) return null
  if (east - west > MAX_BBOX_SPAN_DEG || north - south > MAX_BBOX_SPAN_DEG) return null
  return { west, south, east, north }
}

/** The cache key part of a box: its corners rounded to BBOX_KEY_DEG */
export function bboxKey(box: Bbox): string {
  const q = (x: number) => Math.round(x / BBOX_KEY_DEG)
  return `${q(box.west)},${q(box.south)},${q(box.east)},${q(box.north)}`
}

/** The two-point line whose bounding box is the box (gridFor with corridor 0 makes the grid of it) */
export function boxLine(box: Bbox): [number, number][] {
  return [[box.west, box.south], [box.east, box.north]]
}
