import { Injectable, Logger } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import { ColsService } from './cols.service'
import { ColDemandReport, ColDemandRow, DemandCount, SearchMissRow } from './col.types'

/**
 * Anonymous col demand: which col sheets riders open, and which col searches find nothing.
 * It tells us which cols to measure sides for next (scripts/col-demand.mjs reads it).
 *
 * Privacy: daily aggregate counters only (col_demand, col_search_miss). Nothing about the
 * rider is stored: no user, IP address, token or user agent. The read endpoint shows any
 * count under 3 as "<3".
 *
 * The writes are fire-and-forget: a col sheet or a search never waits for them, and a
 * failed write (no table yet, database down) is only logged at debug level.
 */

/** Queries longer than this are dropped, not cut (a sentence, not a col name) */
export const MISS_QUERY_MAX_LENGTH = 40
/** Counts under this show as "<3" on the read endpoint */
export const DEMAND_MIN_SHOWN = 3

export const DEMAND_DEFAULT_DAYS = 30
export const DEMAND_DEFAULT_LIMIT = 50

const OPEN_SQL = `
  INSERT INTO col_demand (col_id, day, opens) VALUES ($1, current_date, 1)
  ON CONFLICT (col_id, day) DO UPDATE SET opens = col_demand.opens + 1`

const MISS_SQL = `
  INSERT INTO col_search_miss (query, day, count) VALUES ($1, current_date, 1)
  ON CONFLICT (query, day) DO UPDATE SET count = col_search_miss.count + 1`

/** $1 = days (today included), $2 = limit, $3 = the mapped col ids (filter below) */
const demandSql = (filter: '' | 'unmapped' | 'mapped') => `
  SELECT col_id AS "colId", SUM(opens)::int AS opens
  FROM col_demand
  WHERE day > current_date - $1::int
  ${filter === 'unmapped' ? 'AND NOT (col_id = ANY($3::text[]))' : filter === 'mapped' ? 'AND col_id = ANY($3::text[])' : ''}
  GROUP BY col_id
  ORDER BY opens DESC, col_id
  LIMIT $2::int`

const MISSES_SQL = `
  SELECT query, SUM(count)::int AS count
  FROM col_search_miss
  WHERE day > current_date - $1::int
  GROUP BY query
  ORDER BY count DESC, query
  LIMIT $2::int`

/** Postgres "undefined_table": no counter was ever written here */
const UNDEFINED_TABLE = '42P01'

/**
 * The search query as we store it, or null when it doesn't look like a place name.
 * Lowercase, accents off, spaces collapsed. Dropped: over 40 characters, no letter at all
 * (digits only), an email or a web address, a run of 5+ digits (a phone number), and any
 * character a col name doesn't have (the list is public: no markup, no symbols)
 */
export function normalizeMissQuery(raw: string): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim().replace(/\s+/g, ' ')
  if (trimmed.length < 2 || trimmed.length > MISS_QUERY_MAX_LENGTH) return null
  if (trimmed.includes('@') || /:\/\/|www\./i.test(trimmed)) return null
  const query = trimmed.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/’/g, "'")
  if (!/\p{L}/u.test(query)) return null
  if (/\d{5,}/.test(query)) return null
  if (!/^[\p{L}\d '.()-]+$/u.test(query)) return null
  return query
}

/** A count as the read endpoint shows it */
export function shownCount(count: number): DemandCount {
  return count < DEMAND_MIN_SHOWN ? '<3' : count
}

export interface DemandQuery {
  days?: number
  /** true: cols with measured sides only, false: cols without, undefined: all */
  mapped?: boolean
  limit?: number
}

@Injectable()
export class ColDemandService {
  private readonly logger = new Logger(ColDemandService.name)

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly cols: ColsService,
  ) {}

  /** One more open of this col's sheet today. Never throws, never waits */
  recordOpen(colId: string): void {
    this.fire(OPEN_SQL, [colId], `col open ${colId}`)
  }

  /** One more empty search for this query today, if it looks like a place name */
  recordSearchMiss(raw: string): void {
    const query = normalizeMissQuery(raw)
    if (query) this.fire(MISS_SQL, [query], 'col search miss')
  }

  async demand(options: DemandQuery = {}): Promise<ColDemandReport> {
    const days = options.days ?? DEMAND_DEFAULT_DAYS
    const limit = options.limit ?? DEMAND_DEFAULT_LIMIT
    const mapped = options.mapped
    const mappedIds = this.cols.mappedColIds()
    const filter = mapped === undefined ? '' : mapped ? 'mapped' : 'unmapped'
    const params: unknown[] = filter ? [days, limit, mappedIds] : [days, limit]
    const [opened, misses] = await Promise.all([
      this.read<{ colId: string; opens: number }>(demandSql(filter), params),
      this.read<{ query: string; count: number }>(MISSES_SQL, [days, limit]),
    ])
    const summaries = await this.cols.summariesByIds(opened.map((r) => r.colId))
    const cols: ColDemandRow[] = opened.map(({ colId, opens }) => {
      const col = summaries.get(colId)
      return {
        id: colId,
        // A col the last import dropped keeps its demand, under its id
        name: col?.name ?? colId,
        country: col?.country ?? null,
        ele: col?.ele ?? null,
        hasVersants: col?.hasVersants ?? false,
        opens: shownCount(Number(opens)),
      }
    })
    const searchMisses: SearchMissRow[] = misses.map(({ query, count }) => ({
      query,
      count: shownCount(Number(count)),
    }))
    return { days, mapped: mapped ?? null, cols, searchMisses }
  }

  private fire(sql: string, params: unknown[], what: string): void {
    const failed = (error: unknown) =>
      this.logger.debug(`Could not count ${what}: ${(error as Error)?.message ?? String(error)}`)
    try {
      this.dataSource.query(sql, params).then(undefined, failed)
    } catch (error) {
      failed(error)
    }
  }

  private async read<T>(sql: string, params: unknown[]): Promise<T[]> {
    try {
      return await this.dataSource.query<T[]>(sql, params)
    } catch (error) {
      if ((error as { code?: string })?.code === UNDEFINED_TABLE) return []
      throw error
    }
  }
}
