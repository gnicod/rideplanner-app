import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  ParseUUIDPipe,
} from '@nestjs/common'
import { NoGoZonesService } from './no-go-zones.service'
import { CreateNoGoZoneDto } from './dto/create-no-go-zone.dto'
import { UpdateNoGoZoneDto } from './dto/update-no-go-zone.dto'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'

@Controller('no-go-zones')
@UseGuards(JwtAuthGuard)
export class NoGoZonesController {
  constructor(private readonly service: NoGoZonesService) {}

  @Get()
  findAll(@Request() req: any, @Query('profile') profile?: string) {
    return this.service.findAll(req.user, profile)
  }

  @Post()
  create(@Request() req: any, @Body() dto: CreateNoGoZoneDto) {
    return this.service.create(req.user, dto)
  }

  @Patch(':id')
  update(@Request() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNoGoZoneDto) {
    return this.service.update(req.user, id, dto)
  }

  @Delete(':id')
  delete(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.delete(req.user, id)
  }
}
