import {
  BadRequestException,
  Controller,
  ExecutionContext,
  Get,
  NotFoundException,
  Param,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import { Type } from 'class-transformer'
import { IsInt, Matches, Max, Min } from 'class-validator'
import type { Response } from 'express'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { TERRAIN_MAX_ZOOM, TERRAIN_MIN_ZOOM, TerrainService } from './terrain.service'

/** GET /terrain/:z/:x/:y.png */
export class TerrainTileParams {
  @Type(() => Number)
  @IsInt()
  @Min(TERRAIN_MIN_ZOOM)
  @Max(TERRAIN_MAX_ZOOM)
  z: number

  @Type(() => Number)
  @IsInt()
  @Min(0)
  x: number

  @Matches(/^\d{1,6}\.png$/, { message: 'y must look like 1234.png' })
  y: string
}

function envLimit(name: string, fallback: number): number {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value > 0 ? value : fallback
}

const loggedIn = (c: ExecutionContext) =>
  Boolean(c.switchToHttp().getRequest<{ user?: { auth0Id?: string } | null }>().user?.auth0Id)

/**
 * Tiles are asked in bursts (a 3D world chunk reads 20-60 at once, a ride a few hundred), so
 * the limits are a tile server's, far above the POI search's; each overridable by env
 */
export const TERRAIN_THROTTLE = {
  'per-client': {
    limit: (c: ExecutionContext) =>
      loggedIn(c) ? envLimit('TERRAIN_USER_LIMIT_PER_MIN', 1200) : envLimit('TERRAIN_ANON_LIMIT_PER_MIN', 600),
  },
  'anonymous-global': { limit: () => envLimit('TERRAIN_ANON_GLOBAL_LIMIT_PER_MIN', 6000) },
}

/**
 * High-resolution terrain for the indoor 3D world, as Terrarium PNG tiles (z12-16): IGN RGE
 * ALTI (France), swissALTI3D (Switzerland), MDT05 (Spain), Copernicus GLO-30 elsewhere. 404
 * where no source has data (the client keeps its Terrarium tiles). Owner-free, cached a month
 * by browsers and proxies
 */
@Controller('terrain')
export class TerrainController {
  constructor(private readonly terrain: TerrainService) {}

  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(TERRAIN_THROTTLE)
  @Get(':z/:x/:y')
  async tile(@Param() p: TerrainTileParams, @Res({ passthrough: true }) res: Response): Promise<StreamableFile> {
    const y = Number(p.y.slice(0, -4))
    const n = 2 ** p.z
    if (p.x >= n || y >= n) throw new BadRequestException('tile out of range')
    const t = await this.terrain.tile(p.z, p.x, y)
    if (!t) throw new NotFoundException('no terrain data here')
    res.set({
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=2592000, immutable',
      'X-Terrain-Sources': t.sources.join(','),
      'Access-Control-Expose-Headers': 'X-Terrain-Sources',
    })
    return new StreamableFile(t.png)
  }
}
