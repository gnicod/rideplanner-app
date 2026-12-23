import { Column, Entity, PrimaryColumn } from 'typeorm'

@Entity('intervals_accounts')
export class IntervalsAccount {
  @PrimaryColumn({ name: 'auth0_id' })
  auth0Id: string

  @Column({ name: 'athlete_id', type: 'varchar', nullable: true })
  athleteId: string | null

  @Column({ default: false })
  personal: boolean

  @Column({ name: 'calendar_read', default: false })
  calendarRead: boolean

  @Column({ name: 'access_token', type: 'text', nullable: true, select: false })
  accessToken: string | null

  @Column({ name: 'state_hash', type: 'varchar', nullable: true })
  stateHash: string | null

  @Column({ name: 'state_until', type: 'timestamptz', nullable: true })
  stateUntil: Date | null
}
