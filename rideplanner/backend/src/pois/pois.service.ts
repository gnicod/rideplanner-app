import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common'
import type { Bbox } from '../landcover/bbox'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { CrossingsResult, OverpassService, PoiSearchResult } from './overpass.service'
import { LocalPoiService } from './local-poi.service'
import { LocalOsmService, type WorldSource } from './local-osm.service'
import { RoutesService } from '../routes/routes.service'
import { ShareLinksService } from '../routes/share-links.service'
import { RoutePoi } from './entities/route-poi.entity'
import { SharedPoi } from './entities/shared-poi.entity'
import { POICategoryKey, POI } from '../shared/types'
import { coursePointTypeOf, poiCategoryOf } from '../shared/constants/poi-categories'

type Auth0User = { auth0Id: string; email?: string; name?: string }

/** Row shape of the raw POI query (pg returns numerics as strings) */
interface RawPoiRow {
  poiId: string
  poiName: string
  category: string
  kind: string | null
  note: string | null
  openingHours: string | null
  lat: string
  lng: string
  distanceFromRoute: string
  distanceAlongRoute: string
}

@Injectable()
export class PoisService {
  constructor(
    @InjectRepository(RoutePoi)
    private readonly routePoiRepo: Repository<RoutePoi>,
    @InjectRepository(SharedPoi)
    private readonly sharedPoiRepo: Repository<SharedPoi>,
    private readonly overpassService: OverpassService,
    private readonly localPoiService: LocalPoiService,
    private readonly routesService: RoutesService,
    private readonly shareLinksService: ShareLinksService,
    private readonly localOsmService: LocalOsmService,
  ) {}

  async searchNearRoute(
    routeId: string,
    auth0User: Auth0User,
    categories: POICategoryKey[],
    radius = 500,
  ): Promise<PoiSearchResult> {
    const route = await this.routesService.findOne(routeId, auth0User)
    const routeCoords: [number, number][] = route.coordinates.map((c) => [c[0], c[1]])
    return this.searchAlong(routeCoords, categories, radius)
  }

  /**
   * Search along an unsaved route. Open to anonymous riders, rate limited per client
   * (POI_SEARCH_THROTTLE) so the Overpass fallback can't be hammered.
   */
  async searchNearCoordinates(
    coordinates: unknown[],
    categories: POICategoryKey[],
    radius = 500,
  ): Promise<PoiSearchResult> {
    const routeCoords = coordinates
      .filter(
        (c): c is [number, number] =>
          Array.isArray(c) &&
          c.length >= 2 &&
          Number.isFinite(c[0]) &&
          Number.isFinite(c[1]) &&
          Math.abs(c[0]) <= 180 &&
          Math.abs(c[1]) <= 90,
      )
      .map((c) => [c[0], c[1]] as [number, number])
    if (routeCoords.length < 2) throw new BadRequestException('coordinates must contain at least 2 [lng, lat] pairs')
    return this.searchAlong(routeCoords, categories, radius)
  }

  /**
   * Our own OSM import first (France, Spain, Canaries: instant, no third party), Overpass
   * when the route leaves that area or the import isn't there. Same answer shape
   */
  private async searchAlong(
    routeCoords: [number, number][],
    categories: POICategoryKey[],
    radius: number,
  ): Promise<PoiSearchResult> {
    const local = await this.localPoiService.search(routeCoords, categories, radius)
    if (local) return local
    return this.overpassService.searchPOIs(routeCoords, categories, radius)
  }

  /** Marked pedestrian crossings along a line (the indoor 3D world), owner-free */
  async crossingsAlong(line: [number, number][]): Promise<CrossingsResult & { source: WorldSource }> {
    const local = await this.localOsmService.crossingsAlong(line)
    if (local) return { elements: local, cached: false, source: 'pmtiles' }
    return { ...(await this.overpassService.crossingsAlong(line)), source: 'overpass' }
  }

  /** Marked pedestrian crossings inside a box (World v2) */
  async crossingsBox(box: Bbox): Promise<CrossingsResult & { source: WorldSource }> {
    const local = await this.localOsmService.crossingsBox(box)
    if (local) return { elements: local, cached: false, source: 'pmtiles' }
    return { ...(await this.overpassService.crossingsBox(box)), source: 'overpass' }
  }

  async savePois(routeId: string, auth0User: Auth0User, pois: POI[]): Promise<void> {
    // Owner only: findOne() also lets anyone read a public route, and a viewer of a
    // share link must not be able to overwrite the owner's POIs and notes
    await this.routesService.findOwned(routeId, auth0User)
    await this.routePoiRepo.delete({ routeId })
    if (pois.length === 0) return
    const entities = pois.map((poi) =>
      this.routePoiRepo.create({
        routeId,
        poiId: poi.id,
        poiName: poi.name,
        // A client that still holds a toilet as "water" saves it as a toilet
        category: poiCategoryOf(poi),
        kind: poi.kind ?? null,
        note: poi.note?.trim() ? poi.note.trim() : null,
        openingHours: poi.openingHours?.trim() ? poi.openingHours.trim() : null,
        location: { type: 'Point', coordinates: [poi.lng, poi.lat] },
        distanceFromRoute: poi.distanceFromRoute,
        distanceAlongRoute: poi.distanceAlongRoute,
        coursePointType: coursePointTypeOf(poi),
      }),
    )
    await this.routePoiRepo.save(entities)
  }

  // ── Shared POIs ────────────────────────────────────────────────────────────

  async getSharedPois(auth0User: Auth0User): Promise<SharedPoi[]> {
    return this.sharedPoiRepo.find({ where: { userAuth0Id: auth0User.auth0Id }, order: { createdAt: 'ASC' } })
  }

  async addSharedPoi(
    auth0User: Auth0User,
    data: { name: string; category: POICategoryKey; lat: number; lng: number },
  ): Promise<SharedPoi> {
    const entity = this.sharedPoiRepo.create({
      userAuth0Id: auth0User.auth0Id,
      poiName: data.name,
      category: data.category,
      lat: data.lat,
      lng: data.lng,
    })
    return this.sharedPoiRepo.save(entity)
  }

  async removeSharedPoi(id: string, auth0User: Auth0User): Promise<void> {
    const poi = await this.sharedPoiRepo.findOne({ where: { id } })
    if (!poi) throw new NotFoundException('Shared POI not found')
    if (poi.userAuth0Id !== auth0User.auth0Id) throw new NotFoundException('Shared POI not found')
    await this.sharedPoiRepo.delete(id)
  }

  async getPois(routeId: string, auth0User: Auth0User): Promise<POI[]> {
    await this.routesService.findOne(routeId, auth0User)
    return this.queryPois(routeId)
  }

  /** POIs and notes of a public route, for share links opened without an account */
  async getPublicPois(routeId: string): Promise<POI[]> {
    await this.routesService.findPublicRoute(routeId)
    return this.queryPois(routeId)
  }

  /**
   * POIs and notes behind an unlisted share link. Bad or revoked token: 404, expired: 410.
   * Doesn't count an open: the route read already did
   */
  async getPoisByShareToken(shareToken: string): Promise<POI[]> {
    const route = await this.shareLinksService.resolve(shareToken)
    return this.queryPois(route.id)
  }

  private async queryPois(routeId: string): Promise<POI[]> {
    const rows = await this.routePoiRepo
      .createQueryBuilder('rp')
      .select([
        'rp.poi_id as "poiId"',
        'rp.poi_name as "poiName"',
        'rp.category as category',
        'rp.kind as kind',
        'rp.note as note',
        'rp.opening_hours as "openingHours"',
        'rp.distance_from_route as "distanceFromRoute"',
        'rp.distance_along_route as "distanceAlongRoute"',
        'ST_X(rp.location) as lng',
        'ST_Y(rp.location) as lat',
      ])
      .where('rp.route_id = :routeId', { routeId })
      .orderBy('rp.distance_along_route', 'ASC')
      .getRawMany<RawPoiRow>()
    return rows.map((r) => ({
      id: r.poiId,
      name: r.poiName,
      // Routes saved while toilets were in "water" read as toilets
      category: poiCategoryOf({ category: r.category as POICategoryKey, kind: r.kind ?? undefined, name: r.poiName }),
      ...(r.kind ? { kind: r.kind } : {}),
      ...(r.note ? { note: r.note } : {}),
      ...(r.openingHours ? { openingHours: r.openingHours } : {}),
      lat: parseFloat(r.lat),
      lng: parseFloat(r.lng),
      distanceFromRoute: parseFloat(r.distanceFromRoute),
      distanceAlongRoute: parseFloat(r.distanceAlongRoute),
    }))
  }
}
