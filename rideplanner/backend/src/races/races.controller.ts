import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common'
import { RacesService } from './races.service'
import { CreateRaceDto, StageResultDto } from './dto/race.dto'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'

type AuthedRequest = { user: { auth0Id: string; email?: string; name?: string } }

@Controller('races')
@UseGuards(JwtAuthGuard)
export class RacesController {
  constructor(private readonly service: RacesService) {}

  @Get()
  list(@Request() req: AuthedRequest) {
    return this.service.list(req.user)
  }

  @Post()
  create(@Request() req: AuthedRequest, @Body() dto: CreateRaceDto) {
    return this.service.create(req.user, dto)
  }

  @Get('championship-history')
  championshipHistory(@Request() req: AuthedRequest) {
    return this.service.championshipHistory(req.user)
  }

  @Get(':id')
  findOne(@Request() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.findOne(req.user, id)
  }

  @Post(':id/stages/:n/result')
  @HttpCode(200)
  addStageResult(
    @Request() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('n', ParseIntPipe) n: number,
    @Body() dto: StageResultDto,
  ) {
    return this.service.addStageResult(req.user, id, n, dto)
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Request() req: AuthedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.remove(req.user, id)
  }
}
