import {
  ArrayMaxSize,
  ValidateNested,
  IsString,
  IsOptional,
  IsBoolean,
  IsArray,
  IsNumber,
  IsEnum,
  IsIn,
} from 'class-validator'
import { Type } from 'class-transformer'
import { MAX_STAGE_SPLITS, StageSplitDto, StagesWithinRoute } from './stage-split.dto'
import { CheckSummaryDto, ELEVATION_SOURCES } from './route-heights.dto'
import { RoutingProvider, RoutingProfile, ElevationPoint, ElevationSource } from '../../shared/types'

export class UpdateRouteDto {
  @IsOptional()
  @IsString()
  name?: string

  @IsOptional()
  @IsString()
  description?: string

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean

  @IsOptional()
  @IsArray()
  coordinates?: [number, number, number][]

  @IsOptional()
  @IsArray()
  elevationData?: ElevationPoint[]

  @IsOptional()
  @IsNumber()
  totalDistance?: number

  @IsOptional()
  @IsEnum(['brouter', 'osrm', 'valhalla'])
  provider?: RoutingProvider

  @IsOptional()
  @IsEnum(['cycling', 'road', 'gravel', 'mtb', 'foot'])
  profile?: RoutingProfile

  /** Multi-day split points; null or [] = one day */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_STAGE_SPLITS)
  @ValidateNested({ each: true })
  @Type(() => StageSplitDto)
  @StagesWithinRoute()
  stages?: StageSplitDto[] | null

  /**
   * A file's line: where its heights came from ('dem' | 'file'); null = routed (a re-saved
   * line that was edited). Absent = unchanged (a rename, a visibility change)
   */
  @IsOptional()
  @IsIn(ELEVATION_SOURCES)
  elevationSource?: ElevationSource | null

  /** The Route Check this route was saved from; null = none any more. Absent = unchanged */
  @IsOptional()
  @ValidateNested()
  @Type(() => CheckSummaryDto)
  checkSummary?: CheckSummaryDto | null
}
