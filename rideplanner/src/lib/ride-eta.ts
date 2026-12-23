import type { ElevationPoint } from '../types'
import { rideTimes, type Rider, type WindSample } from './ride-time'

/** Hour used when the rider has not picked a departure time */
export const DEFAULT_DEPARTURE_HOUR = 8

/**
 * Default departure: the next 08:00. Riders mostly plan the day before, so "now" would
 * put a 13:00 planning session's shop checks in the evening. Today 08:00 if it's still
 * before that, otherwise tomorrow 08:00
 */
export function defaultDeparture(now: Date = new Date()): Date {
  const d = new Date(now)
  d.setHours(DEFAULT_DEPARTURE_HOUR, 0, 0, 0)
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1)
  return d
}

/** Same day as `base`, at hour:minute */
export function atClock(base: Date, hour: number, minute = 0): Date {
  const d = new Date(base)
  d.setHours(hour, minute, 0, 0)
  return d
}

// One cache entry per profile, rider and wind: the time stat, the profile readout and every
// PoiItem row share it, so a long route's power model runs once and each lookup is a
// binary search
let cache: { data: ElevationPoint[]; key: string; wind: readonly WindSample[] | null; times: number[] } | null = null

/** Cumulative riding seconds along the profile (lib/ride-time), memoised on the references */
export function cumulativeTimesFor(data: ElevationPoint[], rider: Rider, wind: readonly WindSample[] | null = null): number[] {
  const key = `${rider.ftpWkg}:${rider.weightKg}:${rider.ftpFraction}:${rider.cda}`
  if (cache && cache.data === data && cache.key === key && cache.wind === wind) return cache.times
  const times = rideTimes(data, rider, wind)
  cache = { data, key, wind, times }
  return times
}

const pad2 = (n: number) => String(n).padStart(2, '0')

/**
 * Clock time, always 24 h ("14:05"), whatever the browser locale (hourCycle h23, never
 * "2:05 PM" or "24:05"). Riders and staff read the same times on the plan, the wind
 * timeline, /team and paper: one clock, so a screen and a sheet never disagree
 */
export function formatClock(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

/** Short weekday + clock (e.g. "Mon 08:00"): shop hours depend on the day */
export function formatDayClock(date: Date): string {
  return `${date.toLocaleDateString([], { weekday: 'short' })} ${formatClock(date)}`
}

/**
 * Clock time on paper: always 24 h ("14:05"), whatever the locale. A printed sheet is read
 * on a top tube and photocopied for a team: "02:05 PM" is wider, wraps in a narrow column
 * and is one more thing to misread. Same as formatClock since the screen went 24 h too
 */
export function formatPrintClock(date: Date): string {
  return formatClock(date)
}

/** Short weekday (the language's) + 24 h clock, for paper ("Thu 09:00") */
export function formatPrintDayClock(date: Date, locale?: string): string {
  return `${date.toLocaleDateString(locale ?? [], { weekday: 'short' })} ${formatPrintClock(date)}`
}

/** Short weekday, day and month (the language's) + 24 h clock, for a list of days on paper ("Thu, Oct 2 09:00") */
export function formatPrintDateClock(date: Date, locale?: string): string {
  return `${date.toLocaleDateString(locale ?? [], { weekday: 'short', day: 'numeric', month: 'short' })} ${formatPrintClock(date)}`
}
