// The team pack's forecasts: temperature and rain at each stage's start and finish, for every
// stage at once ("Refresh forecasts" on /team). One Open-Meteo call per stage, every point of
// the stage in it (comma-separated latitude/longitude lists), never one call per ETA.
// Same rule as the roadbook: raw values, source + fetch time, amber after 6 h, nothing past
// 7 days. No rating, no warning
import type { ElevationPoint } from '../types'
import { rideTimes, type Rider } from './ride-time'
import {
  FORECAST_WINDOW_MS,
  forecastAt,
  parseHourly,
  type ForecastValue,
  type HourlyForecast,
} from './forecast'

/** A stage whose start is longer ago than this is over: no call, nothing shown */
export const STAGE_OVER_MS = 24 * 3600_000

/**
 * 'none': no start time in the file, or the stage is over; 'closed': more than 7 days out
 * ("Forecast opens 7 days before"); 'open': fetched on Refresh
 */
export type StageWindow = 'none' | 'closed' | 'open'

export function stageWindow(start: number | null, now: number): StageWindow {
  if (start === null || !Number.isFinite(start) || start < now - STAGE_OVER_MS) return 'none'
  return start - now > FORECAST_WINDOW_MS ? 'closed' : 'open'
}

/**
 * The start a stage's roadbook, ETAs and soigneur line run from, or null when it has none the
 * app can use: none typed on /team, none in the file, or a file time more than a day past (an
 * organiser's export time). A stage without one prints "No start set" and "—" for its times,
 * never a guessed clock
 */
export function usableStart(start: number | null, now: number): number | null {
  return stageWindow(start, now) === 'none' ? null : start
}

export interface StagePoint {
  key: 'start' | 'finish'
  lat: number
  lng: number
  /** When the rider is there, epoch ms */
  eta: number
}

/** The stage's start and finish, with the finish ETA from the ride-time model (still air) */
export function stagePoints(data: readonly ElevationPoint[], start: number, rider: Rider): StagePoint[] {
  if (data.length < 2) return []
  const times = rideTimes(data, rider)
  const first = data[0]
  const last = data[data.length - 1]
  return [
    { key: 'start', lat: first.lat, lng: first.lng, eta: start },
    { key: 'finish', lat: last.lat, lng: last.lng, eta: start + times[times.length - 1] * 1000 },
  ]
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/**
 * One Open-Meteo request for every point of a stage: the hours from the first ETA's day to
 * the day after the last one (UTC), unix times
 */
export function multiPointUrl(points: readonly StagePoint[]): string {
  const etas = points.map((p) => p.eta)
  const from = day(Math.min(...etas))
  const to = day(Math.max(...etas) + 24 * 3600_000)
  const lats = points.map((p) => p.lat.toFixed(4)).join(',')
  const lngs = points.map((p) => p.lng.toFixed(4)).join(',')
  return `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&hourly=temperature_2m,precipitation_probability,precipitation&timezone=GMT&timeformat=unixtime&start_date=${from}&end_date=${to}`
}

/**
 * The series of each point, in order. Open-Meteo answers a list for several locations and a
 * single object for one; anything else (a list of the wrong length) throws: a value is never
 * read off another point's series
 */
export function parseMultiPoint(json: unknown, count: number, fetchedAt: number): HourlyForecast[] {
  const list = Array.isArray(json) ? json : count === 1 && json && typeof json === 'object' ? [json] : null
  if (!list || list.length !== count) throw new Error('Open-Meteo: unexpected response')
  return list.map((entry) => {
    const hourly = entry && typeof entry === 'object' ? (entry as { hourly?: unknown }).hourly : undefined
    if (!hourly || typeof hourly !== 'object') throw new Error('Open-Meteo: no hourly data')
    return parseHourly(hourly as Record<string, unknown>, fetchedAt)
  })
}

export interface StageValue {
  key: 'start' | 'finish'
  eta: number
  /** null: no hour near that ETA in the series (blank, never a guess) */
  value: ForecastValue | null
}

/** Each point's value at its own ETA, from its own series */
export function stageValues(points: readonly StagePoint[], series: readonly HourlyForecast[]): StageValue[] {
  return points.map((p, i) => ({
    key: p.key,
    eta: p.eta,
    value: series[i] ? forecastAt([{ distance: 0, hourly: series[i] }], 0, new Date(p.eta)) : null,
  }))
}

/** Up to `limit` tasks at a time; resolves when all settled, in input order */
export async function settleLimited<T>(tasks: Array<() => Promise<T>>, limit: number): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length)
  let next = 0
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++
      try {
        results[i] = { status: 'fulfilled', value: await tasks[i]() }
      } catch (reason) {
        results[i] = { status: 'rejected', reason }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker))
  return results
}
