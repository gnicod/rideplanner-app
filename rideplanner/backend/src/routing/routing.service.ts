import { Injectable, Logger, Optional } from '@nestjs/common'
import { BRouterProvider, type RouteSource } from './providers/brouter.provider'
import { OSRMProvider } from './providers/osrm.provider'
import { ValhallaProvider } from './providers/valhalla.provider'
import { RoutingProvider, RoutingProfile, Coordinate, ElevationPoint } from '../shared/types'
import { haversineDistance } from '../shared/geo/geo.utils'
import { NoGoZonesService } from '../no-go-zones/no-go-zones.service'
import type { Feature, Geometry } from 'geojson'
import {
  roadClassesFromMessages,
  roadStatsFromMessages,
  surfaceFromMessages,
  type RoadClassSegment,
  type RoadStats,
} from './road-stats'
import type { SurfaceSegment } from '../surface/surface-class'

/** A routed point's height is null on every point when the elevation lookup failed */
export type RoutedElevationPoint = Omit<ElevationPoint, 'elevation'> & { elevation: number | null }

export interface RouteCalculationResult {
  /** [lng, lat, elevation], or [lng, lat] on every point when the line has no elevation */
  coordinates: number[][]
  /** Never a 0 m stand-in: without heights every point's elevation is null */
  elevationData: RoutedElevationPoint[]
  totalDistance: number
  /** Km by road class, BRouter only (null for OSRM and Valhalla) */
  roadStats: RoadStats | null
  /** Surface stretches from the way tags, BRouter only (null for OSRM and Valhalla) */
  surface: SurfaceSegment[] | null
  /** Road-class stretches by distance, BRouter only: the client splices them on a detour Apply */
  roadClasses: RoadClassSegment[] | null
  /** BRouter only: which instance served it ('self' or 'fallback'), for debugging, never shown to riders */
  source?: RouteSource
}

@Injectable()
export class RoutingService {
  private readonly logger = new Logger(RoutingService.name)

  constructor(
    private readonly brouterProvider: BRouterProvider,
    private readonly osrmProvider: OSRMProvider,
    private readonly valhallaProvider: ValhallaProvider,
    @Optional() private readonly noGoZonesService: NoGoZonesService,
  ) {}

  async calculateRoute(
    waypoints: Coordinate[],
    provider: RoutingProvider,
    profile: RoutingProfile,
    auth0User?: { auth0Id: string; email?: string; name?: string },
    sessionNoGoZones?: Array<{ coordinates: [number, number][] }>,
  ): Promise<RouteCalculationResult | null> {
    this.logger.log(`Calculating route with ${provider}/${profile} for ${waypoints.length} waypoints`)

    let feature: Feature<Geometry> | null = null
    let roadStats: RoadStats | null = null
    let source: RouteSource | undefined

    if (provider === 'brouter') {
      let nogos: string | undefined
      if (this.noGoZonesService) {
        const circles: Array<{ centerLng: number; centerLat: number; radiusMeters: number }> = []

        // Saved zones for this user + profile
        if (auth0User) {
          const saved = await this.noGoZonesService.findAll(auth0User, profile)
          circles.push(...saved)
        }

        // Session-only zones (not saved, passed in request body)
        if (sessionNoGoZones?.length) {
          for (const z of sessionNoGoZones) {
            circles.push(this.noGoZonesService.computeCircle(z.coordinates))
          }
        }

        if (circles.length > 0) {
          nogos = this.noGoZonesService.toNogosParam(circles)
          this.logger.log(`Applying ${circles.length} no-go zone(s)`)
        }
      }

      const served = await this.brouterProvider.calculateRouteWithSource(waypoints, profile, nogos)
      feature = served.feature
      source = served.source ?? undefined
      roadStats = roadStatsFromMessages(feature?.properties?.messages)
    } else if (provider === 'osrm') {
      feature = await this.osrmProvider.calculateRoute(waypoints, profile)
    } else if (provider === 'valhalla') {
      feature = await this.valhallaProvider.calculateRoute(waypoints, profile)
    }

    if (!feature || feature.geometry.type !== 'LineString') {
      this.logger.warn('No valid route returned from provider')
      return null
    }

    const coordinates = feature.geometry.coordinates as number[][]
    const elevationData: RoutedElevationPoint[] = []
    let totalDistance = 0
    // One source per route: a line where any point lacks a height has no elevation at all
    const hasHeights = coordinates.every((c) => typeof c[2] === 'number' && Number.isFinite(c[2]))
    if (!hasHeights) this.logger.warn(`Route from ${provider} has no elevation for every point: sent without`)

    for (let i = 0; i < coordinates.length; i++) {
      const [lng, lat, elevation] = coordinates[i]

      if (i > 0) {
        totalDistance += haversineDistance([coordinates[i - 1][0], coordinates[i - 1][1]], [lng, lat])
      }

      elevationData.push({ distance: totalDistance, elevation: hasHeights ? elevation : null, lat, lng })
    }

    const surface = provider === 'brouter' ? surfaceFromMessages(feature.properties?.messages, totalDistance) : null

    const roadClasses =
      provider === 'brouter' ? roadClassesFromMessages(feature.properties?.messages, totalDistance) : null

    return { coordinates, elevationData, totalDistance, roadStats, surface, roadClasses, ...(source ? { source } : {}) }
  }
}
