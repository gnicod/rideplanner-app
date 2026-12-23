import { RaceRatingDto } from './dto/race-rating.dto'
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common'
import { ProgressDto } from './dto/progress.dto'
import { TrainingPlanDto } from './dto/training-plan.dto'
import { AroundJournalDto } from './dto/around-journal.dto'
import { RidesService } from './rides.service'
import { CreateRideDto, HistoricalEffortsDto, RideSettingsDto } from './dto/create-ride.dto'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'

type AuthedRequest = { user: { auth0Id: string; email?: string; name?: string } }

@Controller('rides')
@UseGuards(JwtAuthGuard)
export class RidesController {
  constructor(private readonly service: RidesService) {}

  @Post()
  create(@Request() req: AuthedRequest, @Body() dto: CreateRideDto) {
    return this.service.create(req.user, dto)
  }

  @Get()
  list(@Request() req: AuthedRequest, @Query('routeKey') routeKey?: string, @Query('routeId') routeId?: string) {
    return this.service.list(req.user, routeKey, routeId)
  }

  // Before :id, or "settings" would be read as an id
  @Get('recent')
  @Header('Cache-Control', 'private, no-store')
  recent(@Request() req: AuthedRequest, @Query('before') before?: string, @Query('days') days?: string) {
    return this.service.recent(req.user, before, days)
  }

  @Get('plan')
  @Header('Cache-Control', 'private, no-store')
  getPlan(@Request() req: AuthedRequest) {
    return this.service.getPlan(req.user)
  }

  @Put('plan')
  setPlan(@Request() req: AuthedRequest, @Body() dto: TrainingPlanDto) {
    return this.service.setPlan(req.user, dto)
  }

  @Delete('plan')
  @HttpCode(204)
  async removePlan(@Request() req: AuthedRequest) {
    await this.service.setPlan(req.user, null)
  }

  @Get('progress/:section')
  @Header('Cache-Control', 'private, no-store')
  getProgress(@Request() req: AuthedRequest, @Param('section') section: string, @Query('since') since?: string) {
    return this.service.getProgress(req.user, section, since)
  }

  @Put('progress/:section')
  putProgress(@Request() req: AuthedRequest, @Param('section') section: string, @Body() dto: ProgressDto) {
    return this.service.putProgress(req.user, section, dto)
  }

  @Get('achievements')
  @Header('Cache-Control', 'private, no-store')
  achievements(@Request() req: AuthedRequest) {
    return this.service.achievements(req.user)
  }

  @Put('achievements')
  @HttpCode(204)
  async restoreAchievements(@Request() req: AuthedRequest, @Body() dto: HistoricalEffortsDto) {
    await this.service.restoreAchievements(req.user, dto)
  }

  @Put('race-rating')
  @Header('Cache-Control', 'private, no-store')
  syncRating(@Request() req: AuthedRequest, @Body() dto: RaceRatingDto) {
    return this.service.syncRating(req.user, dto)
  }

  @Get('around')
  @Header('Cache-Control', 'private, no-store')
  getAround(@Request() req: AuthedRequest) {
    return this.service.getAround(req.user)
  }

  @Put('around')
  setAround(@Request() req: AuthedRequest, @Body() dto: AroundJournalDto) {
    return this.service.setAround(req.user, dto)
  }

  @Get('settings')
  getSettings(@Request() req: AuthedRequest) {
    return this.service.getSettings(req.user)
  }

  @Put('settings')
  setSettings(@Request() req: AuthedRequest, @Body() dto: RideSettingsDto) {
    return this.service.setSettings(req.user, dto.saveHr)
  }

  @Get(':id')
  findOne(@Request() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(req.user, id)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Request() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(req.user, id)
  }
}
