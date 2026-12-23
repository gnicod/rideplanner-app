import { IsIn, IsOptional, IsString, Matches } from 'class-validator'
import { GEOHASH_PATTERN } from '../geohash'

export const PRESENCE_APPS = ['planner', 'ride'] as const
export const PRESENCE_DEVICES = ['phone', 'tablet', 'desktop'] as const
export const PRESENCE_TIERS = ['low', 'medium', 'high', 'ultra', 'epic'] as const

export type PresenceApp = (typeof PRESENCE_APPS)[number]
export type PresenceDevice = (typeof PRESENCE_DEVICES)[number]
export type PresenceTier = (typeof PRESENCE_TIERS)[number]

/** A short lowercase slug: the screen and the mode become Prometheus label values */
const SLUG = /^[a-z0-9-]{1,24}$/

/**
 * POST /v1/presence: one open tab saying where it is. Nothing here identifies a person: the sid
 * is a random id per tab, and the place is a 4-character geohash (~20 km), never finer
 */
export class PresenceBeatDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{8,40}$/)
  sid: string

  @IsIn(PRESENCE_APPS)
  app: PresenceApp

  @IsString()
  @Matches(SLUG)
  screen: string

  @IsOptional()
  @IsString()
  @Matches(SLUG)
  mode?: string

  @IsOptional()
  @IsIn(PRESENCE_TIERS)
  tier?: PresenceTier

  @IsOptional()
  @IsString()
  @Matches(GEOHASH_PATTERN)
  geohash?: string

  @IsIn(PRESENCE_DEVICES)
  device: PresenceDevice
}
