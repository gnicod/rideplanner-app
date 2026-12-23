import { openCog, type Cog, type RangeFetcher } from '../landcover/cog-reader'
import { cellCentre, OUTSIDE, type GridSpec } from '../landcover/landcover-grid'
import { BlockCache, sampleCogNearest } from '../crops/nearest-sampler'

/**
 * The forest type of every ~100 m pixel of the globe: the Forest-Type layer of the Copernicus
 * Global Land Service Land Cover 100 m, collection 3, epoch 2019 (Buchhorn et al., CC BY 4.0),
 * one 1 GB tiled BigTIFF in EPSG:4326 on Zenodo, read by range (256 px deflate tiles, no
 * overviews: we always read full resolution). Where the trees are needle-leaved or broadleaved,
 * evergreen or deciduous: the 3D world's forests by leaf type.
 *
 * Values: 0 unknown or no forest, 1 evergreen needle leaf, 2 evergreen broad leaf, 3 deciduous
 * needle leaf (larch), 4 deciduous broad leaf, 5 mixed.
 */

export const LC100_FOREST_URL =
  'https://zenodo.org/records/3939050/files/PROBAV_LC100_global_v3.0.1_2019-nrt_Forest-Type-layer_EPSG-4326.tif'
export const LC100_FOREST_CREDIT = 'Copernicus Global Land Service, Land Cover 100 m 2019 (Buchhorn et al., CC BY 4.0)'

/** The answer's classes, indexed 1..; 0 = unknown or no forest */
export const FOREST_CLASSES = [
  'evergreen-needle',
  'evergreen-broad',
  'deciduous-needle',
  'deciduous-broad',
  'mixed',
] as const

/** Fills the corridor cells of `grid` with forest class indexes (1..5, 0 = none), the rest OUTSIDE */
export async function sampleForest(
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
    fx[j] = (lng - cog.origin![0]) / cog.pixelSize![0]
    fy[j] = (cog.origin![1] - lat) / cog.pixelSize![1]
  })
  const { values, tiles } = await sampleCogNearest(cog, fx, fy, fetchRange, cache, { maxTiles })
  idx.forEach((k, j) => {
    const v = values[j]
    out[k] = v >= 1 && v <= 5 ? v : 0
  })
  return { cells: out, tiles, ok: true }
}

export function openLc100Forest(range: RangeFetcher, url = LC100_FOREST_URL): Promise<Cog | null> {
  return openCog(url, range)
}
