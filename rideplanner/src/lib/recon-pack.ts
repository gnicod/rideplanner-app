// Recon pack: every stage of a multi-day route (or of a team pack) as a FIT course plus its
// printed roadbook, one stage after the other. Pure helpers here: names and labels. The run
// itself is in hooks/use-recon-pack.ts

import { dayFileStem } from './stage-fit'

/**
 * A team pack row's file name, in the same scheme as a day file (`Col du Glandon_D3_132km`):
 * the row name, its place in the pack, its km. One scheme, so a rider never gets two names
 * for the same stage
 */
export function packStageStem(rowName: string, index: number, total: number, distanceM: number): string {
  return dayFileStem(rowName, index + 1, total, distanceM)
}

/** What identifies a run: the file names it makes. A changed route (other names) starts afresh */
export function reconKey(stems: readonly string[]): string {
  return stems.join('\n')
}
