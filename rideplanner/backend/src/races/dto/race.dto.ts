import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateIf,
  Length,
  Min,
  ValidateNested,
} from 'class-validator'
import { MAX_RIDERS, MAX_STAGES } from '../race-state'

export const RACE_KINDS = ['one-day', 'stage'] as const
export type RaceKind = (typeof RACE_KINDS)[number]

/**
 * How hard the AI field races (frontend lib/race/difficulty.ts): its strength against the
 * rider's, and its tactics. A race made before difficulties has none and is Normal
 */
export const RACE_DIFFICULTIES = ['easy', 'normal', 'hard', 'pro'] as const
export type RaceDifficulty = (typeof RACE_DIFFICULTIES)[number]
export const DEFAULT_DIFFICULTY: RaceDifficulty = 'normal'

/** The stored value as a difficulty: anything absent or unknown is Normal */
export function difficultyOf(value: unknown): RaceDifficulty {
  return (RACE_DIFFICULTIES as readonly unknown[]).includes(value) ? (value as RaceDifficulty) : DEFAULT_DIFFICULTY
}

/** A stage is a road stage or an individual time trial */
export const STAGE_FORMATS = ['road', 'itt'] as const
export type StageFormat = (typeof STAGE_FORMATS)[number]

/** Profile points kept per stage: [distance m, elevation m] */
export const MAX_PROFILE_POINTS = 2000

/** One stage: the planner route it was built from, and a snapshot so later route edits don't change the race */
export class RaceStageDto {
  // Built-in stages are immutable course slugs, never database route lookups.
  @ValidateIf((_, id) => {
    if (typeof id !== 'string') return true
    if (/^(tour|world)-[a-z0-9][a-z0-9-]{0,95}$/i.test(id)) return false
    // Regional stages record the road and two sample indices for each leg.
    return !/^world-[a-z]{1,32}-day[1-5]-path(\.[a-z0-9_-]{1,48}_\d{1,6}_\d{1,6}){1,64}$/i.test(id)
  })
  @IsUUID()
  routeId: string

  @IsString()
  @Length(1, 120)
  name: string

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  distanceM: number

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  gainM?: number

  /** [distance m, elevation m] pairs (checked in the service) */
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_PROFILE_POINTS)
  profile: [number, number][]

  /** 'itt': an individual time trial stage (a prologue as stage 1); a road stage when absent */
  @IsOptional()
  @IsIn(STAGE_FORMATS)
  format?: StageFormat
}

export class CreateRaceDto {
  /** The device's id for the race: a retried create never makes a second copy */
  @IsString()
  @Length(1, 64)
  clientId: string

  @IsString()
  @Length(1, 80)
  name: string

  @IsIn(RACE_KINDS)
  kind: RaceKind

  /** Field size, rider mix, team-mates, seed (the client's race setup, stored as is) */
  @IsObject()
  config: Record<string, unknown>

  /** Easy, Normal, Hard or Pro; stored in the config; Normal when absent (older clients) */
  @IsOptional()
  @IsIn(RACE_DIFFICULTIES)
  difficulty?: RaceDifficulty

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_STAGES)
  @ValidateNested({ each: true })
  @Type(() => RaceStageDto)
  stages: RaceStageDto[]

  /** The stage-race state before stage 1 (frontend lib/race/stage.ts createStageRace) */
  @IsObject()
  state: Record<string, unknown>
}

export class ResultRowDto {
  @IsInt()
  @Min(0)
  id: number

  @IsInt()
  @Min(1)
  position: number

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  time: number

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  rawTime?: number

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  gap?: number

  @IsBoolean()
  finished: boolean

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  d?: number
}

export class StageResultsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_RIDERS)
  @ValidateNested({ each: true })
  @Type(() => ResultRowDto)
  rows: ResultRowDto[]

  /** Points (sprints and finish), KOM points and time bonuses by rider id */
  @IsObject()
  points: Record<string, number>

  @IsObject()
  kom: Record<string, number>

  @IsObject()
  bonusS: Record<string, number>
}

export class StageResultDto {
  /** The indoor ride the stage was ridden in (account ride id or the device's ride id) */
  @IsOptional()
  @IsString()
  @Length(1, 64)
  rideId?: string

  @ValidateNested()
  @Type(() => StageResultsDto)
  results: StageResultsDto

  /** Hours at CP equivalent per rider: tomorrow's fatigue */
  @IsOptional()
  @IsObject()
  effortH?: Record<string, number>
}
