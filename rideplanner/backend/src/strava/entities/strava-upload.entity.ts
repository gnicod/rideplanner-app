import { Column, Entity, JoinColumn, OneToOne, PrimaryColumn, UpdateDateColumn } from 'typeorm'
import { Ride } from '../../rides/entities/ride.entity'

@Entity('strava_uploads')
export class StravaUpload {
  @PrimaryColumn('uuid', { name: 'ride_id' })
  rideId: string

  @OneToOne(() => Ride, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ride_id' })
  ride: Ride

  @Column({ type: 'varchar', default: 'ready' })
  phase: 'ready' | 'sending' | 'processing' | 'done' | 'duplicate' | 'failed' | 'unknown'

  @Column({ name: 'upload_id', type: 'varchar', nullable: true })
  uploadId: string | null

  @Column({ name: 'activity_id', type: 'varchar', nullable: true })
  activityId: string | null

  @Column({ name: 'state_hash', type: 'varchar', nullable: true })
  stateHash: string | null

  @Column({ name: 'state_until', type: 'timestamptz', nullable: true })
  stateUntil: Date | null

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date
}
