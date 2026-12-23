import {
  ArrayMaxSize,
  ValidateNested,
  IsString,
  IsOptional,
  IsArray,
  IsEnum,
  IsNumber,
  IsBoolean,
  IsIn,
} from 'class-validator'
import { Type } from 'class-transformer'
import { MAX_STAGE_SPLITS, StageSplitDto, StagesWithinRoute } from './stage-split.dto'
import { CheckSummaryDto, ELEVATION_SOURCES } from './route-heights.dto'
import { RoutingProvider, RoutingProfile, ElevationPoint, ElevationSource } from '../../shared/types'

export class CreateRouteDto {
  @IsString()
  name: string

  @IsOptional()
  @IsString()
  description?: string

  @IsArray()
  coordinates: [number, number, number][] // [lng, lat, elevation]

  @IsArray()
  elevationData: ElevationPoint[]

  @IsNumber()
  totalDistance: number

  @IsEnum(['brouter', 'osrm', 'valhalla'])
  provider: RoutingProvider

  @IsEnum(['cycling', 'road', 'gravel', 'mtb', 'foot'])
  profile: RoutingProfile

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean

  /** Multi-day split points; null or [] = one day */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_STAGE_SPLITS)
  @ValidateNested({ each: true })
  @Type(() => StageSplitDto)
  @StagesWithinRoute()
  stages?: StageSplitDto[] | null

  /** A file's line: where its heights came from ('dem' | 'file'); null or absent = routed */
  @IsOptional()
  @IsIn(ELEVATION_SOURCES)
  elevationSource?: ElevationSource | null

  /** The Route Check this route was saved from (the share link's Check card); null = none */
  @IsOptional()
  @ValidateNested()
  @Type(() => CheckSummaryDto)
  checkSummary?: CheckSummaryDto | null
}
