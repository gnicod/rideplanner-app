import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Module,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { IsString, Matches, MaxLength, MinLength } from 'class-validator'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { IntervalsAccount } from './intervals-account.entity'
import { IntervalsHttp } from './intervals-http'
import { INTERVALS_CONFIG, intervalsConfig, IntervalsService } from './intervals.service'

class PersonalDto {
  @Matches(/^i?\d{1,20}$/)
  athleteId: string

  @IsString()
  @Matches(/^[!-~]{8,256}$/)
  apiKey: string
}

class ExchangeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2048)
  code: string

  @Matches(/^[A-Za-z0-9_-]{43}$/)
  state: string
}

type Rider = { user: { auth0Id: string } }

@Controller('intervals')
@UseGuards(JwtAuthGuard)
export class IntervalsController {
  constructor(private readonly service: IntervalsService) {}

  @Get('status')
  @Header('Cache-Control', 'private, no-store')
  status(@Request() req: Rider) {
    return this.service.status(req.user.auth0Id)
  }

  @Post('personal')
  @Header('Cache-Control', 'no-store')
  personal(@Request() req: Rider, @Body() dto: PersonalDto, @Query('read') read?: string) {
    return this.service.personal(req.user.auth0Id, dto.athleteId, dto.apiKey, read === '1')
  }

  @Post('connect')
  @Header('Cache-Control', 'no-store')
  connect(@Request() req: Rider, @Query('calendar') calendar?: string, @Query('read') read?: string) {
    return this.service.connect(req.user.auth0Id, calendar === '1', read === '1')
  }

  @Post('exchange')
  exchange(@Request() req: Rider, @Body() dto: ExchangeDto) {
    return this.service.exchange(req.user.auth0Id, dto.code, dto.state)
  }

  @Delete('connection')
  @HttpCode(204)
  disconnect(@Request() req: Rider) {
    return this.service.disconnect(req.user.auth0Id)
  }

  @Get('activity')
  @Header('Cache-Control', 'private, no-store')
  activity(
    @Request() req: Rider,
    @Query('id') id: string,
    @Query('date') date: string,
    @Query('power') power?: string,
  ) {
    return this.service.activity(req.user.auth0Id, id, date, power === '1')
  }

  @Post('workout')
  @Header('Cache-Control', 'no-store')
  sendWorkout(@Request() req: Rider, @Body() body: unknown) {
    return this.service.sendWorkout(req.user.auth0Id, body)
  }

  @Get('history')
  @Header('Cache-Control', 'private, no-store')
  history(@Request() req: Rider, @Query('date') date: string, @Query('days') days?: string) {
    return this.service.context(req.user.auth0Id, date, 'history', days)
  }

  @Get('context')
  @Header('Cache-Control', 'private, no-store')
  context(@Request() req: Rider, @Query('date') date: string, @Query('planned') planned?: string) {
    return this.service.context(req.user.auth0Id, date, 'today', '28', planned === '1')
  }
}

@Module({
  imports: [TypeOrmModule.forFeature([IntervalsAccount])],
  controllers: [IntervalsController],
  providers: [
    IntervalsService,
    IntervalsHttp,
    {
      provide: INTERVALS_CONFIG,
      useFactory: () => intervalsConfig(process.env),
    },
  ],
})
export class IntervalsModule {}
