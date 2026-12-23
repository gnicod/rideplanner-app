import {
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
} from 'class-validator'

/** A 30-day tour is already more than a booklet; keeps the jsonb small */
export const MAX_STAGE_SPLITS = 30
export const STAGE_NAME_MAX_LENGTH = 80

export class StageSplitDto {
  /** Metres along the route where the day ends */
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  atM: number

  @IsOptional()
  @IsString()
  @MaxLength(STAGE_NAME_MAX_LENGTH)
  name?: string

  /** Start time of the next day, local 'HH:MM' */
  @IsOptional()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'departure must be HH:MM' })
  departure?: string
}

/**
 * Splits must be strictly ascending, above 0 and before the end of the route. The route
 * length is the DTO's own `totalDistance` when it has one; an update without it is
 * checked against the stored route in RoutesService
 */
export function StagesWithinRoute(options?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'stagesWithinRoute',
      target: object.constructor,
      propertyName,
      options: { message: 'stages must be ascending and inside the route', ...options },
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          if (value === null || value === undefined) return true
          if (!Array.isArray(value)) return false
          const total = (args.object as { totalDistance?: unknown }).totalDistance
          return stagesFit(value as Array<{ atM?: unknown }>, typeof total === 'number' ? total : null)
        },
      },
    })
  }
}

/** Ascending, positive and (when known) short of the route's end */
export function stagesFit(stages: Array<{ atM?: unknown }>, totalDistance: number | null): boolean {
  let prev = 0
  for (const s of stages) {
    if (typeof s?.atM !== 'number' || !isFinite(s.atM)) return false
    if (s.atM <= prev) return false
    if (totalDistance !== null && s.atM >= totalDistance) return false
    prev = s.atM
  }
  return true
}
