import { readCogTileValues, type Cog, type RangeFetcher } from '../landcover/cog-reader'
import { bilinear } from './terrain-tile'

/** A small LRU of decoded raster blocks, shared across requests (bounded memory) */
export class BlockCache {
  private readonly map = new Map<string, Promise<Float32Array | null>>()
  constructor(private readonly max: number) {}

  get(key: string, load: () => Promise<Float32Array | null>): Promise<Float32Array | null> {
    const hit = this.map.get(key)
    if (hit) {
      this.map.delete(key)
      this.map.set(key, hit)
      return hit
    }
    const p = load().catch(() => null)
    this.map.set(key, p)
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string)
    return p
  }
}

/**
 * Samples the full-resolution image of a GeoTIFF at fractional pixel positions (column, row from
 * the top-left corner): fetches the blocks the positions need (a few at a time), then bilinear
 * across block edges. NaN where there is no data
 */
export async function sampleCog(
  cog: Cog,
  fx: Float64Array,
  fy: Float64Array,
  fetchRange: RangeFetcher,
  cache: BlockCache,
  concurrency = 4,
): Promise<Float32Array> {
  const l = cog.levels[0]
  const tw = l.tileWidth
  const th = l.tileHeight
  const across = Math.ceil(l.width / tw)
  const need = new Set<number>()
  for (let i = 0; i < fx.length; i++) {
    if (!Number.isFinite(fx[i]) || fx[i] < -0.5 || fy[i] < -0.5 || fx[i] > l.width - 0.5 || fy[i] > l.height - 0.5)
      continue
    const x0 = Math.max(0, Math.floor(fx[i]))
    const y0 = Math.max(0, Math.floor(fy[i]))
    for (const x of [x0, Math.min(l.width - 1, x0 + 1)])
      for (const y of [y0, Math.min(l.height - 1, y0 + 1)]) need.add(Math.floor(y / th) * across + Math.floor(x / tw))
  }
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

  const nd = cog.noData
  const value = (x: number, y: number): number => {
    const b = blocks.get(Math.floor(y / th) * across + Math.floor(x / tw))
    if (!b) return NaN
    const v = b[(y % th) * tw + (x % tw)]
    return v === nd || !Number.isFinite(v) || v < -1000 ? NaN : v
  }
  const out = new Float32Array(fx.length).fill(NaN)
  // A 2 × 2 window through the shared bilinear (its no-data rules)
  const win = new Float32Array(4)
  for (let i = 0; i < fx.length; i++) {
    const x = fx[i]
    const y = fy[i]
    if (!Number.isFinite(x) || x < -0.5 || y < -0.5 || x > l.width - 0.5 || y > l.height - 0.5) continue
    const x0 = Math.min(l.width - 2, Math.max(0, Math.floor(x)))
    const y0 = Math.min(l.height - 2, Math.max(0, Math.floor(y)))
    win[0] = value(x0, y0)
    win[1] = value(x0 + 1, y0)
    win[2] = value(x0, y0 + 1)
    win[3] = value(x0 + 1, y0 + 1)
    out[i] = bilinear(win, 2, 2, Math.min(1, Math.max(0, x - x0)), Math.min(1, Math.max(0, y - y0)), null)
  }
  return out
}
