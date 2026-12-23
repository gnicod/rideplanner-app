import {
  Body,
  Controller,
  ExecutionContext,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
  Query,
  Request,
  Res,
  UseGuards,
} from '@nestjs/common'
import { Throttle, ThrottlerGuard } from '@nestjs/throttler'
import type { Response } from 'express'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { NOT_FOUND_CACHE_CONTROL } from '../shared/http/data-cache'
import { BakeRequestDto, BakeStatusParams, CellParams, CellQuery } from './world-cells.dto'
import { WorldCellsService, type BakePlan, type BakeStatus } from './world-cells.service'

type AuthedRequest = { user: { auth0Id: string; email?: string; name?: string } }

/** A rider starts a handful of rides an hour; the bake is cheap to ask for and costly to run */
const BAKE_THROTTLE = {
  'per-client': { limit: () => 30 },
  'anonymous-global': { limit: () => 600 },
}

const envLimit = (name: string, fallback: number) => {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value > 0 ? value : fallback
}
const loggedIn = (c: ExecutionContext) =>
  Boolean(c.switchToHttp().getRequest<{ user?: { auth0Id?: string } | null }>().user?.auth0Id)

/** A ride reads its ~16-60 cells in a burst: terrain-tile limits, overridable by env */
export const CELLS_THROTTLE = {
  'per-client': {
    limit: (c: ExecutionContext) =>
      loggedIn(c) ? envLimit('WORLD_CELLS_USER_LIMIT_PER_MIN', 1200) : envLimit('WORLD_CELLS_ANON_LIMIT_PER_MIN', 600),
  },
  'anonymous-global': { limit: () => envLimit('WORLD_CELLS_ANON_GLOBAL_LIMIT_PER_MIN', 6000) },
}

/**
 * World v2 baked cells. The bake endpoints are for logged-in riders (they queue work on the
 * world-bake worker); the cells themselves are map data, public like the terrain tiles: the
 * phone's blob source fetches them without a token
 */
@Controller('world')
export class WorldCellsController {
  constructor(private readonly cells: WorldCellsService) {}

  /** The route's corridor of cells with their state, and a bake job for the missing ones */
  @UseGuards(JwtAuthGuard, ThrottlerGuard)
  @Throttle(BAKE_THROTTLE)
  @Post('bake')
  bake(@Request() req: AuthedRequest, @Body() dto: BakeRequestDto): Promise<BakePlan> {
    return this.cells.plan(req.user, dto)
  }

  @UseGuards(JwtAuthGuard, ThrottlerGuard)
  @Throttle(BAKE_THROTTLE)
  @Get('bake/:jobId')
  status(@Param() p: BakeStatusParams): Promise<BakeStatus> {
    return this.cells.status(p.jobId)
  }

  /** 404 when not baked: the client stays on the live path. Never bakes */
  @UseGuards(OptionalJwtAuthGuard, ThrottlerGuard)
  @Throttle(CELLS_THROTTLE)
  @Get('cells/:z/:x/:y')
  async cell(
    @Param() p: CellParams,
    @Query() q: CellQuery,
    @Headers('if-none-match') ifNoneMatch: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const y = Number(p.y.slice(0, -4))
    if (y >= 2 ** p.z) throw new NotFoundException('cell out of range')
    const c = await this.cells.cell(p.z, p.x, y)
    if (!c) {
      // Nobody baked it yet (or it is still baking): asked again in five minutes, not on every pass over it
      res.set('Cache-Control', NOT_FOUND_CACHE_CONTROL)
      throw new NotFoundException('cell not baked')
    }
    res.set({
      ETag: c.etag,
      // The URL carries v when the client asks with ?v=2: then the bytes of a version never change
      'Cache-Control': q.v ? 'public, max-age=86400, immutable' : 'public, max-age=3600',
      'Last-Modified': new Date(c.bakedAt).toUTCString(),
    })
    if (ifNoneMatch && ifNoneMatch.split(',').some((t) => t.trim() === c.etag)) {
      res.status(304).end()
      return
    }
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' })
    res.set('Content-Length', String(c.gz.length))
    res.end(c.gz)
  }
}
