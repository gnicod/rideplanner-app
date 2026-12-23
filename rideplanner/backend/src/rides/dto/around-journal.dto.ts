import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNumber, IsString, Matches, Max, MaxLength, Min } from 'class-validator'

/** The around-the-world ride's progress (frontend lib/free-ride/around-world.ts Journal) */
export class AroundJournalDto {
  @IsString()
  @Matches(/^[a-z0-9-]{1,40}$/)
  id: string

  @IsIn([1, -1])
  dir: 1 | -1

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(1_000_000)
  at: number

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(100_000_000)
  metres: number

  @IsInt()
  @Min(0)
  @Max(100_000)
  days: number

  @IsString()
  @MaxLength(10)
  date: string

  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  visited: string[]
}
