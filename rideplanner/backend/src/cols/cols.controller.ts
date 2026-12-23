import { BadRequestException, Controller, Get, Param, Query, UseGuards } from '@nestjs/common'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { ColsService } from './cols.service'
import { ColDemandService } from './col-demand.service'
import { ColsThrottlerGuard } from './cols-throttle'
import {
  ColIdParamDto,
  ColsBboxQueryDto,
  ColsDemandQueryDto,
  ColsSearchQueryDto,
  parseBbox,
} from './dto/cols-query.dto'
import { ColDemandReport, ColDetail, ColSummary } from './col.types'

/**
 * Anonymous, like routing: riders browse cols before signing up. Order matters: the JWT
 * guard sets req.user, which the throttler uses to pick the per-user or per-IP limit
 */
@Controller('cols')
@UseGuards(OptionalJwtAuthGuard, ColsThrottlerGuard)
export class ColsController {
  constructor(
    private readonly colsService: ColsService,
    private readonly demand: ColDemandService,
  ) {}

  /** GET /v1/cols?bbox=minLon,minLat,maxLon,maxLat -> at most 300, highest first */
  @Get()
  async inBbox(@Query() query: ColsBboxQueryDto): Promise<ColSummary[]> {
    const bbox = parseBbox(query.bbox)
    if (!bbox) throw new BadRequestException('bbox must be minLon,minLat,maxLon,maxLat with min <= max')
    return this.colsService.inBbox(bbox)
  }

  /** GET /v1/cols/search?q=galib -> at most 10, accent-blind. Empty answers are counted, anonymously */
  @Get('search')
  async search(@Query() query: ColsSearchQueryDto): Promise<ColSummary[]> {
    const cols = await this.colsService.search(query.q)
    if (cols.length === 0) this.demand.recordSearchMiss(query.q)
    return cols
  }

  /**
   * GET /v1/cols/demand?days=30&mapped=false&limit=50 -> the most opened cols and the top
   * empty searches, summed over the window. Aggregates only, counts under 3 read "<3".
   * Declared before :id, which would otherwise take "demand" as a col id
   */
  @Get('demand')
  async demandReport(@Query() query: ColsDemandQueryDto): Promise<ColDemandReport> {
    const mapped = query.mapped === undefined ? undefined : query.mapped === 'true'
    return this.demand.demand({ days: query.days, mapped, limit: query.limit })
  }

  /** GET /v1/cols/:id -> the col and its measured versants (none for OSM-only cols). Opens are counted, anonymously */
  @Get(':id')
  async detail(@Param() params: ColIdParamDto): Promise<ColDetail> {
    const col = await this.colsService.detail(params.id)
    // The id the sheet shows: an OSM id we curated counts for the curated col
    this.demand.recordOpen(col.id)
    return col
  }
}
