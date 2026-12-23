import { IsISO8601, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator'
import { Transform } from 'class-transformer'

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value)

export class CreateShareLinkDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  label: string

  /** ISO 8601; omitted or null = never expires */
  @IsOptional()
  @IsISO8601()
  expiresAt?: string | null
}

export class UpdateShareLinkDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  label?: string

  /** ISO 8601 to set, null to remove the expiry, omitted to keep it */
  @IsOptional()
  @IsISO8601()
  expiresAt?: string | null
}
