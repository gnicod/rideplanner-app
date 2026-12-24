import {
  BadRequestException,
  Controller,
  Get,
  PayloadTooLargeException,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common'
import type { Response } from 'express'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { MAX_BBOX_SPAN_DEG, parseBbox } from '../landcover/bbox'
import { DataCacheInterceptor } from '../shared/http/data-cache'
import { CrossingsAlongDto } from './dto/crossings-along.dto'
import { decodePolyline, MAX_CROSSING_POINTS } from './crossings-query'
import { LocalOsmService, OSM_SOURCE_HEADER } from './local-osm.service'
import { OverpassService, type WorldExtrasResult } from './overpass.service'
import { POI_SEARCH_THROTTLE } from './poi-search-throttle.config'
import { distanceM } from './overpass-query'
import { EXTRAS_MAX_LINE_KM } from './world-extras-query'
import type { MarkFeature } from './world-marks-query'

/**
 * OSM extras for the indoor 3D world (field boundaries, power lines, turbines, memorials,
 * fountains, km stones, marinas, aerialways, named saddles...) along a route: GET
 * /world/extras?line=<polyline>. Owner-free like /pois/crossings (the same DTO, limits and
 * mirrors), cached 30 days in overpass_cache by corridor. At most EXTRAS_MAX_LINE_KM a request
 * (the client splits a ride): a 143 km corridor timed out Overpass, 30 km takes about 10 s
 */
@Controller('world')
export class WorldExtrasController {
  constructor(
    private readonly overpass: OverpassService,
    private readonly local: LocalOsmService,
  ) {}

  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(POI_SEARCH_THROTTLE)
  @UseInterceptors(DataCacheInterceptor)
  @Get('extras')
  async extras(
    @Query() dto: CrossingsAlongDto,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<WorldExtrasResult & { v: 1; credit: string }> {
    const credit = '© OpenStreetMap contributors (ODbL)'
    if (dto.bbox !== undefined) {
      const box = parseBbox(dto.bbox)
      if (!box)
        throw new BadRequestException(
          `bbox must be a box of at most ${MAX_BBOX_SPAN_DEG} degrees a side inside the world`,
        )
      const features = await this.local.extrasBox(box)
      if (features) {
        res?.setHeader(OSM_SOURCE_HEADER, 'pmtiles')
        return { v: 1, credit, features, cached: false }
      }
      const r = await this.overpass.worldExtrasBox(box)
      res?.setHeader(OSM_SOURCE_HEADER, 'overpass')
      return { v: 1, credit, ...r }
    }
    const line = decodePolyline(dto.line ?? '')
    if (!line || line.length < 2 || line.length > MAX_CROSSING_POINTS) {
      throw new BadRequestException(`line must decode to 2 to ${MAX_CROSSING_POINTS} points`)
    }
    // One Overpass query answers about 30 km of corridor within its timeout: longer routes ask piece by piece
    let m = 0
    for (let i = 1; i < line.length; i++) m += distanceM(line[i - 1], line[i])
    if (m > EXTRAS_MAX_LINE_KM * 1000)
      throw new PayloadTooLargeException(`line longer than ${EXTRAS_MAX_LINE_KM} km: ask piece by piece`)
    const features = await this.local.extrasAlong(line)
    if (features) {
      res?.setHeader(OSM_SOURCE_HEADER, 'pmtiles')
      return { v: 1, credit, features, cached: false }
    }
    const r = await this.overpass.worldExtrasAlong(line)
    res?.setHeader(OSM_SOURCE_HEADER, 'overpass')
    return { v: 1, credit, ...r }
  }

  /**
   * The landmarks of a z10 tile for the far rings (S9): turbines, pylons, lift towers, bell towers, masts, lighthouses and water
   * towers as bare points, from regional PMTiles or Overpass (own small query). Box form only; a tile says nothing about the rider
   */
  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(POI_SEARCH_THROTTLE)
  @UseInterceptors(DataCacheInterceptor)
  @Get('marks')
  async marks(
    @Query() dto: CrossingsAlongDto,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<{ v: 1; credit: string; marks: MarkFeature[]; cached: boolean; stale?: boolean }> {
    const credit = '© OpenStreetMap contributors (ODbL)'
    const box = dto.bbox !== undefined ? parseBbox(dto.bbox) : null
    if (!box)
      throw new BadRequestException(
        `bbox must be a box of at most ${MAX_BBOX_SPAN_DEG} degrees a side inside the world`,
      )
    const local = await this.local.marksBox(box)
    if (local) {
      res?.setHeader(OSM_SOURCE_HEADER, 'pmtiles')
      return { v: 1, credit, marks: local, cached: false }
    }
    const r = await this.overpass.worldMarksBox(box)
    res?.setHeader(OSM_SOURCE_HEADER, 'overpass')
    return { v: 1, credit, ...r }
  }
}
