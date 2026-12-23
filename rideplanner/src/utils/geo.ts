import type { ElevationPoint } from '../types'
import { gradeColor } from '../config/palette'

/** Colour of a gradient band. Values live in config/palette (index.css mirror) */
export function gradientColor(pct: number, isDark = false): string {
  return gradeColor(pct, isDark)
}

export function findNearestElevationPoint(
  points: ElevationPoint[],
  lng: number,
  lat: number,
): ElevationPoint | null {
  if (!points.length) return null
  return points.reduce((best, pt) => {
    const d = (pt.lng - lng) ** 2 + (pt.lat - lat) ** 2
    const bd = (best.lng - lng) ** 2 + (best.lat - lat) ** 2
    return d < bd ? pt : best
  })
}

export function findNearestElevationPointIndex(
  points: ElevationPoint[],
  lng: number,
  lat: number,
): number {
  if (!points.length) return -1
  let bestIdx = 0
  let bestDist = (points[0].lng - lng) ** 2 + (points[0].lat - lat) ** 2
  for (let i = 1; i < points.length; i++) {
    const d = (points[i].lng - lng) ** 2 + (points[i].lat - lat) ** 2
    if (d < bestDist) { bestDist = d; bestIdx = i }
  }
  return bestIdx
}

export function bearingBetween(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLng = toRad(lng2 - lng1)
  const lat1R = toRad(lat1)
  const lat2R = toRad(lat2)
  const y = Math.sin(dLng) * Math.cos(lat2R)
  const x = Math.cos(lat1R) * Math.sin(lat2R) - Math.sin(lat1R) * Math.cos(lat2R) * Math.cos(dLng)
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}

export function routeHeadingAt(points: ElevationPoint[], idx: number): number | undefined {
  if (points.length < 2 || idx < 0) return undefined
  if (idx < points.length - 1) {
    return bearingBetween(points[idx].lat, points[idx].lng, points[idx + 1].lat, points[idx + 1].lng)
  }
  return bearingBetween(points[idx - 1].lat, points[idx - 1].lng, points[idx].lat, points[idx].lng)
}
