/**
 * The class grid the 3D world reads: a lat/lng grid over the route's bounding box, `res`
 * metres a cell, filled only within `corridorM` of the route (other cells OUTSIDE), then
 * run-length encoded. Pure: the WorldCover sampling is passed in.
 */

type LngLat = [number, number]

/** Cells farther than the corridor */
export const OUTSIDE = 255
/** No data (open sea, a missing source tile) */
export const NO_DATA = 0

const M_PER_DEG_LAT = 111_320

export interface GridSpec {
  /** West edge and north edge, degrees */
  west: number
  north: number
  /** Cell size, degrees */
  dLng: number
  dLat: number
  w: number
  h: number
  res: number
  corridorM: number
}

/** The grid over a line's bbox padded by the corridor */
export function gridFor(line: LngLat[], res: number, corridorM: number): GridSpec {
  let w = 180
  let s = 90
  let e = -180
  let n = -90
  for (const [x, y] of line) {
    w = Math.min(w, x)
    e = Math.max(e, x)
    s = Math.min(s, y)
    n = Math.max(n, y)
  }
  const cos = Math.max(0.05, Math.cos((((s + n) / 2) * Math.PI) / 180))
  const dLat = res / M_PER_DEG_LAT
  const dLng = res / (M_PER_DEG_LAT * cos)
  const padLat = corridorM / M_PER_DEG_LAT
  const padLng = corridorM / (M_PER_DEG_LAT * cos)
  const west = w - padLng
  const north = n + padLat
  return {
    west,
    north,
    dLng,
    dLat,
    w: Math.ceil((e + padLng - west) / dLng),
    h: Math.ceil((north - (s - padLat)) / dLat),
    res,
    corridorM,
  }
}

/** 1 where a cell centre is within the corridor of the line, else 0 */
export function corridorMask(line: LngLat[], g: GridSpec): Uint8Array {
  const mask = new Uint8Array(g.w * g.h)
  const cos = g.dLat / g.dLng
  // Local metres: x east, y north, from the grid's NW corner
  const toX = (lng: number) => (lng - g.west) * M_PER_DEG_LAT * cos
  const toY = (lat: number) => (g.north - lat) * M_PER_DEG_LAT
  const r = g.corridorM
  const r2 = r * r
  for (let i = 0; i + 1 < line.length; i++) {
    const ax = toX(line[i][0])
    const ay = toY(line[i][1])
    const b = line[i + 1]
    const bx = toX(b[0])
    const by = toY(b[1])
    const x0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / g.res))
    const x1 = Math.min(g.w - 1, Math.ceil((Math.max(ax, bx) + r) / g.res))
    const y0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / g.res))
    const y1 = Math.min(g.h - 1, Math.ceil((Math.max(ay, by) + r) / g.res))
    const dx = bx - ax
    const dy = by - ay
    const len2 = dx * dx + dy * dy
    for (let y = y0; y <= y1; y++) {
      const py = (y + 0.5) * g.res
      for (let x = x0; x <= x1; x++) {
        const k = y * g.w + x
        if (mask[k]) continue
        const px = (x + 0.5) * g.res
        const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
        const ex = ax + t * dx - px
        const ey = ay + t * dy - py
        if (ex * ex + ey * ey <= r2) mask[k] = 1
      }
    }
  }
  return mask
}

/** Run-length encoding: (value u8, length varint) pairs, row-major */
export function encodeRle(cells: Uint8Array): Buffer {
  const out: number[] = []
  let i = 0
  while (i < cells.length) {
    const v = cells[i]
    let e = i + 1
    while (e < cells.length && cells[e] === v) e++
    out.push(v)
    let n = e - i
    while (n >= 128) {
      out.push((n & 127) | 128)
      n >>>= 7
    }
    out.push(n)
    i = e
  }
  return Buffer.from(out)
}

export function decodeRle(b: Uint8Array, n: number): Uint8Array {
  const out = new Uint8Array(n)
  let i = 0
  let p = 0
  while (i < n && p < b.length) {
    const v = b[p++]
    let len = 0
    let shift = 0
    for (;;) {
      const c = b[p++]
      len |= (c & 127) << shift
      if (c < 128) break
      shift += 7
    }
    out.fill(v, i, i + len)
    i += len
  }
  return out
}

/** Cell centre in degrees */
export function cellCentre(g: GridSpec, x: number, y: number): LngLat {
  return [g.west + (x + 0.5) * g.dLng, g.north - (y + 0.5) * g.dLat]
}
