import { ArrayMaxSize, ArrayMinSize, IsArray, IsLatitude, IsLongitude, ValidateNested } from 'class-validator'
import { Type } from 'class-transformer'

/** Points per request. The client samples every 250 m, so this is 125 km per call */
export const MAX_SURFACE_POINTS = 500

class SurfacePointDto {
  @IsLatitude()
  lat: number

  @IsLongitude()
  lng: number
}

export class QuerySurfaceDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SURFACE_POINTS)
  @ValidateNested({ each: true })
  @Type(() => SurfacePointDto)
  points: SurfacePointDto[]
}
