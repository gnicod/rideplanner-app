import * as crypto from 'crypto'
import { Injectable, OnModuleDestroy, PayloadTooLargeException } from '@nestjs/common'
import { JsonCache } from '../shared/cache/json-cache'
import { USER_AGENT_HEADERS } from '../shared/http/user-agent'
import { bboxKey, boxLine, type Bbox, MIN_BBOX_CELLS } from './bbox'
import type { RangeFetcher } from './cog-reader'
import { corridorMask, encodeRle, gridFor } from './landcover-grid'
import { sampleWorldCover, WORLDCOVER_CREDIT } from './worldcover'

type LngLat = [number, number]

/** Corridor each side of the route, metres (the plan's B1b: 2 km each side) */
export const LANDCOVER_CORRIDOR_M = 2000
export const LANDCOVER_RES_DEFAULT = 40
/** Size caps: grid cells over the bbox, corridor cells sampled, source tiles read */
export const MAX_GRID_CELLS = 30_000_000
export const MAX_CORRIDOR_CELLS = 2_500_000
export const MAX_SOURCE_TILES = 96
/** Answers are kept 30 days (WorldCover 2021 does not change) */
export const LANDCOVER_TTL_S = 30 * 24 * 3600
const RANGE_TIMEOUT_MS = 20_000
/** Bump when the answer's shape changes: old cache keys stop matching */
const CACHE_VERSION = 1

export interface LandcoverAnswer {
  v: number
  credit: string
  res: number
  corridorM: number
  west: number
  north: number
  dLng: number
  dLat: number
  w: number
  h: number
  /** Run-length encoded classes, base64: (u8 class, varint length) row-major from the NW corner; 255 = outside the corridor, 0 = no data */
  rle: string
}

/** Range GET on a public HTTPS file; null when it does not exist (S3 says 403 or 404) */
export const httpRangeFetcher: RangeFetcher = async (url, start, end) => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), RANGE_TIMEOUT_MS)
  try {
    const res = await fetch(url, {
      headers: { ...USER_AGENT_HEADERS, Range: `bytes=${start}-${end - 1}` },
      signal: ctrl.signal,
    })
    if (res.status === 404 || res.status === 403) return null
    if (res.status !== 206 && res.status !== 200) throw new Error(`${url}: HTTP ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    // A server ignoring Range sends the whole file: keep the asked part
    return res.status === 200 ? buf.subarray(start, end) : buf
  } finally {
    clearTimeout(timer)
  }
}

/** The cache key: the line rounded to ~1 m, the cell size and the corridor */
export function landcoverKey(line: LngLat[], res: number, corridorM: number): string {
  const h = crypto.createHash('sha1')
  h.update(`${CACHE_VERSION}|${res}|${corridorM}|`)
  for (const [x, y] of line) h.update(`${x.toFixed(5)},${y.toFixed(5)};`)
  return `landcover:v${CACHE_VERSION}:${h.digest('hex')}`
}

/**
 * ESA WorldCover classes along a route corridor, for the 3D world's untagged ground. Owner-free
 * (the line comes in the query), cached 30 days in Redis by the hashed corridor, in memory
 * when Redis is down
 */
@Injectable()
export class LandcoverService implements OnModuleDestroy {
  private readonly cache = new JsonCache<LandcoverAnswer>(LandcoverService.name, LANDCOVER_TTL_S)
  fetchRange: RangeFetcher = httpRangeFetcher

  onModuleDestroy() {
    this.cache.close()
  }

  along(line: LngLat[], res = LANDCOVER_RES_DEFAULT): Promise<LandcoverAnswer> {
    const corridorM = LANDCOVER_CORRIDOR_M
    return this.cache.get(landcoverKey(line, res, corridorM), () => this.compute(line, res, corridorM))
  }

  /** The same answer for a box: every cell of the grid is inside (no corridor), cached by the box */
  inBox(box: Bbox, res = LANDCOVER_RES_DEFAULT): Promise<LandcoverAnswer> {
    return this.cache.get(`landcover:v${CACHE_VERSION}:bbox:${res}:${bboxKey(box)}`, () => this.compute(boxLine(box), res, 0, true))
  }

  private async compute(line: LngLat[], res: number, corridorM: number, wholeBox = false): Promise<LandcoverAnswer> {
    const grid = gridFor(line, res, corridorM)
    if (grid.w * grid.h > MAX_GRID_CELLS || grid.w > 65535)
      throw new PayloadTooLargeException('route too large for one landcover grid')
    const mask = wholeBox ? new Uint8Array(grid.w * grid.h).fill(1) : corridorMask(line, grid)
    let n = 0
    for (let i = 0; i < mask.length; i++) n += mask[i]
    if (n > Math.max(MAX_CORRIDOR_CELLS, wholeBox ? MIN_BBOX_CELLS : 0)) throw new PayloadTooLargeException('route corridor too large for one landcover grid')
    let cells: Uint8Array
    try {
      cells = await sampleWorldCover(grid, mask, this.fetchRange, { maxTiles: MAX_SOURCE_TILES, concurrency: 6 })
    } catch (err) {
      if ((err as Error).message.includes('source tiles')) throw new PayloadTooLargeException((err as Error).message)
      throw err
    }
    return {
      v: CACHE_VERSION,
      credit: WORLDCOVER_CREDIT,
      res,
      corridorM,
      west: grid.west,
      north: grid.north,
      dLng: grid.dLng,
      dLat: grid.dLat,
      w: grid.w,
      h: grid.h,
      rle: encodeRle(cells).toString('base64'),
    }
  }
}
