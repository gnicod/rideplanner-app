// RidePlanner Ride's "What's new" (#/whats-new): the 3D world, indoor riding, races and the Ride
// app itself. Planner features go in config/changelog.ts, Ride features here.
//
// One file per entry in ./changelog/, named <date>-<nn>-<slug>.ts and exporting the entry as its
// default: add a new file in the same commit as the change, never edit a shared list (two
// releases adding entries no longer conflict). The list is the files sorted by name, newest
// first: the date, then <nn> for several on one day (the higher, the newer). Same rules as ever:
// one entry per rider-visible change; write for riders, not engineers; EN + FR + ES; ids unique
// and never reused (the unread dot compares the first id with the last one seen, under its own
// key, rideWhatsNewLastSeen).
//
// A feature still dark behind a flag ships its entry with `export const flag = '<name>'`: the
// entry shows only where the flag is on (?ff=<name>); drop the export when the flag goes live.

import type { ChangelogEntry } from '../config/changelog'
import { flagOn, type FlagName } from '../config/flags'

type EntryFile = { default: ChangelogEntry; flag?: FlagName }

const files = import.meta.glob<EntryFile>('./changelog/*.ts', { eager: true })

/** The entries of these files newest first, without those whose flag is off */
export function rideChangelog(list: Record<string, EntryFile>, on: (f: FlagName) => boolean = flagOn): ChangelogEntry[] {
  return Object.entries(list)
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .filter(([, m]) => !m.flag || on(m.flag))
    .map(([, m]) => m.default)
}

export const RIDE_CHANGELOG: ChangelogEntry[] = rideChangelog(files)
