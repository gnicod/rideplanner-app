import { Injectable, Logger } from '@nestjs/common'
import { USER_AGENT_HEADERS } from '../shared/http/user-agent'
import { httpRangeFetcher } from '../landcover/landcover.service'
import { regionsForTile } from './coverage'
import { BlockCache } from './raster-sampler'
import {
  CogCache,
  fillGlo30,
  fillIgnFrance,
  fillIgnSpain,
  fillSouthTyrol,
  fillSwisstopo,
  fillTinitaly,
  hasMissing,
  type Http,
  type SourceId,
} from './sources'
import { terrariumPng, tileBounds, tileGrid } from './terrain-tile'
import { TileDiskCache } from './tile-disk-cache'

export const TERRAIN_MIN_ZOOM = 12
export const TERRAIN_MAX_ZOOM = 16
/** Encoded tiles kept in memory (about 60-120 KB each) */
const TILE_CACHE = 96
const GET_TIMEOUT_MS = 15_000
/** An upstream read slower than this is logged */
export const SLOW_UPSTREAM_MS = 3000

/** The upstream host of a URL, for the logs */
const hostOf = (url: string) => {
  try {
    return new URL(url).host
  } catch {
    return url.slice(0, 40)
  }
}

/**
 * The same fetchers, timed: upstream 429s (throttling) and slow reads go to the log, so we see
 * Zenodo or a WCS pushing back before riders do
 */
export function observedHttp(base: Http, logger: Pick<Logger, 'warn'>, slowMs = SLOW_UPSTREAM_MS): Http {
  const watch = async <T>(url: string, run: () => Promise<T>): Promise<T> => {
    const t0 = Date.now()
    try {
      const r = await run()
      const ms = Date.now() - t0
      if (ms > slowMs) logger.warn(`slow upstream ${hostOf(url)}: ${ms} ms`)
      return r
    } catch (err) {
      const msg = (err as Error).message
      if (/HTTP 429/.test(msg)) logger.warn(`upstream throttled (429) ${hostOf(url)}`)
      else logger.warn(`upstream failed ${hostOf(url)} after ${Date.now() - t0} ms: ${msg.slice(-80)}`)
      throw err
    }
  }
  return {
    get: (url) => watch(url, () => base.get(url)),
    range: (url, start, end) => watch(url, () => base.range(url, start, end)),
  }
}

/** Disk format: u8 length, the sources (comma-separated), then the PNG; one 0 byte = no data here */
export function packTile(t: TerrainTile | null): Buffer {
  if (!t) return Buffer.from([0])
  const src = Buffer.from(t.sources.join(','), 'latin1')
  return Buffer.concat([Buffer.from([src.length]), src, t.png])
}

export function unpackTile(b: Buffer): TerrainTile | null {
  if (!b.length || b[0] === 0) return null
  const n = b[0]
  return { sources: b.toString('latin1', 1, 1 + n).split(',') as SourceId[], png: b.subarray(1 + n) }
}

export interface TerrainTile {
  png: Buffer
  sources: SourceId[]
}

export const httpGet = async (url: string): Promise<Buffer | null> => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), GET_TIMEOUT_MS)
  try {
    const res = await fetch(url, { headers: USER_AGENT_HEADERS, signal: ctrl.signal })
    if (res.status === 404 || res.status === 403) return null
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
    return Buffer.from(await res.arrayBuffer())
  } finally {
    clearTimeout(timer)
  }
}

/**
 * High-resolution terrain tiles in the Terrarium PNG encoding the 3D world reads: the best open
 * DEM for each pixel (IGN RGE ALTI in France, swissALTI3D in Switzerland, MDT05 in Spain, the
 * South Tyrol DTM 2.5 m and TINITALY 10 m in Italy), the
 * gaps filled from Copernicus GLO-30. A tile no source covers answers null (the client keeps
 * the Terrarium tiles). Bounded memory: encoded tiles, opened COG headers and decoded blocks in
 * small LRUs; HTTP caching does the rest
 */
@Injectable()
export class TerrainService {
  private readonly logger = new Logger(TerrainService.name)
  private readonly tiles = new Map<string, Promise<TerrainTile | null>>()
  private readonly cogs = new CogCache(64)
  /** swissALTI3D blocks are 64 KB, GLO-30 blocks 4 MB: two caches */
  private readonly smallBlocks = new BlockCache(128)
  private readonly bigBlocks = new BlockCache(6)
  /** TINITALY blocks are 512 px float (1 MB) */
  private readonly itBlocks = new BlockCache(16)
  http: Http = observedHttp({ get: httpGet, range: httpRangeFetcher }, this.logger)
  disk = new TileDiskCache()

  tile(z: number, x: number, y: number): Promise<TerrainTile | null> {
    const key = `${z}/${x}/${y}`
    const hit = this.tiles.get(key)
    if (hit) {
      this.tiles.delete(key)
      this.tiles.set(key, hit)
      return hit
    }
    const p = this.cachedBuild(key, z, x, y).catch((err: Error) => {
      this.logger.warn(`terrain ${key}: ${err.message}`)
      this.tiles.delete(key)
      return null
    })
    this.tiles.set(key, p)
    while (this.tiles.size > TILE_CACHE) this.tiles.delete(this.tiles.keys().next().value as string)
    return p
  }

  /** The disk cache first (repeat rides), else a build stored there; failures are not stored */
  private async cachedBuild(key: string, z: number, x: number, y: number): Promise<TerrainTile | null> {
    const hit = await this.disk.get(key)
    if (hit) return unpackTile(hit)
    const { tile, whole } = await this.build(z, x, y)
    // A tile built while a finer source was down is served, not stored: the next ride retries it
    if (whole) await this.disk.set(key, packTile(tile))
    return tile
  }

  private async build(z: number, x: number, y: number): Promise<{ tile: TerrainTile | null; whole: boolean }> {
    const { lng, lat } = tileGrid(z, x, y)
    const job = { z, x, y, lng, lat, out: new Float32Array(lng.length).fill(NaN) }
    const sources: SourceId[] = []
    let whole = true
    for (const r of regionsForTile(tileBounds(z, x, y))) {
      if (!hasMissing(job.out)) break
      try {
        const filled =
          r === 'CH'
            ? await fillSwisstopo(job, this.http, this.cogs, this.smallBlocks)
            : r === 'FR'
              ? await fillIgnFrance(job, this.http)
              : r === 'ES'
                ? await fillIgnSpain(job, this.http)
                : r === 'BZ'
                  ? await fillSouthTyrol(job, this.http)
                  : await fillTinitaly(job, this.http, this.cogs, this.itBlocks)
        const id: Record<typeof r, SourceId> = { CH: 'swisstopo', FR: 'IGN-FR', ES: 'IGN-ES', BZ: 'BZ', IT: 'TINITALY' }
        if (filled) sources.push(id[r])
      } catch (err) {
        // One source down: the next fills in
        whole = false
        this.logger.warn(`terrain ${z}/${x}/${y} ${r}: ${(err as Error).message}`)
      }
    }
    if (hasMissing(job.out) && (await fillGlo30(job, this.http, this.cogs, this.bigBlocks))) sources.push('GLO30')
    if (!sources.length) return { tile: null, whole }
    return { tile: { png: terrariumPng(job.out), sources }, whole }
  }
}
