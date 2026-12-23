import { Type } from 'class-transformer'
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, Min, ValidateIf } from 'class-validator'

/**
 * The Route Check funnel events. The frontend twin is services/check-events.ts.
 * check_sample: a check opened on our bundled sample ("Try a sample"), counted apart so the
 * funnel (check_started and what follows) stays about the riders' own files
 */
export const CHECK_EVENTS = [
  'check_started',
  'check_fit',
  'check_shared',
  'check_opened',
  'check_to_plan',
  'check_sample',
] as const
export type CheckEventName = (typeof CHECK_EVENTS)[number]

/**
 * Race page events, counted per race slug (the frontend twin is races/links.ts). race_view
 * comes from the static page's beacon; the others from the planner's race handoffs
 */
export const RACE_EVENTS = ['race_view', 'race_check', 'race_to_plan', 'race_fit', 'race_fly'] as const
export type RaceEventName = (typeof RACE_EVENTS)[number]

/**
 * The race slugs we count (twin of RACE_SLUGS in races/schema.ts). Any other slug is dropped
 * without a write, so a crawler or a typo can't grow the table
 */
export const RACE_SLUGS = [
  'tour-de-france',
  'il-lombardia',
  'milano-sanremo',
  'ronde-van-vlaanderen',
  'paris-roubaix',
  'omloop-het-nieuwsblad',
] as const
export type RaceSlug = (typeof RACE_SLUGS)[number]

const isRaceEvent = (event: unknown): boolean => (RACE_EVENTS as readonly unknown[]).includes(event)

export class CheckEventDto {
  @IsString()
  @IsIn([...CHECK_EVENTS, ...RACE_EVENTS])
  event: CheckEventName | RaceEventName

  /** Race events only (required there): the race slug. Shape-checked here, allowlisted in the service */
  @ValidateIf((o: CheckEventDto) => isRaceEvent(o.event) || o.slug !== undefined)
  @IsString()
  @Matches(/^[a-z0-9-]{1,40}$/)
  slug?: string
}

export class CheckEventsQueryDto {
  /** Days to sum, today included */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  days?: number
}
