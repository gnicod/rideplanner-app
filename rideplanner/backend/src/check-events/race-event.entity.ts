import { Column, Entity, PrimaryColumn } from 'typeorm'

/**
 * Race page funnel, per race slug and day: page views (race_view, a beacon from the static
 * page) and what riders did from it (race_check, race_to_plan, race_fit, race_fly, sent by
 * the planner). Privacy: one counter per event, slug and day, never a user, an IP address, a
 * cookie, a route or a user agent
 */
@Entity('race_events')
export class RaceEvent {
  /** One of RACE_EVENTS ("race_view", ...) */
  @PrimaryColumn({ type: 'varchar', length: 32 })
  event: string

  /** One of RACE_SLUGS ("il-lombardia"): unknown slugs are never written */
  @PrimaryColumn({ type: 'varchar', length: 40 })
  slug: string

  /** UTC day (the database's current_date) */
  @PrimaryColumn({ type: 'date' })
  day: string

  @Column({ type: 'integer', default: 0 })
  count: number
}
