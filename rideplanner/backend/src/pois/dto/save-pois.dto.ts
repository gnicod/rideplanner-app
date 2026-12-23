import { Type } from 'class-transformer'
import { ArrayMaxSize, IsArray, IsIn, IsNumber, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator'
import { POICategoryKey } from '../../shared/types'
import { ALL_CATEGORIES, NOTE_MAX_LENGTH } from '../../shared/constants/poi-categories'
import { OPENING_HOURS_MAX_LENGTH } from '../poi-classifier'

export const MAX_SAVED_POIS = 5000

export class RoutePoiDto {
  @IsString()
  @MaxLength(200)
  id: string

  @IsString()
  @MaxLength(500)
  name: string

  @IsIn(ALL_CATEGORIES)
  category: POICategoryKey

  @IsOptional()
  @IsString()
  @MaxLength(100)
  kind?: string

  @IsNumber()
  lat: number

  @IsNumber()
  lng: number

  @IsNumber()
  distanceFromRoute: number

  @IsNumber()
  distanceAlongRoute: number

  @IsOptional()
  @IsString()
  @MaxLength(NOTE_MAX_LENGTH)
  note?: string

  @IsOptional()
  @IsString()
  @MaxLength(OPENING_HOURS_MAX_LENGTH)
  openingHours?: string
}

export class SavePoisDto {
  @IsArray()
  @ArrayMaxSize(MAX_SAVED_POIS)
  @ValidateNested({ each: true })
  @Type(() => RoutePoiDto)
  pois: RoutePoiDto[]
}
