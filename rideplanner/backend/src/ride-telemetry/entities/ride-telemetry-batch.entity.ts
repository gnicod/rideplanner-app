import { Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index } from 'typeorm'

/** One batch of telemetry the phone sent while a rider rode (samples every 5 s, events, marks) */
@Entity('ride_telemetry_batches')
export class RideTelemetryBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string

  /** The Auth0 sub of the rider (never logged in clear: the logs carry an 8 char hash) */
  @Column({ name: 'user_sub', length: 128 })
  @Index('IDX_ride_telemetry_user_sub')
  userSub: string

  @Column({ name: 'ride_key', length: 128 })
  rideKey: string

  @Column({ name: 'app_version', length: 32 })
  appVersion: string

  @Column({ length: 200 })
  device: string

  /** 'v1' | 'v2' */
  @Column({ length: 8 })
  world: string

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  @Index('IDX_ride_telemetry_created_at')
  createdAt: Date

  @Column({ type: 'jsonb' })
  samples: Record<string, unknown>[]

  @Column({ type: 'jsonb' })
  events: Record<string, unknown>[]

  /** Marks with their JPEG as base64 (`jpegBase64`); served at /ride-telemetry/marks/<id>-<index>.jpg */
  @Column({ type: 'jsonb' })
  marks: TelemetryMark[]
}

export interface TelemetryMark {
  t: number
  note: string
  samples: Record<string, unknown>[]
  jpegBase64?: string
}
