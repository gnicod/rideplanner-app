import { Column, Entity, PrimaryColumn } from 'typeorm'

/**
 * Col searches that found nothing (GET /v1/cols/search), per normalised query and day:
 * cols riders look for that we don't list. Privacy: a daily counter per query, never a
 * user, an IP address, a token or a user agent. Queries that don't look like a place
 * name (digits only, an email, over 40 characters) are never stored
 */
@Entity('col_search_miss')
export class ColSearchMiss {
  /** Lowercase, accents off, spaces collapsed, at most 40 characters */
  @PrimaryColumn({ type: 'varchar', length: 40 })
  query: string

  /** UTC day (the database's current_date) */
  @PrimaryColumn({ type: 'date' })
  day: string

  @Column({ type: 'integer', default: 0 })
  count: number
}
