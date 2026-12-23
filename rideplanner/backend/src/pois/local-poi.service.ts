import { Injectable, Logger } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import { POICategoryKey } from '../shared/types'
import { buildAroundQuery, chunkRoute, CHUNK_MAX_LENGTH_M, CHUNK_MAX_POINTS } from './overpass-query'
import { elementsToPois, OverpassElement } from './poi-results'
import type { PoiSearchResult } from './overpass.service'

/**
 * Self-hosted POI source: the osm_pois table, filled weekly by the poi-import CronJob
 * (rideplanner/poi-import, k8s/poi-import.yaml) from the Geofabrik France, Spain and
 * Canaries extracts. Instant and independent of the public Overpass servers.
 *
 * The table is created by the job, not by a TypeORM entity: the job owns its schema and
 * swaps a freshly loaded table in with renames, which `synchronize` must not fight over.
 * So until the first import ran (no table), or when it is empty, or when the route leaves
 * the imported area, search() answers null and the caller asks Overpass instead.
 */

/** Categories the import holds rows for (the others have no OSM query or no classifier rule) */
export const LOCAL_POI_CATEGORIES: POICategoryKey[] = [
  'water',
  'toilets',
  'food',
  'bicycle',
  'mountain',
  'rest',
  'viewpoint',
]

/**
 * Categories to read from osm_pois for these. Imports made before toilets got their own
 * category stored them as "water": read those rows too until the next import. The classifier
 * re-derives every row's category from its tags, so no water point comes back as a toilet
 */
export function storedCategories(wanted: readonly POICategoryKey[]): string[] {
  return wanted.includes('toilets') && !wanted.includes('water') ? [...wanted, 'water'] : [...wanted]
}

/** State of the local table for one route, read from osm_pois_meta */
export interface LocalPoiStatus {
  rowCount: number
  /** The route's search corridor lies inside the imported area */
  covers: boolean
  /** Date of the (oldest) OSM extract, ISO */
  dataDate: string
}

export type PoiSource = 'local' | 'overpass'

/**
 * Where to search. Local only when the import ran, holds rows, and covers the whole
 * corridor. A route that crosses out of the area (Andorra, Italy...) goes to Overpass in
 * full: simpler than stitching two sources, and those routes are the minority
 */
export function choosePoiSource(status: LocalPoiStatus | null): PoiSource {
  if (!status) return 'overpass'
  if (!(status.rowCount > 0)) return 'overpass'
  return status.covers ? 'local' : 'overpass'
}

/** Postgres "undefined_table": the import never ran on this database */
const UNDEFINED_TABLE = '42P01'

interface MetaRow {
  rowCount: number | string
  covers: boolean
  dataDate: Date | string
}

interface PoiRow {
  id: string
  name: string | null
  openingHours: string | null
  tags: Record<string, string> | string
  lat: number | string
  lng: number | string
}

const lineJson = (coordinates: [number, number][]) => JSON.stringify({ type: 'LineString', coordinates })

/** Explicit casts: untyped parameters make ST_GeomFromGeoJSON/ST_Buffer overloads ambiguous */
const META_SQL = `
  SELECT
    row_count AS "rowCount",
    data_date AS "dataDate",
    ST_Covers(coverage, ST_Buffer(ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326)::geography, $2::float8, 'quad_segs=4')::geometry) AS covers
  FROM osm_pois_meta
  LIMIT 1`

/**
 * Places within `radius` of any chunk of the line. Chunks keep each index probe small:
 * one ST_DWithin on a 300 km diagonal would scan its whole bounding box
 */
const SEARCH_SQL = `
  SELECT DISTINCT ON (p.id, p.category)
    p.id,
    p.name,
    p.opening_hours AS "openingHours",
    p.tags,
    ST_Y(p.geom::geometry) AS lat,
    ST_X(p.geom::geometry) AS lng
  FROM jsonb_array_elements($1::jsonb) AS c(line)
  JOIN osm_pois p ON ST_DWithin(p.geom, ST_SetSRID(ST_GeomFromGeoJSON(c.line), 4326)::geography, $2::float8)
  WHERE p.category = ANY($3::text[])`

/** osm_pois row -> the element shape Overpass answers with, so both go through elementsToPois */
export function rowToElement(row: PoiRow): OverpassElement | null {
  const dash = row.id.indexOf('-')
  const type = row.id.slice(0, dash)
  const id = Number(row.id.slice(dash + 1))
  const lat = Number(row.lat),
    lon = Number(row.lng)
  if (dash <= 0 || !Number.isFinite(id) || !Number.isFinite(lat) || !Number.isFinite(lon)) return null
  const stored = typeof row.tags === 'string' ? (JSON.parse(row.tags) as Record<string, string>) : (row.tags ?? {})
  const tags: Record<string, string> = { ...stored }
  if (row.name) tags.name = row.name
  if (row.openingHours) tags.opening_hours = row.openingHours
  return type === 'node' ? { type, id, lat, lon, tags } : { type, id, center: { lat, lon }, tags }
}

@Injectable()
export class LocalPoiService {
  private readonly logger = new Logger(LocalPoiService.name)
  /** Kill switch: POI_LOCAL_SOURCE=off sends every search to Overpass again */
  enabled = process.env.POI_LOCAL_SOURCE?.trim().toLowerCase() !== 'off'
  private missingTableLogged = false

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /**
   * Places along the route from osm_pois, or null when the local source can't answer
   * (not imported yet, empty, route outside the area, database error): ask Overpass then
   */
  async search(
    routeCoords: [number, number][],
    categories: POICategoryKey[],
    radius: number,
  ): Promise<PoiSearchResult | null> {
    if (!this.enabled) return null
    const wanted = categories.filter((c) => LOCAL_POI_CATEGORIES.includes(c))
    // Only note-style categories (sprint, feed...): Overpass answers those without a request
    if (wanted.length === 0) return null

    // Same simplified line and widened radius as the Overpass query: the exact distance
    // filter on the full route happens in elementsToPois
    const plan = buildAroundQuery(routeCoords, wanted, radius)
    if (plan.line.length < 2) return null

    const status = await this.readStatus(plan.line, plan.queryRadius)
    if (choosePoiSource(status) !== 'local') {
      if (status && status.rowCount > 0) this.logger.log('Route leaves the local POI area, using Overpass')
      return null
    }

    const started = Date.now()
    let rows: PoiRow[]
    try {
      const chunks = chunkRoute(plan.line, CHUNK_MAX_POINTS, CHUNK_MAX_LENGTH_M).map((chunk) => ({
        type: 'LineString',
        coordinates: chunk,
      }))
      rows = await this.dataSource.query(SEARCH_SQL, [
        JSON.stringify(chunks),
        plan.queryRadius,
        storedCategories(wanted),
      ])
    } catch (err) {
      this.logger.error(`Local POI search failed, using Overpass: ${(err as Error).message}`)
      return null
    }

    const elements = rows.map(rowToElement).filter((el): el is OverpassElement => el !== null)
    const pois = elementsToPois(elements, categories, radius, routeCoords)
    this.logger.log(`Local POI search: ${pois.length} places (${rows.length} rows) in ${Date.now() - started} ms`)
    return { pois, cached: false, source: 'local', dataDate: status!.dataDate }
  }

  /** osm_pois_meta for this corridor, or null when there is no table or no import yet */
  private async readStatus(line: [number, number][], radius: number): Promise<LocalPoiStatus | null> {
    try {
      const rows: MetaRow[] = await this.dataSource.query(META_SQL, [lineJson(line), radius])
      const row = rows[0]
      if (!row) return null
      const dataDate = row.dataDate instanceof Date ? row.dataDate : new Date(row.dataDate)
      return {
        rowCount: Number(row.rowCount),
        covers: row.covers === true,
        dataDate: Number.isNaN(dataDate.getTime()) ? '' : dataDate.toISOString(),
      }
    } catch (err) {
      const code =
        (err as { code?: string; driverError?: { code?: string } }).driverError?.code ?? (err as { code?: string }).code
      if (code === UNDEFINED_TABLE) {
        if (!this.missingTableLogged) this.logger.log('No osm_pois import yet, using Overpass')
        this.missingTableLogged = true
      } else {
        this.logger.error(`Local POI status failed, using Overpass: ${(err as Error).message}`)
      }
      return null
    }
  }
}
