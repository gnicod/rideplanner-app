import { mkdir, readdir, readFile, rename, stat, unlink, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Logger } from '@nestjs/common'

/**
 * A small LRU disk cache for built terrain tiles, so repeat rides don't ask the upstream DEM
 * services again (TINITALY on Zenodo, the South Tyrol WCS...). One file per tile; the
 * last-used time is the file's mtime (touched on every hit); past the byte cap the oldest files
 * go. The index is rebuilt from the directory at start. Never throws: a cache failure only means
 * the tile is built again.
 *
 * TERRAIN_CACHE_DIR (default /tmp/terrain-tiles: the container's own disk, emptied on restart)
 * and TERRAIN_CACHE_MB (default 1024, at most 2048). TERRAIN_CACHE_MB=0 turns it off.
 */
export class TileDiskCache {
  private readonly logger = new Logger(TileDiskCache.name)
  private readonly index = new Map<string, { size: number; used: number }>()
  private bytes = 0
  private ready: Promise<void> | null = null

  /** `maxBytes` in bytes (the env var is in MB) */
  constructor(
    readonly dir = process.env.TERRAIN_CACHE_DIR || '/tmp/terrain-tiles',
    readonly maxBytes = Math.min(2048, Math.max(0, Number(process.env.TERRAIN_CACHE_MB ?? 1024) || 0)) * 1024 * 1024,
  ) {}

  get enabled(): boolean {
    return this.maxBytes > 0
  }

  get size(): number {
    return this.bytes
  }

  private init(): Promise<void> {
    if (!this.ready) {
      this.ready = (async () => {
        try {
          await mkdir(this.dir, { recursive: true })
          for (const name of await readdir(this.dir)) {
            if (!name.endsWith('.bin')) continue
            const st = await stat(join(this.dir, name)).catch(() => null)
            if (!st) continue
            this.index.set(name, { size: st.size, used: st.mtimeMs })
            this.bytes += st.size
          }
          await this.evict()
        } catch (err) {
          this.logger.warn(`terrain disk cache off: ${(err as Error).message}`)
        }
      })()
    }
    return this.ready
  }

  private file(key: string): string {
    return `${key.replace(/[^a-zA-Z0-9_-]/g, '_')}.bin`
  }

  async get(key: string): Promise<Buffer | null> {
    if (!this.enabled) return null
    await this.init()
    const name = this.file(key)
    const e = this.index.get(name)
    if (!e) return null
    try {
      const b = await readFile(join(this.dir, name))
      const now = Date.now()
      e.used = now
      void utimes(join(this.dir, name), now / 1000, now / 1000).catch(() => undefined)
      return b
    } catch {
      this.index.delete(name)
      this.bytes -= e.size
      return null
    }
  }

  async set(key: string, value: Buffer): Promise<void> {
    if (!this.enabled || value.length > this.maxBytes / 2) return
    await this.init()
    const name = this.file(key)
    const path = join(this.dir, name)
    try {
      // Written whole then renamed: a reader never sees half a tile
      await writeFile(`${path}.tmp`, value)
      await rename(`${path}.tmp`, path)
      const old = this.index.get(name)
      if (old) this.bytes -= old.size
      this.index.set(name, { size: value.length, used: Date.now() })
      this.bytes += value.length
      await this.evict()
    } catch (err) {
      this.logger.warn(`terrain disk cache write failed: ${(err as Error).message}`)
    }
  }

  /** Drops the least recently used files until under the cap (to 90% of it, so it does not run every write) */
  private async evict(): Promise<void> {
    if (this.bytes <= this.maxBytes) return
    const target = this.maxBytes * 0.9
    const byAge = [...this.index.entries()].sort((a, b) => a[1].used - b[1].used)
    for (const [name, e] of byAge) {
      if (this.bytes <= target) break
      await unlink(join(this.dir, name)).catch(() => undefined)
      this.index.delete(name)
      this.bytes -= e.size
    }
  }
}
