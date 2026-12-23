import { IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator'

/** PUT /v1/auth/me: a field left out stays as it is, null clears it (back to the default rider) */
export class UpdateProfileDto {
  /** FTP, W */
  @IsOptional()
  @IsInt()
  @Min(50)
  @Max(700)
  ftpW?: number | null

  /** kg */
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(30)
  @Max(200)
  weightKg?: number | null
}
