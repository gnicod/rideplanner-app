import { Injectable, NotFoundException } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { NoGoZone } from './entities/no-go-zone.entity'
import { CreateNoGoZoneDto } from './dto/create-no-go-zone.dto'
import { UpdateNoGoZoneDto } from './dto/update-no-go-zone.dto'
import { haversineDistance } from '../shared/geo/geo.utils'
import { UsersService } from '../users/users.service'

type Auth0User = { auth0Id: string; email?: string; name?: string }

@Injectable()
export class NoGoZonesService {
  constructor(
    @InjectRepository(NoGoZone)
    private readonly repo: Repository<NoGoZone>,
    private readonly usersService: UsersService,
  ) {}

  private async resolveUserId(auth0User: Auth0User): Promise<string> {
    const user = await this.usersService.createOrUpdateFromAuth0({
      auth0Id: auth0User.auth0Id,
      email: auth0User.email || auth0User.auth0Id,
      name: auth0User.name || auth0User.email || auth0User.auth0Id,
    })
    return user.id
  }

  async create(auth0User: Auth0User, dto: CreateNoGoZoneDto): Promise<NoGoZone> {
    const userId = await this.resolveUserId(auth0User)
    const { centerLng, centerLat, radiusMeters } = this.computeCircle(dto.coordinates)

    // Ensure ring is closed
    const ring = [...dto.coordinates]
    if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) {
      ring.push(ring[0])
    }

    const zone = this.repo.create({
      userId,
      name: dto.name,
      profile: dto.profile,
      geometry: () =>
        `ST_SetSRID(ST_GeomFromGeoJSON('${JSON.stringify({
          type: 'Polygon',
          coordinates: [ring],
        })}'), 4326)`,
      centerLng,
      centerLat,
      radiusMeters,
    })

    return this.repo.save(zone)
  }

  async findAll(auth0User: Auth0User, profile?: string): Promise<NoGoZone[]> {
    const userId = await this.resolveUserId(auth0User)
    const qb = this.repo
      .createQueryBuilder('z')
      .select([
        'z.id',
        'z.userId',
        'z.name',
        'z.profile',
        'z.centerLng',
        'z.centerLat',
        'z.radiusMeters',
        'z.createdAt',
      ])
      .addSelect('ST_AsGeoJSON(z.geometry)', 'z_geometry_geojson')
      .where('z.userId = :userId', { userId })

    if (profile) {
      qb.andWhere('z.profile = :profile', { profile })
    }

    const raw = await qb.getRawMany()
    return raw.map((r) => ({
      id: r.z_id,
      userId: r.z_user_id,
      name: r.z_name,
      profile: r.z_profile,
      centerLng: r.z_center_lng,
      centerLat: r.z_center_lat,
      radiusMeters: r.z_radius_meters,
      createdAt: r.z_created_at,
      geometry: JSON.parse(r.z_geometry_geojson),
    })) as NoGoZone[]
  }

  async update(auth0User: Auth0User, id: string, dto: UpdateNoGoZoneDto): Promise<NoGoZone> {
    const userId = await this.resolveUserId(auth0User)
    const zone = await this.repo.findOne({ where: { id } })
    if (!zone) throw new NotFoundException('No-go zone not found')
    if (zone.userId !== userId) throw new NotFoundException('No-go zone not found')
    if (dto.name !== undefined) zone.name = dto.name
    return this.repo.save(zone)
  }

  async delete(auth0User: Auth0User, id: string): Promise<void> {
    const userId = await this.resolveUserId(auth0User)
    const zone = await this.repo.findOne({ where: { id } })
    if (!zone) throw new NotFoundException('No-go zone not found')
    if (zone.userId !== userId) throw new NotFoundException('No-go zone not found')
    await this.repo.delete(id)
  }

  /** Convert a list of no-go zones (saved + session) to BRouter nogos param string */
  toNogosParam(zones: Array<{ centerLng: number; centerLat: number; radiusMeters: number }>): string {
    return zones.map((z) => `${z.centerLng},${z.centerLat},${Math.round(z.radiusMeters)}`).join('|')
  }

  /** Compute bounding circle (centroid + max-vertex radius) for a polygon ring */
  computeCircle(coords: [number, number][]): {
    centerLng: number
    centerLat: number
    radiusMeters: number
  } {
    const centerLng = coords.reduce((s, c) => s + c[0], 0) / coords.length
    const centerLat = coords.reduce((s, c) => s + c[1], 0) / coords.length
    const radiusMeters = Math.max(...coords.map((c) => haversineDistance([centerLng, centerLat], c))) * 1.1
    return { centerLng, centerLat, radiusMeters }
  }
}
