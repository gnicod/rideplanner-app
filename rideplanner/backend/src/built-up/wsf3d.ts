import { openCog, readCogTileValues, type Cog, type RangeFetcher } from '../landcover/cog-reader'
import { OUTSIDE, type GridSpec } from '../landcover/landcover-grid'
import type { BlockCache } from '../crops/nearest-sampler'

/**
 * How built up every ~90 m of the globe is, and how tall its buildings stand: the World Settlement
 * Footprint 3D (DLR, Esch et al. 2022, CC BY 4.0), two global Cloud-Optimized GeoTIFFs in
 * EPSG:4326 at 2.8 arcsec (512 px LZW tiles with overviews) read by HTTP range: the building
 * fraction (percent, 255 = no settlement) and the mean building height (int16, decimetres). The 3D
 * world's distant cities: Barcelona from Tibidabo, Lons-le-Saunier from Montaigu.
 */

export const WSF3D_FRACTION_URL = 'https://download.geoservice.dlr.de/WSF3D/files/global/WSF3D_V02_BuildingFraction.tif'
export const WSF3D_HEIGHT_URL = 'https://download.geoservice.dlr.de/WSF3D/files/global/WSF3D_V02_BuildingHeight.tif'
export const WSF3D_CREDIT = 'World Settlement Footprint 3D © DLR 2022 (Esch et al., CC BY 4.0)'

/** Height units in the answer: half metres (u8, so up to 127 m; 0 = unknown) */
export const HEIGHT_UNIT_M = 0.5

export interface BuiltUpCells {
  /** Built fraction per cell, percent 0..100; OUTSIDE beyond the corridor */
  f: Uint8Array
  /** Mean building height per cell (weighted by built fraction), half metres, 0 = none or unknown */
  h: Uint8Array
  tiles: number
  ok: boolean
}

/** The source tiles (level 0) the corridor cells of `grid` overlap, as [tx, ty] */
export function tilesFor(grid: GridSpec, mask: Uint8Array, cog: Cog): Array<[number, number]> {
  const l = cog.levels[0]
  const [ox, oy] = cog.origin!
  const [psx, psy] = cog.pixelSize!
  const tw = l.tileWidth * psx
  const th = l.tileHeight * psy
  const east = grid.west + grid.w * grid.dLng
  const south = grid.north - grid.h * grid.dLat
  const across = Math.ceil(l.width / l.tileWidth)
  const down = Math.ceil(l.height / l.tileHeight)
  const tx0 = Math.max(0, Math.floor((grid.west - ox) / tw))
  const tx1 = Math.min(across - 1, Math.floor((east - ox) / tw))
  const ty0 = Math.max(0, Math.floor((oy - grid.north) / th))
  const ty1 = Math.min(down - 1, Math.floor((oy - south) / th))
  const out: Array<[number, number]> = []
  for (let ty = ty0; ty <= ty1; ty++) {
    const n = oy - ty * th
    const s = n - th
    const r0 = Math.max(0, Math.floor((grid.north - n) / grid.dLat))
    const r1 = Math.min(grid.h - 1, Math.floor((grid.north - s) / grid.dLat))
    for (let tx = tx0; tx <= tx1; tx++) {
      const w = ox + tx * tw
      const c0 = Math.max(0, Math.floor((w - grid.west) / grid.dLng))
      const c1 = Math.min(grid.w - 1, Math.floor((w + tw - grid.west) / grid.dLng))
      let any = false
      for (let r = r0; r <= r1 && !any; r++)
        for (let c = c0; c <= c1; c++)
          if (mask[r * grid.w + c]) {
            any = true
            break
          }
      if (any) out.push([tx, ty])
    }
  }
  return out
}

/**
 * The corridor cells of `grid` from every full-resolution pixel inside them: the mean built
 * fraction and the fraction-weighted mean building height. Other cells OUTSIDE (f) and 0 (h). A
 * missing source tile reads as open country; a height map that does not share the fraction map's
 * pixel grid is left out (heights unknown)
 */
export async function sampleBuiltUp(
  grid: GridSpec,
  mask: Uint8Array,
  fetchRange: RangeFetcher,
  cogs: Promise<[Cog | null, Cog | null]>,
  cache: BlockCache,
  maxTiles = Infinity,
): Promise<BuiltUpCells> {
  const n = grid.w * grid.h
  const f = new Uint8Array(n).fill(OUTSIDE)
  const h = new Uint8Array(n)
  const [fc, hc0] = await cogs
  for (let k = 0; k < n; k++) if (mask[k]) f[k] = 0
  if (!fc?.origin || !fc.pixelSize) return { f, h, tiles: 0, ok: false }
  const l = fc.levels[0]
  const hl = hc0?.levels[0]
  const sameGrid = (a: number, b: number) => Math.abs(a - b) < 1e-9
  const hc =
    hc0?.origin &&
    hc0.pixelSize &&
    hl &&
    sameGrid(hc0.origin[0], fc.origin[0]) &&
    sameGrid(hc0.origin[1], fc.origin[1]) &&
    sameGrid(hc0.pixelSize[0], fc.pixelSize[0]) &&
    sameGrid(hc0.pixelSize[1], fc.pixelSize[1]) &&
    hl.tileWidth === l.tileWidth &&
    hl.tileHeight === l.tileHeight
      ? hc0
      : null
  const tiles = tilesFor(grid, mask, fc)
  if (tiles.length > maxTiles) throw new Error(`needs ${tiles.length} source tiles (max ${maxTiles})`)
  const sumF = new Float32Array(n)
  const cnt = new Uint16Array(n)
  const sumFH = new Float32Array(n)
  const sumW = new Float32Array(n)
  const [ox, oy] = fc.origin
  const [psx, psy] = fc.pixelSize
  const tw = l.tileWidth
  const th = l.tileHeight
  const add = (tx: number, ty: number, fb: Float32Array, hb: Float32Array | null) => {
    for (let py = 0; py < th; py++) {
      const lat = oy - (ty * th + py + 0.5) * psy
      const r = Math.floor((grid.north - lat) / grid.dLat)
      if (r < 0 || r >= grid.h) continue
      const lng0 = ox + (tx * tw + 0.5) * psx
      for (let px = 0; px < tw; px++) {
        const c = Math.floor((lng0 + px * psx - grid.west) / grid.dLng)
        if (c < 0 || c >= grid.w) continue
        const k = r * grid.w + c
        if (!mask[k]) continue
        const v = fb[py * tw + px]
        const fv = v >= 0 && v <= 100 ? v : 0
        sumF[k] += fv
        cnt[k]++
        if (fv > 0 && hb) {
          const hv = hb[py * tw + px]
          if (hv > 0 && hv < 32767) {
            sumFH[k] += fv * hv * 0.1
            sumW[k] += fv
          }
        }
      }
    }
  }
  let next = 0
  const worker = async () => {
    while (next < tiles.length) {
      const [tx, ty] = tiles[next++]
      const fb = await cache.get(`${fc.url}#${tx},${ty}`, () => readCogTileValues(fc, 0, tx, ty, fetchRange))
      if (!fb) continue
      const hb = hc
        ? await cache.get(`${hc.url}#${tx},${ty}`, () => readCogTileValues(hc, 0, tx, ty, fetchRange))
        : null
      add(tx, ty, fb, hb)
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, tiles.length) }, worker))
  for (let k = 0; k < n; k++) {
    if (!mask[k] || !cnt[k]) continue
    f[k] = Math.min(100, Math.round(sumF[k] / cnt[k]))
    if (sumW[k] > 0) h[k] = Math.max(1, Math.min(254, Math.round(sumFH[k] / sumW[k] / HEIGHT_UNIT_M)))
  }
  return { f, h, tiles: tiles.length, ok: true }
}

export function openWsf3d(range: RangeFetcher): Promise<[Cog | null, Cog | null]> {
  return Promise.all([openCog(WSF3D_FRACTION_URL, range), openCog(WSF3D_HEIGHT_URL, range).catch(() => null)])
}
