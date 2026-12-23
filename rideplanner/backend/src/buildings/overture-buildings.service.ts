import * as crypto from 'crypto'
import { BadGatewayException, Injectable, OnModuleDestroy, PayloadTooLargeException } from '@nestjs/common'
import { JsonCache } from '../shared/cache/json-cache'
import { httpRangeFetcher } from '../landcover/landcover.service'
import type { RangeFetcher } from '../landcover/cog-reader'
import { httpGet } from '../terrain/terrain.service'
import { PmTiles } from './pmtiles'
import {
  mlBuildingsOfTile,
  OVERTURE_CREDIT,
  OVERTURE_ZOOM,
  tilesForCorridor,
  type MlBuilding,
} from './overture-buildings'

type LngLat = [number, number]

export const OVERTURE_STAC = 'https://stac.overturemaps.org/catalog.json'
export const OVERTURE_TILES = 'https://tiles.overturemaps.org/'
/** Metres either side of the road: where the 3D world places houses */
export const BUILDINGS_CORRIDOR_M = 600
/** Caps: z14 tiles read, bytes downloaded (a dense city tile is 1-4 MB), footprints answered */
export const MAX_BUILDING_TILES = 150
export const MAX_BUILDING_BYTES = 96 * 1024 * 1024
export const MAX_BUILDINGS = 30_000
export const BUILDINGS_TTL_S = 30 * 24 * 3600
const RELEASE_TTL_MS = 24 * 3600_000
const CONCURRENCY = 2

export interface OvertureBuildings {
  v: 1
  credit: string
  release: string
  corridorM: number
  /** True when a cap cut the answer short */
  partial: boolean
  buildings: MlBuilding[]
}

/**
 * Building footprints OpenStreetMap lacks (the Maghreb, the Sahel, the Amazon, rural India), from
 * Overture Maps' buildings PMTiles archive read by HTTP range, along a route corridor. Tiles are
 * read two at a time and dropped once their ML footprints are taken (bounded memory); the answer
 * is cached 30 days per corridor and Overture release
 */
@Injectable()
export class OvertureBuildingsService implements OnModuleDestroy {
  private readonly cache = new JsonCache<OvertureBuildings>(OvertureBuildingsService.name, BUILDINGS_TTL_S, 8)
  private release: { name: string; at: number } | null = null
  private archive: PmTiles | null = null
  fetchRange: RangeFetcher = httpRangeFetcher
  getJson: (url: string) => Promise<unknown> = async (url) => {
    const b = await httpGet(url)
    return b ? (JSON.parse(b.toString('utf8')) as unknown) : null
  }

  onModuleDestroy() {
    this.cache.close()
  }

  /** The latest Overture release (STAC catalog), checked once a day */
  async latestRelease(): Promise<string> {
    if (this.release && Date.now() - this.release.at < RELEASE_TTL_MS) return this.release.name
    const cat = (await this.getJson(OVERTURE_STAC)) as { latest?: string } | null
    if (!cat?.latest || !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(cat.latest)) {
      if (this.release) return this.release.name
      throw new BadGatewayException('Overture catalog unavailable')
    }
    if (this.release?.name !== cat.latest) this.archive = null
    this.release = { name: cat.latest, at: Date.now() }
    return cat.latest
  }

  async along(line: LngLat[]): Promise<OvertureBuildings> {
    const release = await this.latestRelease()
    const tiles = tilesForCorridor(line, BUILDINGS_CORRIDOR_M)
    if (tiles.length > MAX_BUILDING_TILES)
      throw new PayloadTooLargeException('route corridor too long for one buildings ask')
    const h = crypto.createHash('sha1')
    h.update(`1|${release}|${BUILDINGS_CORRIDOR_M}|`)
    for (const [x, y] of line) h.update(`${x.toFixed(5)},${y.toFixed(5)};`)
    return this.cache.get(`overture-buildings:v1:${h.digest('hex')}`, () => this.compute(line, release, tiles))
  }

  private async compute(line: LngLat[], release: string, tiles: Array<[number, number]>): Promise<OvertureBuildings> {
    if (!this.archive) this.archive = new PmTiles(`${OVERTURE_TILES}${release}/buildings.pmtiles`, this.fetchRange)
    const archive = this.archive
    const buildings: MlBuilding[] = []
    let bytes = 0
    let partial = false
    let failed = 0
    let next = 0
    const worker = async () => {
      while (next < tiles.length && !partial) {
        const [x, y] = tiles[next++]
        try {
          const buf = await archive.tile(OVERTURE_ZOOM, x, y)
          if (!buf) continue
          bytes += buf.length
          for (const b of mlBuildingsOfTile(buf, OVERTURE_ZOOM, x, y, line, BUILDINGS_CORRIDOR_M)) buildings.push(b)
          if (bytes > MAX_BUILDING_BYTES || buildings.length > MAX_BUILDINGS) partial = true
        } catch {
          failed++
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, tiles.length) }, worker))
    if (tiles.length && failed > tiles.length / 2) throw new BadGatewayException('Overture tiles unavailable')
    return {
      v: 1,
      credit: OVERTURE_CREDIT,
      release,
      corridorM: BUILDINGS_CORRIDOR_M,
      partial,
      buildings: buildings.slice(0, MAX_BUILDINGS),
    }
  }
}
