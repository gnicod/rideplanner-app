import { BadRequestException, Controller, Get, Query, UseGuards } from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { IsISO8601, IsOptional, IsString, Length, Matches } from 'class-validator'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { decodePolyline, MAX_CROSSING_LINE_CHARS, MAX_CROSSING_POINTS } from '../pois/crossings-query'
import { POI_SEARCH_THROTTLE } from '../pois/poi-search-throttle.config'
import { WorldWeatherService } from './world-weather.service'
import type { WorldWeather } from './world-weather'

/** GET /world-weather?line=…&time=…: the route as a Google encoded polyline, an ISO 8601 time (default now) */
export class WorldWeatherDto {
  @IsString()
  @Length(4, MAX_CROSSING_LINE_CHARS)
  @Matches(/^[\x3f-\x7e]+$/, { message: 'line must be an encoded polyline' })
  line: string

  @IsOptional()
  @IsISO8601({ strict: true })
  time?: string
}

/**
 * Weather along a route for the indoor 3D world's sky. Owner-free like /landcover (the line comes
 * in the query, thinned by the client), with the POI search's limits; answers cached 30 minutes
 */
@Controller('world-weather')
export class WorldWeatherController {
  constructor(private readonly weather: WorldWeatherService) {}

  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(POI_SEARCH_THROTTLE)
  @Get()
  async along(@Query() dto: WorldWeatherDto): Promise<WorldWeather> {
    const line = decodePolyline(dto.line)
    if (!line || line.length < 2 || line.length > MAX_CROSSING_POINTS) {
      throw new BadRequestException(`line must decode to 2 to ${MAX_CROSSING_POINTS} points`)
    }
    return this.weather.along(line, dto.time ? new Date(dto.time) : new Date())
  }
}
