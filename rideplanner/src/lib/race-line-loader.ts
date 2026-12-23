// The bundled race lines (rideplanner/races/lines/*.gpx), each emitted as its own .gpx asset
// and fetched only when a race page's button asks for it (never precached by the service
// worker: its globPatterns leave .gpx out, so no rider downloads every race on install). The
// line is our own (scripts/build-race-line.mjs: local BRouter through the organiser's published
// towns, heights from the Terrarium DEM) and opens like a dropped GPX, never re-routed.

import { parseRaceParams, raceFileName, resolveRaceKey } from './race-lines'

const LINES = import.meta.glob('../../races/lines/*.gpx', { query: '?url', import: 'default', eager: true }) as Record<string, string>

/** Each race's source record (facts `official`): only that key of the facts file is bundled */
const SOURCES = import.meta.glob('../../races/facts/*.json', { eager: true, import: 'official' }) as Record<string, { kind?: string; file?: string; localFile?: string; route?: string; organiser?: string; page?: string } | undefined>

/**
 * The organiser, page and kind of a line built from the organiser's own route (an official GPX,
 * or the route it published on Strava); null for our routed fallback
 */
export function raceLineSource(lineKey: string): { organiser: string; page: string; kind: 'official-gpx' | 'organiser-strava' } | null {
  const o = SOURCES[`../../races/facts/${lineKey}.json`]
  if (!o?.organiser || !o.page || !(o.file || o.localFile)) return null
  return { organiser: o.organiser, page: o.kind === 'organiser-strava' && o.route ? o.route : o.page, kind: o.kind === 'organiser-strava' ? 'organiser-strava' : 'official-gpx' }
}

/** "il-lombardia-2026" for each bundled line */
export const RACE_LINE_KEYS: readonly string[] = Object.keys(LINES).map((p) => p.replace(/^.*\/([^/]+)\.gpx$/, '$1'))

/** The line key a page key asks for ("il-lombardia" -> the latest year we have), or null */
export function raceLineKey(key: string): string | null {
  return resolveRaceKey(key, RACE_LINE_KEYS)
}

/** The bundled line as a file, read like any dropped GPX (its name says it is a race line) */
export async function loadRaceFile(lineKey: string): Promise<File> {
  const url = LINES[`../../races/lines/${lineKey}.gpx`]
  if (!url) throw new Error(`No race line ${lineKey}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Race line ${lineKey}: HTTP ${res.status}`)
  const text = await res.text()
  return new File([text], raceFileName(lineKey), { type: 'application/gpx+xml' })
}

/**
 * A race page's button opened this tab: read at boot, before the plan draft would restore
 * (and route) the rider's last plan over the race line
 */
export const RACE_HANDOFF_AT_BOOT: boolean = typeof window !== 'undefined' && parseRaceParams(new URLSearchParams(window.location.search)) !== null
