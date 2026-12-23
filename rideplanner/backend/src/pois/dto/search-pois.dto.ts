import {
  IsString,
  IsArray,
  IsNumber,
  IsOptional,
  ArrayMinSize,
  ArrayMaxSize,
  IsIn,
  ValidateIf,
  Min,
  Max,
} from 'class-validator'
import { POICategoryKey } from '../../shared/types'
import { ALL_CATEGORIES } from '../../shared/constants/poi-categories'

export const MAX_SEARCH_COORDINATES = 50000

export class SearchPoisDto {
  /** Saved route to search along. Either routeId or coordinates is required */
  @ValidateIf((o: SearchPoisDto) => !o.coordinates)
  @IsString()
  routeId?: string

  /** Unsaved route geometry as [lng, lat] pairs, used when the route isn't saved yet */
  @ValidateIf((o: SearchPoisDto) => !o.routeId)
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_SEARCH_COORDINATES)
  coordinates?: [number, number][]

  @IsArray()
  @ArrayMinSize(1)
  @IsIn(ALL_CATEGORIES, { each: true })
  categories: POICategoryKey[]

  @IsOptional()
  @IsNumber()
  @Min(50)
  @Max(5000)
  radius?: number // meters, default 500. Bounded: it sizes the Overpass query
}
