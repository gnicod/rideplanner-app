import { BadRequestException, Controller, Get, Query, UseGuards, UseInterceptors } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf } from 'class-validator'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { decodePolyline, MAX_CROSSING_LINE_CHARS, MAX_CROSSING_POINTS } from '../pois/crossings-query'
import { DataCacheInterceptor } from '../shared/http/data-cache'
import { WORLD_DATA_THROTTLE } from '../pois/world-data-throttle.config'
import { BUILT_RES_DEFAULT, BuiltUpService, MAX_BBOX_SPAN_DEG, parseBbox, type BuiltUpAnswer } from './built-up.service'

/**
 * GET /built-up?line=…&res=…: the route as a Google encoded polyline, the cell size in metres.
 * Or GET /built-up?bbox=minLng,minLat,maxLng,maxLat&res=…: the box itself (World v2's far rings,
 * one answer per z10 cell), same answer shape
 */
export class BuiltUpAlongDto {
  @ValidateIf((o: BuiltUpAlongDto) => o.bbox === undefined)
  @IsString()
  @Length(4, MAX_CROSSING_LINE_CHARS)
  @Matches(/^[\x3f-\x7e]+$/, { message: 'line must be an encoded polyline' })
  line?: string

  @IsOptional()
  @IsString()
  @Length(7, 80)
  @Matches(/^-?\d+(\.\d+)?(,-?\d+(\.\d+)?){3}$/, { message: 'bbox must be minLng,minLat,maxLng,maxLat' })
  bbox?: string

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(300)
  res?: number
}

/**
 * Built-up fraction and building height (World Settlement Footprint 3D, DLR, CC BY 4.0) out to
 * 15 km either side of a route, worldwide, for the 3D world's distant cities. Owner-free like
 * /forest-type, the POI search's limits, cached 30 days
 */
@Controller('built-up')
export class BuiltUpController {
  constructor(private readonly built: BuiltUpService) {}

  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(WORLD_DATA_THROTTLE)
  @UseInterceptors(DataCacheInterceptor)
  @Get()
  async along(@Query() dto: BuiltUpAlongDto): Promise<BuiltUpAnswer> {
    if (dto.bbox !== undefined) {
      const box = parseBbox(dto.bbox)
      if (!box) throw new BadRequestException(`bbox must be a box of at most ${MAX_BBOX_SPAN_DEG} degrees a side inside the world`)
      return this.built.inBox(box, dto.res ?? BUILT_RES_DEFAULT)
    }
    const line = decodePolyline(dto.line ?? '')
    if (!line || line.length < 2 || line.length > MAX_CROSSING_POINTS) {
      throw new BadRequestException(`line must decode to 2 to ${MAX_CROSSING_POINTS} points`)
    }
    return this.built.along(line, dto.res ?? BUILT_RES_DEFAULT)
  }
}
