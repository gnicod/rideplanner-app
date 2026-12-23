import { Injectable, Logger } from '@nestjs/common'
import { RoutingProfile, Coordinate } from '../../shared/types'
import { decodePolyline } from '../../shared/geo/geo.utils'
import { USER_AGENT_HEADERS } from '../../shared/http/user-agent'
import { ElevationService, withHeights } from './elevation.service'
import type { Feature, Geometry } from 'geojson'

@Injectable()
export class OSRMProvider {
  private readonly logger = new Logger(OSRMProvider.name)
  private readonly osrmUrl: string

  constructor(private readonly elevationService: ElevationService) {
    this.osrmUrl = process.env.OSRM_URL || 'https://router.project-osrm.org'
  }

  async calculateRoute(waypoints: Coordinate[], profile: RoutingProfile): Promise<Feature<Geometry> | null> {
    const coords = waypoints.map((wp) => `${wp.lng},${wp.lat}`).join(';')
    const osrmProfile = profile === 'foot' ? 'foot' : 'cycling'
    const url = `${this.osrmUrl}/route/v1/${osrmProfile}/${coords}?overview=full&geometries=polyline6`

    try {
      const response = await fetch(url, { headers: USER_AGENT_HEADERS })
      if (!response.ok) {
        this.logger.warn(`OSRM returned ${response.status}`)
        return null
      }

      const data = await response.json()
      if (data.code !== 'Ok') {
        this.logger.warn(`OSRM returned code: ${data.code}`)
        return null
      }

      // Decode polyline
      const baseCoords = decodePolyline(data.routes[0].geometry, 6)

      // Fetch elevations from Valhalla
      const elevations = await this.elevationService.fetchElevations(baseCoords)

      // [lng, lat, elevation] tuples, or [lng, lat] for the whole line when the lookup failed
      const coordinates = withHeights(baseCoords, elevations)

      return {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates,
        },
      }
    } catch (error) {
      this.logger.error(`OSRM error: ${error.message}`)
      return null
    }
  }
}
