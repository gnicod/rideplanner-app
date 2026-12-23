import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator'
import { Type } from 'class-transformer'
import { RoutingProvider, RoutingProfile } from '../../shared/types'

class CoordinateDto {
  @IsNotEmpty()
  lat: number

  @IsNotEmpty()
  lng: number

  @IsOptional()
  @IsString()
  id?: string
}

class SessionNoGoZoneDto {
  @IsArray()
  @ArrayMinSize(3)
  coordinates: [number, number][]
}

export class CalculateRouteDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CoordinateDto)
  @ArrayMinSize(2)
  @ArrayMaxSize(50)
  waypoints: CoordinateDto[]

  @IsEnum(['brouter', 'osrm', 'valhalla'])
  provider: RoutingProvider

  @IsEnum(['cycling', 'road', 'gravel', 'mtb', 'foot'])
  profile: RoutingProfile

  // Session-only no-go zones (not saved in DB, applied for this request only)
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SessionNoGoZoneDto)
  sessionNoGoZones?: SessionNoGoZoneDto[]
}
