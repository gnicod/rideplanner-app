// The race landing (council 24, RL1): what "Open in RidePlanner" on a race page shows in the
// planner. The finale first: the final 20 km's per-km grades, its D+ and climbs, the road line
// from the race's road features, the line-change note and, only with the organiser's own
// timetable, the race-day wind. Pure and Node-safe (no TS parameter properties): the line
// builder writes the landing summary and the dated changes list with these same functions.
//
// Honesty rules (session 24 rulings): no gradient on a climb without a listed side (climb chips
// show name, km to go and summit only); the wind's valid hour comes only from the organiser's
// timetable, checked by Léa (no timetable: no wind row, never a picked hour); no model run.

import type { ElevationPoint } from '../types'
import type { KmBlock } from './climbs'
import { nextKmGrad } from './final-sectors'
import { gainBetween } from './stages'
import { FINALE_M, kmOf } from './race-lines'
import { bearingBetween } from '../utils/geo'
import { relationAtAngle, windAngle, type WindRelation } from './wind-class'
import { FORECAST_WINDOW_MS } from './forecast'
import type { RoadFeature, RoadFeatureSet, RoadFeatureType, RoadStretch } from './road-features'

// ── Race data the landing reads (facts JSON + the page data file)

/** A climb as the line builder lists it (facts `line.climbs`): its summit km on our line */
export interface RaceClimbRow {
  km: number
  name: string
  side?: { kind: string; country?: string }
  verified?: boolean
}

/**
 * The organiser's timetable (facts `timetable`): the only source of the wind's valid hour.
 * Empty (start null) until a sourced hour is entered and Léa has checked it
 */
export interface RaceTimetable {
  /** Start of the race (km 0) on race day, "HH:MM" local time, the timetable's middle schedule; null: none published */
  start: string | null
  /** The race's time zone ("Europe/Rome") */
  timeZone: string
  /** Where the hours were read (the organiser's timetable); null without one */
  source: { url: string; what: string } | null
  /** Léa's check ("Léa 2026-10-05"); null: not checked, so never used */
  checked: string | null
  /** The timetable's rows: place, organiser km from km 0, "HH:MM" (middle schedule) */
  rows: [string, number, string][]
}

/** One entry of a line's dated changes list (facts `changes`), appended by the builder when the GPX changes */
export interface RaceLineChange {
  /** YYYY-MM-DD the new line was built */
  date: string
  what: 'line'
  /** sha256 of the committed GPX */
  sha256: string
}

// ── Finale figures

/** The final 20 km as 20 one-km cells (fewer on a shorter line): each the grade of the km that starts there, as the FIT's "KM20 +x.x%" sectors and the final card read it */
export function finaleKmBlocks(data: readonly Pick<ElevationPoint, 'distance' | 'elevation'>[]): KmBlock[] {
  if (data.length < 2) return []
  const total = data[data.length - 1].distance
  const out: KmBlock[] = []
  for (let k = Math.floor(Math.min(FINALE_M, total) / 1000); k >= 1; k--) {
    const d = total - k * 1000
    const grad = nextKmGrad(data as ElevationPoint[], d)
    if (grad === null) continue
    out.push({ start: d / 1000, end: (d + 1000) / 1000, grad })
  }
  return out
}

/** Elevation of the line's point nearest a distance (m), rounded */
function elevationAt(data: readonly Pick<ElevationPoint, 'distance' | 'elevation'>[], m: number): number {
  let best = 0
  for (let i = 1; i < data.length; i++) if (Math.abs(data[i].distance - m) < Math.abs(data[best].distance - m)) best = i
  return Math.round(data[best].elevation)
}

export interface RaceClimbChip {
  name: string
  /** Km to go at the summit, one decimal (the card's rounding) */
  toGoKm: number
  /** Summit elevation on our line, m */
  elev: number
  /** Summit, m from the start (the chip zooms there) */
  atM: number
}

/** The race's climbs as chips: name, km to go at the summit, summit height. Never a length or a gradient */
export function raceClimbChips(data: readonly Pick<ElevationPoint, 'distance' | 'elevation'>[], climbs: readonly RaceClimbRow[]): RaceClimbChip[] {
  if (data.length < 2) return []
  const total = data[data.length - 1].distance
  return climbs
    .filter((c) => Number.isFinite(c.km) && c.km * 1000 <= total + 1)
    .map((c) => ({ name: c.name, toGoKm: kmOf(Math.max(0, total - c.km * 1000)), elev: elevationAt(data, c.km * 1000), atM: c.km * 1000 }))
}

/** "D+ 507 m · 2 climbs · last summit 5.5 km to go": the final 20 km's D+ (the page's final20Gain) and its climbs */
export function finaleFigures(data: readonly ElevationPoint[], climbs: readonly RaceClimbRow[]): { gain: number; count: number; lastToGoKm: number | null } | null {
  if (data.length < 2) return null
  const total = data[data.length - 1].distance
  const from = Math.max(0, total - FINALE_M)
  const inside = climbs.filter((c) => c.km * 1000 >= from && c.km * 1000 <= total + 1).sort((a, b) => a.km - b.km)
  const last = inside[inside.length - 1]
  return { gain: gainBetween(data, from, total), count: inside.length, lastToGoKm: last ? kmOf(Math.max(0, total - last.km * 1000)) : null }
}

/** No climb of this race has a listed side (Italy today): the climb chips carry `race.noSides` once */
export const noListedSides = (climbs: readonly RaceClimbRow[]): boolean =>
  climbs.length > 0 && climbs.every((c) => !c.side || c.side.kind === 'noSides')

// ── Road line (from the race's road features, built offline: races/landing/<key>.json)

/** The finale road line's groups, in the order the line reads them */
export const ROAD_COUNT_GROUPS: readonly (readonly [string, readonly RoadFeatureType[]])[] = [
  ['bend', ['bend', 'bendAfterDescent']],
  ['roundabout', ['roundabout', 'miniRoundabout']],
  ['tunnel', ['tunnel']],
  ['bridge', ['bridge']],
  ['levelCrossing', ['levelCrossing']],
  ['chicane', ['chicane']],
  ['bump', ['bump']],
  ['island', ['island', 'refuge']],
  ['roadChange', ['roadChange']],
  ['surfaceChange', ['surfaceChange']],
]

/**
 * One listed road feature the planner exports (council 22, RF2: roadbook row, FIT course point):
 * the features file's own fields, km to the metre (`atM` on the Check card's distances)
 */
export type RaceRoadPoint = Pick<RoadFeature, 'type' | 'atM' | 'lat' | 'lng' | 'facts' | 'source'>

/** The road part of a line's landing file: the final 20 km's counts and the listed total */
export interface RaceLandingRoad {
  /** Counts in the final 20 km by group (ROAD_COUNT_GROUPS order), listed features only, zero groups left out */
  finale: [string, number][]
  /** Every listed feature of the line (the race page's "All N points") */
  listed: number
  /** OSM data date of the features */
  osmBase: string | null
  /** Line length on the card's distances (m): "km to go" for the rows */
  totalM: number
  /** The race page's palette: every listed feature in the final 20 km, km order (the counts above count these) */
  points: RaceRoadPoint[]
  /** Summits topping in the final 20 km (their last-km blocks), km order */
  summits: { name: string; atM: number; eleM: number }[]
  /** The finish run-in block's facts */
  finish: RoadFeatureSet['finish']
  /** "Not mapped here": coverage gaps overlapping the final 20 km, clipped to it */
  gaps: RoadStretch[]
}

/**
 * The landing's own file per line (races/landing/<key>.json), written by the line builder
 * (`--landing`): the few facts the planner shows, so the app never bundles the facts or the
 * road features (hundreds of KB). A test holds it equal to what the builder writes from them
 */
export interface RaceLandingFile {
  key: string
  /** Race day, YYYY-MM-DD (the page data's startDate); null when it has none */
  date: string | null
  climbs: RaceClimbRow[]
  timetable: RaceTimetable | null
  changes: RaceLineChange[]
  /** Null while the race has no road features */
  road: RaceLandingRoad | null
}

/**
 * The road part from the road features and the list rule the page uses (`listed`:
 * listedFeatures of the set, passed in so this file stays free of the detectors)
 */
export function landingRoad(
  set: Pick<RoadFeatureSet, 'totalM' | 'osmBase' | 'summits' | 'finish' | 'gaps'>,
  listed: readonly RaceRoadPoint[],
): RaceLandingRoad {
  const from = set.totalM - FINALE_M
  const finale: [string, number][] = []
  for (const [group, types] of ROAD_COUNT_GROUPS) {
    const n = listed.filter((f) => f.atM >= from && types.includes(f.type)).length
    if (n > 0) finale.push([group, n])
  }
  const points = listed
    .filter((f) => f.atM >= from)
    .map(({ type, atM, lat, lng, facts, source }) => ({ type, atM, lat, lng, facts, source }))
    .sort((a, b) => a.atM - b.atM)
  return {
    finale,
    listed: listed.length,
    osmBase: set.osmBase ?? null,
    totalM: set.totalM,
    points,
    summits: set.summits.filter((s) => s.atM >= from).map(({ name, atM, eleM }) => ({ name, atM, eleM })),
    finish: set.finish,
    gaps: set.gaps.filter((g) => g.toM > from).map((g) => ({ fromM: Math.max(g.fromM, from), toM: g.toM })),
  }
}

/** The landing file from the facts, the page's date and the road part (null without road features) */
export function landingFile(
  key: string,
  date: string | null,
  facts: { line?: { climbs?: RaceClimbRow[] }; timetable?: RaceTimetable; changes?: RaceLineChange[] },
  road: RaceLandingRoad | null,
): RaceLandingFile {
  return {
    key,
    date,
    climbs: (facts.line?.climbs ?? []).map((c) => ({ km: c.km, name: c.name, ...(c.side ? { side: c.side } : {}) })),
    timetable: facts.timetable ?? null,
    changes: facts.changes ?? [],
    road,
  }
}

/** The page data file's race day (`startDate: '2026-10-10'`), read as text by the Node builder */
export function startDateOf(dataSource: string): string | null {
  const m = /\bstartDate:\s*'(\d{4}-\d{2}-\d{2})'/.exec(dataSource)
  return m ? m[1] : null
}

// ── Line changes

/** The changes list with this build's GPX in it: a new dated entry only when the GPX differs from the last one */
export function withLineChange(changes: readonly RaceLineChange[] | undefined, sha256: string, date: string): RaceLineChange[] {
  const list = [...(changes ?? [])]
  if (list[list.length - 1]?.sha256 !== sha256) list.push({ date, what: 'line', sha256 })
  return list
}

/** What this device saw of a race line last time: the line's hash and the day */
export interface RaceLineSeen {
  sha256: string
  date: string
}

/**
 * "Changed since {date}: the line": the date of this device's last visit when the line has
 * changed since (a newer entry in the changes list); null on a first visit or an unchanged line
 */
export function lineChangedSince(changes: readonly RaceLineChange[] | undefined, seen: RaceLineSeen | null): string | null {
  const latest = changes?.[changes.length - 1]
  if (!latest || !seen || seen.sha256 === latest.sha256) return null
  return seen.date
}

// ── Race-day wind (only with the organiser's timetable)

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/

const minutesOf = (hhmm: string): number => {
  const m = HHMM.exec(hhmm)
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN
}

/** The timetable when it can give the wind's hour: a start hour, a source, Léa's check and rows with hours. Else null: no wind row */
export function usableTimetable(t: RaceTimetable | null | undefined): (RaceTimetable & { start: string; source: { url: string; what: string } }) | null {
  if (!t || !t.start || !HHMM.test(t.start) || !t.source || !/^https:\/\//.test(t.source.url) || !t.checked?.trim()) return null
  if (!t.timeZone || !Array.isArray(t.rows) || t.rows.length === 0) return null
  if (t.rows.some((r) => !Array.isArray(r) || !Number.isFinite(r[1]) || !HHMM.test(r[2]))) return null
  try {
    new Intl.DateTimeFormat('en', { timeZone: t.timeZone })
  } catch {
    return null
  }
  return t as RaceTimetable & { start: string; source: { url: string; what: string } }
}

/** Offset of a time zone from UTC at an instant, ms */
function zoneOffsetMs(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(at))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - Math.floor(at / 1000) * 1000
}

/** "2026-10-10" + minutes after local midnight in a zone -> epoch ms */
export function zonedTime(date: string, minutes: number, timeZone: string): number {
  const [y, m, d] = date.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d, 0, 0) + minutes * 60_000
  const first = guess - zoneOffsetMs(guess, timeZone)
  return guess - zoneOffsetMs(first, timeZone)
}

/**
 * When the race passes a point of our line, from the organiser's timetable: our km scaled to
 * the organiser's (our line is measured, theirs is announced), then the timetable's hours read
 * between rows (km 0 is the start hour). Epoch ms
 */
export function timetableEta(t: RaceTimetable & { start: string }, date: string, ourM: number, ourTotalM: number): number {
  const rows = [...t.rows].sort((a, b) => a[1] - b[1])
  const orgTotal = rows[rows.length - 1][1]
  const km = ourTotalM > 0 ? (ourM / ourTotalM) * orgTotal : 0
  const start = minutesOf(t.start)
  // Hours after midnight can pass 24:00 only in a timetable that crosses midnight: never a race
  const points: [number, number][] = [[0, start], ...rows.map((r) => [r[1], minutesOf(r[2])] as [number, number])]
  let minutes = points[points.length - 1][1]
  for (let i = 1; i < points.length; i++) {
    const [k0, m0] = points[i - 1]
    const [k1, m1] = points[i]
    if (km <= k1) {
      minutes = k1 > k0 ? m0 + ((km - k0) / (k1 - k0)) * (m1 - m0) : m1
      break
    }
  }
  return zonedTime(date, minutes, t.timeZone)
}

/** The race is within the forecast's 7 days and not over (a day after the start) */
export function raceWindOpen(startMs: number, now: number): boolean {
  return startMs - now <= FORECAST_WINDOW_MS && now < startMs + 24 * 3600_000
}

export interface WindSection {
  /** A final climb (its name) or the run-in */
  label: { kind: 'climb'; name: string } | { kind: 'runIn' }
  fromM: number
  toM: number
}

/** A climb section without a detected foot starts this far before its summit */
const CLIMB_FALLBACK_M = 3000
/** A run-in shorter than this gets no wind line */
const RUN_IN_MIN_M = 500

/**
 * The wind's sections: each race climb topping out in the final 20 km (from its foot on the
 * profile, else 3 km before the top, to the top), then the run-in from the last top to the line
 */
export function windSections(
  data: readonly Pick<ElevationPoint, 'distance'>[],
  climbs: readonly RaceClimbRow[],
  feet: readonly { startDist: number; endDist: number }[] = [],
): WindSection[] {
  if (data.length < 2) return []
  const total = data[data.length - 1].distance
  const from = Math.max(0, total - FINALE_M)
  const out: WindSection[] = []
  let prev = from
  for (const c of [...climbs].sort((a, b) => a.km - b.km)) {
    const top = c.km * 1000
    if (top < from || top > total) continue
    const foot = feet.find((f) => Math.abs(f.endDist - top) <= 500)
    const start = Math.max(prev, foot ? foot.startDist : top - CLIMB_FALLBACK_M)
    if (top - start < RUN_IN_MIN_M) continue
    out.push({ label: { kind: 'climb', name: c.name }, fromM: start, toM: top })
    prev = top
  }
  if (total - prev >= RUN_IN_MIN_M) out.push({ label: { kind: 'runIn' }, fromM: prev, toM: total })
  return out
}

/** The point of a section the forecast is read at (its middle) */
export function sectionMid(data: readonly Pick<ElevationPoint, 'distance' | 'lat' | 'lng'>[], s: WindSection): { lat: number; lng: number; atM: number } {
  const atM = (s.fromM + s.toM) / 2
  let best = 0
  for (let i = 1; i < data.length; i++) if (Math.abs(data[i].distance - atM) < Math.abs(data[best].distance - atM)) best = i
  return { lat: data[best].lat, lng: data[best].lng, atM }
}

/**
 * Head, tail or cross over a section for a wind from `windFrom` (°): the relation of each piece
 * of road (the one classification, lib/wind-class), the one that covers the most distance
 */
export function sectionRelation(data: readonly Pick<ElevationPoint, 'distance' | 'lat' | 'lng'>[], s: WindSection, windFrom: number): WindRelation {
  const metres: Record<WindRelation, number> = { head: 0, tail: 0, cross: 0 }
  for (let i = 1; i < data.length; i++) {
    const a = data[i - 1]
    const b = data[i]
    if (b.distance <= s.fromM || a.distance >= s.toM) continue
    const len = Math.min(b.distance, s.toM) - Math.max(a.distance, s.fromM)
    if (len <= 0) continue
    metres[relationAtAngle(windAngle(bearingBetween(a.lat, a.lng, b.lat, b.lng), windFrom))] += len
  }
  return (Object.keys(metres) as WindRelation[]).reduce((best, k) => (metres[k] > metres[best] ? k : best), 'head' as WindRelation)
}

/** One Open-Meteo call for every section (best_match, the default model), wind at 10 m in km/h, unix times */
export function raceWindUrl(points: readonly { lat: number; lng: number; eta: number }[]): string {
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  const etas = points.map((p) => p.eta)
  const lats = points.map((p) => p.lat.toFixed(4)).join(',')
  const lngs = points.map((p) => p.lng.toFixed(4)).join(',')
  return `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&hourly=wind_speed_10m,wind_direction_10m&models=best_match&wind_speed_unit=kmh&timezone=GMT&timeformat=unixtime&start_date=${day(Math.min(...etas))}&end_date=${day(Math.max(...etas))}`
}

/** An hour further than this from the ETA gives no value */
const MAX_HOUR_GAP_MS = 60 * 60_000

/**
 * Each point's wind at its own ETA (the forecast hour nearest it), from its own series. A list
 * of the wrong length throws (a value is never read off another point's series); a point with
 * no hour near its ETA, or a missing value, gives null
 */
export function parseRaceWind(json: unknown, etas: readonly number[]): ({ kmh: number; from: number; hour: number } | null)[] {
  const list = Array.isArray(json) ? json : etas.length === 1 && json && typeof json === 'object' ? [json] : null
  if (!list || list.length !== etas.length) throw new Error('Open-Meteo: unexpected response')
  return list.map((entry, i) => {
    const h = (entry as { hourly?: { time?: unknown; wind_speed_10m?: unknown; wind_direction_10m?: unknown } } | null)?.hourly
    const times = Array.isArray(h?.time) ? (h.time as unknown[]) : []
    const speeds = Array.isArray(h?.wind_speed_10m) ? (h.wind_speed_10m as unknown[]) : []
    const dirs = Array.isArray(h?.wind_direction_10m) ? (h.wind_direction_10m as unknown[]) : []
    let best = -1
    for (let k = 0; k < times.length; k++) {
      const tk = Number(times[k]) * 1000
      if (!Number.isFinite(tk)) continue
      if (best < 0 || Math.abs(tk - etas[i]) < Math.abs(Number(times[best]) * 1000 - etas[i])) best = k
    }
    if (best < 0 || Math.abs(Number(times[best]) * 1000 - etas[i]) > MAX_HOUR_GAP_MS) return null
    const kmh = speeds[best]
    const from = dirs[best]
    if (typeof kmh !== 'number' || !Number.isFinite(kmh) || typeof from !== 'number' || !Number.isFinite(from)) return null
    return { kmh, from, hour: Number(times[best]) * 1000 }
  })
}
