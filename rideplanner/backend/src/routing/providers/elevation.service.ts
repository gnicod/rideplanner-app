import { Injectable, Logger } from '@nestjs/common'
import { USER_AGENT_HEADERS } from '../../shared/http/user-agent'

/**
 * [lng, lat, elevation] when every point has a height, else [lng, lat] for the whole line:
 * a failed lookup is no elevation, never a 0 m stretch (one source per route, never part of one)
 */
export function withHeights(coords: [number, number][], elevations: number[] | null): number[][] {
  if (!elevations || elevations.length !== coords.length) return coords.map((c) => [c[0], c[1]])
  return coords.map((c, i) => [c[0], c[1], elevations[i]])
}

@Injectable()
export class ElevationService {
  private readonly logger = new Logger(ElevationService.name)
  private readonly valhallaUrl: string

  constructor() {
    this.valhallaUrl = process.env.VALHALLA_URL || 'https://valhalla1.openstreetmap.de'
  }

  /**
   * Fetches elevation from Valhalla's height service for a list of coordinates
   * Coordinates are [lng, lat] tuples. Null when any part of the lookup fails (an HTTP
   * error, a missing array or a point without a height): the route then has no elevation,
   * which the client shows as "—", never 0 m
   */
  async fetchElevations(coords: [number, number][]): Promise<number[] | null> {
    if (coords.length === 0) return []

    const url = `${this.valhallaUrl}/height`
    const CHUNK_SIZE = 500
    const elevations: number[] = []

    // Chunk coordinates to avoid payload limits
    for (let i = 0; i < coords.length; i += CHUNK_SIZE) {
      const chunk = coords.slice(i, i + CHUNK_SIZE)
      const body = {
        shape: chunk.map((c) => ({ lon: c[0], lat: c[1] })),
      }

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...USER_AGENT_HEADERS },
          body: JSON.stringify(body),
        })

        if (!response.ok) {
          this.logger.warn(`Valhalla height API returned ${response.status}: route without elevation`)
          return null
        }

        const data = (await response.json()) as { height?: unknown } | null
        const heights = data?.height
        if (
          !Array.isArray(heights) ||
          heights.length !== chunk.length ||
          !heights.every((h) => typeof h === 'number' && Number.isFinite(h))
        ) {
          this.logger.warn('Valhalla height API sent no usable heights: route without elevation')
          return null
        }
        elevations.push(...(heights as number[]))
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        this.logger.error(`Failed to fetch elevations: ${message}: route without elevation`)
        return null
      }
    }

    return elevations
  }
}
