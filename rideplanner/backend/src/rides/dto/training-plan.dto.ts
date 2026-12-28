import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  ValidateNested,
  Matches,
  Max,
  Min,
} from 'class-validator'
import { Type } from 'class-transformer'

class PlanOverride {
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string

  @IsIn(['off', 'recovery', 'endurance', 'tempo', 'intervals'])
  intensity: string
}

export class TrainingPlanDto {
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  eventDate?: string

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(90)
  @ArrayUnique((item: PlanOverride) => item?.date)
  @ValidateNested({ each: true })
  @Type(() => PlanOverride)
  changes?: PlanOverride[]

  @IsIn(['endurance', 'climbing', 'ftp', 'weightLoss'])
  goal: 'endurance' | 'climbing' | 'ftp' | 'weightLoss'

  @IsIn([20, 30, 45, 60])
  minutes: 20 | 30 | 45 | 60

  @IsOptional()
  @IsArray()
  @ArrayMinSize(7)
  @ArrayMaxSize(7)
  @IsIn([0, 20, 30, 45, 60], { each: true })
  dayMinutes?: number[]

  @IsInt()
  @Min(1)
  @Max(6)
  rides: number

  // Monday = 0. Extra days are possible destinations for missed sessions.
  @IsArray()
  @ArrayUnique()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  days: number[]

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startsOn: string

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  skipDate?: string
}
