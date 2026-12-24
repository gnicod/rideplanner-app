import { open, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PmTiles } from '../buildings/pmtiles'
import { covers, parseCatalog, type Region } from '../shared/world-packs/regions'
import { decodeTile, expandTile, type PackedTile } from '../shared/world-packs/pack-codec'
import type { MarkFeature } from './world-marks-query'

export interface Cell {
  x: number
  y: number
}
type Expanded = Awaited<ReturnType<typeof expandTile>>

// A bounded cache across all archives. Neighbouring road, detail and crossing
// queries typically resolve the same home tiles, often at the same time.
function cached<T>(limit: number) {
  const values = new Map<string, Promise<T>>()
  return (key: string, load: () => Promise<T>) => {
    const value =
      values.get(key) ??
      load().catch((error) => {
        if (values.get(key) === value) values.delete(key)
        throw error
      })
    values.delete(key)
    values.set(key, value)
    if (values.size > limit) values.delete(values.keys().next().value!)
    return value
  }
}

async function fileRange(path: string, start: number, end: number, expectedSize: number) {
  const length = end - start
  if (!Number.isSafeInteger(length) || length < 1 || length > 32 * 1024 * 1024) throw new Error('Bad pack range')
  const file = await open(path, 'r')
  try {
    // A truncated upload may still have a valid header and readable early tiles.
    if (start === 0 && (await file.stat()).size !== expectedSize) throw new Error('Pack size mismatch')
    const bytes = Buffer.allocUnsafe(length)
    const result = await file.read(bytes, 0, length, start)
    if (result.bytesRead !== length) throw new Error('Incomplete pack')
    return bytes
  } finally {
    await file.close()
  }
}

/** A snapshot of one atomically published catalog. Every reference stays in its own file. */
export class WorldPackStore {
  private readonly archives = new Map<Region, PmTiles>()
  private readonly raw = cached<PackedTile | undefined>(24)
  private readonly expanded = cached<Expanded | undefined>(8)

  static async load(directory: string) {
    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'))
    const store = new WorldPackStore()
    for (const region of parseCatalog(manifest)) {
      const archive = new PmTiles(
        join(directory, region.file),
        (path, start, end) => fileRange(path, start, end, region.bytes),
        8,
      )
      store.archives.set(region, archive)
    }
    return store
  }

  private read(pm: PmTiles, key: number) {
    return this.raw(pm.url + ':' + key, async () => {
      const x = key % 8192,
        y = Math.floor(key / 8192)
      const bytes = await pm.tile(13, x, y)
      return bytes ? decodeTile(bytes, x, y) : undefined
    })
  }

  async detail({ x, y }: Cell): Promise<Expanded | null> {
    const key = y * 8192 + x
    for (const [region, pm] of this.archives) {
      if (!covers(region, 13, x, y)) continue
      const result = await this.expanded(pm.url + ':' + key, async () => {
        const raw = await this.read(pm, key)
        return raw && expandTile(raw, (home) => this.read(pm, home))
      })
      if (result) return result
    }
    return null
  }

  async marks({ x, y }: Cell): Promise<MarkFeature[] | null> {
    for (const [region, pm] of this.archives) {
      if (!covers(region, 10, x, y)) continue
      const bytes = await pm.tile(10, x, y)
      if (!bytes) continue
      const { marks } = JSON.parse(bytes.toString('utf8'))
      if (!Array.isArray(marks)) throw new Error('Bad landmark tile')
      return marks
    }
    return null
  }
}
