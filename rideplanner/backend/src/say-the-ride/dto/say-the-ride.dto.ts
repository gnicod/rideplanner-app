import { Type } from 'class-transformer'
import { IsNotEmpty, IsNumber, IsString, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator'

export const MAX_SENTENCE_LENGTH = 300

class StartDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng: number
}

export class SayTheRideDto {
  /** The rider's sentence, e.g. "80 km, quiet roads, one big climb" */
  @IsString()
  @MinLength(3)
  @MaxLength(MAX_SENTENCE_LENGTH)
  sentence: string

  /** Where the loop starts: picked on the map by the rider, never guessed by the model */
  @IsNotEmpty()
  @ValidateNested()
  @Type(() => StartDto)
  start: StartDto
}
