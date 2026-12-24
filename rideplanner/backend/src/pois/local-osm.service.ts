import { Injectable, Logger } from '@nestjs/common'
import { resolve } from 'node:path'
import type { Bbox } from '../landcover/bbox'
import { CROSSING_RADIUS_M } from './crossings-query'
import type { OverpassElement } from './poi-results'
import { EXTRAS_FAR_M, EXTRAS_NEAR_M, MAX_EXTRAS, type ExtraFeature, type ExtraKind } from './world-extras-query'
import { MAX_MARKS, type MarkFeature } from './world-marks-query'
import { boxCells, corridorCells, type QueryCell } from './world-pack-query'
import { WorldPackStore } from './world-pack-store'

export type WorldSource = 'pmtiles' | 'overpass'
export const OSM_SOURCE_HEADER = 'X-OSM-Source'

// Matches the FAR selectors in world-extras-query. The stored features have
// already gone through slimExtras, which removes most of the original tags.
const far = new Set<ExtraKind>([
  'power_line',
  'power_tower',
  'wind_turbine',
  'tower',
  'mast',
  'observatory',
  'lighthouse',
  'headframe',
  'pier',
  'breakwater',
  'spoil_heap',
  'dam',
  'weir',
  'cliff',
  'peak',
  'saddle',
  'marina',
  'slipway',
  'aerialway',
  'piste',
  'winter_sports',
  'free_flying',
])

/** An empty covered result is authoritative. A missing tile anywhere in a
 * request, a damaged pack or a disabled catalog lets cached Overpass answer. */
@Injectable()
export class LocalOsmService {
  private readonly logger = new Logger(LocalOsmService.name)
  private readonly directory = process.env.WORLD_PACKS_DIR || resolve('../public/world-packs')
  private catalog?: Promise<WorldPackStore>
  private expires = 0
  private nextWarning = 0

  private async query<T>(run: (packs: WorldPackStore) => Promise<T | null>): Promise<T | null> {
    if (this.directory === 'off' || process.env.WORLD_LOCAL_OSM === 'off') return null
    if (!this.catalog || Date.now() >= this.expires) {
      this.expires = Date.now() + 60_000
      this.catalog = WorldPackStore.load(this.directory)
    }
    try {
      return await run(await this.catalog)
    } catch (error) {
      if (Date.now() >= this.nextWarning) {
        this.nextWarning = Date.now() + 60_000
        this.logger.warn(`World packs unavailable, using Overpass (${(error as Error).message})`)
      }
      return null
    }
  }

  roadsTile(x: number, y: number) {
    return this.query(async (packs) => (await packs.detail({ x, y }))?.graph ?? null)
  }

  marksBox(box: Bbox) {
    return this.query(async (packs) => {
      const cells = boxCells(box, 10)
      if (!cells) return null
      const result: MarkFeature[] = []
      for (const cell of cells) {
        const marks = await packs.marks(cell)
        if (!marks) return null
        for (const mark of marks) {
          if (result.length < MAX_MARKS && cell.matches([mark.p], 0)) result.push(mark)
        }
      }
      return result
    })
  }

  private extras(cells: QueryCell[] | null) {
    return this.query(async (packs) => {
      if (!cells) return null
      const result = new Map<string, ExtraFeature>()
      for (const cell of cells) {
        const tile = await packs.detail(cell)
        if (!tile) return null
        for (const f of tile.features as ExtraFeature[]) {
          if (result.size >= MAX_EXTRAS) break
          const radius = far.has(f.k) ? EXTRAS_FAR_M : EXTRAS_NEAR_M
          if (!result.has(f.id) && cell.matches(f.l ?? [f.p!], radius)) result.set(f.id, f)
        }
      }
      return [...result.values()]
    })
  }

  extrasBox(box: Bbox) {
    return this.extras(boxCells(box, 13))
  }

  extrasAlong(line: [number, number][]) {
    return this.extras(corridorCells(line, EXTRAS_FAR_M))
  }

  private crossings(cells: QueryCell[] | null) {
    return this.query(async (packs) => {
      if (!cells) return null
      const result = new Map<number, OverpassElement>()
      for (const cell of cells) {
        const tile = await packs.detail(cell)
        if (!tile) return null
        for (const node of tile.elements) {
          if (cell.matches([[node.lon, node.lat]], CROSSING_RADIUS_M)) result.set(node.id, node)
        }
      }
      return [...result.values()]
    })
  }

  crossingsBox(box: Bbox) {
    return this.crossings(boxCells(box, 13))
  }

  crossingsAlong(line: [number, number][]) {
    return this.crossings(corridorCells(line, CROSSING_RADIUS_M))
  }
}
