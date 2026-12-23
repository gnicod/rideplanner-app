import { Controller, Post, Body, HttpException, HttpStatus, UseGuards, Request, Headers, Logger } from '@nestjs/common'
import { ThrottlerGuard } from '@nestjs/throttler'
import { RoutingService } from './routing.service'
import { CalculateRouteDto } from './dto/calculate-route.dto'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { ROUTE_REASON_HEADER, parseRouteReason, routeLogLine } from './route-reason'
import { METRICS } from '../metrics/metrics'

@Controller('routing')
export class RoutingController {
  private readonly logger = new Logger('RouteCall')

  constructor(private readonly routingService: RoutingService) {}

  // Order matters: the JWT guard sets req.user, which the throttler uses to
  // pick the per-user or per-IP limit
  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Post('calculate')
  async calculateRoute(
    @Body() dto: CalculateRouteDto,
    @Request() req: any,
    @Headers(ROUTE_REASON_HEADER) reasonHeader?: string,
  ) {
    const auth0User = req.user || undefined
    // Logged only: the service never sees it, so it can't reach the answer or a cache key
    const reason = parseRouteReason(reasonHeader)
    METRICS.routingRequests.inc({ provider: dto.provider, profile: dto.profile })
    const started = Date.now()
    let server = 'none'
    try {
      const result = await this.routingService.calculateRoute(
        dto.waypoints,
        dto.provider,
        dto.profile,
        auth0User,
        dto.sessionNoGoZones,
      )
      // BRouter says which instance answered (self or fallback); OSRM and Valhalla are one server
      if (result) server = result.source ?? dto.provider

      if (!result) {
        throw new HttpException(
          'Failed to calculate route. Please try a different provider or check your waypoints.',
          HttpStatus.BAD_REQUEST,
        )
      }

      return result
    } finally {
      this.logger.log(routeLogLine(reason, server, Date.now() - started))
    }
  }
}
