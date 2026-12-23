import { Column, Entity, PrimaryColumn } from 'typeorm'

/**
 * How often each col sheet was opened, per day (GET /v1/cols/:id). Tells us which cols
 * to measure sides for next. Privacy: one counter per col and day, never a user, an IP
 * address, a token or a user agent
 */
@Entity('col_demand')
export class ColDemand {
  /** The col id the sheet showed ("galibier", "osm-node123") */
  @PrimaryColumn({ type: 'varchar', length: 80, name: 'col_id' })
  colId: string

  /** UTC day (the database's current_date) */
  @PrimaryColumn({ type: 'date' })
  day: string

  @Column({ type: 'integer', default: 0 })
  opens: number
}
