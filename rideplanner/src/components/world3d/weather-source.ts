// Weather along the ride for the 3D world's sky: one ask through our backend (GET
// /world-weather, Open-Meteo, cached there 30 minutes) when the world opens, for the ride's
// time or now. "Auto (now)" re-asks every 30 minutes while the ride lasts. Any failure leaves
// the world on its picked light (never invented weather). Only the current distance is sampled locally.

import { corridorLine } from '@terrae/engine/landscape'
import { parseWorldWeather, weatherAt, weatherAlong, type WeatherMood, type WeatherSample, type WorldWeather } from '@terrae/engine/environment'

const TIMEOUT_MS = 20000
/** Auto (now): ask again this often */
export const WEATHER_REFRESH_MS = 30 * 60 * 1000

export interface WeatherSource {
  /** Resolves true once the first answer is in, false on failure */
  ready: Promise<boolean>
  /** The latest answer, null until it lands */
  weather(): WorldWeather | null
  /** The sample and its mood at a distance along the route, metres (null until the answer lands) */
  at(distanceM: number): { sample: WeatherSample; mood: WeatherMood } | null
  /** Stops the Auto (now) refresh */
  dispose(): void
}

export interface WeatherOptions {
  /** The ride's time; omitted = Auto (now), refreshed every 30 minutes */
  time?: Date
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  /** Test hook for the refresh timer */
  setIntervalImpl?: (fn: () => void, ms: number) => unknown
  clearIntervalImpl?: (id: unknown) => void
}

export function createWeatherSource(api: string, points: ReadonlyArray<{ lng: number; lat: number; distance: number }>, opts: WeatherOptions = {}): WeatherSource {
  const fetchImpl = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  let current: WorldWeather | null = null
  const encoded = points.length >= 2 ? corridorLine(points).encoded : ''
  const ask = async (): Promise<boolean> => {
    if (!encoded) return false
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
    const stop = () => ctrl.abort()
    opts.signal?.addEventListener('abort', stop)
    try {
      const q = new URLSearchParams({ line: encoded })
      if (opts.time && !Number.isNaN(opts.time.getTime())) q.set('time', opts.time.toISOString())
      const res = await fetchImpl(`${api}/world-weather?${q}`, { signal: ctrl.signal, credentials: 'omit' })
      if (!res.ok) return false
      const w = parseWorldWeather(await res.json())
      // A failed refresh keeps the last good answer
      if (w) current = w
      return !!w
    } catch {
      return false
    } finally {
      clearTimeout(timer)
      opts.signal?.removeEventListener('abort', stop)
    }
  }
  const ready = ask()
  const setI = opts.setIntervalImpl ?? ((fn: () => void, ms: number) => setInterval(fn, ms))
  const clearI = opts.clearIntervalImpl ?? ((id: unknown) => clearInterval(id as ReturnType<typeof setInterval>))
  const timer = opts.time ? null : setI(() => void ask(), WEATHER_REFRESH_MS)
  return {
    ready,
    weather: () => current,
    at(distanceM) {
      if (!current) return null
      const sample = weatherAt(current, distanceM)
      return { sample, mood: weatherAlong(current, distanceM) }
    },
    dispose() {
      if (timer !== null) clearI(timer)
    },
  }
}
