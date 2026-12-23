import { CELL_ZOOM, SAMPLE_M } from './world-cells.constants'

/**
 * The corridor of a track as z14 cells, in the order the bake tool solves them
 * (tools/world-v2-bake/bake-core.ts `corridor`): one sample every 250 m along the track, the
 * (2r+1)^2 cells around each sample nearest ring first, then row by row, a cell kept at its first
 * visit. Pure maths on lng/lat, the same cells the client's cell-budget plans as R0 for r = 1.
 */
export interface Cell {
  z: number
  x: number
  y: number
}

export type TrackPoint = [number, number, number?]

const N = 2 ** CELL_ZOOM
const rad = (x: number) => (x * Math.PI) / 180

/** Metres between two lng/lat points (the harness's haversine, R = 6371 km) */
export function haversine(a: readonly (number | undefined)[], b: readonly (number | undefined)[]): number {
  const [lo1, la1, lo2, la2] = [a[0] as number, a[1] as number, b[0] as number, b[1] as number]
  const h =
    Math.sin(rad(la2 - la1) / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(rad(lo2 - lo1) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

/** The z14 tile under a lng/lat */
export function cellAt(lng: number, lat: number): Cell {
  const latRad = rad(Math.max(-85.0511, Math.min(85.0511, lat)))
  const tx = Math.floor(((lng + 180) / 360) * N)
  const ty = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * N)
  return { z: CELL_ZOOM, x: Math.max(0, Math.min(N - 1, tx)), y: Math.max(0, Math.min(N - 1, ty)) }
}

export const cellId = (c: Cell): string => `${c.z}/${c.x}/${c.y}`

/** Length of the track in metres */
export function trackLength(track: readonly TrackPoint[]): number {
  let d = 0
  for (let i = 1; i < track.length; i++) d += haversine(track[i - 1], track[i])
  return d
}

export function corridorCells(track: readonly TrackPoint[], radius: number): Cell[] {
  const dist: number[] = [0]
  for (let i = 1; i < track.length; i++) dist.push(dist[i - 1] + haversine(track[i - 1], track[i]))
  const total = dist[dist.length - 1]
  const order: Cell[] = []
  const seen = new Set<string>()
  let j = 0
  for (let d = 0; d <= total + 1e-6; d += SAMPLE_M) {
    while (j + 2 < track.length && dist[j + 1] < d) j++
    const a = track[j]
    const bi = Math.min(j + 1, track.length - 1)
    const b = track[bi]
    const t = dist[bi] > dist[j] ? Math.min(1, Math.max(0, (d - dist[j]) / (dist[bi] - dist[j]))) : 0
    const c = cellAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
    const ring: Cell[] = []
    for (let dy = -radius; dy <= radius; dy++)
      for (let dx = -radius; dx <= radius; dx++) ring.push({ z: CELL_ZOOM, x: c.x + dx, y: c.y + dy })
    const cheb = (p: Cell) => Math.max(Math.abs(p.x - c.x), Math.abs(p.y - c.y))
    ring.sort((p, q) => cheb(p) - cheb(q) || p.y - q.y || p.x - q.x)
    for (const r of ring) {
      const k = cellId(r)
      if (seen.has(k)) continue
      seen.add(k)
      order.push(r)
    }
  }
  return order
}

/** At most `max` points, ends kept, evenly strided */
export function thinTrack<T>(track: readonly T[], max: number): T[] {
  if (track.length <= max) return [...track]
  const out: T[] = []
  for (let i = 0; i < max; i++) out.push(track[Math.round((i * (track.length - 1)) / (max - 1))])
  return out
}
