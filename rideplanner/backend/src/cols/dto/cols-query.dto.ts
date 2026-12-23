import { Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator'
import { Bbox } from '../col-data'

const NUMBER = '-?\\d{1,3}(?:\\.\\d{1,10})?'
export const BBOX_PATTERN = new RegExp(`^${NUMBER},${NUMBER},${NUMBER},${NUMBER}$`)

export class ColsBboxQueryDto {
  /** minLon,minLat,maxLon,maxLat in degrees (WGS84) */
  @IsString()
  @Matches(BBOX_PATTERN, { message: 'bbox must be minLon,minLat,maxLon,maxLat' })
  bbox: string
}

/** The bbox string as numbers, or null when a value is out of range or min > max */
export function parseBbox(value: string): Bbox | null {
  if (!BBOX_PATTERN.test(value)) return null
  const [minLon, minLat, maxLon, maxLat] = value.split(',').map(Number)
  const lonOk = (x: number) => x >= -180 && x <= 180
  const latOk = (x: number) => x >= -90 && x <= 90
  if (![minLon, maxLon].every(lonOk) || ![minLat, maxLat].every(latOk)) return null
  if (minLon > maxLon || minLat > maxLat) return null
  return { minLon, minLat, maxLon, maxLat }
}

export class ColsSearchQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  q: string
}

export class ColIdParamDto {
  /** A curated slug ("galibier") or an OSM col id ("osm-node123") */
  @IsString()
  @MaxLength(80)
  @Matches(/^[a-z0-9-]+$/, { message: 'id is a col slug or osm-<type><id>' })
  id: string
}

export class ColsDemandQueryDto {
  /** Window in days, today included */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number

  /** 'false': cols without measured sides (what to map next), 'true': with, absent: all */
  @IsOptional()
  @IsIn(['true', 'false'])
  mapped?: 'true' | 'false'

  /** Rows per list (cols, and search misses) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number
}
