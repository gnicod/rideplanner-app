import type { AchievementsDto } from '../dto/create-ride.dto'
import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index, Unique } from 'typeorm'

/**
 * The compact track of an indoor ride, one entry per second, as parallel arrays. Positions
 * are not stored: they come back from the route and `d`. A missing reading is -1 (a lost power
 * source is a gap, never a made-up 0 W). `bpm` is only kept when the rider opted in (E1)
 */
export interface RideTrack {
  /** Moving time, s */
  t: number[]
  /** Wall clock offset from startedAt, s */
  ts: number[]
  /** Route distance, m */
  d: number[]
  /** m/s */
  speed: number[]
  w: number[]
  rpm: number[]
  bpm?: number[]
}

@Entity('rides')
@Unique('UQ_rides_user_client', ['userId', 'clientId'])
export class Ride {
  @PrimaryGeneratedColumn('uuid')
  id: string

  @Column({ name: 'user_id' })
  @Index('IDX_rides_user_id')
  userId: string

  /** The id the device gave the ride: a retried upload never makes a second copy */
  @Column({ name: 'client_id', length: 64 })
  clientId: string

  /** Geometry hash of the route (client routeKey) */
  @Column({ name: 'route_key', length: 64 })
  @Index('IDX_rides_route_key')
  routeKey: string

  @Column({ name: 'route_id', type: 'uuid', nullable: true })
  routeId: string | null

  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt: Date

  @Column({ name: 'moving_s', type: 'double precision' })
  movingS: number

  @Column({ name: 'distance_m', type: 'double precision' })
  distanceM: number

  @Column({ type: 'jsonb', nullable: true })
  achievements: AchievementsDto | null

  @Column({ name: 'start_dist', type: 'double precision', default: 0 })
  startDist: number

  /** 0..1; rides below 1 never count as Best or Last */
  @Column({ type: 'double precision', default: 1 })
  difficulty: number

  @Column({ default: false })
  erg: boolean

  @Column({ name: 'finished_trainer', default: false })
  finishedTrainer: boolean

  @Column({ name: 'has_hr', default: false })
  hasHr: boolean

  @Column({ type: 'jsonb' })
  track: RideTrack

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date
}
