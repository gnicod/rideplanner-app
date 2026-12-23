import * as crypto from 'crypto'
import { BadGatewayException, Injectable, OnModuleDestroy, PayloadTooLargeException } from '@nestjs/common'
import { JsonCache } from '../shared/cache/json-cache'
import { httpRangeFetcher } from '../landcover/landcover.service'
import type { Cog, RangeFetcher } from '../landcover/cog-reader'
import { bboxKey, boxLine, type Bbox, MIN_BBOX_CELLS } from '../landcover/bbox'
import { corridorMask, encodeRle, gridFor } from '../landcover/landcover-grid'
import { BlockCache } from './nearest-sampler'
import { CROP_CLASSES, EUCROPMAP_CREDIT, openEucropmap, sampleCrops } from './eucropmap'

type LngLat = [number, number]

/** Corridor each side of the road, metres: the fields a rider sees */
export const CROPS_CORRIDOR_M = 1000
export const CROPS_RES_DEFAULT = 30
export const MAX_CROP_GRID_CELLS = 40_000_000
export const MAX_CROP_CORRIDOR_CELLS = 1_200_000
/** 256 px source tiles (2.56 km) read at most per route */
export const MAX_CROP_TILES = 240
export const CROPS_TTL_S = 30 * 24 * 3600

export interface CropsAnswer {
  v: 1
  credit: string
  /** Class names by index (index 0 = no data) */
  classes: string[]
  res: number
  corridorM: number
  west: number
  north: number
  dLng: number
  dLat: number
  w: number
  h: number
  /** Run-length encoded class indexes, base64: (u8, varint length) row-major from the NW corner; 255 = outside the corridor */
  rle: string
}

/**
 * The crop type under every ~20 m of a route's corridor (EUCROPMAP 2022, EU-27), for the field
 * mosaic: the client takes each OSM field's majority class. Owner-free, cached 30 days per
 * corridor; outside the EU-27 every cell is "no data"
 */
@Injectable()
export class CropsService implements OnModuleDestroy {
  private readonly cache = new JsonCache<CropsAnswer>(CropsService.name, CROPS_TTL_S, 8)
  private readonly blocks = new BlockCache(48)
  private cog: Promise<Cog | null> | null = null
  fetchRange: RangeFetcher = httpRangeFetcher

  onModuleDestroy() {
    this.cache.close()
  }

  along(line: LngLat[], res = CROPS_RES_DEFAULT): Promise<CropsAnswer> {
    const h = crypto.createHash('sha1')
    h.update(`1|${res}|${CROPS_CORRIDOR_M}|`)
    for (const [x, y] of line) h.update(`${x.toFixed(5)},${y.toFixed(5)};`)
    return this.cache.get(`crops:v1:${h.digest('hex')}`, () => this.compute(line, res))
  }

  /** The same answer for a box: every cell of the grid is inside (no corridor), cached by the box */
  inBox(box: Bbox, res = CROPS_RES_DEFAULT): Promise<CropsAnswer> {
    return this.cache.get(`crops:v1:bbox:${res}:${bboxKey(box)}`, () => this.compute(boxLine(box), res, true))
  }

  private async compute(line: LngLat[], res: number, wholeBox = false): Promise<CropsAnswer> {
    const grid = gridFor(line, res, wholeBox ? 0 : CROPS_CORRIDOR_M)
    if (grid.w * grid.h > MAX_CROP_GRID_CELLS || grid.w > 65535)
      throw new PayloadTooLargeException('route too large for one crop grid')
    const mask = wholeBox ? new Uint8Array(grid.w * grid.h).fill(1) : corridorMask(line, grid)
    let n = 0
    for (let i = 0; i < mask.length; i++) n += mask[i]
    if (n > Math.max(MAX_CROP_CORRIDOR_CELLS, wholeBox ? MIN_BBOX_CELLS : 0)) throw new PayloadTooLargeException('route corridor too large for one crop grid')
    if (!this.cog) this.cog = openEucropmap(this.fetchRange).catch(() => null)
    let r: Awaited<ReturnType<typeof sampleCrops>>
    try {
      r = await sampleCrops(grid, mask, this.fetchRange, this.cog, this.blocks, MAX_CROP_TILES)
    } catch (err) {
      if ((err as Error).message.includes('source tiles')) throw new PayloadTooLargeException((err as Error).message)
      throw err
    }
    // A failed header read is not cached for 30 days: try again next time
    if (!r.ok) {
      this.cog = null
      throw new BadGatewayException('crop map unavailable')
    }
    const { cells } = r
    return {
      v: 1,
      credit: EUCROPMAP_CREDIT,
      classes: ['', ...CROP_CLASSES.map(([, name]) => name)],
      res,
      corridorM: wholeBox ? 0 : CROPS_CORRIDOR_M,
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
