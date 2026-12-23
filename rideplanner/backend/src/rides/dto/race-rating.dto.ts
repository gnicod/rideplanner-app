import { Type } from 'class-transformer'
import { ArrayMaxSize, IsArray, IsInt, Max, Min, ValidateNested } from 'class-validator'

export class RaceEffortDto {
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER)
  at: number

  @IsInt() @Min(50) @Max(700)
  watts: number

  /** Zero means there was no independent FTP estimate (fixed field). */
  @IsInt() @Min(0) @Max(700)
  estimate: number

  @IsInt() @Min(0) @Max(86400)
  seconds: number
}

export class RaceRatingDto {
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => RaceEffortDto)
  efforts: RaceEffortDto[]
}
