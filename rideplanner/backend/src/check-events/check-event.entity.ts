import { Column, Entity, PrimaryColumn } from 'typeorm'

/**
 * Route Check funnel, per day: how many checks started, ended in a FIT, were shared, were
 * opened from a shared link, and turned into a plan. Privacy: one counter per event and day,
 * never a user, an IP address, a route, a file name, a token or a user agent
 */
@Entity('check_events')
export class CheckEvent {
  /** One of CHECK_EVENTS ("check_started", "check_fit", ...) */
  @PrimaryColumn({ type: 'varchar', length: 32 })
  event: string

  /** UTC day (the database's current_date) */
  @PrimaryColumn({ type: 'date' })
  day: string

  @Column({ type: 'integer', default: 0 })
  count: number
}
