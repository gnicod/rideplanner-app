import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator'

export const MAX_SAMPLES = 60
export const MAX_EVENTS = 50
export const MAX_MARKS = 10
/** 60 KB of JPEG is 80 KB of base64 */
export const MAX_JPEG_BASE64 = 80 * 1024
export const MAX_BODY_BYTES = 1024 * 1024

export class TelemetryMarkDto {
  /** Seconds since the ride started */
  @IsNumber({ allowNaN: false, allowInfinity: false })
  t: number

  /** black box, inside terrain, missing trees, other */
  @IsString()
  @MaxLength(32)
  note: string

  /** The last 30 s of samples */
  @IsArray()
  @ArrayMaxSize(12)
  @IsObject({ each: true })
  samples: Record<string, unknown>[]

  @IsOptional()
  @IsString()
  @MaxLength(MAX_JPEG_BASE64)
  @Matches(/^[A-Za-z0-9+/]*={0,2}$/)
  jpegBase64?: string
}

export class RideTelemetryDto {
  @IsString()
  @Length(1, 128)
  rideKey: string

  @IsString()
  @MaxLength(32)
  appVersion: string

  @IsString()
  @MaxLength(200)
  device: string

  @IsIn(['v1', 'v2'])
  world: 'v1' | 'v2'

  /** Free-form objects with numeric fields: the collector owns the shape (src/lib/ride-telemetry.ts) */
  @IsArray()
  @ArrayMaxSize(MAX_SAMPLES)
  @IsObject({ each: true })
  samples: Record<string, unknown>[]

  /** Every event has a string `type`; the service checks it */
  @IsArray()
  @ArrayMaxSize(MAX_EVENTS)
  @IsObject({ each: true })
  events: Record<string, unknown>[]

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MARKS)
  @ValidateNested({ each: true })
  @Type(() => TelemetryMarkDto)
  marks?: TelemetryMarkDto[]
}
