import { Column, Entity, PrimaryColumn } from 'typeorm'

// Only the pending settings challenge. A link is never a ride or an upload job.
@Entity('strava_link_challenges')
export class StravaLink {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string

  @Column({ name: 'state_hash' })
  stateHash: string

  @Column({ name: 'state_until', type: 'timestamptz' })
  stateUntil: Date
}
