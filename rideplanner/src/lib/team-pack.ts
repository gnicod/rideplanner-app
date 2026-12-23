// Team pack: several course files imported at once (one per stage or per rider group),
// kept as a list next to the map instead of loading them all on it. Pure helpers here:
// naming, ordering, reordering and the zip entry names

import type { ElevationPoint } from '../types'
import { haversineDistance } from './geo'

/** Longest row name the pack keeps (a FIT course name is cut on the device anyway) */
export const TEAM_PACK_NAME_MAX = 60
/** Longest file name inside the zip, before the order prefix and `.fit` */
const ENTRY_NAME_MAX = 80

export interface PackOrderKey {
  /** File name as picked, for the fallback order */
  fileName: string
  /** First timestamp in the file (ms since the Unix epoch), when it has one */
  startTime: number | null
}

/** Whether the import accepts this file (GPX or FIT, by extension like the file picker) */
export function isCourseFile(name: string): boolean {
  const lower = name.toLowerCase()
  return lower.endsWith('.gpx') || lower.endsWith('.fit')
}

/** The row's default name: the file name without its extension ("Stage 1 - Nice.gpx" -> "Stage 1 - Nice") */
export function nameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^./\\]+$/, '').trim()
  return (base || fileName).slice(0, TEAM_PACK_NAME_MAX)
}

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

/**
 * Pack order: files with a start date first, oldest first; then the rest by file name,
 * with numbers compared as numbers ("Stage 2" before "Stage 10"). Stable, returns a copy
 */
export function orderPack<T extends PackOrderKey>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const ta = a.startTime
    const tb = b.startTime
    if (ta !== null && tb !== null && ta !== tb) return ta - tb
    if (ta !== null && tb === null) return -1
    if (ta === null && tb !== null) return 1
    return byName(a.fileName, b.fileName)
  })
}

/** Move one row from `from` to `to` (drag and drop, or the up and down buttons). Returns a copy */
export function moveRow<T>(rows: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= rows.length || to < 0 || to >= rows.length) return [...rows]
  const next = [...rows]
  const [row] = next.splice(from, 1)
  next.splice(to, 0, row)
  return next
}

/**
 * The file name inside the zip: order prefix, then the row name made safe for every file
 * system (safeFileStem): `01 Stage 1 - Nice.fit`, `02 Étape 2 - Col d'Èze.fit`
 */
export function zipEntryName(index: number, total: number, name: string): string {
  const width = Math.max(2, String(total).length)
  const prefix = String(index + 1).padStart(width, '0')
  return `${prefix} ${safeFileStem(name) || 'Route'}.fit`
}

/**
 * A name made safe for every file system (no path separators, reserved or control
 * characters), NFC, at most `max` code points, no trailing dot or space. Accents and other
 * UTF-8 stay. Empty when nothing is left
 */
export function safeFileStem(name: string, max = ENTRY_NAME_MAX): string {
  return Array.from(
    name
      .normalize('NFC')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, max)
    .join('')
    .replace(/[. ]+$/, '')
}

/** The start a row's times follow: the one typed on /team, else the file's own */
export function effectiveStart(row: { startTime: number | null; startOverride?: number | null }): number | null {
  return typeof row.startOverride === 'number' ? row.startOverride : row.startTime
}

/**
 * The start for a clock typed in the row's time field ("11:00"). The date stays the row's
 * (its typed start, else its file's) while that day is today or later. A file dated in the
 * past (an organiser's export time) or no date at all: the next time that clock comes round,
 * today or tomorrow. null for a clock that doesn't read as HH:MM
 */
export function startAtClock(
  row: { startTime: number | null; startOverride?: number | null },
  clock: string,
  now: number = Date.now(),
): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(clock)
  if (!m) return null
  const hour = Number(m[1])
  const minute = Number(m[2])
  if (hour > 23 || minute > 59) return null
  const base = effectiveStart(row)
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  if (base !== null) {
    const day = new Date(base)
    day.setHours(0, 0, 0, 0)
    if (day.getTime() >= today.getTime()) {
      day.setHours(hour, minute, 0, 0)
      return day.getTime()
    }
  }
  const next = new Date(now)
  next.setHours(hour, minute, 0, 0)
  if (next.getTime() <= now) next.setDate(next.getDate() + 1)
  return next.getTime()
}

/** `09:05` for a time field's value (local time) */
export function clockOf(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * Safari (macOS and iOS), whose `window.print()` returns before the print dialog closes,
 * so the Print all queue can skip sheets there. Chrome, Edge, Firefox and Android
 * browsers also say "Safari" in their user agent, hence the exclusions
 */
export function isSafariUserAgent(ua: string): boolean {
  return /safari/i.test(ua) && !/chrome|chromium|crios|fxios|edg|opr|android/i.test(ua)
}

/**
 * A stage's profile for the map and its roadbook: the file's own, or, when the file carried
 * no profile at all, a flat 0 m line along its coordinates. A flat line is how a file without
 * altitude already reads (the chart and the sheet say "No elevation data"), and the roadbook
 * then has the distances, times and map it needs to print instead of waiting for a profile
 */
export function stageProfile(coordinates: readonly [number, number][], elevationData: ElevationPoint[]): ElevationPoint[] {
  if (elevationData.length >= 2 || coordinates.length < 2) return elevationData
  let distance = 0
  return coordinates.map(([lng, lat], i) => {
    if (i > 0) distance += haversineDistance(coordinates[i - 1], [lng, lat])
    return { distance, elevation: 0, lat, lng }
  })
}
