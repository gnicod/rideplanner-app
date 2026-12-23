/** Base32 alphabet of the geohash (no a, i, l, o) */
export const GEOHASH_BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz'

/** At most 4 characters (~39 x 20 km): presence never stores a more precise place */
export const GEOHASH_MAX = 4
export const GEOHASH_PATTERN = /^[0-9b-hjkmnp-z]{1,4}$/

const round2 = (v: number) => Math.round(v * 100) / 100

/** Centre of a geohash cell, rounded to 2 decimals (for Grafana's Geomap). Null when invalid */
export function decodeGeohash(hash: string): { lat: number; lon: number } | null {
  if (!GEOHASH_PATTERN.test(hash)) return null
  let lat: [number, number] = [-90, 90]
  let lon: [number, number] = [-180, 180]
  let even = true
  for (const c of hash) {
    const bits = GEOHASH_BASE32.indexOf(c)
    for (let b = 4; b >= 0; b--) {
      const on = (bits >> b) & 1
      const range = even ? lon : lat
      const mid = (range[0] + range[1]) / 2
      const next: [number, number] = on ? [mid, range[1]] : [range[0], mid]
      if (even) lon = next
      else lat = next
      even = !even
    }
  }
  return { lat: round2((lat[0] + lat[1]) / 2), lon: round2((lon[0] + lon[1]) / 2) }
}
