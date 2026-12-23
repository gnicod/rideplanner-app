import { PublicRead } from '../auth/guards/hosted.guard'
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  UseInterceptors,
  UploadedFile,
  Res,
  HttpStatus,
  HttpCode,
  Logger,
  BadRequestException,
  ParseUUIDPipe,
} from '@nestjs/common'
import { FileInterceptor } from '@nestjs/platform-express'
import { Response } from 'express'
import { RoutesService } from './routes.service'
import { CreateRouteDto } from './dto/create-route.dto'
import { UpdateRouteDto } from './dto/update-route.dto'
import { FitTotalsDto } from './dto/fit-totals.dto'
import { CreateShareLinkDto, UpdateShareLinkDto } from './dto/share-link.dto'
import { ShareLinksService } from './share-links.service'
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard'
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard'
import { FitWriterService, CourseCoord } from '../fit-files/fit-writer.service'
import { GpxWriterService } from '../fit-files/gpx-writer.service'
import { POI } from '../shared/types'
import { METRICS } from '../metrics/metrics'

type Auth0User = { auth0Id: string; email?: string; name?: string }
/** What JwtAuthGuard leaves on the request */
type AuthedRequest = { user: Auth0User }
/** OptionalJwtAuthGuard: `user` only with a valid token */
type MaybeAuthedRequest = { user?: Auth0User }

@Controller('routes')
export class RoutesController {
  private readonly logger = new Logger(RoutesController.name)
  constructor(
    private readonly routesService: RoutesService,
    private readonly shareLinksService: ShareLinksService,
    private readonly fitWriterService: FitWriterService,
    private readonly gpxWriterService: GpxWriterService,
  ) {}

  @Get('public')
  async listPublic(@Query('page') page = 1, @Query('limit') limit = 20) {
    return this.routesService.findPublicRoutes(+page, +limit)
  }

  /** Works logged out; a valid token only adds `isOwner` */
  @PublicRead()
  @Get('public/:id')
  @UseGuards(OptionalJwtAuthGuard)
  async getPublic(@Param('id', ParseUUIDPipe) id: string, @Request() req) {
    return this.routesService.findPublicRouteView(id, req.user ?? null)
  }

  /**
   * Unlisted share link: read only, works logged out and for private routes.
   * Unknown or revoked token: 404. Expired: 410 { code: 'LINK_EXPIRED' }.
   * Counts one authenticated open on the link, except the owner's own preview (`?preview=1` with the
   * owner's login): another account’s `preview` is ignored and counts. A valid login only adds `isOwner`
   */
  @PublicRead()
  @Get('shared/:token')
  @UseGuards(OptionalJwtAuthGuard)
  async getShared(
    @Param('token', ParseUUIDPipe) token: string,
    @Request() req: MaybeAuthedRequest,
    @Query('preview') preview?: string,
  ) {
    const previewBy = preview === '1' ? (req.user ?? null) : null
    const route = await this.shareLinksService.resolve(token, { countOpen: !!req.user, previewBy })
    return this.routesService.toPublicView(route, req.user ?? null)
  }

  /** The route's share links, with their tokens and counters (owner only) */
  @Get(':id/share-links')
  @UseGuards(JwtAuthGuard)
  async listShareLinks(@Param('id', ParseUUIDPipe) id: string, @Request() req: AuthedRequest) {
    return this.shareLinksService.list(id, req.user)
  }

  /** A new labelled link, optionally expiring (owner only) */
  @Post(':id/share-links')
  @UseGuards(JwtAuthGuard)
  async createShareLinkNamed(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: AuthedRequest,
    @Body() dto: CreateShareLinkDto,
  ) {
    return this.shareLinksService.create(id, req.user, dto)
  }

  /** Rename a link or change its expiry (owner only) */
  @Patch(':id/share-links/:linkId')
  @UseGuards(JwtAuthGuard)
  async updateShareLink(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Request() req: AuthedRequest,
    @Body() dto: UpdateShareLinkDto,
  ) {
    return this.shareLinksService.update(id, linkId, req.user, dto)
  }

  /** Revoke one link; the others keep working (owner only) */
  @Delete(':id/share-links/:linkId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeShareLinkNamed(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @Request() req: AuthedRequest,
  ) {
    await this.shareLinksService.revoke(id, linkId, req.user)
  }

  /** Revoke every link of the route: going Private (owner only) */
  @Delete(':id/share-links')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeAllShareLinks(@Param('id', ParseUUIDPipe) id: string, @Request() req: AuthedRequest) {
    await this.shareLinksService.revokeAll(id, req.user)
  }

  /** Deprecated (clients cached before named links): creates a link labelled "Link" */
  @Post(':id/share-link')
  @UseGuards(JwtAuthGuard)
  async createShareLink(@Param('id', ParseUUIDPipe) id: string, @Request() req: AuthedRequest) {
    return this.shareLinksService.createLegacy(id, req.user)
  }

  /** Deprecated (clients cached before named links): revokes every link */
  @Delete(':id/share-link')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeShareLink(@Param('id', ParseUUIDPipe) id: string, @Request() req: AuthedRequest) {
    await this.shareLinksService.revokeAll(id, req.user)
  }

  /** On-the-fly FIT export — no saved route required, account required */
  @Post('export/fit')
  async exportFitDirect(
    // [lng, lat, elevation]: the elevation feeds the Garmin/Wahoo climb profile. [lng, lat] from older clients still works
    @Body('coordinates') coordinates: CourseCoord[],
    @Body('selectedPois') selectedPois: POI[] = [],
    @Body('name') name = 'Route',
    @Body('profile') profile = 'cycling',
    // The D+ the client shows for this course (a day: the route's cumulative climbing between
    // its ends), so the device's total ascent is the same number. Absent: computed here.
    // Typed as the class alone (no union): the validation pipe reads the emitted metatype
    @Body('totals') totals: FitTotalsDto,
    @Res() res: Response,
  ) {
    if (!coordinates || coordinates.length < 2) {
      throw new BadRequestException('At least 2 coordinates required')
    }
    const fitBuffer = this.fitWriterService.createFitFileWithCoursePoints(coordinates, selectedPois, name, profile, totals)
    METRICS.fitExported.inc()
    const filename = `${name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.fit`
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': fitBuffer.length,
    })
    res.status(HttpStatus.OK).send(Buffer.from(fitBuffer))
  }

  /** On-the-fly GPX export — no saved route required, account required */
  @Post('export/gpx')
  async exportGpxDirect(
    @Body('elevationData') elevationData: { lat: number; lng: number; elevation: number; distance: number }[],
    @Body('name') name = 'Route',
    @Body('selectedPois') selectedPois: POI[] = [],
    @Res() res: Response,
  ) {
    if (!elevationData || elevationData.length < 2) {
      throw new BadRequestException('At least 2 elevation points required')
    }
    const waypoints = Array.isArray(selectedPois) ? selectedPois : []
    const xml = this.gpxWriterService.createGpx(elevationData, name, waypoints)
    const filename = `${name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.gpx`
    res.set({
      'Content-Type': 'application/gpx+xml',
      'Content-Disposition': `attachment; filename="${filename}"`,
    })
    res.status(HttpStatus.OK).send(xml)
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  async create(@Request() req, @Body() createRouteDto: CreateRouteDto) {
    if (!createRouteDto.coordinates || createRouteDto.coordinates.length < 2) {
      throw new BadRequestException('Route must have at least 2 coordinates')
    }
    try {
      return await this.routesService.create(req.user, createRouteDto)
    } catch (err) {
      this.logger.error(`Failed to save route: ${err.message}`, err.stack)
      throw err
    }
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  async findAll(@Request() req: AuthedRequest, @Query('page') page = 1, @Query('limit') limit = 20) {
    const routes = await this.routesService.findAllByUser(req.user, +page, +limit)
    // Link visibility = at least one live share link; counts, never the tokens
    const counts = await this.shareLinksService.linkCounts(routes.map((r) => r.id))
    return routes.map((r) => {
      const c = counts.get(r.id)
      return { ...r, activeLinks: c?.active ?? 0, unopenedLinks: c?.unopened ?? 0 }
    })
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  async findOne(@Param('id', ParseUUIDPipe) id: string, @Request() req) {
    const userId = req.user
    return this.routesService.findOneView(id, userId)
  }

  @Put(':id')
  @UseGuards(JwtAuthGuard)
  async update(@Param('id', ParseUUIDPipe) id: string, @Request() req, @Body() updateRouteDto: UpdateRouteDto) {
    try {
      return await this.routesService.update(id, req.user, updateRouteDto)
    } catch (err) {
      this.logger.error(`Failed to update route ${id}: ${err.message}`, err.stack)
      throw err
    }
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Request() req) {
    const userId = req.user
    await this.routesService.remove(id, userId)
    return { message: 'Route deleted successfully' }
  }

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(FileInterceptor('file'))
  async uploadFit(@Request() req, @UploadedFile() file: Express.Multer.File, @Body('name') name?: string) {
    const userId = req.user
    return this.routesService.createFromFitFile(userId, file.buffer, name)
  }

  @Post(':id/export')
  @UseGuards(JwtAuthGuard)
  async exportFit(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req,
    @Body('selectedPois') selectedPois: POI[] = [],
    @Res() res: Response,
  ) {
    const userId = req.user
    const route = await this.routesService.findOne(id, userId)
    const fitBuffer = await this.routesService.exportAsFit(id, userId, selectedPois)
    METRICS.fitExported.inc()

    const filename = `${route.name.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.fit`

    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': fitBuffer.length,
    })

    res.status(HttpStatus.OK).send(fitBuffer)
  }
}
