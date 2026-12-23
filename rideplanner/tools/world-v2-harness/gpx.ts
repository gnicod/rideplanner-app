// The route as the planner hands it (shared by the harness and the blob bake)
import { readFileSync } from 'node:fs'

const rad = (x: number) => (x * Math.PI) / 180
const hav = (a: number[], b: number[]) => {
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

/** The route as the planner hands it (the render harness's GPX swap): lng, lat, elevation, metres along */
export function gpxPoints(file: string) {
  const pts = [...readFileSync(file, 'utf8').matchAll(/<trkpt (?:lat="([-\d.]+)" lon="([-\d.]+)"|lon="([-\d.]+)" lat="([-\d.]+)")(?:\/>|>\s*(?:<ele>([-\d.]+)<\/ele>)?)/g)]
    .map((m) => [Number(m[2] ?? m[3]), Number(m[1] ?? m[4]), Number(m[5] ?? 0)])
  let d = 0
  return pts.map((p, i) => {
    if (i) d += hav(pts[i - 1], p)
    return { lng: p[0], lat: p[1], elevation: p[2], distance: d }
  })
}

