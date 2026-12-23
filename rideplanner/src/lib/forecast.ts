// Forecast at the rider's ETA: raw Open-Meteo values (temperature, rain) from the samples the
// wind fetch already makes. A sourced third-party forecast, never an estimate of ours: always
// shown with its source and fetch time, stale after 6 h, and never past the 7-day window.
// No rating, no warning: the numbers only
import type { TFunction } from 'i18next'

/** One Open-Meteo hourly series, as fetched for a sample along the route */
export interface HourlyForecast {
  /** Hour starts, epoch ms (UTC) */
  times: number[]
  temperature: (number | null)[]
  /** Precipitation probability, % */
  precipProb: (number | null)[]
  /** Precipitation in the hour, mm */
  precipMm: (number | null)[]
  /** When this series was fetched, epoch ms */
  fetchedAt: number
}

export interface ForecastSample {
  /** Metres along the route */
  distance: number
  hourly: HourlyForecast
}

export interface ForecastValue {
  temperature: number
  precipProb: number | null
  precipMm: number | null
}

/** The forecast shows only for a start within this many ms of now */
export const FORECAST_WINDOW_MS = 7 * 24 * 3600_000
/** A forecast fetched longer ago than this is flagged (amber stamp) */
export const FORECAST_STALE_MS = 6 * 3600_000
/** An ETA further than this from every hour of the nearest sample gets no value */
const MAX_HOUR_GAP_MS = 60 * 60_000

/** 'none': no start time set; 'closed': the start is more than 7 days away; 'open': forecast time */
export type ForecastWindow = 'none' | 'closed' | 'open'

export function forecastWindow(departure: Date | null, now: number): ForecastWindow {
  if (!departure) return 'none'
  return departure.getTime() - now > FORECAST_WINDOW_MS ? 'closed' : 'open'
}

export function isForecastStale(fetchedAt: number, now: number): boolean {
  return now - fetchedAt > FORECAST_STALE_MS
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/**
 * Open-Meteo's hourly block into a series. Times are unix seconds (timeformat=unixtime);
 * an ISO string without offset is read as UTC. Missing variables become nulls
 */
export function parseHourly(hourly: Record<string, unknown> | undefined, fetchedAt: number): HourlyForecast {
  const rawTimes = Array.isArray(hourly?.time) ? hourly.time as unknown[] : []
  const times = rawTimes.map((t) => (typeof t === 'number' ? t * 1000 : typeof t === 'string' ? Date.parse(/Z|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`) : NaN))
  const series = (key: string) => {
    const values = Array.isArray(hourly?.[key]) ? hourly[key] as unknown[] : []
    return times.map((_, i) => num(values[i]))
  }
  return {
    times,
    temperature: series('temperature_2m'),
    precipProb: series('precipitation_probability'),
    precipMm: series('precipitation'),
    fetchedAt,
  }
}

/**
 * The value at `distance` (route metres) and `eta`: the nearest sample along the route, then
 * its hour nearest to the ETA. null past the series (a later day) or without a temperature
 */
export function forecastAt(samples: readonly ForecastSample[], distance: number, eta: Date | null): ForecastValue | null {
  if (!eta || samples.length === 0) return null
  let best = samples[0]
  for (const s of samples) if (Math.abs(s.distance - distance) < Math.abs(best.distance - distance)) best = s
  const target = eta.getTime()
  const { times } = best.hourly
  let idx = -1
  let gap = Infinity
  for (let i = 0; i < times.length; i++) {
    // Open-Meteo stamps each value on the hour (rain: the hour before it): the nearest one
    const d = Math.abs(times[i] - target)
    if (d < gap) { gap = d; idx = i }
  }
  if (idx === -1 || gap > MAX_HOUR_GAP_MS) return null
  const temperature = best.hourly.temperature[idx]
  if (temperature === null) return null
  return { temperature, precipProb: best.hourly.precipProb[idx], precipMm: best.hourly.precipMm[idx] }
}

/** The oldest fetch time of the samples: the stamp never claims fresher data than it has */
export function fetchedAtOf(samples: readonly ForecastSample[]): number | null {
  if (samples.length === 0) return null
  return Math.min(...samples.map((s) => s.hourly.fetchedAt))
}

/** Parts of "12° · 40% rain · 1.2 mm": rounded temperature, probability, and mm when there is some */
export function forecastParts(v: ForecastValue): { temp: number; pop: number | null; mm: string | null } {
  return {
    temp: Math.round(v.temperature),
    pop: v.precipProb !== null ? Math.round(v.precipProb) : null,
    mm: v.precipMm !== null && v.precipMm >= 0.1 ? v.precipMm.toFixed(1) : null,
  }
}

/** "12° · 40% rain", plus "· 1.2 mm" when the model gives some rain; '' without a value */
export function forecastText(t: TFunction, value: ForecastValue | null): string {
  if (!value) return ''
  const { temp, pop, mm } = forecastParts(value)
  const head = pop !== null ? t('forecast.value', { temp, pop }) : t('forecast.valueTemp', { temp })
  return mm ? `${head} · ${t('forecast.mm', { mm })}` : head
}
