import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { IsString, Length, Matches } from 'class-validator'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { decodePolyline, MAX_CROSSING_LINE_CHARS, MAX_CROSSING_POINTS } from '../pois/crossings-query'
import { POI_SEARCH_THROTTLE } from '../pois/poi-search-throttle.config'
import { OvertureBuildingsService, type OvertureBuildings } from './overture-buildings.service'

/** GET /overture-buildings?line=…: the route as a Google encoded polyline (precision 5) */
export class OvertureBuildingsDto {
  @IsString()
  @Length(4, MAX_CROSSING_LINE_CHARS)
  @Matches(/^[\x3f-\x7e]+$/, { message: 'line must be an encoded polyline' })
  line: string
}

/**
 * Building footprints OSM lacks (Overture Maps ML footprints) within 600 m of a route, for the
 * indoor 3D world. Owner-free like /landcover, with the POI search's limits; cached 30 days
 */
@Controller('overture-buildings')
export class OvertureBuildingsController {
  constructor(private readonly buildings: OvertureBuildingsService) {}

  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(POI_SEARCH_THROTTLE)
  @Get()
  async along(@Query() dto: OvertureBuildingsDto): Promise<OvertureBuildings> {
    const line = decodePolyline(dto.line)
    if (!line || line.length < 2 || line.length > MAX_CROSSING_POINTS) {
      throw new BadRequestException(`line must decode to 2 to ${MAX_CROSSING_POINTS} points`)
    }
    return this.buildings.along(line)
  }
}
