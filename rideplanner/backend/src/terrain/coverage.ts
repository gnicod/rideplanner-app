/**
 * Where each national high-resolution terrain source applies: hand-simplified outlines (5-10 km
 * accurate near a border, coasts drawn wide; the same rings as the frontend's
 * lib/world3d/zones.ts). Pixels a source has no data for fall through to the next one.
 */

type Ring = ReadonlyArray<readonly [number, number]>

export function inRing(ring: Ring, lng: number, lat: number): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

const inBox = (lng: number, lat: number, w: number, s: number, e: number, n: number) =>
  lng >= w && lng <= e && lat >= s && lat <= n

export const CH: Ring = [
  [5.95, 46.13],
  [6.8, 45.93],
  [7.04, 45.92],
  [7.86, 45.92],
  [8.44, 46.46],
  [9.04, 45.84],
  [9.29, 46.5],
  [10.13, 46.23],
  [10.47, 46.55],
  [10.49, 46.94],
  [9.6, 47.05],
  [9.53, 47.27],
  [9.6, 47.53],
  [8.57, 47.81],
  [7.59, 47.59],
  [7.0, 47.5],
  [6.85, 47.35],
  [6.75, 47.06],
  [6.45, 46.9],
  [6.37, 46.71],
  [6.15, 46.58],
  [6.08, 46.45],
]
export const ES: Ring = [
  [-1.79, 43.38],
  [-1.38, 43.03],
  [-0.72, 42.92],
  [0.0, 42.69],
  [0.69, 42.86],
  [1.44, 42.6],
  [1.73, 42.5],
  [2.32, 42.42],
  [3.17, 42.43],
  [3.5, 41.8],
  [0.9, 40.8],
  [0.4, 40.0],
  [-0.2, 39.4],
  [0.4, 38.8],
  [-0.6, 37.5],
  [-2.1, 36.6],
  [-5.6, 35.9],
  [-6.5, 36.7],
  [-7.4, 37.2],
  [-7.5, 37.6],
  [-7.0, 38.0],
  [-7.3, 38.5],
  [-7.0, 39.0],
  [-7.5, 39.6],
  [-6.9, 40.25],
  [-6.9, 41.0],
  [-6.2, 41.6],
  [-6.6, 41.95],
  [-8.2, 41.9],
  [-8.9, 42.1],
  [-9.4, 43.0],
  [-8.0, 43.9],
  [-5.8, 43.7],
  [-3.8, 43.55],
]
export const FR: Ring = [
  [1.6, 51.1],
  [2.55, 51.09],
  [3.6, 50.5],
  [4.2, 50.27],
  [4.85, 49.79],
  [5.47, 49.5],
  [5.73, 49.55],
  [6.36, 49.47],
  [7.0, 49.15],
  [8.23, 48.97],
  [7.8, 48.5],
  [7.53, 48.0],
  [7.58, 47.59],
  [7.0, 47.5],
  [6.85, 47.35],
  [6.75, 47.06],
  [6.45, 46.9],
  [6.37, 46.71],
  [6.15, 46.58],
  [6.08, 46.45],
  [5.95, 46.13],
  [6.8, 45.93],
  [6.8, 45.83],
  [7.13, 45.26],
  [6.85, 45.13],
  [6.95, 44.43],
  [7.66, 44.17],
  [7.53, 43.78],
  [6.5, 42.9],
  [3.17, 42.43],
  [2.32, 42.42],
  [1.73, 42.5],
  [1.44, 42.6],
  [0.69, 42.86],
  [0.0, 42.69],
  [-0.72, 42.92],
  [-1.38, 43.03],
  [-1.79, 43.38],
  [-1.9, 46.0],
  [-2.8, 47.1],
  [-4.9, 47.6],
  [-5.2, 48.5],
  [-3.0, 49.0],
  [-1.6, 48.8],
  [-2.0, 49.8],
  [0.1, 49.7],
  [1.4, 50.3],
]

/** South Tyrol (Alto Adige), drawn generously: the provincial DTM has no data outside the province */
export const BZ: Ring = [
  [10.36, 46.7],
  [10.4, 46.48],
  [10.62, 46.4],
  [11.0, 46.44],
  [11.14, 46.2],
  [11.42, 46.28],
  [11.66, 46.38],
  [11.88, 46.42],
  [12.12, 46.55],
  [12.52, 46.64],
  [12.42, 46.78],
  [12.26, 46.9],
  [12.2, 47.1],
  [11.75, 47.03],
  [11.45, 47.04],
  [11.08, 46.95],
  [10.72, 46.82],
  [10.46, 46.89],
]
/** Italy (the frontend's zones.ts ring), plus Sicily and Sardinia below */
export const IT: Ring = [
  [7.53, 43.78],
  [7.66, 44.17],
  [6.95, 44.43],
  [6.85, 45.13],
  [7.13, 45.26],
  [6.8, 45.83],
  [7.04, 45.92],
  [7.86, 45.92],
  [8.44, 46.46],
  [9.04, 45.84],
  [9.29, 46.5],
  [10.13, 46.23],
  [10.47, 46.55],
  [10.47, 46.85],
  [12.2, 47.08],
  [13.7, 46.52],
  [13.72, 45.6],
  [13.0, 45.6],
  [12.3, 44.9],
  [13.6, 43.5],
  [15.0, 42.0],
  [16.2, 41.9],
  [18.6, 40.1],
  [17.0, 38.9],
  [16.0, 37.9],
  [15.6, 38.2],
  [15.7, 40.0],
  [14.3, 40.8],
  [12.0, 41.9],
  [10.5, 42.9],
  [9.85, 44.05],
  [8.7, 44.4],
]

export type TerrainRegion = 'CH' | 'FR' | 'ES' | 'BZ' | 'IT'

/** The national sources that may cover a point (a border pixel can sit in two) */
export function regionsAt(lng: number, lat: number): TerrainRegion[] {
  const out: TerrainRegion[] = []
  if (inRing(CH, lng, lat)) out.push('CH')
  if (inRing(FR, lng, lat) || inBox(lng, lat, 8.5, 41.33, 9.6, 43.05)) out.push('FR')
  if (inRing(ES, lng, lat) || inBox(lng, lat, 1.1, 38.6, 4.4, 40.1) || inBox(lng, lat, -18.3, 27.5, -13.3, 29.5))
    out.push('ES')
  if (inRing(BZ, lng, lat)) out.push('BZ')
  if (inRing(IT, lng, lat) || inBox(lng, lat, 12.4, 36.6, 15.7, 38.3) || inBox(lng, lat, 8.1, 38.8, 9.9, 41.25))
    out.push('IT')
  return out
}

/** The national sources touching a tile: tested at its corners, edges' middles and centre */
export function regionsForTile(bounds: [number, number, number, number]): TerrainRegion[] {
  const [w, s, e, n] = bounds
  const set = new Set<TerrainRegion>()
  for (const fx of [0, 0.5, 1])
    for (const fy of [0, 0.5, 1]) for (const r of regionsAt(w + (e - w) * fx, s + (n - s) * fy)) set.add(r)
  // Priority: the finest first
  return (['CH', 'FR', 'ES', 'BZ', 'IT'] as TerrainRegion[]).filter((r) => set.has(r))
}
