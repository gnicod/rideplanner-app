import { deflateSync } from 'node:zlib'

/**
 * Web Mercator terrain tiles (256 px) and their Terrarium PNG encoding, the format the 3D
 * world's DEM sampler already reads (lib/dem-elevation.ts terrariumHeight). Pure helpers.
 */

export const TILE_PX = 256

/** Longitude, latitude of a tile pixel's centre */
export function pixelLngLat(z: number, x: number, y: number, px: number, py: number): [number, number] {
  const n = 2 ** z * TILE_PX
  const gx = x * TILE_PX + px + 0.5
  const gy = y * TILE_PX + py + 0.5
  const lng = (gx / n) * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * gy) / n))) * 180) / Math.PI
  return [lng, lat]
}

/** A tile's bounds: [west, south, east, north] in degrees */
export function tileBounds(z: number, x: number, y: number): [number, number, number, number] {
  const n = 2 ** z
  const lng = (t: number) => (t / n) * 360 - 180
  const lat = (t: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * t) / n))) * 180) / Math.PI
  return [lng(x), lat(y + 1), lng(x + 1), lat(y)]
}

/** A tile's bounds in EPSG:3857 metres: [minx, miny, maxx, maxy] */
export function tileBounds3857(z: number, x: number, y: number): [number, number, number, number] {
  const half = 20037508.342789244
  const size = (2 * half) / 2 ** z
  return [-half + x * size, half - (y + 1) * size, -half + (x + 1) * size, half - y * size]
}

/** The pixel centres of a tile as two Float64Arrays (lng, lat), row-major */
export function tileGrid(z: number, x: number, y: number): { lng: Float64Array; lat: Float64Array } {
  const lng = new Float64Array(TILE_PX * TILE_PX)
  const lat = new Float64Array(TILE_PX * TILE_PX)
  for (let py = 0; py < TILE_PX; py++) {
    for (let px = 0; px < TILE_PX; px++) {
      const [a, b] = pixelLngLat(z, x, y, px, py)
      lng[py * TILE_PX + px] = a
      lat[py * TILE_PX + px] = b
    }
  }
  return { lng, lat }
}

/** Bilinear sample of a north-up grid (row 0 at the top); NaN where a neighbour is no-data */
export function bilinear(
  values: Float32Array,
  w: number,
  h: number,
  fx: number,
  fy: number,
  noData: number | null,
): number {
  const x0 = Math.floor(fx)
  const y0 = Math.floor(fy)
  if (x0 < 0 || y0 < 0 || x0 >= w - 1 || y0 >= h - 1) {
    // On the last row or column: nearest
    const xi = Math.min(w - 1, Math.max(0, Math.round(fx)))
    const yi = Math.min(h - 1, Math.max(0, Math.round(fy)))
    if (fx < -0.5 || fy < -0.5 || fx > w - 0.5 || fy > h - 0.5) return NaN
    const v = values[yi * w + xi]
    return v === noData || !Number.isFinite(v) || v < -1000 ? NaN : v
  }
  const ax = fx - x0
  const ay = fy - y0
  const a = values[y0 * w + x0]
  const b = values[y0 * w + x0 + 1]
  const c = values[(y0 + 1) * w + x0]
  const d = values[(y0 + 1) * w + x0 + 1]
  for (const v of [a, b, c, d]) if (v === noData || !Number.isFinite(v) || v < -1000) return NaN
  return (a * (1 - ax) + b * ax) * (1 - ay) + (c * (1 - ax) + d * ax) * ay
}

let crcTable: Uint32Array | null = null
function crc32(buf: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 255] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

/** Heights (m) → a Terrarium RGB PNG: (R × 256 + G + B / 256) − 32768; NaN is written as 0 m */
export function terrariumPng(heights: Float32Array, w = TILE_PX, h = TILE_PX): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < w; x++) {
      const hv = heights[y * w + x]
      const v = Math.min(65535.996, Math.max(0, (Number.isFinite(hv) ? hv : 0) + 32768))
      const i = row + 1 + x * 3
      raw[i] = Math.floor(v / 256)
      raw[i + 1] = Math.floor(v) % 256
      raw[i + 2] = Math.floor((v - Math.floor(v)) * 256)
    }
    // Sub filter (byte minus the pixel to its left): smooth terrain packs much smaller
    for (let x = w * 3 - 1; x >= 3; x--) raw[row + 1 + x] = (raw[row + 1 + x] - raw[row + 1 + x - 3]) & 255
    raw[row] = 1
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
