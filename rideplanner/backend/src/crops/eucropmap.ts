import { openCog, type Cog, type RangeFetcher } from '../landcover/cog-reader'
import { cellCentre, OUTSIDE, type GridSpec } from '../landcover/landcover-grid'
import { BlockCache, sampleCogNearest } from './nearest-sampler'

/**
 * EUCROPMAP 2022 (JRC, © European Union, CC BY 4.0): the crop type of every 10 m pixel of the
 * EU-27 in 2022, one 7 GB LZW GeoTIFF in ETRS89-LAEA (EPSG:3035), read by range (the reader keeps
 * its 2.3 million tile offsets in the file). The realism roadmap's Y4: the field mosaic.
 */

export const EUCROPMAP_URL =
  'https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/EUCROPMAP/2022/EU_CropMap_22_v1_stratum_EU27-HR.tif'
export const EUCROPMAP_CREDIT = 'EUCROPMAP 2022 © European Union, JRC (CC BY 4.0)'

/** The map's classes (its legend), indexed 1.. in the answer; 0 = no data */
export const CROP_CLASSES = [
  [100, 'artificial'],
  [211, 'common-wheat'],
  [212, 'durum-wheat'],
  [213, 'barley'],
  [214, 'rye'],
  [215, 'oats'],
  [216, 'maize'],
  [217, 'rice'],
  [218, 'triticale'],
  [219, 'other-cereals'],
  [221, 'potatoes'],
  [222, 'sugar-beet'],
  [223, 'other-root-crops'],
  [230, 'other-industrial-crops'],
  [231, 'sunflower'],
  [232, 'rapeseed'],
  [233, 'soya'],
  [240, 'dry-pulses'],
  [250, 'fodder-crops'],
  [290, 'bare-arable'],
  [300, 'woodland-shrubland'],
  [500, 'grassland'],
  [600, 'bare-land'],
  [700, 'water'],
  [800, 'wetland'],
] as const

const INDEX = new Map<number, number>(CROP_CLASSES.map(([code], i) => [code, i + 1]))

/** EPSG:3035 (ETRS89 Lambert azimuthal equal-area, GRS80) forward: lng/lat → easting/northing (m) */
export function toLaea(lng: number, lat: number): [number, number] {
  const a = 6378137
  const f = 1 / 298.257222101
  const e2 = 2 * f - f * f
  const e = Math.sqrt(e2)
  const rad = Math.PI / 180
  const q = (phi: number) => {
    const s = Math.sin(phi)
    return (1 - e2) * (s / (1 - e2 * s * s) - (1 / (2 * e)) * Math.log((1 - e * s) / (1 + e * s)))
  }
  const phi0 = 52 * rad
  const lam0 = 10 * rad
  const qP = q(Math.PI / 2)
  const beta = Math.asin(q(lat * rad) / qP)
  const beta0 = Math.asin(q(phi0) / qP)
  const rq = a * Math.sqrt(qP / 2)
  const d = (a * Math.cos(phi0)) / Math.sqrt(1 - e2 * Math.sin(phi0) ** 2) / (rq * Math.cos(beta0))
  const dl = lng * rad - lam0
  const b = rq * Math.sqrt(2 / (1 + Math.sin(beta0) * Math.sin(beta) + Math.cos(beta0) * Math.cos(beta) * Math.cos(dl)))
  const east = 4321000 + b * d * Math.cos(beta) * Math.sin(dl)
  const north = 3210000 + (b / d) * (Math.cos(beta0) * Math.sin(beta) - Math.sin(beta0) * Math.cos(beta) * Math.cos(dl))
  return [east, north]
}

/** Fills the corridor cells of `grid` with crop class indexes (1.., 0 = no data), the rest OUTSIDE */
export async function sampleCrops(
  grid: GridSpec,
  mask: Uint8Array,
  fetchRange: RangeFetcher,
  cogPromise: Promise<Cog | null>,
  cache: BlockCache,
  maxTiles = Infinity,
): Promise<{ cells: Uint8Array; tiles: number; ok: boolean }> {
  const out = new Uint8Array(grid.w * grid.h).fill(OUTSIDE)
  const idx: number[] = []
  for (let k = 0; k < mask.length; k++) if (mask[k]) idx.push(k)
  const cog = await cogPromise
  for (const k of idx) out[k] = 0
  if (!cog?.origin || !cog.pixelSize) return { cells: out, tiles: 0, ok: false }
  const fx = new Float64Array(idx.length)
  const fy = new Float64Array(idx.length)
  idx.forEach((k, j) => {
    const [lng, lat] = cellCentre(grid, k % grid.w, Math.floor(k / grid.w))
    const [east, north] = toLaea(lng, lat)
    fx[j] = (east - cog.origin![0]) / cog.pixelSize![0]
    fy[j] = (cog.origin![1] - north) / cog.pixelSize![1]
  })
  const { values, tiles } = await sampleCogNearest(cog, fx, fy, fetchRange, cache, { maxTiles })
  idx.forEach((k, j) => {
    out[k] = INDEX.get(values[j]) ?? 0
  })
  return { cells: out, tiles, ok: true }
}

export function openEucropmap(range: RangeFetcher, url = EUCROPMAP_URL): Promise<Cog | null> {
  return openCog(url, range)
}
