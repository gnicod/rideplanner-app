import * as crypto from 'crypto'
import { BadGatewayException, Injectable, OnModuleDestroy, PayloadTooLargeException } from '@nestjs/common'
import { decode as decodeJpeg } from 'jpeg-js'
import { JsonCache } from '../shared/cache/json-cache'
import { USER_AGENT_HEADERS } from '../shared/http/user-agent'
import { corridorMask, gridFor } from '../landcover/landcover-grid'
import { bboxKey, boxLine, type Bbox, MIN_BBOX_CELLS } from '../landcover/bbox'
import { tileUrl, tilesNeeded, tintRows, TINT_CREDIT, zoomFor, type TileRgb } from './world-tint'

type LngLat = [number, number]

/** Corridor each side of the route, metres: the ground the rider sees fields on */
export const TINT_CORRIDOR_M = 1000
export const TINT_RES_DEFAULT = 40
/** Imagery tiles read per route at most (one batch, a few at a time) */
export const MAX_TINT_TILES = 160
export const MAX_TINT_CELLS = 600_000
export const TINT_TTL_S = 30 * 24 * 3600
const CONCURRENCY = 4
const FETCH_TIMEOUT_MS = 15_000
const CACHE_VERSION = 2

export interface WorldTint {
  credit: string
  /** The binary answer (world-tint.ts tintRows) */
  bin: Buffer
}

/** What the cache keeps (JSON): the binary answer in base64 */
interface CachedTint {
  v: 1
  b64: string
}

/** One imagery tile as bytes; null when there is none (404) */
export type TileFetcher = (url: string) => Promise<Buffer | null>

export const httpTileFetcher: TileFetcher = async (url) => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, { headers: USER_AGENT_HEADERS, signal: ctrl.signal })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`EOX tile: HTTP ${res.status}`)
    return Buffer.from(await res.arrayBuffer())
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Sentinel-2 cloudless 2016 colours along a route corridor, for a subtle real-colour tint on
 * the 3D world's ground. One batch of WMTS tiles per route (at most MAX_TINT_TILES, a few at a
 * time), the colour grid cached 30 days (the 2016 mosaic never changes)
 */
@Injectable()
export class WorldTintService implements OnModuleDestroy {
  private readonly cache = new JsonCache<CachedTint>(WorldTintService.name, TINT_TTL_S, 16)
  fetchTile: TileFetcher = httpTileFetcher

  onModuleDestroy() {
    this.cache.close()
  }

  async along(line: LngLat[], res = TINT_RES_DEFAULT): Promise<WorldTint> {
    const h = crypto.createHash('sha1')
    h.update(`${CACHE_VERSION}|${res}|${TINT_CORRIDOR_M}|`)
    for (const [x, y] of line) h.update(`${x.toFixed(5)},${y.toFixed(5)};`)
    const c = await this.cache.get(`world-tint:v${CACHE_VERSION}:${h.digest('hex')}`, async () => ({
      v: 1 as const,
      b64: (await this.compute(line, res)).toString('base64'),
    }))
    return { credit: TINT_CREDIT, bin: Buffer.from(c.b64, 'base64') }
  }

  /** The same answer for a box: every cell of the grid is inside (no corridor), cached by the box */
  async inBox(box: Bbox, res = TINT_RES_DEFAULT): Promise<WorldTint> {
    const c = await this.cache.get(`world-tint:v${CACHE_VERSION}:bbox:${res}:${bboxKey(box)}`, async () => ({
      v: 1 as const,
      b64: (await this.compute(boxLine(box), res, true)).toString('base64'),
    }))
    return { credit: TINT_CREDIT, bin: Buffer.from(c.b64, 'base64') }
  }

  private async compute(line: LngLat[], res: number, wholeBox = false): Promise<Buffer> {
    const grid = gridFor(line, res, wholeBox ? 0 : TINT_CORRIDOR_M)
    if (grid.w * grid.h > 40_000_000 || grid.w > 65535)
      throw new PayloadTooLargeException('route too large for one tint grid')
    const mask = wholeBox ? new Uint8Array(grid.w * grid.h).fill(1) : corridorMask(line, grid)
    let n = 0
    for (let i = 0; i < mask.length; i++) n += mask[i]
    if (n > Math.max(MAX_TINT_CELLS, wholeBox ? MIN_BBOX_CELLS : 0)) throw new PayloadTooLargeException('route corridor too large for one tint grid')
    // The finest zoom under ~20 m a pixel whose tiles stay within the cap
    let z = zoomFor(grid.north - (grid.h * grid.dLat) / 2)
    let need = tilesNeeded(grid, mask, z)
    while (need.size > MAX_TINT_TILES && z > 10) need = tilesNeeded(grid, mask, --z)
    if (need.size > MAX_TINT_TILES) throw new PayloadTooLargeException('route needs too many imagery tiles')

    const tiles: TileRgb = new Map()
    const keys = [...need]
    let next = 0
    let failed = 0
    const worker = async () => {
      while (next < keys.length) {
        const key = keys[next++]
        const [x, y] = key.split('/').map(Number)
        try {
          const jpg = await this.fetchTile(tileUrl(z, x, y))
          if (!jpg) {
            tiles.set(key, null)
            continue
          }
          const img = decodeJpeg(jpg, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 64 })
          tiles.set(key, img.width === 256 && img.height === 256 ? img.data : null)
        } catch {
          failed++
          tiles.set(key, null)
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, keys.length) }, worker))
    // Mostly failed (the service is down): say so rather than cache a blank grid for 30 days
    if (keys.length && failed > keys.length / 2) throw new BadGatewayException('imagery unavailable')
    return tintRows(grid, mask, z, tiles)
  }
}
