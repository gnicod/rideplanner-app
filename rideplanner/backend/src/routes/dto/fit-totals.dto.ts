import { IsInt, IsOptional, Max, Min } from 'class-validator'

/** FIT lap totals are uint16 metres; 0xffff is the invalid value */
export const FIT_TOTAL_MAX_M = 0xfffe

/**
 * Totals the client already shows for this course, written as the FIT lap's total ascent.
 * A day file is a slice of the route: recomputing the dead band on the slice restarts it
 * and can land a few metres off the day's D+ on screen and on the roadbook, so the client
 * sends the figure it prints (the route's cumulative climbing between the day's ends)
 */
export class FitTotalsDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(FIT_TOTAL_MAX_M)
  ascent?: number
}
