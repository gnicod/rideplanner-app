import { PublicRead } from '../auth/guards/hosted.guard'
import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
  BadRequestException,
  ParseUUIDPipe,
  Query,
  UnauthorizedException,
  Res,
} from '@nestjs/common'
import type { Response } from 'express'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { PoisService } from './pois.service'
import { OSM_SOURCE_HEADER } from './local-osm.service'
import { SearchPoisDto } from './dto/search-pois.dto'
import { MAX_BBOX_SPAN_DEG, parseBbox } from '../landcover/bbox'
import { CrossingsAlongDto } from './dto/crossings-along.dto'
import { decodePolyline, MAX_CROSSING_POINTS } from './crossings-query'
import { SavePoisDto } from './dto/save-pois.dto'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { POI_CATEGORIES, ALL_CATEGORIES } from '../shared/constants/poi-categories'
import { POI } from '../shared/types'
import { POI_SEARCH_THROTTLE } from './poi-search-throttle.config'
import { METRICS } from '../metrics/metrics'

/**
 * POI search along a route, open to anonymous riders (finding water should not need an
 * account). Its own controller: PoisController's class-level JwtAuthGuard would 401 them.
 * The JWT guard runs first so the throttler keys logged-in riders by account.
 * Anonymous riders send the route geometry; searching a saved route by id needs a login
 */
@Controller('pois')
export class PoiSearchController {
  constructor(private readonly poisService: PoisService) {}

  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(POI_SEARCH_THROTTLE)
  @Post('search')
  async search(
    @Request() req: { user?: { auth0Id: string; email?: string; name?: string } | null },
    @Body() searchDto: SearchPoisDto,
  ) {
    METRICS.poiSearches.inc()
    const radius = searchDto.radius || 500
    const user = req.user
    if (searchDto.routeId && user) {
      return this.poisService.searchNearRoute(searchDto.routeId, user, searchDto.categories, radius)
    }
    if (!searchDto.coordinates) throw new UnauthorizedException('Log in to search along a saved route')
    return this.poisService.searchNearCoordinates(searchDto.coordinates, searchDto.categories, radius)
  }

  /**
   * Marked pedestrian crossings within 450 m of a line, for the indoor 3D world's zebras: the
   * rider's browser no longer sends the route to a public Overpass server. Owner-free (the line
   * comes in the query, thinned by the client), same limits as the search, 24 h DB cache
   */
  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(POI_SEARCH_THROTTLE)
  @Get('crossings')
  async crossings(@Query() dto: CrossingsAlongDto, @Res({ passthrough: true }) res?: Response) {
    // The answer says where it came from in a header; the body is the same either way
    const answer = (r: { source?: string } & object) => {
      const { source, ...body } = r
      if (source) res?.setHeader(OSM_SOURCE_HEADER, source)
      return body
    }
    if (dto.bbox !== undefined) {
      const box = parseBbox(dto.bbox)
      if (!box)
        throw new BadRequestException(
          `bbox must be a box of at most ${MAX_BBOX_SPAN_DEG} degrees a side inside the world`,
        )
      return answer(await this.poisService.crossingsBox(box))
    }
    const line = decodePolyline(dto.line ?? '')
    if (!line || line.length < 2 || line.length > MAX_CROSSING_POINTS) {
      throw new BadRequestException(`line must decode to 2 to ${MAX_CROSSING_POINTS} points`)
    }
    return answer(await this.poisService.crossingsAlong(line))
  }
}

@Controller('pois')
@UseGuards(JwtAuthGuard)
export class PoisController {
  constructor(private readonly poisService: PoisService) {}

  @Get('categories')
  async getCategories() {
    return {
      categories: POI_CATEGORIES,
      all: ALL_CATEGORIES,
    }
  }

  @Post('route/:routeId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async savePois(@Param('routeId', ParseUUIDPipe) routeId: string, @Request() req, @Body() dto: SavePoisDto) {
    await this.poisService.savePois(routeId, req.user, dto.pois)
  }

  @Get('route/:routeId')
  async getPois(@Param('routeId', ParseUUIDPipe) routeId: string, @Request() req) {
    return this.poisService.getPois(routeId, req.user)
  }

  // ── Shared POIs ────────────────────────────────────────────────────────────

  @Get('shared')
  async getSharedPois(@Request() req) {
    return this.poisService.getSharedPois(req.user)
  }

  @Post('shared')
  async addSharedPoi(
    @Request() req,
    @Body('name') name: string,
    @Body('category') category: string,
    @Body('lat') lat: number,
    @Body('lng') lng: number,
  ) {
    if (!name || !category || lat == null || lng == null)
      throw new BadRequestException('name, category, lat, lng required')
    return this.poisService.addSharedPoi(req.user, { name, category: category as any, lat, lng })
  }

  @Delete('shared/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeSharedPoi(@Param('id', ParseUUIDPipe) id: string, @Request() req) {
    await this.poisService.removeSharedPoi(id, req.user)
  }
}

/**
 * Read-only POIs and notes behind an unlisted share link, public route or not.
 * Its own controller: PoisController's class-level JwtAuthGuard would 401 logged-out viewers.
 * GET /pois/shared (the rider's own saved places) stays on PoisController, guarded
 */
@Controller('pois/shared')
export class ShareLinkPoisController {
  constructor(private readonly poisService: PoisService) {}

  @PublicRead()
  @Get(':token')
  @UseGuards(OptionalJwtAuthGuard)
  async getPoisByShareToken(@Param('token', ParseUUIDPipe) token: string): Promise<POI[]> {
    return this.poisService.getPoisByShareToken(token)
  }
}

/** Read-only POIs of public routes. No guard, so share links work logged out */
@Controller('pois/public')
export class PublicPoisController {
  constructor(private readonly poisService: PoisService) {}

  @PublicRead()
  @Get(':routeId')
  async getPublicPois(@Param('routeId', ParseUUIDPipe) routeId: string): Promise<POI[]> {
    return this.poisService.getPublicPois(routeId)
  }
}
