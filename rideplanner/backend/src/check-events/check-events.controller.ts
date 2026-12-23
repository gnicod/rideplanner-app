import { Body, Controller, Get, HttpCode, Post, Query, UseGuards } from '@nestjs/common'
import { ThrottlerGuard } from '@nestjs/throttler'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { CheckEventsService, CheckEventsReport, RaceEventsReport } from './check-events.service'
import { CheckEventDto, CheckEventName, CheckEventsQueryDto, RACE_EVENTS, RaceEventName } from './dto/check-event.dto'

/**
 * Anonymous, like the check itself (no login to check a route). Throttled with the global
 * per-client limits; the JWT guard runs first so the throttler can tell users apart
 */
@Controller('check-events')
@UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
export class CheckEventsController {
  constructor(private readonly events: CheckEventsService) {}

  /**
   * POST /v1/check-events { event } -> 204. Counted per day, nothing about the rider.
   * Race events carry the race slug: { event: 'race_view', slug: 'il-lombardia' }, counted
   * per slug and day (an unknown slug is dropped, still 204)
   */
  @Post()
  @HttpCode(204)
  count(@Body() body: CheckEventDto): void {
    if ((RACE_EVENTS as readonly string[]).includes(body.event))
      this.events.recordRace(body.event as RaceEventName, body.slug)
    else this.events.record(body.event as CheckEventName)
  }

  /** GET /v1/check-events/races?days=7 -> each race event per slug, summed over the window */
  @Get('races')
  async raceTotals(@Query() query: CheckEventsQueryDto): Promise<RaceEventsReport> {
    return this.events.raceTotals(query.days)
  }

  /** GET /v1/check-events?days=7 -> each event summed over the window */
  @Get()
  async totals(@Query() query: CheckEventsQueryDto): Promise<CheckEventsReport> {
    return this.events.totals(query.days)
  }
}
