import { Controller, Post, Body, HttpCode, HttpStatus, UseGuards } from '@nestjs/common'
import { ThrottlerGuard } from '@nestjs/throttler'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { QuerySurfaceDto } from './dto/query-surface.dto'
import { SurfaceService, type SurfacePointResult } from './surface.service'

/**
 * Road surface at sampled route points, from our Martin vector tiles. The fallback for
 * routes without BRouter way tags (files, saved and shared routes, OSRM, Valhalla).
 * Open to anonymous riders like routing, and rate limited with the same throttler
 */
@Controller('surface')
export class SurfaceController {
  constructor(private readonly surfaceService: SurfaceService) {}

  // The JWT guard runs first so the throttler can key logged-in riders by account
  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Post('query')
  @HttpCode(HttpStatus.OK)
  async querySurface(@Body() dto: QuerySurfaceDto): Promise<SurfacePointResult[]> {
    return this.surfaceService.query(dto.points)
  }
}
