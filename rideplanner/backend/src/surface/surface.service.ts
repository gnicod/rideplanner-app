import { gunzipSync } from 'node:zlib'
import { Injectable, Logger } from '@nestjs/common'
import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'
import { classifySurface, type SurfaceType } from './surface-class'
import { USER_AGENT_HEADERS } from '../shared/http/user-agent'

/**
 * Road surface at arbitrary points, read from our own Martin vector tiles (tileset
 * `cycling-custom`, built by the tilemaker job in k8s/tiles). This is the fallback for
 * routes that don't come with BRouter way tags: imported files, saved and shared routes,
 * OSRM and Valhalla. Coverage is whatever region the tiles were built for; outside it
 * every point is `unknown` and the client hides the band.
 */

const TILESET = 'cycling-custom'
const ZOOM = 14
/** Layers holding ways: roads, and tracks + paths (the gravel is in `trail`) */
const WAY_LAYERS = ['road', 'trail']
/** Not rideable, never snap to them */
const SKIP_HIGHWAYS = new Set(['steps', 'corridor', 'elevator', 'proposed', 'construction'])
/** Sidewalks run beside the road a rider is on: prefer the road when both are close */
const PENALTY_HIGHWAYS = new Set(['footway', 'pedestrian', 'bridleway'])
const PENALTY_M = 6
/** A point further than this from any way is `unknown` */
const MAX_SNAP_M = 25

export const TILE_TIMEOUT_MS = 5_000
/** Whole request budget: tiles not in by then leave their points `unknown` */
export const QUERY_TIMEOUT_MS = 15_000
const TILE_CONCURRENCY = 6
// A dense city tile decodes to about 1 MB of lines, and the pod is capped at 512 Mi
const MAX_CACHED_TILES = 64
const TTL_DATA_MS = 24 * 3600_000
const TTL_EMPTY_MS = 6 * 3600_000
const TTL_ERROR_MS = 60_000

const EARTH_CIRCUMFERENCE_M = 40_075_016.686

export interface SurfacePoint {
  lat: number
  lng: number
}

export interface SurfacePointResult extends SurfacePoint {
  surface: SurfaceType
  info: string
}

/** One way of a tile, pre-classified, in tile pixels (x, y pairs) with its bounding box */
interface TileLine {
  coords: Int16Array
  minX: number
  minY: number
  maxX: number
  maxY: number
  surface: SurfaceType
  info: string
  penalty: boolean
}

interface CachedTile {
  lines: TileLine[] | null
  expires: number
}

function tileOf(lng: number, lat: number): { tx: number; ty: number; fx: number; fy: number } {
  const n = 2 ** ZOOM
  const x = ((lng + 180) / 360) * n
  const latRad = (lat * Math.PI) / 180
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  const tx = Math.floor(x)
  const ty = Math.floor(y)
  return { tx, ty, fx: x - tx, fy: y - ty }
}

function distSqToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return (px - ax) ** 2 + (py - ay) ** 2
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq))
  return (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
}

/**
 * The mbtiles store gzipped tiles. Martin labels them `Content-Encoding: gzip` for the
 * public ingress, but in-cluster it can hand back the raw gzip bytes, so check the magic
 */
function ungzip(buffer: Uint8Array): Uint8Array {
  return buffer[0] === 0x1f && buffer[1] === 0x8b ? new Uint8Array(gunzipSync(buffer)) : buffer
}

/** Decode a tile into classified lines. Exported for the spec */
export function linesFromTile(buffer: Uint8Array): TileLine[] {
  const tile = new VectorTile(new Pbf(buffer))
  const lines: TileLine[] = []
  for (const name of WAY_LAYERS) {
    const layer = tile.layers[name]
    if (!layer) continue
    const scale = 4096 / (layer.extent || 4096)
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i)
      if (feature.type !== 2) continue // LineString only
      const props = feature.properties as Record<string, unknown>
      const highway = typeof props.highway === 'string' ? props.highway : undefined
      if (highway && SKIP_HIGHWAYS.has(highway)) continue
      // Raw OSM tags, not tilemaker's `surface_class`: it files paving stones under
      // cobblestone and guesses `unpaved` for untagged paths
      const { surface, info } = classifySurface({
        surface: typeof props.surface === 'string' ? props.surface : undefined,
        tracktype: typeof props.tracktype === 'string' ? props.tracktype : undefined,
        highway,
      })
      for (const ring of feature.loadGeometry()) {
        if (ring.length < 2) continue
        const coords = new Int16Array(ring.length * 2)
        let minX = Infinity,
          minY = Infinity,
          maxX = -Infinity,
          maxY = -Infinity
        ring.forEach((p, j) => {
          const x = Math.round(p.x * scale)
          const y = Math.round(p.y * scale)
          coords[j * 2] = x
          coords[j * 2 + 1] = y
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        })
        lines.push({
          coords,
          minX,
          minY,
          maxX,
          maxY,
          surface,
          info,
          penalty: !!highway && PENALTY_HIGHWAYS.has(highway),
        })
      }
    }
  }
  return lines
}

/** Nearest way to a point (tile pixels), or null when none is within `maxPx` */
export function nearestSurface(
  lines: TileLine[],
  px: number,
  py: number,
  maxPx: number,
  penaltyPx: number,
): { surface: SurfaceType; info: string } | null {
  let best: TileLine | null = null
  let bestD = maxPx
  for (const line of lines) {
    if (px < line.minX - bestD || px > line.maxX + bestD || py < line.minY - bestD || py > line.maxY + bestD) continue
    const c = line.coords
    for (let j = 0; j + 3 < c.length; j += 2) {
      const d = Math.sqrt(distSqToSegment(px, py, c[j], c[j + 1], c[j + 2], c[j + 3])) + (line.penalty ? penaltyPx : 0)
      if (d < bestD) {
        bestD = d
        best = line
      }
    }
  }
  return best ? { surface: best.surface, info: best.info } : null
}

@Injectable()
export class SurfaceService {
  private readonly logger = new Logger(SurfaceService.name)
  private readonly baseUrl = (process.env.MARTIN_TILES_URL || '').replace(/\/+$/, '')
  /** LRU by insertion order: a hit is re-inserted at the end */
  private readonly cache = new Map<string, CachedTile>()
  private readonly inflight = new Map<string, Promise<TileLine[] | null>>()

  async query(points: SurfacePoint[], timeoutMs = QUERY_TIMEOUT_MS): Promise<SurfacePointResult[]> {
    const results: SurfacePointResult[] = points.map((p) => ({
      lat: p.lat,
      lng: p.lng,
      surface: 'unknown',
      info: 'timeout',
    }))

    if (!this.baseUrl) return results.map(point => ({ ...point, info: 'tiles unavailable' }))
    const byTile = new Map<string, number[]>()
    const where = points.map((p, i) => {
      const t = tileOf(p.lng, p.lat)
      const key = `${t.tx}/${t.ty}`
      const list = byTile.get(key)
      if (list) list.push(i)
      else byTile.set(key, [i])
      return t
    })

    const keys = [...byTile.keys()]
    let next = 0
    const worker = async () => {
      while (next < keys.length) {
        const key = keys[next++]
        const lines = await this.tile(key)
        for (const i of byTile.get(key)!) {
          const { fx, fy } = where[i]
          // Metres to tile pixels at this latitude
          const tileMetres = (EARTH_CIRCUMFERENCE_M * Math.cos((points[i].lat * Math.PI) / 180)) / 2 ** ZOOM
          const pxPerM = 4096 / tileMetres
          const found = lines
            ? nearestSurface(lines, fx * 4096, fy * 4096, MAX_SNAP_M * pxPerM, PENALTY_M * pxPerM)
            : null
          results[i] = {
            lat: points[i].lat,
            lng: points[i].lng,
            ...(found ?? { surface: 'unknown' as const, info: lines ? 'no way nearby' : 'outside tile coverage' }),
          }
        }
      }
    }

    let timer: NodeJS.Timeout | undefined
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeoutMs)
    })
    const pool = Promise.all(Array.from({ length: Math.min(TILE_CONCURRENCY, keys.length) }, worker))
    await Promise.race([pool, deadline])
    clearTimeout(timer)
    return results
  }

  /** Classified lines of one z14 tile, null when the tileset has nothing there */
  private tile(key: string): Promise<TileLine[] | null> {
    const cached = this.cache.get(key)
    if (cached && cached.expires > Date.now()) {
      this.cache.delete(key)
      this.cache.set(key, cached)
      return Promise.resolve(cached.lines)
    }
    const pending = this.inflight.get(key)
    if (pending) return pending
    const request = this.fetchTile(key).finally(() => this.inflight.delete(key))
    this.inflight.set(key, request)
    return request
  }

  private async fetchTile(key: string): Promise<TileLine[] | null> {
    let lines: TileLine[] | null = null
    let ttl = TTL_ERROR_MS
    try {
      const res = await fetch(`${this.baseUrl}/${TILESET}/${ZOOM}/${key}`, {
        signal: AbortSignal.timeout(TILE_TIMEOUT_MS),
        headers: USER_AGENT_HEADERS,
      })
      if (res.status === 204 || res.status === 404) {
        ttl = TTL_EMPTY_MS
      } else if (!res.ok) {
        this.logger.warn(`Tile ${key} answered ${res.status}`)
      } else {
        lines = linesFromTile(ungzip(new Uint8Array(await res.arrayBuffer())))
        ttl = TTL_DATA_MS
      }
    } catch (error) {
      this.logger.warn(`Tile ${key} failed: ${(error as Error).message}`)
    }
    this.cache.set(key, { lines, expires: Date.now() + ttl })
    while (this.cache.size > MAX_CACHED_TILES) {
      this.cache.delete(this.cache.keys().next().value as string)
    }
    return lines
  }
}
