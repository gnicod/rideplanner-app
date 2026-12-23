import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import {
  accentPattern,
  Bbox,
  CuratedCol,
  curatedDetail,
  curatedSummary,
  inBbox,
  matchCurated,
  mergeCols,
  OsmColRow,
  osmRowId,
  osmSummary,
  searchCurated,
} from './col-data'
import { ColDetail, ColSummary, COLS_BBOX_LIMIT, COLS_SEARCH_LIMIT } from './col.types'

/**
 * Cols = the curated famous climbs (in memory, with versants) + every mountain pass and
 * named road saddle of the osm_pois table (filled weekly by the poi-import job: category
 * 'mountain' for mountain_pass=yes, 'col' for natural=saddle near a road). The table
 * belongs to the job (see LocalPoiService): no table yet means curated cols only.
 *
 * The literal `category IN ('mountain', 'col')` matches the job's partial indexes
 * (osm_pois_cols_geom_idx, osm_pois_cols_id_idx); a bound parameter wouldn't.
 */
const COLUMNS = `id, name, tags->>'ele' AS ele, tags->>'country' AS country, ST_Y(geom::geometry) AS lat, ST_X(geom::geometry) AS lon`
const COL_ROWS = `category IN ('mountain', 'col') AND name IS NOT NULL`
/**
 * Road cols first (named saddles are only imported near a road; passes near one carry
 * tags.road), then the highest: at low zoom the 300 kept are the big road cols, not the
 * climbers' notches of the high Alps. Capped digits: no int overflow
 */
const BY_ELE = `(category = 'col' OR tags ? 'road') DESC, (substring(tags->>'ele' from '^[[:space:]]*(-?[0-9]{1,4})'))::int DESC NULLS LAST`

/**
 * $1..$4 = the exact bbox. The index probe uses a slightly larger envelope: a geography
 * polygon's edges are great circles, which cut inside a lat/lon rectangle's parallels
 */
const BBOX_SQL = `
  SELECT ${COLUMNS}
  FROM osm_pois
  WHERE ${COL_ROWS}
    AND geom && ST_Expand(ST_MakeEnvelope($1::float8, $2::float8, $3::float8, $4::float8, 4326), $5::float8)::geography
    AND ST_X(geom::geometry) BETWEEN $1::float8 AND $3::float8
    AND ST_Y(geom::geometry) BETWEEN $2::float8 AND $4::float8
  ORDER BY ${BY_ELE}, id
  LIMIT $6::int`

/** Continent-sized boxes skip the envelope (it would be a degenerate geography) */
const BBOX_WIDE_SQL = `
  SELECT ${COLUMNS}
  FROM osm_pois
  WHERE ${COL_ROWS}
    AND ST_X(geom::geometry) BETWEEN $1::float8 AND $3::float8
    AND ST_Y(geom::geometry) BETWEEN $2::float8 AND $4::float8
  ORDER BY ${BY_ELE}, id
  LIMIT $5::int`

/** Beyond this span (degrees) a bbox goes through BBOX_WIDE_SQL */
const MAX_INDEXED_SPAN = 60

/** $1 = accent-blind pattern, $2 = the same anchored at a word start (ranked first) */
const SEARCH_SQL = `
  SELECT ${COLUMNS}
  FROM osm_pois
  WHERE ${COL_ROWS} AND name ~* $1
  ORDER BY (name ~* $2) DESC, ${BY_ELE}, length(name), id
  LIMIT $3::int`

const DETAIL_SQL = `SELECT ${COLUMNS} FROM osm_pois WHERE ${COL_ROWS} AND id = $1 LIMIT 1`

/** $1 = osm_pois ids ("node-123"), for the demand report */
const BY_IDS_SQL = `SELECT ${COLUMNS} FROM osm_pois WHERE ${COL_ROWS} AND id = ANY($1::text[])`

/** Injection token of the curated cols (loadCuratedCols() in the module, fixtures in tests) */
export const CURATED_COLS = Symbol('CURATED_COLS')

/** Postgres "undefined_table": the import never ran on this database */
const UNDEFINED_TABLE = '42P01'

@Injectable()
export class ColsService {
  private readonly logger = new Logger(ColsService.name)
  private missingTableLogged = false

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(CURATED_COLS) private readonly curated: CuratedCol[],
  ) {}

  async inBbox(bbox: Bbox): Promise<ColSummary[]> {
    const wide = bbox.maxLon - bbox.minLon > MAX_INDEXED_SPAN || bbox.maxLat - bbox.minLat > MAX_INDEXED_SPAN
    // A great circle bows up to ~(lon span in rad)^2 / 16 rad off a parallel: 0.005 x span^2
    // degrees covers it with room to spare (0.5 deg for a 10 deg wide box)
    const lonSpan = bbox.maxLon - bbox.minLon
    const margin = Math.max(0.01, (bbox.maxLat - bbox.minLat) * 0.02, 0.005 * lonSpan * lonSpan)
    const exact = [bbox.minLon, bbox.minLat, bbox.maxLon, bbox.maxLat]
    // A few extra rows: curated twins get swapped out of the OSM list
    const limit = COLS_BBOX_LIMIT + this.curated.length
    const rows = await this.rows(wide ? BBOX_WIDE_SQL : BBOX_SQL, wide ? [...exact, limit] : [...exact, margin, limit])
    const inside = this.curated.filter((col) => inBbox(col, bbox))
    return mergeCols(rows, this.curated, inside, COLS_BBOX_LIMIT)
  }

  async search(query: string): Promise<ColSummary[]> {
    const pattern = accentPattern(query)
    if (!pattern) return []
    const rows = await this.rows(SEARCH_SQL, [pattern, `(^|[ '’(-])${pattern}`, COLS_SEARCH_LIMIT * 3])
    return mergeCols(rows, this.curated, searchCurated(this.curated, query), COLS_SEARCH_LIMIT)
  }

  async detail(id: string): Promise<ColDetail> {
    const curated = this.curated.find((col) => col.id === id)
    if (curated) return curatedDetail(curated)
    const rowId = osmRowId(id)
    const [row] = rowId ? await this.rows(DETAIL_SQL, [rowId]) : []
    if (!row) throw new NotFoundException(`No col ${id}`)
    // An OSM col we curated answers with the curated col (its id is the slug)
    const twin = matchCurated(row, this.curated)
    return twin ? curatedDetail(twin) : { ...row, versants: [] }
  }

  /** Ids of the curated cols with at least one measured side */
  mappedColIds(): string[] {
    return this.curated.filter((col) => col.versants.length > 0).map((col) => col.id)
  }

  /** Summaries of these col ids (curated from memory, OSM in one query); unknown ids are left out */
  async summariesByIds(ids: string[]): Promise<Map<string, ColSummary>> {
    const found = new Map<string, ColSummary>()
    const osmRowIds: string[] = []
    for (const id of ids) {
      const curated = this.curated.find((col) => col.id === id)
      if (curated) found.set(id, curatedSummary(curated))
      else {
        const rowId = osmRowId(id)
        if (rowId) osmRowIds.push(rowId)
      }
    }
    if (osmRowIds.length) {
      for (const row of await this.rows(BY_IDS_SQL, [osmRowIds])) found.set(row.id, row)
    }
    return found
  }

  /** Curated cols as summaries (tests, and a cheap fallback) */
  curatedSummaries(): ColSummary[] {
    return this.curated.map(curatedSummary)
  }

  private async rows(sql: string, params: unknown[]): Promise<ColSummary[]> {
    let raw: OsmColRow[]
    try {
      raw = await this.dataSource.query<OsmColRow[]>(sql, params)
    } catch (error) {
      if ((error as { code?: string })?.code === UNDEFINED_TABLE) {
        if (!this.missingTableLogged) this.logger.warn('No osm_pois table yet: serving the curated cols only')
        this.missingTableLogged = true
      } else {
        this.logger.error(`Col query failed, serving the curated cols only: ${(error as Error)?.message}`)
      }
      return []
    }
    return raw.map(osmSummary).filter((s): s is ColSummary => s !== null)
  }
}
