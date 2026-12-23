import { positionAt } from '../lib/indoor/recorder'
import type { ElevationPoint } from '../types'

export type Sample = [lng: number, lat: number, metres: number, elevation: number]
export interface Course {
  world?: string
  scenic: boolean
  open: boolean
  points: Sample[]
}

// Bounded, distance-spaced samples. The PC sends the full precision rider position
// separately, so a switchback on a long route doesn't move the rider off the road.
export function course(points: ElevationPoint[], world: string | undefined, scenic: boolean, open: boolean): Course {
  const end = points.at(-1)?.distance ?? 0
  const count = Math.min(points.length, 600)
  const samples = Array.from({ length: count }, (_, i): Sample => {
    const d = end * i / Math.max(1, count - 1)
    const p = positionAt(points, d)
    return [+p.lon.toFixed(6), +p.lat.toFixed(6), Math.round(d), Math.round(p.ele)]
  })
  return { points: samples, world, scenic, open }
}

export function validCourse(c: Course) {
  return c && Array.isArray(c.points) && c.points.length >= 2 && c.points.length <= 600 &&
    c.points.every(p => Array.isArray(p) && p.length === 4 && p.every(Number.isFinite) &&
      Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90)
}
