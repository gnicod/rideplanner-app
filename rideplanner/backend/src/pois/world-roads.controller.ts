import { Controller, ExecutionContext, Get, Query, Res, UseGuards, UseInterceptors } from '@nestjs/common'
import type { Response } from 'express'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { DataCacheInterceptor } from '../shared/http/data-cache'
import { WorldRoadsDto } from './dto/world-roads.dto'
import { OSM_SOURCE_HEADER } from './local-osm.service'
import { LocalOsmService } from './local-osm.service'
import { OverpassService, type WorldRoadsResult } from './overpass.service'

/**
 * A free ride walks tile after tile ahead of the rider (about one z13 tile every 3 km, a few at
 * the start), mostly answered from the cache: looser than the POI search, still bounded
 */
export const ROADS_ANON_PER_MINUTE = 40
export const ROADS_USER_PER_MINUTE = 80
export const ROADS_ANON_GLOBAL_PER_MINUTE = 400
/** async=1: how long a request waits for a tile that has to be asked of Overpass before it answers 202 */
export const ROADS_ASYNC_WAIT_MS = 6000
/** The Retry-After of that 202, seconds */
export const ROADS_RETRY_AFTER_S = 4

const loggedIn = (context: ExecutionContext) =>
  Boolean(context.switchToHttp().getRequest<{ user?: { auth0Id?: string } | null }>().user?.auth0Id)

export const ROADS_THROTTLE = {
  'per-client': {
    limit: (context: ExecutionContext) => (loggedIn(context) ? ROADS_USER_PER_MINUTE : ROADS_ANON_PER_MINUTE),
  },
  'anonymous-global': { limit: () => ROADS_ANON_GLOBAL_PER_MINUTE },
}

/**
 * The road graph of one z13 tile for the Ride app's free ride: GET /world/roads?z=13&x=&y=.
 * Owner-free like /world/extras (a tile says nothing about the rider), answered from the
 * poi-import tables when the tile lies inside them (local-osm.service.ts), else cached 30 days in
 * overpass_cache per tile
 */
@Controller('world')
export class WorldRoadsController {
  constructor(
    private readonly overpass: OverpassService,
    private readonly local: LocalOsmService,
  ) {}

  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(ROADS_THROTTLE)
  @UseInterceptors(DataCacheInterceptor)
  @Get('roads')
  async roads(
    @Query() dto: WorldRoadsDto,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<
    (WorldRoadsResult & { v: 1; credit: string }) | { v: 1; credit: string; pending: true; retryAfterS: number }
  > {
    // RidePlanner's own import first (ms from SQL), Overpass when it can't answer
    const graph = await this.local.roadsTile(dto.x, dto.y)
    if (graph) {
      res?.setHeader(OSM_SOURCE_HEADER, 'local')
      return { v: 1, credit: '© OpenStreetMap contributors (ODbL)', graph, cached: false }
    }
    const credit = '© OpenStreetMap contributors (ODbL)'
    // A client that sends async=1 does not sit through a slow Overpass query (13-56 s, then the gateway's 502): it gets a 202
    // and asks again; the query goes on in the background and lands in the cache
    const r =
      dto.async === '1'
        ? await this.overpass.worldRoadsTileWithin(dto.x, dto.y, ROADS_ASYNC_WAIT_MS)
        : await this.overpass.worldRoadsTile(dto.x, dto.y)
    if (!r) {
      res?.status(202)
      res?.setHeader('Retry-After', String(ROADS_RETRY_AFTER_S))
      res?.setHeader('Cache-Control', 'no-store')
      return { v: 1, credit, pending: true, retryAfterS: ROADS_RETRY_AFTER_S }
    }
    res?.setHeader(OSM_SOURCE_HEADER, 'overpass')
    return { v: 1, credit, ...r }
  }
}
