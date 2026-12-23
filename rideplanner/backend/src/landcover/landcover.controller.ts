import { BadRequestException, Controller, Get, Query, UseGuards, UseInterceptors } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { decodePolyline, MAX_CROSSING_POINTS } from '../pois/crossings-query'
import { DataCacheInterceptor } from '../shared/http/data-cache'
import { WORLD_DATA_THROTTLE } from '../pois/world-data-throttle.config'
import { BBOX_PATTERN, MAX_BBOX_SPAN_DEG, parseBbox } from './bbox'
import { LandcoverAlongDto } from './dto/landcover-along.dto'
import { LandcoverService, LANDCOVER_RES_DEFAULT, type LandcoverAnswer } from './landcover.service'

/**
 * ESA WorldCover classes in a 2 km corridor each side of a route, for the indoor 3D world's
 * ground that OSM never tagged. Owner-free like /pois/crossings (the line comes in the query,
 * thinned by the client), with the POI search's limits; answers cached 30 days
 */
@Controller('landcover')
export class LandcoverController {
  constructor(private readonly landcover: LandcoverService) {}

  // The JWT guard runs first so the throttler can key logged-in riders by account
  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(WORLD_DATA_THROTTLE)
  @UseInterceptors(DataCacheInterceptor)
  @Get()
  async along(@Query() dto: LandcoverAlongDto): Promise<LandcoverAnswer> {
    if (dto.bbox !== undefined) {
      const box = parseBbox(dto.bbox)
      if (!box) throw new BadRequestException(`bbox must be a box of at most ${MAX_BBOX_SPAN_DEG} degrees a side inside the world`)
      return this.landcover.inBox(box, dto.res ?? LANDCOVER_RES_DEFAULT)
    }
    const line = decodePolyline(dto.line ?? '')
    if (!line || line.length < 2 || line.length > MAX_CROSSING_POINTS) {
      throw new BadRequestException(`line must decode to 2 to ${MAX_CROSSING_POINTS} points`)
    }
    return this.landcover.along(line, dto.res ?? LANDCOVER_RES_DEFAULT)
  }
}
