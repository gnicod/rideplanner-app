import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
  ValidateNested,
} from 'class-validator'

/** 12 h at 1 Hz */
export const MAX_SAMPLES = 43_200

export class RideTrackDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_SAMPLES)
  @IsNumber({ allowNaN: false, allowInfinity: false }, { each: true })
  t: number[]

  @IsArray()
  @ArrayMaxSize(MAX_SAMPLES)
  @IsNumber({ allowNaN: false, allowInfinity: false }, { each: true })
  ts: number[]

  @IsArray()
  @ArrayMaxSize(MAX_SAMPLES)
  @IsNumber({ allowNaN: false, allowInfinity: false }, { each: true })
  d: number[]

  @IsArray()
  @ArrayMaxSize(MAX_SAMPLES)
  @IsNumber({ allowNaN: false, allowInfinity: false }, { each: true })
  speed: number[]

  @IsArray()
  @ArrayMaxSize(MAX_SAMPLES)
  @IsNumber({ allowNaN: false, allowInfinity: false }, { each: true })
  w: number[]

  @IsArray()
  @ArrayMaxSize(MAX_SAMPLES)
  @IsNumber({ allowNaN: false, allowInfinity: false }, { each: true })
  rpm: number[]

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SAMPLES)
  @IsNumber({ allowNaN: false, allowInfinity: false }, { each: true })
  bpm?: number[]
}

class WorkoutReviewDto {
  @IsString()
  @Length(1, 128)
  id: string

  @IsBoolean()
  adapted: boolean

  @IsBoolean()
  completed: boolean

  @IsIn(['low', 'high', 'steady', 'partial', 'short'])
  verdict: string
}

export class AchievementsDto {
  @IsOptional()
  @IsString()
  @Length(1, 128)
  activityTitle?: string

  @IsOptional()
  @IsString()
  @Length(1, 2000)
  activityDescription?: string

  @IsOptional()
  @IsBoolean()
  race?: boolean

  @IsOptional()
  @ValidateNested()
  @Type(() => WorkoutReviewDto)
  review?: WorkoutReviewDto

  @IsNumber()
  @Min(0)
  ascent: number

  @IsBoolean()
  completed: boolean

  @IsArray()
  @ArrayMaxSize(6)
  @IsNumber({}, { each: true })
  power: number[]
}

class HistoricalEffortDto extends AchievementsDto {
  @IsString()
  @Length(1, 64)
  clientId: string
}

export class HistoricalEffortsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => HistoricalEffortDto)
  rides: HistoricalEffortDto[]
}

export class CreateRideDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => AchievementsDto)
  achievements?: AchievementsDto

  @IsOptional()
  @IsBoolean()
  finishedTrainer?: boolean

  @IsString()
  @Length(1, 64)
  clientId: string

  @IsString()
  @Length(1, 64)
  routeKey: string

  @IsOptional()
  @IsUUID()
  routeId?: string

  @IsDateString()
  startedAt: string

  @IsNumber()
  @Min(0)
  @Max(1)
  difficulty: number

  @IsBoolean()
  erg: boolean

  @IsNumber()
  @Min(0)
  startDist: number

  @ValidateNested()
  @Type(() => RideTrackDto)
  track: RideTrackDto
}

export class RideSettingsDto {
  @IsBoolean()
  saveHr: boolean
}
