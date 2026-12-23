import { Injectable, Logger } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import { bboxKey, type Bbox } from '../landcover/bbox'
import { CROSSING_RADIUS_M, slimCrossings } from './crossings-query'
import type { OverpassElement } from './poi-results'
import {
  EXTRAS_FAR_M,
  EXTRAS_NEAR_M,
  MAX_EXTRAS,
  slimExtras,
  type Element as ExtraElement,
  type ExtraFeature,
} from './world-extras-query'
import { MARKS_SQL_WHERE, toMarks, type MarkFeature } from './world-marks-query'
import { ROADS_ZOOM, slimRoads, tileBounds, type RoadsGraph } from './world-roads-query'

/**
 * Self-hosted source of the 3D world's OSM data: osm_roads, osm_extras and osm_crossings,
 * filled weekly by the poi-import CronJob (rideplanner/poi-import/world-import.sh) from the
 * Geofabrik France, Spain and Canaries extracts, next to the places of osm_pois.
 *
 * `GET /world/roads`, `GET /world/extras` and `GET /pois/crossings` ask this service first and
 * fall back to Overpass (OverpassService, untouched) whenever it answers null: kill switch
 * WORLD_LOCAL_OSM=off, no table yet, an empty import, an area outside the imported coverage,
 * a database error. The rows are turned back into the elements Overpass answers with, so the
 * existing reducers (slimRoads, slimExtras, slimCrossings) run unchanged on both sources.
 *
 * The tables are created by the job, not by TypeORM entities (the job swaps freshly loaded
 * tables in with renames, which `synchronize` must not fight over).
 */

export type WorldSource = 'local' | 'overpass'

/** Response header on /world/roads, /world/extras and /pois/crossings: which source answered */
export const OSM_SOURCE_HEADER = 'X-OSM-Source'

/** Why a request went to Overpass, for the one log line per reason */
export type FallbackReason = 'disabled' | 'no-table' | 'empty' | 'not-covered' | 'error'

/** Postgres "undefined_table": the import never ran on this database */
const UNDEFINED_TABLE = '42P01'
/** Log the first fallback of a reason, then every this many */
const LOG_EVERY = 100
/** A coverage decision is remembered this long (an import changes it at most weekly) */
const DECISION_TTL_MS = 10 * 60_000
const DECISION_MAX = 5000
/** Features read from SQL at most per request (slimExtras caps the answer at MAX_EXTRAS after classifying) */
const SQL_EXTRAS_LIMIT = MAX_EXTRAS * 2

type Table = 'roads' | 'extras' | 'crossings'

/** One osm_roads row as the SQL below returns it */
export interface RoadRow {
  id: string | number
  nodes: Array<number | string>
  tags: Record<string, string> | string
  coords: Array<[number, number]>
}

/** One osm_extras row: geom as GeoJSON (a Point, or a LineString) */
export interface ExtraRow {
  type: string
  id: string | number
  tags: Record<string, string> | string
  geom: { type: string; coordinates: unknown }
}

/** One osm_crossings row */
export interface CrossingRow {
  id: string | number
  tags: Record<string, string> | string
  lon: number | string
  lat: number | string
}

const parseTags = (t: Record<string, string> | string | null | undefined): Record<string, string> =>
  typeof t === 'string' ? (JSON.parse(t) as Record<string, string>) : (t ?? {})

/** osm_roads rows -> Overpass `out body geom` ways, in the order given */
export function rowsToRoadElements(rows: RoadRow[]) {
  return rows.map((r) => ({
    type: 'way',
    id: Number(r.id),
    nodes: r.nodes.map(Number),
    geometry: r.coords.map(([lon, lat]) => ({ lat, lon })),
    tags: parseTags(r.tags),
  }))
}

/** osm_extras rows -> Overpass `out tags geom` elements (nodes with lat/lon, ways with geometry) */
export function rowsToExtraElements(rows: ExtraRow[]): ExtraElement[] {
  const out: ExtraElement[] = []
  for (const r of rows) {
    const tags = parseTags(r.tags)
    if (r.type === 'n' && r.geom.type === 'Point') {
      const [lon, lat] = r.geom.coordinates as [number, number]
      out.push({ type: 'node', id: Number(r.id), lat, lon, tags })
    } else if (r.type === 'w' && r.geom.type === 'LineString') {
      const geometry = (r.geom.coordinates as Array<[number, number]>).map(([lon, lat]) => ({ lat, lon }))
      out.push({ type: 'way', id: Number(r.id), geometry, tags })
    }
  }
  return out
}

/** osm_crossings rows -> Overpass `out;` nodes */
export function rowsToCrossingElements(rows: CrossingRow[]): OverpassElement[] {
  return rows.map((r) => ({
    type: 'node',
    id: Number(r.id),
    lat: Number(r.lat),
    lon: Number(r.lon),
    tags: parseTags(r.tags),
  })) as OverpassElement[]
}

const envelopeJson = (b: Bbox) =>
  JSON.stringify({
    type: 'Polygon',
    coordinates: [
      [
        [b.west, b.south],
        [b.east, b.south],
        [b.east, b.north],
        [b.west, b.north],
        [b.west, b.south],
      ],
    ],
  })

/** Chunks of a line for the corridor probes: each index lookup stays small */
function lineChunks(
  line: [number, number][],
  maxPoints = 40,
): Array<{ type: 'LineString'; coordinates: [number, number][] }> {
  const out: Array<{ type: 'LineString'; coordinates: [number, number][] }> = []
  for (let i = 0; i < line.length - 1; i += maxPoints - 1) {
    out.push({ type: 'LineString', coordinates: line.slice(i, Math.min(line.length, i + maxPoints)) })
  }
  return out
}

/** Degrees of longitude (the larger of the two) covering `meters` at this latitude, with margin */
const degreesFor = (meters: number, lat: number) =>
  (meters / (111_320 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)))) * 1.1

const COUNT_COLUMN: Record<Table, string> = { roads: 'roads', extras: 'extras', crossings: 'crossings' }

@Injectable()
export class LocalOsmService {
  private readonly logger = new Logger(LocalOsmService.name)
  /** Kill switch: WORLD_LOCAL_OSM=off sends every request to Overpass again */
  enabled = process.env.WORLD_LOCAL_OSM?.trim().toLowerCase() !== 'off'
  /** Clock, a field so tests can move time */
  now: () => number = () => Date.now()
  private readonly fallbacks = new Map<FallbackReason, number>()
  private readonly decisions = new Map<string, { at: number; ok: boolean; reason: FallbackReason | null }>()

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** The road graph of a z13 tile, or null when Overpass must answer */
  async roadsTile(x: number, y: number): Promise<RoadsGraph | null> {
    const b = tileBounds(ROADS_ZOOM, x, y)
    const env = envelopeJson(b)
    if (!(await this.covered('roads', `r:${x}:${y}`, env, null))) return null
    const rows = await this.read<RoadRow>(
      `SELECT way_id::text AS id, to_jsonb(nodes) AS nodes, tags,
              (ST_AsGeoJSON(geom, 7)::json)->'coordinates' AS coords
         FROM osm_roads
        WHERE geom && ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326)
          AND ST_Intersects(geom, ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326))
        ORDER BY way_id`,
      [env],
    )
    if (!rows) return null
    return slimRoads(x, y, rowsToRoadElements(rows))
  }

  /** The extras of a box, or null */
  async extrasBox(box: Bbox): Promise<ExtraFeature[] | null> {
    const env = envelopeJson(box)
    if (!(await this.covered('extras', `eb:${bboxKey(box)}`, env, null))) return null
    const rows = await this.read<ExtraRow>(
      `SELECT osm_type AS type, osm_id::text AS id, tags, ST_AsGeoJSON(geom, 7)::json AS geom
         FROM osm_extras
        WHERE geom && ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326)
          AND ST_Intersects(geom, ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326))
        ORDER BY osm_type, osm_id
        LIMIT ${SQL_EXTRAS_LIMIT}`,
      [env],
    )
    return rows ? slimExtras(rowsToExtraElements(rows)) : null
  }

  /** The landmark points of a box (S9), or null: the extras import filtered by tag in SQL, so a tile's hedges never count against the limit */
  async marksBox(box: Bbox): Promise<MarkFeature[] | null> {
    const env = envelopeJson(box)
    if (!(await this.covered('extras', `mb:${bboxKey(box)}`, env, null))) return null
    const rows = await this.read<ExtraRow>(
      `SELECT osm_type AS type, osm_id::text AS id, tags, ST_AsGeoJSON(geom, 7)::json AS geom
         FROM osm_extras
        WHERE geom && ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326)
          AND ST_Intersects(geom, ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326))
          AND ${MARKS_SQL_WHERE}
        ORDER BY osm_type, osm_id
        LIMIT ${SQL_EXTRAS_LIMIT}`,
      [env],
    )
    return rows ? toMarks(slimExtras(rowsToExtraElements(rows))) : null
  }

  /** The extras along a corridor: near things within EXTRAS_NEAR_M of the line, far ones within EXTRAS_FAR_M */
  async extrasAlong(line: [number, number][]): Promise<ExtraFeature[] | null> {
    const lineGeo = JSON.stringify({ type: 'LineString', coordinates: line })
    if (!(await this.covered('extras', null, lineGeo, EXTRAS_FAR_M))) return null
    const lat = line.reduce((m, p) => Math.max(m, Math.abs(p[1])), 0)
    const rows = await this.read<ExtraRow>(
      `SELECT DISTINCT ON (e.osm_type, e.osm_id) e.osm_type AS type, e.osm_id::text AS id, e.tags, ST_AsGeoJSON(e.geom, 7)::json AS geom
         FROM jsonb_array_elements($1::jsonb) AS c(line)
         JOIN osm_extras e
           ON e.geom && ST_Expand(ST_SetSRID(ST_GeomFromGeoJSON(c.line), 4326), $2::float8)
          AND ST_DWithin(e.geom::geography, ST_SetSRID(ST_GeomFromGeoJSON(c.line), 4326)::geography,
                         CASE WHEN e.near THEN $3::float8 ELSE $4::float8 END)
        ORDER BY e.osm_type, e.osm_id
        LIMIT ${SQL_EXTRAS_LIMIT}`,
      [JSON.stringify(lineChunks(line)), degreesFor(EXTRAS_FAR_M, lat), EXTRAS_NEAR_M, EXTRAS_FAR_M],
    )
    return rows ? slimExtras(rowsToExtraElements(rows)) : null
  }

  /** The crossings of a box, or null */
  async crossingsBox(box: Bbox): Promise<OverpassElement[] | null> {
    const env = envelopeJson(box)
    if (!(await this.covered('crossings', `cb:${bboxKey(box)}`, env, null))) return null
    const rows = await this.read<CrossingRow>(
      `SELECT node_id::text AS id, tags, ST_X(geom) AS lon, ST_Y(geom) AS lat
         FROM osm_crossings
        WHERE geom && ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326)
          AND ST_Intersects(geom, ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326))
        ORDER BY node_id`,
      [env],
    )
    return rows ? slimCrossings(rowsToCrossingElements(rows)) : null
  }

  /** The crossings within CROSSING_RADIUS_M of a line, or null */
  async crossingsAlong(line: [number, number][]): Promise<OverpassElement[] | null> {
    const lineGeo = JSON.stringify({ type: 'LineString', coordinates: line })
    if (!(await this.covered('crossings', null, lineGeo, CROSSING_RADIUS_M))) return null
    const lat = line.reduce((m, p) => Math.max(m, Math.abs(p[1])), 0)
    const rows = await this.read<CrossingRow>(
      `SELECT DISTINCT ON (e.node_id) e.node_id::text AS id, e.tags, ST_X(e.geom) AS lon, ST_Y(e.geom) AS lat
         FROM jsonb_array_elements($1::jsonb) AS c(line)
         JOIN osm_crossings e
           ON e.geom && ST_Expand(ST_SetSRID(ST_GeomFromGeoJSON(c.line), 4326), $2::float8)
          AND ST_DWithin(e.geom::geography, ST_SetSRID(ST_GeomFromGeoJSON(c.line), 4326)::geography, $3::float8)
        ORDER BY e.node_id`,
      [JSON.stringify(lineChunks(line)), degreesFor(CROSSING_RADIUS_M, lat), CROSSING_RADIUS_M],
    )
    return rows ? slimCrossings(rowsToCrossingElements(rows)) : null
  }

  /**
   * True when the import holds rows of `table` and its coverage contains the area: a box or
   * tile (`geo` a polygon, `radius` null) or a corridor (`geo` a line, buffered by `radius`
   * metres). Anything else is a fallback with its reason logged. `cacheKey` remembers the
   * decision for a box: the coverage polygon of two countries is big, and a ride asks tile
   * after tile
   */
  private async covered(table: Table, cacheKey: string | null, geo: string, radius: number | null): Promise<boolean> {
    if (!this.enabled) {
      this.noteFallback('disabled')
      return false
    }
    const key = cacheKey ? `${table}:${cacheKey}` : null
    const known = key ? this.decisions.get(key) : undefined
    if (known && this.now() - known.at < DECISION_TTL_MS) {
      if (!known.ok) this.noteFallback(known.reason ?? 'not-covered')
      return known.ok
    }
    let decision: { ok: boolean; reason: FallbackReason | null }
    try {
      const rows: Array<{ covers: boolean; n: number | string }> = await this.dataSource.query(
        `SELECT ST_Covers(coverage, ${
          radius === null
            ? `ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326)`
            : `ST_Buffer(ST_SetSRID(ST_GeomFromGeoJSON($1::text), 4326)::geography, $2::float8, 'quad_segs=4')::geometry`
        }) AS covers, ${COUNT_COLUMN[table]} AS n
           FROM osm_world_meta LIMIT 1`,
        radius === null ? [geo] : [geo, radius],
      )
      const row = rows[0]
      if (!row || !(Number(row.n) > 0)) decision = { ok: false, reason: 'empty' }
      else if (row.covers !== true) decision = { ok: false, reason: 'not-covered' }
      else decision = { ok: true, reason: null }
    } catch (err) {
      const code =
        (err as { code?: string; driverError?: { code?: string } }).driverError?.code ?? (err as { code?: string }).code
      this.noteFallback(code === UNDEFINED_TABLE ? 'no-table' : 'error', err)
      return false
    }
    if (key) {
      if (this.decisions.size >= DECISION_MAX) this.decisions.clear()
      this.decisions.set(key, { at: this.now(), ...decision })
    }
    if (!decision.ok) this.noteFallback(decision.reason!)
    return decision.ok
  }

  /** A data query; null (and a fallback) on a database error */
  private async read<T>(sql: string, params: unknown[]): Promise<T[] | null> {
    try {
      return await this.dataSource.query(sql, params)
    } catch (err) {
      this.noteFallback('error', err)
      return null
    }
  }

  /** One log line the first time a reason sends a request to Overpass, then every LOG_EVERY-th */
  private noteFallback(reason: FallbackReason, err?: unknown): void {
    const n = (this.fallbacks.get(reason) ?? 0) + 1
    this.fallbacks.set(reason, n)
    if (n !== 1 && n % LOG_EVERY !== 0) return
    const detail = err ? `: ${(err as Error).message}` : ''
    this.logger.log(`World OSM local source unavailable (${reason}${detail}), using Overpass [${n} so far]`)
  }
}
