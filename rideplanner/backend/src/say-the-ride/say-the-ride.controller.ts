import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  NotFoundException,
  Param,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common'
import { ThrottlerGuard } from '@nestjs/throttler'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { SayTheRideDto } from './dto/say-the-ride.dto'
import { SayTheRideError } from './say-the-ride-error'
import { SAY_THE_RIDE_CONFIG, SayTheRideConfig } from './say-the-ride.config'
import { SayTheRideService } from './say-the-ride.service'
import { METRICS } from '../metrics/metrics'

/** Cap and counter errors -> HTTP, with the code in the body for the client's wording */
export function toHttpError(err: unknown): unknown {
  if (!(err instanceof SayTheRideError)) return err
  if (err.code === 'USER_DAILY_LIMIT' || err.code === 'GLOBAL_DAILY_LIMIT') {
    return new HttpException({ code: err.code }, HttpStatus.TOO_MANY_REQUESTS)
  }
  return new HttpException({ code: err.code }, HttpStatus.SERVICE_UNAVAILABLE)
}

/**
 * GET /v1/say-the-ride/status -> { enabled: true, dailyLimit }. No login: the app shows the
 * entry (and, logged out, why it needs an account) only when this answers. Flag off, the
 * disabled controller's GET :jobId answers 404 for it, so the app shows nothing.
 * Registered before SayTheRideController so its login guard never sees this path
 */
@Controller('say-the-ride')
@UseGuards(ThrottlerGuard)
export class SayTheRideStatusController {
  constructor(@Inject(SAY_THE_RIDE_CONFIG) private readonly config: SayTheRideConfig) {}

  @Get('status')
  status() {
    return { enabled: true, dailyLimit: this.config.userDailyLimit }
  }
}

/**
 * POST /v1/say-the-ride { sentence, start } -> 202 { jobId, usedToday, dailyLimit }
 * GET /v1/say-the-ride/:jobId -> { state, result? | error? }
 * Login only (each sentence costs a model call); the global throttler also applies
 */
@Controller('say-the-ride')
@UseGuards(JwtAuthGuard, ThrottlerGuard)
export class SayTheRideController {
  constructor(private readonly service: SayTheRideService) {}

  @Post()
  @HttpCode(202)
  async submit(@Body() dto: SayTheRideDto, @Request() req: { user: { auth0Id: string } }) {
    METRICS.sayTheRide.inc()
    try {
      return await this.service.submit(req.user.auth0Id, dto.sentence, { lat: dto.start.lat, lng: dto.start.lng })
    } catch (err) {
      throw toHttpError(err)
    }
  }

  @Get(':jobId')
  async status(@Param('jobId') jobId: string, @Request() req: { user: { auth0Id: string } }) {
    return this.service.status(req.user.auth0Id, jobId)
  }
}

/** SAY_THE_RIDE_ENABLED off (or no key / batch URL): the routes exist and answer 404 */
@Controller('say-the-ride')
export class SayTheRideDisabledController {
  @Post()
  submit(): never {
    throw new NotFoundException()
  }

  @Get(':jobId')
  status(): never {
    throw new NotFoundException()
  }
}
