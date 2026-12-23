import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { StravaService } from './strava.service'
import { StravaAccountExchangeDto, StravaExchangeDto, StravaUploadDto } from './dto/strava.dto'

type AuthedRequest = { user: { auth0Id: string; email?: string; name?: string } }

/** Strava off: the app asks once and hides the button */
@Controller('strava')
export class StravaDisabledController {
  @Header('Cache-Control', 'private, no-store')
  @Get('status')
  status() {
    return { enabled: false, connected: false, athleteName: null }
  }

  @Post('connect')
  connect(): never {
    throw new NotFoundException()
  }

  @Post('uploads')
  upload(): never {
    throw new NotFoundException()
  }
}

@Controller('strava')
@UseGuards(JwtAuthGuard)
export class StravaController {
  constructor(private readonly service: StravaService) {}

  @Header('Cache-Control', 'private, no-store')
  @Get('status')
  status(@Request() req: AuthedRequest) {
    return this.service.status(req.user)
  }

  @Post('connect')
  connect(@Request() req: AuthedRequest, @Body() dto: StravaUploadDto) {
    return this.service.connectUrl(req.user, dto.rideId)
  }

  @Post('exchange')
  exchange(@Request() req: AuthedRequest, @Body() dto: StravaExchangeDto) {
    return this.service.exchange(req.user, dto)
  }

  @Post('connection')
  @Header('Cache-Control', 'private, no-store')
  connectAccount(@Request() req: AuthedRequest) {
    return this.service.connectAccount(req.user)
  }

  @Post('connection/exchange')
  exchangeAccount(@Request() req: AuthedRequest, @Body() dto: StravaAccountExchangeDto) {
    return this.service.exchangeAccount(req.user, dto)
  }

  @Delete('connection')
  @HttpCode(204)
  disconnect(@Request() req: AuthedRequest) {
    return this.service.disconnect(req.user)
  }

  @Post('uploads')
  upload(@Request() req: AuthedRequest, @Body() dto: StravaUploadDto, @Headers('accept-language') language?: string) {
    return this.service.upload(req.user, dto.rideId, language, dto.previewedDescription)
  }

  @Header('Cache-Control', 'private, no-store')
  @Get('uploads/:rideId')
  uploadStatus(@Request() req: AuthedRequest, @Param() dto: StravaUploadDto, @Headers('accept-language') language?: string) {
    return this.service.uploadStatus(req.user, dto.rideId, language)
  }
}
