import { Type } from 'class-transformer'
import { Equals, IsInt, IsOptional, Max, Min } from 'class-validator'
import { ROADS_ZOOM } from '../world-roads-query'

/** GET /world/roads?z=13&x=&y=: one z13 tile */
export class WorldRoadsDto {
  @Type(() => Number)
  @Equals(ROADS_ZOOM, { message: `z must be ${ROADS_ZOOM}` })
  z: number

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2 ** ROADS_ZOOM - 1)
  x: number

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2 ** ROADS_ZOOM - 1)
  y: number

  /** async=1: a tile that is not ready after a few seconds answers 202 + Retry-After instead of holding the request open */
  @IsOptional()
  @Equals('1', { message: 'async must be 1' })
  async?: string
}
