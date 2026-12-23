import { readCogTileValues, type Cog, type RangeFetcher } from '../landcover/cog-reader'
import { BlockCache } from '../terrain/raster-sampler'

export { BlockCache }

/**
 * Class rasters must not be interpolated: the nearest pixel of the full-resolution image at
 * each fractional position (column, row from the top-left corner). Fetches the blocks the
 * positions need, a few at a time; 0 outside the image or where a block is missing
 */
export async function sampleCogNearest(
  cog: Cog,
  fx: Float64Array,
  fy: Float64Array,
  fetchRange: RangeFetcher,
  cache: BlockCache,
  { concurrency = 4, maxTiles = Infinity }: { concurrency?: number; maxTiles?: number } = {},
): Promise<{ values: Float32Array; tiles: number }> {
  const l = cog.levels[0]
  const across = Math.ceil(l.width / l.tileWidth)
  const at = new Int32Array(fx.length).fill(-1)
  const need = new Set<number>()
  for (let i = 0; i < fx.length; i++) {
    const x = Math.floor(fx[i])
    const y = Math.floor(fy[i])
    if (!(x >= 0 && y >= 0 && x < l.width && y < l.height)) continue
    const k = Math.floor(y / l.tileHeight) * across + Math.floor(x / l.tileWidth)
    need.add(k)
    at[i] = k
  }
  if (need.size > maxTiles) throw new Error(`needs ${need.size} source tiles (max ${maxTiles})`)
  const blocks = new Map<number, Float32Array | null>()
  const keys = [...need]
  let next = 0
  const worker = async () => {
    while (next < keys.length) {
      const k = keys[next++]
      const bx = k % across
      const by = Math.floor(k / across)
      blocks.set(k, await cache.get(`${cog.url}#${bx},${by}`, () => readCogTileValues(cog, 0, bx, by, fetchRange)))
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, keys.length) }, worker))
  const values = new Float32Array(fx.length)
  for (let i = 0; i < fx.length; i++) {
    if (at[i] < 0) continue
    const b = blocks.get(at[i])
    if (!b) continue
    const x = Math.floor(fx[i]) % l.tileWidth
    const y = Math.floor(fy[i]) % l.tileHeight
    values[i] = b[y * l.tileWidth + x]
  }
  return { values, tiles: keys.length }
}
