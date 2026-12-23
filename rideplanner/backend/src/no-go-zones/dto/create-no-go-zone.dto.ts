import { IsArray, IsEnum, IsOptional, IsString, ArrayMinSize } from 'class-validator'

export class CreateNoGoZoneDto {
  @IsOptional()
  @IsString()
  name?: string

  @IsEnum(['cycling', 'road', 'gravel', 'mtb', 'foot'])
  profile: string

  // Ring of [lng, lat] pairs (first and last must be identical to close polygon)
  @IsArray()
  @ArrayMinSize(3)
  coordinates: [number, number][]
}

export class SessionNoGoZoneDto {
  @IsArray()
  @ArrayMinSize(3)
  coordinates: [number, number][]
}
