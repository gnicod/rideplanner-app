import * as crypto from 'crypto'
import { BadGatewayException, Injectable, OnModuleDestroy, PayloadTooLargeException } from '@nestjs/common'
import { JsonCache } from '../shared/cache/json-cache'
import { httpRangeFetcher } from '../landcover/landcover.service'
import type { Cog, RangeFetcher } from '../landcover/cog-reader'
import { bboxKey, boxLine, type Bbox, MIN_BBOX_CELLS } from '../landcover/bbox'
import { corridorMask, encodeRle, gridFor } from '../landcover/landcover-grid'
import { BlockCache } from '../crops/nearest-sampler'
import { FOREST_CLASSES, LC100_FOREST_CREDIT, openLc100Forest, sampleForest } from './lc100-forest'

type LngLat = [number, number]

/** Corridor each side of the road, metres: the woods a rider sees */
export const FOREST_CORRIDOR_M = 1500
export const FOREST_RES_DEFAULT = 100
export const MAX_FOREST_GRID_CELLS = 20_000_000
export const MAX_FOREST_CORRIDOR_CELLS = 600_000
/** 256 px source tiles (about 25 km) read at most per route */
export const MAX_FOREST_TILES = 160
export const FOREST_TTL_S = 30 * 24 * 3600

export interface ForestTypeAnswer {
  v: 1
  credit: string
  /** Class names by index (index 0 = unknown or no forest) */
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
 * The forest type (needle or broad leaf, evergreen or deciduous) under every ~100 m of a route's
 * corridor, worldwide (Copernicus LC100 2019), for the 3D world's forests by leaf type. Owner-free,
 * cached 30 days per corridor, the same grid and run-length answer as /crops
 */
@Injectable()
export class ForestTypeService implements OnModuleDestroy {
  private readonly cache = new JsonCache<ForestTypeAnswer>(ForestTypeService.name, FOREST_TTL_S, 8)
  private readonly blocks = new BlockCache(48)
  private cog: Promise<Cog | null> | null = null
  fetchRange: RangeFetcher = httpRangeFetcher

  onModuleDestroy() {
    this.cache.close()
  }

  along(line: LngLat[], res = FOREST_RES_DEFAULT): Promise<ForestTypeAnswer> {
    const h = crypto.createHash('sha1')
    h.update(`1|${res}|${FOREST_CORRIDOR_M}|`)
    for (const [x, y] of line) h.update(`${x.toFixed(5)},${y.toFixed(5)};`)
    return this.cache.get(`forest:v1:${h.digest('hex')}`, () => this.compute(line, res))
  }

  /** The same answer for a box: every cell of the grid is inside (no corridor), cached by the box */
  inBox(box: Bbox, res = FOREST_RES_DEFAULT): Promise<ForestTypeAnswer> {
    return this.cache.get(`forest:v1:bbox:${res}:${bboxKey(box)}`, () => this.compute(boxLine(box), res, true))
  }

  private async compute(line: LngLat[], res: number, wholeBox = false): Promise<ForestTypeAnswer> {
    const grid = gridFor(line, res, wholeBox ? 0 : FOREST_CORRIDOR_M)
    if (grid.w * grid.h > MAX_FOREST_GRID_CELLS || grid.w > 65535)
      throw new PayloadTooLargeException('route too large for one forest grid')
    const mask = wholeBox ? new Uint8Array(grid.w * grid.h).fill(1) : corridorMask(line, grid)
    let n = 0
    for (let i = 0; i < mask.length; i++) n += mask[i]
    if (n > Math.max(MAX_FOREST_CORRIDOR_CELLS, wholeBox ? MIN_BBOX_CELLS : 0))
      throw new PayloadTooLargeException('route corridor too large for one forest grid')
    if (!this.cog) this.cog = openLc100Forest(this.fetchRange).catch(() => null)
    let r: Awaited<ReturnType<typeof sampleForest>>
    try {
      r = await sampleForest(grid, mask, this.fetchRange, this.cog, this.blocks, MAX_FOREST_TILES)
    } catch (err) {
      if ((err as Error).message.includes('source tiles')) throw new PayloadTooLargeException((err as Error).message)
      throw err
    }
    // A failed header read is not cached for 30 days: try again next time
    if (!r.ok) {
      this.cog = null
      throw new BadGatewayException('forest type map unavailable')
    }
    return {
      v: 1,
      credit: LC100_FOREST_CREDIT,
      classes: ['', ...FOREST_CLASSES],
      res,
      corridorM: wholeBox ? 0 : FOREST_CORRIDOR_M,
      west: grid.west,
      north: grid.north,
      dLng: grid.dLng,
      dLat: grid.dLat,
      w: grid.w,
      h: grid.h,
      rle: encodeRle(r.cells).toString('base64'),
    }
  }
}
