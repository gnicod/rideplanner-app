import { Injectable, Logger } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { DataSource } from 'typeorm'
import { CHECK_EVENTS, CheckEventName, RACE_EVENTS, RACE_SLUGS, RaceEventName, RaceSlug } from './dto/check-event.dto'

/**
 * Route Check funnel counters (the north-star "check conversion" = (check_fit +
 * check_shared) / check_started). Aggregate only: one row per event and day.
 *
 * Writes are fire-and-forget like the col demand counters: the rider never waits, and a
 * failed write (no table yet, database down) is only logged at debug level.
 */

export const CHECK_EVENTS_DEFAULT_DAYS = 7

const COUNT_SQL = `
  INSERT INTO check_events (event, day, count) VALUES ($1, current_date, 1)
  ON CONFLICT (event, day) DO UPDATE SET count = check_events.count + 1`

/** $1 = days, today included */
const TOTALS_SQL = `
  SELECT event, SUM(count)::int AS count
  FROM check_events
  WHERE day > current_date - $1::int
  GROUP BY event`

const RACE_COUNT_SQL = `
  INSERT INTO race_events (event, slug, day, count) VALUES ($1, $2, current_date, 1)
  ON CONFLICT (event, slug, day) DO UPDATE SET count = race_events.count + 1`

/** $1 = days, today included */
const RACE_TOTALS_SQL = `
  SELECT event, slug, SUM(count)::int AS count
  FROM race_events
  WHERE day > current_date - $1::int
  GROUP BY event, slug`

/** Postgres "undefined_table": no counter was ever written here */
const UNDEFINED_TABLE = '42P01'

export type RaceTotals = Record<RaceEventName, number>

export interface RaceEventsReport {
  days: number
  /** Per allowlisted slug, every race event (0 when never counted) */
  races: Record<RaceSlug, RaceTotals>
}

export const isRaceSlug = (slug: unknown): slug is RaceSlug => (RACE_SLUGS as readonly unknown[]).includes(slug)

export interface CheckEventsReport {
  days: number
  totals: Record<CheckEventName, number>
}

@Injectable()
export class CheckEventsService {
  private readonly logger = new Logger(CheckEventsService.name)

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** One more of this event today. Never throws, never waits */
  record(event: CheckEventName): void {
    try {
      this.dataSource
        .query(COUNT_SQL, [event])
        .then(undefined, (err: unknown) => this.logger.debug(`check event ${event} not counted: ${String(err)}`))
    } catch (err) {
      this.logger.debug(`check event ${event} not counted: ${String(err)}`)
    }
  }

  /**
   * One more of this race event for this slug today. A slug outside RACE_SLUGS is dropped
   * (no write). Never throws, never waits
   */
  recordRace(event: RaceEventName, slug: string | undefined): void {
    if (!isRaceSlug(slug)) return
    try {
      this.dataSource
        .query(RACE_COUNT_SQL, [event, slug])
        .then(undefined, (err: unknown) => this.logger.debug(`race event ${event} not counted: ${String(err)}`))
    } catch (err) {
      this.logger.debug(`race event ${event} not counted: ${String(err)}`)
    }
  }

  /** Each race event per slug, summed over the last `days` days */
  async raceTotals(days = CHECK_EVENTS_DEFAULT_DAYS): Promise<RaceEventsReport> {
    const zero = () => Object.fromEntries(RACE_EVENTS.map((e) => [e, 0])) as RaceTotals
    const races = Object.fromEntries(RACE_SLUGS.map((s) => [s, zero()])) as Record<RaceSlug, RaceTotals>
    let rows: Array<{ event: string; slug: string; count: number }> = []
    try {
      rows = await this.dataSource.query(RACE_TOTALS_SQL, [days])
    } catch (err) {
      if ((err as { code?: string }).code !== UNDEFINED_TABLE) throw err
    }
    for (const r of rows)
      if (isRaceSlug(r.slug) && (RACE_EVENTS as readonly string[]).includes(r.event))
        races[r.slug][r.event as RaceEventName] = Number(r.count)
    return { days, races }
  }

  /** Each event summed over the last `days` days (0 for an event never counted) */
  async totals(days = CHECK_EVENTS_DEFAULT_DAYS): Promise<CheckEventsReport> {
    const totals = Object.fromEntries(CHECK_EVENTS.map((e) => [e, 0])) as Record<CheckEventName, number>
    let rows: Array<{ event: string; count: number }> = []
    try {
      rows = await this.dataSource.query(TOTALS_SQL, [days])
    } catch (err) {
      if ((err as { code?: string }).code !== UNDEFINED_TABLE) throw err
    }
    for (const r of rows)
      if ((CHECK_EVENTS as readonly string[]).includes(r.event)) totals[r.event as CheckEventName] = Number(r.count)
    return { days, totals }
  }
}
