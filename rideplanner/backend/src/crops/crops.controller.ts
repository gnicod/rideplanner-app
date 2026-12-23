import { BadRequestException, Controller, Get, Query, UseGuards, UseInterceptors } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf } from 'class-validator'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { decodePolyline, MAX_CROSSING_LINE_CHARS, MAX_CROSSING_POINTS } from '../pois/crossings-query'
import { DataCacheInterceptor } from '../shared/http/data-cache'
import { WORLD_DATA_THROTTLE } from '../pois/world-data-throttle.config'
import { BBOX_PATTERN, MAX_BBOX_SPAN_DEG, parseBbox } from '../landcover/bbox'
import { CROPS_RES_DEFAULT, CropsService, type CropsAnswer } from './crops.service'

/** GET /crops?line=…&res=…: the route as a Google encoded polyline, the cell size in metres */
export class CropsAlongDto {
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
  @Min(10)
  @Max(60)
  res?: number
}

/**
 * Crop types (EUCROPMAP 2022, JRC, CC BY 4.0) in a 1 km corridor each side of a route in the
 * EU-27, for the 3D world's field mosaic. Owner-free like /landcover, the POI search's limits,
 * cached 30 days
 */
@Controller('crops')
export class CropsController {
  constructor(private readonly crops: CropsService) {}

  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(WORLD_DATA_THROTTLE)
  @UseInterceptors(DataCacheInterceptor)
  @Get()
  async along(@Query() dto: CropsAlongDto): Promise<CropsAnswer> {
    if (dto.bbox !== undefined) {
      const box = parseBbox(dto.bbox)
      if (!box) throw new BadRequestException(`bbox must be a box of at most ${MAX_BBOX_SPAN_DEG} degrees a side inside the world`)
      return this.crops.inBox(box, dto.res ?? CROPS_RES_DEFAULT)
    }
    const line = decodePolyline(dto.line ?? '')
    if (!line || line.length < 2 || line.length > MAX_CROSSING_POINTS) {
      throw new BadRequestException(`line must decode to 2 to ${MAX_CROSSING_POINTS} points`)
    }
    return this.crops.along(line, dto.res ?? CROPS_RES_DEFAULT)
  }
}
