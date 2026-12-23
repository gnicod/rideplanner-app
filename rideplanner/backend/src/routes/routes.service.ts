import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Route } from './entities/route.entity'
import { CreateRouteDto } from './dto/create-route.dto'
import { UpdateRouteDto } from './dto/update-route.dto'
import { FitWriterService, withElevation } from '../fit-files/fit-writer.service'
import { FitParserService } from '../fit-files/fit-parser.service'
import { UsersService } from '../users/users.service'
import { POI, StageSplit } from '../shared/types'
import { stagesFit } from './dto/stage-split.dto'
import { publicAuthorName } from './public-author'
import { METRICS } from '../metrics/metrics'
import { elevationGainOfProfile } from '../shared/geo/elevation-gain'
import { normalizeCheckSummary } from './dto/route-heights.dto'

type Auth0User = { auth0Id: string; email?: string; name?: string }

/** Stored as plain objects (no DTO instances), and an empty list as null: one day */
function normalizeStages(stages: StageSplit[] | null | undefined): StageSplit[] | null {
  if (!stages || stages.length === 0) return null
  return stages.map(({ atM, name, departure }) => ({
    atM,
    ...(name ? { name } : {}),
    ...(departure ? { departure } : {}),
  }))
}

/** What GET /routes/public/:id returns: no owner id, no uploaded file */
export type PublicRouteView = Pick<
  Route,
  | 'id'
  | 'name'
  | 'description'
  | 'geometry'
  | 'coordinates'
  | 'elevationData'
  | 'totalDistance'
  | 'elevationGain'
  | 'provider'
  | 'profile'
  | 'isPublic'
  | 'stages'
  | 'elevationSource'
  | 'checkSummary'
  | 'createdAt'
  | 'updatedAt'
> & {
  isOwner: boolean
  /** The stored D+ when it was higher than today's (saved with the old rule), else null */
  previousElevationGain: number | null
}

/** One Explore card. `authorName` is null when the user has no safe display name */
export type PublicRouteListItem = Pick<
  Route,
  'id' | 'name' | 'description' | 'totalDistance' | 'elevationGain' | 'provider' | 'profile' | 'isPublic' | 'createdAt'
> & {
  authorName: string | null
  elevationSummary: Array<{ distance: number; elevation: number }>
}

@Injectable()
export class RoutesService {
  constructor(
    @InjectRepository(Route)
    private readonly routeRepository: Repository<Route>,
    private readonly fitWriterService: FitWriterService,
    private readonly fitParserService: FitParserService,
    private readonly usersService: UsersService,
  ) {}

  /** D+ of a profile with the app's one rule (the 5 m dead band, shared/geo/elevation-gain) */
  private computeElevationGain(elevationData: Array<{ elevation: number }>): number {
    return elevationGainOfProfile(elevationData)
  }

  /**
   * Resolve Auth0 ID to internal user UUID, auto-creating user if needed
   */
  private async resolveUserId(auth0User: Auth0User): Promise<string> {
    const user = await this.usersService.createOrUpdateFromAuth0({
      auth0Id: auth0User.auth0Id,
      email: auth0User.email || auth0User.auth0Id,
      name: auth0User.name || auth0User.email || auth0User.auth0Id,
    })
    return user.id
  }

  /**
   * Create a new route for a user
   */
  async create(auth0User: Auth0User, createRouteDto: CreateRouteDto): Promise<Route> {
    const userId = await this.resolveUserId(auth0User)

    // Convert coordinates to PostGIS LineString geometry
    const geometry = {
      type: 'LineString',
      coordinates: createRouteDto.coordinates.map((c) => [c[0], c[1]]), // Only lng, lat for geometry
    }

    const route = this.routeRepository.create({
      userId,
      name: createRouteDto.name,
      description: createRouteDto.description,
      geometry: geometry as any,
      coordinates: createRouteDto.coordinates,
      elevationData: createRouteDto.elevationData,
      elevationGain: this.computeElevationGain(createRouteDto.elevationData || []),
      totalDistance: createRouteDto.totalDistance,
      provider: createRouteDto.provider,
      profile: createRouteDto.profile,
      isPublic: createRouteDto.isPublic ?? false,
      stages: normalizeStages(createRouteDto.stages),
      elevationSource: createRouteDto.elevationSource ?? null,
      checkSummary: normalizeCheckSummary(createRouteDto.checkSummary),
    })

    const saved = await this.routeRepository.save(route)
    METRICS.routesCreated.inc()
    return saved
  }

  /**
   * Find all routes for a user
   */
  async findAllByUser(
    auth0User: Auth0User,
    page = 1,
    limit = 20,
  ): Promise<(Omit<Route, 'elevationData'> & { elevationSummary: Array<{ distance: number; elevation: number }> })[]> {
    const userId = await this.resolveUserId(auth0User)
    const routes = await this.routeRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: (page - 1) * limit,
      // Share links are counted by ShareLinksService (activeLinks); tokens never go in a list
      select: [
        'id',
        'name',
        'description',
        'totalDistance',
        'elevationGain',
        'provider',
        'profile',
        'isPublic',
        'createdAt',
        'updatedAt',
        'elevationData',
      ],
    })
    return routes.map((r) => {
      const summary = this.elevationSummary(r.elevationData || [])
      const elevationGain = this.elevationGainOf(r)
      const previousElevationGain = this.previousGainOf(r)
      const { elevationData: _, ...rest } = r as any
      return { ...rest, elevationGain, previousElevationGain, elevationSummary: summary }
    })
  }

  /**
   * Route access rule, the same for every endpoint:
   * - missing, or someone else's private route: 404, so private route ids don't leak
   * - someone else's public route: readable, but every write gets 403
   * - own route: full access
   */
  private async loadForUser(id: string, auth0User: Auth0User): Promise<{ route: Route; isOwner: boolean }> {
    const userId = await this.resolveUserId(auth0User)
    const route = await this.routeRepository.findOne({ where: { id } })
    if (!route) throw new NotFoundException('Route not found')
    const isOwner = route.userId === userId
    if (!isOwner && !route.isPublic) throw new NotFoundException('Route not found')
    return { route, isOwner }
  }

  /** Read access: the owner, or anyone for a public route */
  async findOne(id: string, auth0User: Auth0User): Promise<Route> {
    const { route, isOwner } = await this.loadForUser(id, auth0User)
    if (isOwner) return route
    // Someone else's public route: no owner id, no uploaded file, no share token
    // (the token column isn't selected by default; this also covers a query that loads it)
    const view: Partial<Route> = { ...route }
    delete view.userId
    delete view.originalFitData
    delete view.shareToken
    return view as Route
  }

  /**
   * GET /routes/:id: findOne with D+ recomputed from the profile, plus the old stored figure
   * when it was higher (previousElevationGain, see previousGainOf)
   */
  async findOneView(id: string, auth0User: Auth0User): Promise<Route & { previousElevationGain: number | null }> {
    const route = await this.findOne(id, auth0User)
    return { ...route, elevationGain: this.elevationGainOf(route), previousElevationGain: this.previousGainOf(route) }
  }

  /** Write access: the owner only. Every endpoint that changes a route or its POIs goes through here */
  async findOwned(id: string, auth0User: Auth0User): Promise<Route> {
    const { route, isOwner } = await this.loadForUser(id, auth0User)
    if (!isOwner) throw new ForbiddenException('Only the owner can change this route')
    return route
  }

  /**
   * Update route (metadata and/or full route data)
   */
  async update(id: string, auth0User: Auth0User, updateRouteDto: UpdateRouteDto): Promise<Route> {
    const route = await this.findOwned(id, auth0User)
    const totalDistance = updateRouteDto.totalDistance ?? route.totalDistance
    // The DTO checks splits against its own totalDistance; without one, against the stored route
    if (updateRouteDto.stages && !stagesFit(updateRouteDto.stages, totalDistance)) {
      throw new BadRequestException('stages must be ascending and inside the route')
    }

    // Rebuild PostGIS geometry when coordinates change
    if (updateRouteDto.coordinates) {
      route.geometry = {
        type: 'LineString',
        coordinates: updateRouteDto.coordinates.map((c) => [c[0], c[1]]),
      } as any
    }

    Object.assign(route, updateRouteDto)
    // Stored as a plain object (no DTO instance); absent = unchanged, null = no check any more
    if (updateRouteDto.checkSummary !== undefined) route.checkSummary = normalizeCheckSummary(updateRouteDto.checkSummary)
    if (updateRouteDto.stages !== undefined) {
      route.stages = normalizeStages(updateRouteDto.stages)
    } else if (updateRouteDto.totalDistance !== undefined && route.stages) {
      // A shorter route without new splits: days past the new end go
      route.stages = normalizeStages(route.stages.filter((st) => st.atM < totalDistance))
    }
    // Every save rewrites D+ from the profile: an edited one, and a route stored with the
    // old rule (every positive step) that is only renamed or re-split
    if (route.elevationData && route.elevationData.length > 1) {
      route.elevationGain = this.computeElevationGain(route.elevationData)
    }
    return this.routeRepository.save(route)
  }

  /**
   * Find all public routes (no auth required)
   */
  async findPublicRoutes(page = 1, limit = 20): Promise<PublicRouteListItem[]> {
    const routes = await this.routeRepository
      .createQueryBuilder('route')
      .leftJoinAndSelect('route.user', 'user')
      .where('route.is_public = true')
      .orderBy('route.createdAt', 'DESC')
      .take(limit)
      .skip((page - 1) * limit)
      .select([
        'route.id',
        'route.name',
        'route.description',
        'route.totalDistance',
        'route.elevationGain',
        'route.elevationData',
        'route.provider',
        'route.profile',
        'route.isPublic',
        'route.createdAt',
        // auth0Id and email are read only to recognise a fallback name; they are never returned
        'user.name',
        'user.auth0Id',
        'user.email',
      ])
      .getRawAndEntities()

    // Allowlist: no user id, no Auth0 subject, no email, no share token
    return routes.entities.map((r) => {
      const data = r.elevationData || []
      return {
        id: r.id,
        name: r.name,
        description: r.description,
        totalDistance: r.totalDistance,
        elevationGain: this.elevationGainOf(r),
        provider: r.provider,
        profile: r.profile,
        isPublic: r.isPublic,
        createdAt: r.createdAt,
        authorName: publicAuthorName(r.user),
        elevationSummary: this.elevationSummary(data),
      }
    })
  }

  /**
   * D+ as served: always recomputed from the profile, so routes saved before the dead band
   * (every positive step counted) read the new figure. The stored column is only a cache
   * that the next save rewrites; a route without a profile keeps it
   */
  private elevationGainOf(r: Pick<Route, 'elevationGain' | 'elevationData'>): number {
    const data = r.elevationData || []
    return data.length > 1 ? this.computeElevationGain(data) : r.elevationGain || 0
  }

  /**
   * The stored D+ when it is higher than today's figure: the route was saved with the old
   * rule and not saved since. The app strikes it through once ("781 m ~~912~~") and the
   * route list says "D+ updated". Null otherwise
   */
  private previousGainOf(r: Pick<Route, 'elevationGain' | 'elevationData'>): number | null {
    const stored = r.elevationGain || 0
    const now = this.elevationGainOf(r)
    return stored > 0 && stored > now ? stored : null
  }

  private elevationSummary(
    data: Array<{ distance: number; elevation: number }>,
  ): Array<{ distance: number; elevation: number }> {
    const SAMPLES = 60
    const step = Math.max(1, Math.floor(data.length / SAMPLES))
    const summary: Array<{ distance: number; elevation: number }> = []
    for (let i = 0; i < data.length; i += step) {
      summary.push({ distance: data[i].distance, elevation: data[i].elevation })
    }
    if (data.length > 0) {
      const last = data[data.length - 1]
      if (!summary.length || summary[summary.length - 1].distance !== last.distance) {
        summary.push({ distance: last.distance, elevation: last.elevation })
      }
    }
    return summary
  }

  /** One public route by ID (no auth required) */
  async findPublicRoute(id: string): Promise<Route> {
    const route = await this.routeRepository.findOne({ where: { id, isPublic: true } })
    if (!route) throw new NotFoundException('Route not found or not public')
    return route
  }

  /**
   * Public route as sent to the client: without the owner id or the original upload,
   * plus `isOwner` so the app knows whether to offer Update or Save a copy.
   * `requester` is null when the caller is logged out.
   */
  async findPublicRouteView(id: string, requester: Auth0User | null): Promise<PublicRouteView> {
    return this.toPublicView(await this.findPublicRoute(id), requester)
  }

  /** Whether this logged-in user owns the route */
  async isOwnedBy(route: Route, auth0User: Auth0User): Promise<boolean> {
    return route.userId === (await this.resolveUserId(auth0User))
  }

  /** Allowlisted view of a route for a public or share-link reader */
  async toPublicView(route: Route, requester: Auth0User | null): Promise<PublicRouteView> {
    const isOwner = requester ? route.userId === (await this.resolveUserId(requester)) : false
    // Allowlist, so a column added later doesn't leak by default
    const {
      id: routeId,
      name,
      description,
      geometry,
      coordinates,
      elevationData,
      totalDistance,
      elevationGain,
      provider,
      profile,
      isPublic,
      stages,
      elevationSource,
      checkSummary,
      createdAt,
      updatedAt,
    } = route
    return {
      id: routeId,
      name,
      description,
      geometry,
      coordinates,
      elevationData,
      totalDistance,
      elevationGain: this.elevationGainOf({ elevationGain, elevationData }),
      previousElevationGain: this.previousGainOf({ elevationGain, elevationData }),
      provider,
      profile,
      isPublic,
      stages: stages ?? null,
      // The share link's Check card reads the same as the sender's (R40 C)
      elevationSource: elevationSource ?? null,
      checkSummary: checkSummary ?? null,
      createdAt,
      updatedAt,
      isOwner,
    }
  }

  /**
   * Delete route
   */
  async remove(id: string, auth0User: Auth0User): Promise<void> {
    const route = await this.findOwned(id, auth0User)
    await this.routeRepository.remove(route)
    METRICS.routesDeleted.inc()
  }

  /**
   * Upload FIT file and create route
   */
  async createFromFitFile(auth0User: Auth0User, fitBuffer: Buffer, name?: string): Promise<Route> {
    const userId = await this.resolveUserId(auth0User)
    // A Node Buffer can be a view into a larger pooled ArrayBuffer: parse only its own bytes
    const bytes = fitBuffer.buffer.slice(fitBuffer.byteOffset, fitBuffer.byteOffset + fitBuffer.byteLength)
    const routeData = this.fitParserService.parseFitFile(bytes as ArrayBuffer)

    // Add elevation to coordinates
    const coordinates: [number, number, number][] = routeData.coordinates.map((coord, i) => {
      const elevation = routeData.elevationData[i]?.elevation || 0
      return [coord[0], coord[1], elevation]
    })

    const geometry = {
      type: 'LineString',
      coordinates: routeData.coordinates,
    }

    const route = this.routeRepository.create({
      userId,
      name: name || routeData.courseName || 'Uploaded Route',
      geometry: geometry as any,
      coordinates,
      elevationData: routeData.elevationData,
      elevationGain: this.computeElevationGain(routeData.elevationData || []),
      totalDistance: routeData.totalDistance,
      provider: 'brouter', // Default provider for uploads
      profile: 'cycling', // Default profile for uploads
      isPublic: false,
      originalFitData: fitBuffer,
    })

    const saved = await this.routeRepository.save(route)
    METRICS.routesCreated.inc()
    METRICS.fitUploaded.inc()
    return saved
  }

  /**
   * Export route as FIT file with selected POIs
   */
  async exportAsFit(id: string, auth0User: Auth0User, selectedPois: POI[] = []): Promise<Buffer> {
    const route = await this.findOne(id, auth0User)

    // Keep the elevation: it's the Garmin/Wahoo climb profile and ClimbPro
    const routeCoords = withElevation(route.coordinates, route.elevationData)

    return this.fitWriterService.createFitFileWithCoursePoints(routeCoords, selectedPois, route.name)
  }
}
