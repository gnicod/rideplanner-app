import { Type } from 'class-transformer'
import { IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateIf } from 'class-validator'
import { MAX_CROSSING_LINE_CHARS } from '../../pois/crossings-query'
import { BBOX_PATTERN, MAX_BBOX_SPAN_DEG, parseBbox } from '../bbox'

export const LANDCOVER_RES_MIN = 20
export const LANDCOVER_RES_MAX = 100

/**
 * GET /landcover?line=…&res=…: the route as a Google encoded polyline (precision 5), the cell size in metres.
 * Or GET /landcover?bbox=minLng,minLat,maxLng,maxLat&res=…: the box itself (World v2, one answer per z10 cell)
 */
export class LandcoverAlongDto {
  @ValidateIf((o: { bbox?: string }) => o.bbox === undefined)
  @IsString()
  @Length(4, MAX_CROSSING_LINE_CHARS)
  // The polyline alphabet: ASCII 63 ('?') to 126 ('~')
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
  @Min(LANDCOVER_RES_MIN)
  @Max(LANDCOVER_RES_MAX)
  res?: number
}
