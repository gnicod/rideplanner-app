import { Type } from 'class-transformer'
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator'
import { BLOB_VERSION, CELL_ZOOM, MAX_TRACK_POINTS } from './world-cells.constants'

/** Every point is [lng, lat] or [lng, lat, ele], finite and on the globe */
@ValidatorConstraint({ name: 'trackPoints', async: false })
export class TrackPointsConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (!Array.isArray(value)) return false
    return value.every((p: unknown) => {
      if (!Array.isArray(p) || (p.length !== 2 && p.length !== 3)) return false
      const n = p as unknown[]
      if (!n.every((v) => typeof v === 'number' && Number.isFinite(v))) return false
      const [lng, lat] = n as number[]
      return Math.abs(lng) <= 180 && Math.abs(lat) <= 85
    })
  }

  defaultMessage(): string {
    return 'track must be [lng, lat, ele?] points inside the map'
  }
}

/** POST /world/bake: a track, or the id of a saved route (exactly one) */
export class BakeRequestDto {
  @ValidateIf((o: BakeRequestDto) => o.routeId === undefined)
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(MAX_TRACK_POINTS)
  @Validate(TrackPointsConstraint)
  track?: Array<[number, number, number?]>

  @ValidateIf((o: BakeRequestDto) => o.track === undefined)
  @IsUUID()
  routeId?: string
}

/** GET /world/bake/:jobId (a corridor key: hex) */
export class BakeStatusParams {
  @Matches(/^[0-9a-f]{24}$/, { message: 'jobId must be a corridor key' })
  jobId: string
}

/** GET /world/cells/:z/:x/:y.bin?v=2 */
export class CellParams {
  @Type(() => Number)
  @IsInt()
  @Min(CELL_ZOOM)
  @Max(CELL_ZOOM)
  z: number

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2 ** CELL_ZOOM - 1)
  x: number

  @Matches(/^\d{1,5}\.bin$/, { message: 'y must look like 1234.bin' })
  y: string
}

export class CellQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(BLOB_VERSION)
  @Max(BLOB_VERSION)
  v?: number
}
