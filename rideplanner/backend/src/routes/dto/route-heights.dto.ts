import { IsIn, IsNumber, IsOptional, Max, Min } from 'class-validator'
import type { CheckSummary, ElevationSource } from '../../shared/types'

/** Where the heights of a line we didn't route came from (the frontend's RouteData.elevationSource) */
export const ELEVATION_SOURCES: ElevationSource[] = ['dem', 'file']

/** No road climbs more than this in one ride: anything above is a broken client, not a file */
const MAX_FILE_GAIN_M = 100_000

/**
 * A Route Check saved with its route (R40 C): the facts the Check card needs to read the same
 * for the rider who opens the share link. Never figures of our own: D+, cols and water are
 * measured again from the stored profile. Only what the profile can't tell:
 * - `source`: our measurement from the map terrain ('dem'), the file's own heights ('file'),
 *   or none at all ('none')
 * - `fileGain`: the file's own D+ through the one gain rule ("The file says N m"), null
 *   when the file had no heights
 * - `demFailure`: why our measurement failed, when it did
 * - `filled`: the file had no (or only part of its) heights and the terrain filled all of them
 */
export class CheckSummaryDto implements CheckSummary {
  @IsIn(['dem', 'file', 'none'])
  source: CheckSummary['source']

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(MAX_FILE_GAIN_M)
  fileGain: number | null

  @IsOptional()
  @IsIn(['tiles', 'too-long'])
  demFailure: CheckSummary['demFailure']

  @IsOptional()
  @IsIn(['file', 'partial'])
  filled: CheckSummary['filled']
}

/** Stored as a plain object with every key present (null when absent), or null */
export function normalizeCheckSummary(s: CheckSummary | null | undefined): CheckSummary | null {
  if (!s) return null
  return {
    source: s.source,
    fileGain: typeof s.fileGain === 'number' ? Math.round(s.fileGain) : null,
    demFailure: s.demFailure ?? null,
    filled: s.filled ?? null,
  }
}
