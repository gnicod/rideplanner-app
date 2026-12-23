import { Entity, Column, PrimaryColumn, UpdateDateColumn } from 'typeorm'

/** A rider's Strava link: tokens sealed with STRAVA_TOKEN_KEY (token-crypto.ts) */
@Entity('strava_accounts')
export class StravaAccount {
  @PrimaryColumn({ name: 'user_id' })
  userId: string

  @Column({ name: 'athlete_id', type: 'bigint' })
  athleteId: string

  @Column({ name: 'athlete_name', type: 'varchar', length: 120, default: '' })
  athleteName: string

  @Column({ name: 'access_token' })
  accessToken: string

  @Column({ name: 'refresh_token' })
  refreshToken: string

  /** Unix seconds */
  @Column({ name: 'expires_at', type: 'bigint' })
  expiresAt: string

  @Column({ type: 'varchar', length: 200, default: '' })
  scope: string

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date
}
