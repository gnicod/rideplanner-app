import { cellCentre, type GridSpec } from '../landcover/landcover-grid'

/**
 * Real ground colour along a route from Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), for a
 * subtle tint on the 3D world's ground (field patterns). Web Mercator WMTS tiles at ~13-20 m a
 * pixel, averaged into a coarse lat/lng grid over the route corridor (pure parts here).
 *
 * The 2016 layer (`s2cloudless_3857`) is the one EOX still publishes under CC BY 4.0 (its WMTS
 * capabilities say so); the later years are CC BY-NC-SA 4.0 for non-commercial use, with a
 * paid licence for commercial use.
 */

export const EOX_WMTS = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/'
export const TINT_CREDIT =
  'Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)'
/** Equator metres per pixel at zoom 0 (256 px tiles) */
const MPP0 = 156_543.033928

export function tileUrl(z: number, x: number, y: number, base = EOX_WMTS): string {
  return `${base}${z}/${y}/${x}.jpg`
}

/** Global pixel (fractional) of a point at zoom z */
export function mercatorPixel(lng: number, lat: number, z: number): [number, number] {
  const n = 256 * 2 ** z
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180)
  return [((lng + 180) / 360) * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n]
}

/** The coarsest zoom whose pixels are at most `maxMpp` metres at this latitude (10..14) */
export function zoomFor(lat: number, maxMpp = 20): number {
  const z = Math.ceil(Math.log2((MPP0 * Math.cos((lat * Math.PI) / 180)) / maxMpp))
  return Math.min(14, Math.max(10, z))
}

export function metresPerPixel(lat: number, z: number): number {
  return (MPP0 * Math.cos((lat * Math.PI) / 180)) / 2 ** z
}

/** The tiles (x, y) the corridor cells need at zoom z */
export function tilesNeeded(g: GridSpec, mask: Uint8Array, z: number): Set<string> {
  const out = new Set<string>()
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (!mask[y * g.w + x]) continue
      const [lng, lat] = cellCentre(g, x, y)
      const [px, py] = mercatorPixel(lng, lat, z)
      out.add(`${Math.floor(px / 256)}/${Math.floor(py / 256)}`)
    }
  }
  return out
}

/** RGB tile pixels by "x/y" (null = no tile there) */
export type TileRgb = Map<string, Uint8Array | null>

/** RGB565 for a cell without imagery */
export const TINT_NONE = 0xffff

/** The binary answer's header size, bytes; the rows follow */
export const TINT_HEADER = 52

/**
 * Each corridor cell's mean colour over its footprint as RGB565, packed for the wire:
 * 'TN2' 0, f64 west, north, dLng, dLat, u32 w, h, u16 res, corridorM, u8 zoom (padded to 52 bytes),
 * then for each row (north first): u16 run count, then per run u16 first column, u16 length and
 * one u16 colour per cell (0xffff = no imagery). Little endian. Only the corridor is sent, and the
 * client keeps it as it is (row runs): no bounding-box raster on either side
 */
export function tintRows(g: GridSpec, mask: Uint8Array, z: number, tiles: TileRgb): Buffer {
  const midLat = g.north - (g.h * g.dLat) / 2
  const r = Math.max(0, Math.floor(g.res / metresPerPixel(midLat, z) / 2))
  const colour = (x: number, y: number): number => {
    const [lng, lat] = cellCentre(g, x, y)
    const [px, py] = mercatorPixel(lng, lat, z)
    let sr = 0
    let sg = 0
    let sb = 0
    let cnt = 0
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const gx = Math.floor(px) + dx
        const gy = Math.floor(py) + dy
        const t = tiles.get(`${Math.floor(gx / 256)}/${Math.floor(gy / 256)}`)
        if (!t) continue
        const i = ((((gy % 256) + 256) % 256) * 256 + (((gx % 256) + 256) % 256)) * 3
        sr += t[i]
        sg += t[i + 1]
        sb += t[i + 2]
        cnt++
      }
    }
    if (!cnt) return TINT_NONE
    const v =
      ((Math.round(sr / cnt / 8.226) & 31) << 11) |
      ((Math.round(sg / cnt / 4.048) & 63) << 5) |
      (Math.round(sb / cnt / 8.226) & 31)
    // A real white would read as "no imagery": one step off
    return v === TINT_NONE ? 0xfffe : v
  }
  const parts: Buffer[] = []
  const head = Buffer.alloc(TINT_HEADER)
  head.write('TN2', 0, 'latin1')
  head.writeDoubleLE(g.west, 4)
  head.writeDoubleLE(g.north, 12)
  head.writeDoubleLE(g.dLng, 20)
  head.writeDoubleLE(g.dLat, 28)
  head.writeUInt32LE(g.w, 36)
  head.writeUInt32LE(g.h, 40)
  head.writeUInt16LE(g.res, 44)
  head.writeUInt16LE(g.corridorM, 46)
  head.writeUInt8(z, 48)
  parts.push(head)
  for (let y = 0; y < g.h; y++) {
    const runs: Array<[number, number]> = []
    let x = 0
    while (x < g.w) {
      if (!mask[y * g.w + x]) {
        x++
        continue
      }
      let e = x
      while (e < g.w && mask[y * g.w + e] && e - x < 65535) e++
      runs.push([x, e - x])
      x = e
    }
    const row = Buffer.alloc(2 + runs.reduce((acc, [, len]) => acc + 4 + len * 2, 0))
    row.writeUInt16LE(runs.length, 0)
    let p = 2
    for (const [start, len] of runs) {
      row.writeUInt16LE(start, p)
      row.writeUInt16LE(len, p + 2)
      p += 4
      for (let k = 0; k < len; k++, p += 2) row.writeUInt16LE(colour(start + k, y), p)
    }
    parts.push(row)
  }
  return Buffer.concat(parts)
}
