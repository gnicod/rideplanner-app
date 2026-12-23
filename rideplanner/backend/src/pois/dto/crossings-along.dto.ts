import { IsOptional, IsString, Length, Matches, ValidateIf } from 'class-validator'
import { BBOX_PATTERN } from '../../landcover/bbox'
import { MAX_CROSSING_LINE_CHARS } from '../crossings-query'

/**
 * GET /pois/crossings?line=…, /world/extras?line=…: the route as a Google encoded polyline (precision 5).
 * Or ?bbox=minLng,minLat,maxLng,maxLat: the box itself (World v2, one answer per cell tile)
 */
export class CrossingsAlongDto {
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
}
