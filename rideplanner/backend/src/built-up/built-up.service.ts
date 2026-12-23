import * as crypto from 'crypto'
import { BadGatewayException, Injectable, OnModuleDestroy, PayloadTooLargeException } from '@nestjs/common'
import { JsonCache } from '../shared/cache/json-cache'
import { httpRangeFetcher } from '../landcover/landcover.service'
import type { Cog, RangeFetcher } from '../landcover/cog-reader'
import { corridorMask, encodeRle, gridFor } from '../landcover/landcover-grid'
import { bboxKey, boxLine, MAX_BBOX_SPAN_DEG, parseBbox } from '../landcover/bbox'
import { BlockCache } from '../crops/nearest-sampler'
import { HEIGHT_UNIT_M, openWsf3d, sampleBuiltUp, WSF3D_CREDIT } from './wsf3d'

type LngLat = [number, number]

/** Out to here each side of the road, metres: the 3D world's far ground (its fog closes at ~14 km) */
export const BUILT_CORRIDOR_M = 15000
export const BUILT_RES_DEFAULT = 150
export const MAX_BUILT_GRID_CELLS = 30_000_000
export const MAX_BUILT_CORRIDOR_CELLS = 1_500_000
/** 512 px source tiles (about 40 km) read per map and route */
export const MAX_BUILT_TILES = 40
export const BUILT_TTL_S = 30 * 24 * 3600
/** The corridor is drawn from the line thinned to this spacing (15 km wide, a few hundred metres do not matter) */
const MASK_STEP_M = 500

export interface BuiltUpAnswer {
  v: 1
  credit: string
  res: number
  corridorM: number
  west: number
  north: number
  dLng: number
  dLat: number
  w: number
  h: number
  /** Metres per unit of `hgt` */
  heightUnitM: number
  /** Built fraction per cell, percent (0..100; 255 = outside the corridor), RLE base64 row-major from the NW corner */
  frac: string
  /** Mean building height per cell in `heightUnitM` (0 = none or unknown), same encoding */
  hgt: string
}

export { MAX_BBOX_SPAN_DEG, parseBbox }

/** The line with points at least `stepM` apart (ends kept) */
export function thinLine(line: LngLat[], stepM: number): LngLat[] {
  if (line.length <= 2) return line
  const out: LngLat[] = [line[0]]
  let [px, py] = line[0]
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i]
    const kx = 111_320 * Math.cos((y * Math.PI) / 180)
    if (Math.hypot((x - px) * kx, (y - py) * 110_574) >= stepM) {
      out.push(line[i])
      px = x
      py = y
    }
  }
  out.push(line[line.length - 1])
  return out
}

/**
 * How built up the land is, and how tall, out to 15 km either side of a route (WSF 3D, DLR, CC BY
 * 4.0), in cells of ~150 m: the 3D world's distant cities beyond the corridor's real houses.
 * Owner-free like /crops, cached 30 days per corridor
 */
@Injectable()
export class BuiltUpService implements OnModuleDestroy {
  private readonly cache = new JsonCache<BuiltUpAnswer>(BuiltUpService.name, BUILT_TTL_S, 8)
  private readonly blocks = new BlockCache(24)
  private cogs: Promise<[Cog | null, Cog | null]> | null = null
  fetchRange: RangeFetcher = httpRangeFetcher

  onModuleDestroy() {
    this.cache.close()
  }

  along(line: LngLat[], res = BUILT_RES_DEFAULT): Promise<BuiltUpAnswer> {
    const h = crypto.createHash('sha1')
    h.update(`1|${res}|${BUILT_CORRIDOR_M}|`)
    for (const [x, y] of line) h.update(`${x.toFixed(5)},${y.toFixed(5)};`)
    return this.cache.get(`built-up:v1:${h.digest('hex')}`, () => this.compute(line, res))
  }

  /** The same answer for a box: every cell of the grid is inside (no corridor), cached by the box */
  inBox(box: { west: number; south: number; east: number; north: number }, res = BUILT_RES_DEFAULT): Promise<BuiltUpAnswer> {
    return this.cache.get(`built-up:v1:bbox:${res}:${bboxKey(box)}`, () => this.compute(boxLine(box), res, true))
  }

  private async compute(line: LngLat[], res: number, wholeBox = false): Promise<BuiltUpAnswer> {
    const grid = gridFor(line, res, wholeBox ? 0 : BUILT_CORRIDOR_M)
    if (grid.w * grid.h > MAX_BUILT_GRID_CELLS || grid.w > 65535)
      throw new PayloadTooLargeException('route too large for one built-up grid')
    const mask = wholeBox ? new Uint8Array(grid.w * grid.h).fill(1) : corridorMask(thinLine(line, MASK_STEP_M), grid)
    let n = 0
    for (let i = 0; i < mask.length; i++) n += mask[i]
    if (n > MAX_BUILT_CORRIDOR_CELLS)
      throw new PayloadTooLargeException('route corridor too large for one built-up grid')
    if (!this.cogs) this.cogs = openWsf3d(this.fetchRange).catch(() => [null, null] as [null, null])
    let r: Awaited<ReturnType<typeof sampleBuiltUp>>
    try {
      r = await sampleBuiltUp(grid, mask, this.fetchRange, this.cogs, this.blocks, MAX_BUILT_TILES)
    } catch (err) {
      if ((err as Error).message.includes('source tiles')) throw new PayloadTooLargeException((err as Error).message)
      throw err
    }
    // A failed header read is not cached for 30 days: try again next time
    if (!r.ok) {
      this.cogs = null
      throw new BadGatewayException('built-up map unavailable')
    }
    return {
      v: 1,
      credit: WSF3D_CREDIT,
      res,
      corridorM: wholeBox ? 0 : BUILT_CORRIDOR_M,
      west: grid.west,
      north: grid.north,
      dLng: grid.dLng,
      dLat: grid.dLat,
      w: grid.w,
      h: grid.h,
      heightUnitM: HEIGHT_UNIT_M,
      frac: encodeRle(r.f).toString('base64'),
      hgt: encodeRle(r.h).toString('base64'),
    }
  }
}
