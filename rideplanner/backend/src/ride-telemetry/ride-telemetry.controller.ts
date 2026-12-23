import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  Param,
  PayloadTooLargeException,
  Post,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common'
import type { Response } from 'express'
import { RideTelemetryService } from './ride-telemetry.service'
import { MAX_BODY_BYTES, RideTelemetryDto } from './dto/ride-telemetry.dto'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'

type AuthedRequest = { user: { auth0Id: string } }

/** 413 from the declared length, before validation walks a big body (the service checks the real size too) */
@Injectable()
export class TelemetryBodyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>()
    if (Number(req.headers['content-length'] ?? 0) > MAX_BODY_BYTES) throw new PayloadTooLargeException()
    return true
  }
}

@Controller('ride-telemetry')
@UseGuards(JwtAuthGuard)
export class RideTelemetryController {
  constructor(private readonly service: RideTelemetryService) {}

  @Post()
  @UseGuards(TelemetryBodyGuard)
  create(@Request() req: AuthedRequest, @Body() dto: RideTelemetryDto) {
    return this.service.create(req.user.auth0Id, dto)
  }

  @Get('recent')
  recent(@Request() req: AuthedRequest, @Query('limit') limit?: string) {
    return this.service.recent(req.user.auth0Id, Number(limit) || 20)
  }

  @Get('marks/:file')
  async mark(@Request() req: AuthedRequest, @Param('file') file: string, @Res() res: Response) {
    const jpeg = await this.service.markJpeg(req.user.auth0Id, file.replace(/\.jpg$/i, ''))
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' }).send(jpeg)
  }
}
