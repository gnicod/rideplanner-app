import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Query,
  Res,
  StreamableFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import { createHash } from 'crypto'
import type { Response } from 'express'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf } from 'class-validator'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { decodePolyline, MAX_CROSSING_LINE_CHARS, MAX_CROSSING_POINTS } from '../pois/crossings-query'
import { DataCacheInterceptor } from '../shared/http/data-cache'
import { WORLD_DATA_THROTTLE } from '../pois/world-data-throttle.config'
import { BBOX_PATTERN, MAX_BBOX_SPAN_DEG, parseBbox } from '../landcover/bbox'
import { TINT_RES_DEFAULT, WorldTintService, type WorldTint } from './world-tint.service'

/**
 * GET /world-tint?line=…&res=…: the route as a Google encoded polyline, the cell size in metres.
 * Or ?bbox=minLng,minLat,maxLng,maxLat&res=…: the box itself (World v2, one answer per z10 cell)
 */
export class WorldTintDto {
  @ValidateIf((o: { bbox?: string }) => o.bbox === undefined)
  @IsString()
  @Length(4, MAX_CROSSING_LINE_CHARS)
  @Matches(/^[\x3f-\x7e]+$/, { message: 'line must be an encoded polyline' })
  line?: string

  @IsOptional()
  @IsString()
  @Length(7, 80)
  @Matches(BBOX_PATTERN, { message: 'bbox must be minLng,minLat,maxLng,maxLat' })
  bbox?: string

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(60)
  res?: number
}

/**
 * Real ground colours (Sentinel-2 cloudless 2016 by EOX, CC BY 4.0) in a 1 km corridor each
 * side of a route, for a subtle tint in the indoor 3D world. Owner-free like /landcover, with
 * the POI search's limits; answers cached 30 days. Binary (see world-tint.ts tintRows), 40 m by default
 */
@Controller('world-tint')
export class WorldTintController {
  constructor(private readonly tint: WorldTintService) {}

  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(WORLD_DATA_THROTTLE)
  @UseInterceptors(DataCacheInterceptor)
  @Get()
  async along(
    @Query() dto: WorldTintDto,
    @Res({ passthrough: true }) res: Response,
    @Headers('if-none-match') ifNoneMatch?: string,
  ): Promise<StreamableFile> {
    if (dto.bbox !== undefined) {
      const box = parseBbox(dto.bbox)
      if (!box)
        throw new BadRequestException(
          `bbox must be a box of at most ${MAX_BBOX_SPAN_DEG} degrees a side inside the world`,
        )
      return this.send(await this.tint.inBox(box, dto.res ?? TINT_RES_DEFAULT), res, ifNoneMatch)
    }
    const line = decodePolyline(dto.line ?? '')
    if (!line || line.length < 2 || line.length > MAX_CROSSING_POINTS) {
      throw new BadRequestException(`line must decode to 2 to ${MAX_CROSSING_POINTS} points`)
    }
    return this.send(await this.tint.along(line, dto.res ?? TINT_RES_DEFAULT), res, ifNoneMatch)
  }

  /**
   * Binary rows (world-tint.ts tintRows); the response compression gzips them. A strong ETag of the bytes: the answer is
   * 190-480 kB and never changes (a 2016 mosaic), so a revalidation costs a 304
   */
  private send(t: WorldTint, res: Response, ifNoneMatch?: string): StreamableFile {
    const etag = tintEtag(t.bin)
    res.set({
      'Content-Type': 'application/octet-stream',
      ETag: etag,
      'X-Data-Credit': encodeURIComponent(t.credit),
      'Access-Control-Expose-Headers': 'X-Data-Credit',
    })
    if (ifNoneMatch && ifNoneMatch.split(',').some((v) => v.trim() === etag || v.trim() === `W/${etag}`)) {
      res.status(304)
      return new StreamableFile(Buffer.alloc(0))
    }
    return new StreamableFile(t.bin)
  }
}

/** A strong validator of the answer's bytes */
export function tintEtag(bin: Buffer): string {
  return `"t-${createHash('sha1').update(bin).digest('hex').slice(0, 20)}"`
}
