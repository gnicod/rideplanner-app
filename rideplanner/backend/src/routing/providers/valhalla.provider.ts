import { Injectable, Logger } from '@nestjs/common'
import { RoutingProfile, Coordinate } from '../../shared/types'
import { decodePolyline } from '../../shared/geo/geo.utils'
import { USER_AGENT_HEADERS } from '../../shared/http/user-agent'
import { ElevationService, withHeights } from './elevation.service'
import type { Feature, Geometry } from 'geojson'

@Injectable()
export class ValhallaProvider {
  private readonly logger = new Logger(ValhallaProvider.name)
  private readonly valhallaUrl: string

  constructor(private readonly elevationService: ElevationService) {
    this.valhallaUrl = process.env.VALHALLA_URL || 'https://valhalla1.openstreetmap.de'
  }

  async calculateRoute(waypoints: Coordinate[], profile: RoutingProfile): Promise<Feature<Geometry> | null> {
    // Map profile to Valhalla costing
    const costingMap: Record<RoutingProfile, string> = {
      cycling: 'bicycle',
      road: 'bicycle',
      gravel: 'bicycle', // Gravel uses bicycle with hybrid type
      mtb: 'bicycle',
      foot: 'pedestrian',
    }

    const costing = costingMap[profile]
    const options: any = {
      locations: waypoints.map((wp) => ({ lat: wp.lat, lon: wp.lng })),
      costing,
      units: 'km',
    }

    // Add specific bicycle types
    if (profile === 'road') {
      options.costing_options = { bicycle: { bicycle_type: 'Road' } }
    } else if (profile === 'mtb') {
      options.costing_options = { bicycle: { bicycle_type: 'Mountain' } }
    } else if (profile === 'gravel') {
      options.costing_options = { bicycle: { bicycle_type: 'Hybrid' } }
    }

    const url = `${this.valhallaUrl}/route`

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...USER_AGENT_HEADERS },
        body: JSON.stringify(options),
      })

      if (!response.ok) {
        this.logger.warn(`Valhalla returned ${response.status}`)
        return null
      }

      const data = await response.json()

      if (!data.trip?.legs) {
        this.logger.warn('Valhalla response missing trip.legs')
        return null
      }

      // Decode polylines from all legs
      const baseCoords: [number, number][] = []
      data.trip.legs.forEach((leg: any) => {
        const legCoords = decodePolyline(leg.shape, 6)
        baseCoords.push(...legCoords)
      })

      // Fetch elevations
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
      this.logger.error(`Valhalla error: ${error.message}`)
      return null
    }
  }
}
