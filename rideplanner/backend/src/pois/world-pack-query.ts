import type { Bbox } from '../landcover/bbox'
import { exactTile } from '../shared/world-packs/regions'
import type { Cell } from './world-pack-store'

type Point = [number, number]
interface Segment {
  a: Point
  b: Point
  box: Bbox
  scale: number
}
export interface QueryCell extends Cell {
  matches: (points: Point[], radius: number) => boolean
}

function cells(box: Bbox, z: number) {
  const size = 2 ** z
  const x = (lon: number) => ((lon + 180) * size) / 360
  const y = (lat: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * size) / 2
  const left = Math.floor(x(box.west)),
    right = Math.ceil(x(box.east)) - 1
  const top = Math.floor(y(box.north)),
    bottom = Math.ceil(y(box.south)) - 1
  // Bound I/O for large, arbitrary requests. Never return an incomplete box.
  if (left < 0 || top < 0 || right >= size || bottom >= size || (right - left + 1) * (bottom - top + 1) > 1024)
    return null
  const out: Cell[] = []
  for (let row = top; row <= bottom; row++) {
    for (let col = left; col <= right; col++) out.push({ x: col, y: row })
  }
  return out.length ? out : null
}

// Slab clipping also finds a fence passing through the box with both nodes outside.
function intersects([x, y]: Point, [u, v]: Point, box: Bbox) {
  let lo = 0,
    hi = 1
  const clip = (a: number, d: number, min: number, max: number) => {
    if (!d) return a >= min && a <= max
    const l = (min - a) / d,
      h = (max - a) / d
    lo = Math.max(lo, Math.min(l, h))
    hi = Math.min(hi, Math.max(l, h))
    return lo <= hi
  }
  return clip(x, u - x, box.west, box.east) && clip(y, v - y, box.south, box.north)
}

export function boxCells(box: Bbox, z: number): QueryCell[] | null {
  const tile = exactTile(z, [box.west, box.south, box.east, box.north])
  if (tile) return [{ ...tile, matches: () => true }]
  const matches = (pts: Point[]) => pts.some((p, i) => intersects(pts[i - 1] ?? p, p, box))
  return cells(box, z)?.map((cell) => ({ ...cell, matches })) ?? null
}

function side(a: Point, b: Point, p: Point) {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
}

// Local tangent plane in metres. Include intersections, even when both sets
// of vertices are outside the search radius (long barriers and power lines).
function nearby(p: Point, q: Point, { a, b, box, scale }: Segment, radius: number) {
  if (!intersects(p, q, box)) return false
  if (side(a, b, p) * side(a, b, q) < 0 && side(p, q, a) * side(p, q, b) < 0) return true
  const close = (u: Point, v: Point, w: Point) => {
    const dx = (v[0] - u[0]) * scale,
      dy = (v[1] - u[1]) * 111320
    const x = (w[0] - u[0]) * scale,
      y = (w[1] - u[1]) * 111320
    const t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)))
    return (x - t * dx) ** 2 + (y - t * dy) ** 2 <= radius ** 2
  }
  return close(a, b, p) || (p !== q && (close(a, b, q) || close(p, q, a) || close(p, q, b)))
}

export function corridorCells(line: Point[], radius: number): QueryCell[] | null {
  const buckets = new Map<number, { cell: Cell; segments: Segment[] }>()
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1],
      b = line[i]
    if (Math.max(Math.abs(a[1]), Math.abs(b[1])) > 85 || Math.abs(a[0] - b[0]) > 180) return null
    const scale = 111320 * Math.cos(((a[1] + b[1]) * Math.PI) / 360)
    const dx = radius / scale,
      dy = radius / 111320
    const box = {
      west: Math.min(a[0], b[0]) - dx,
      east: Math.max(a[0], b[0]) + dx,
      south: Math.min(a[1], b[1]) - dy,
      north: Math.max(a[1], b[1]) + dy,
    }
    const covered = cells(box, 13)
    if (!covered) return null
    for (const cell of covered) {
      const key = cell.y * 8192 + cell.x
      if (!buckets.has(key)) buckets.set(key, { cell, segments: [] })
      if (buckets.size > 256) return null
      buckets.get(key)!.segments.push({ a, b, box, scale })
    }
  }
  if (!buckets.size) return null
  return Array.from(buckets.values(), ({ cell, segments }) => ({
    ...cell,
    matches: (pts, r) => pts.some((p, i) => segments.some((s) => nearby(pts[i - 1] ?? p, p, s, r))),
  }))
}
