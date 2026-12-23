/**
 * Weather along a route for the 3D world's sky (pure parts): where to sample, the Open-Meteo
 * request, and its answer reduced to what the world draws. Open-Meteo (https://open-meteo.com),
 * data CC BY 4.0; the free API is for non-commercial use.
 */

type LngLat = [number, number]

export const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast'
export const WEATHER_CREDIT = 'Weather data by Open-Meteo.com (CC BY 4.0)'
/** One sample about every this many metres along the route */
export const WEATHER_STEP_M = 10_000
/** Samples at most (Open-Meteo answers many locations in one call) */
export const MAX_WEATHER_SAMPLES = 40
/** How far back and ahead a time may be asked (Open-Meteo's forecast API window) */
export const PAST_DAYS = 90
export const AHEAD_DAYS = 15

const HOURLY = [
  'temperature_2m',
  'dew_point_2m',
  'cloud_cover',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high',
  'precipitation',
  'rain',
  'showers',
  'snowfall',
  'weather_code',
  'wind_speed_10m',
  'wind_direction_10m',
  'wind_gusts_10m',
  'visibility',
  'is_day',
] as const

export type PrecipType = 'none' | 'drizzle' | 'rain' | 'snow' | 'sleet' | 'freezing' | 'hail' | 'thunder'

export interface WeatherSample {
  /** Distance along the route, km */
  km: number
  lng: number
  lat: number
  tempC: number | null
  /** Cloud cover, % (total, low, mid, high) */
  cloudCover: number | null
  cloudLow: number | null
  cloudMid: number | null
  cloudHigh: number | null
  /** Estimated cloud base above the ground, m: 125 m per °C of dew-point spread */
  cloudBaseM: number | null
  /** Precipitation that hour, mm, its kind, and the snow part, cm */
  precipMm: number | null
  precipType: PrecipType
  snowfallCm: number | null
  /** WMO weather code */
  weatherCode: number | null
  windKmh: number | null
  /** Where the wind comes from, degrees */
  windFromDeg: number | null
  gustKmh: number | null
  /** Visibility, m (haze, mist and fog under ~1 km) */
  visibilityM: number | null
  isDay: boolean | null
}

export interface WorldWeather {
  v: 1
  credit: string
  /** The hour answered, ISO 8601 UTC */
  time: string
  samples: WeatherSample[]
}

const R = 6_371_000
function distM(a: LngLat, b: LngLat): number {
  const toRad = Math.PI / 180
  const dLat = (b[1] - a[1]) * toRad
  const dLng = (b[0] - a[0]) * toRad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Points along the line every `stepM` (both ends included), spaced wider when there would be more than `max` */
export function sampleAlong(
  line: LngLat[],
  stepM = WEATHER_STEP_M,
  max = MAX_WEATHER_SAMPLES,
): Array<{ km: number; p: LngLat }> {
  const cum = [0]
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + distM(line[i - 1], line[i]))
  const total = cum[cum.length - 1]
  const n = Math.min(max, Math.max(2, Math.ceil(total / stepM) + 1))
  const out: Array<{ km: number; p: LngLat }> = []
  let j = 0
  for (let k = 0; k < n; k++) {
    const d = n === 1 ? 0 : (total * k) / (n - 1)
    while (j + 1 < cum.length - 1 && cum[j + 1] < d) j++
    const seg = cum[j + 1] - cum[j]
    const t = seg > 0 ? Math.min(1, Math.max(0, (d - cum[j]) / seg)) : 0
    const a = line[j]
    const b = line[Math.min(j + 1, line.length - 1)]
    out.push({ km: Math.round(d / 100) / 10, p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] })
  }
  return out
}

/** The hour to ask (floored to the hour, UTC), or null when outside Open-Meteo's window */
export function weatherHour(time: Date, now = new Date()): Date | null {
  const t = new Date(Math.floor(time.getTime() / 3_600_000) * 3_600_000)
  if (t.getTime() < now.getTime() - PAST_DAYS * 86_400_000 || t.getTime() > now.getTime() + AHEAD_DAYS * 86_400_000)
    return null
  return t
}

/** The Open-Meteo request for the samples at one hour */
export function openMeteoUrl(points: LngLat[], hour: Date, base = OPEN_METEO_URL): string {
  const h = hour.toISOString().slice(0, 13) + ':00'
  const q = new URLSearchParams({
    latitude: points.map((p) => p[1].toFixed(4)).join(','),
    longitude: points.map((p) => p[0].toFixed(4)).join(','),
    hourly: HOURLY.join(','),
    wind_speed_unit: 'kmh',
    timezone: 'GMT',
    timeformat: 'unixtime',
    start_hour: h,
    end_hour: h,
  })
  return `${base}?${q.toString()}`
}

/** The kind of precipitation from the WMO code and the amounts */
export function precipTypeOf(code: number | null, rainMm: number, snowCm: number): PrecipType {
  if (code !== null) {
    if (code >= 95) return code >= 96 ? 'hail' : 'thunder'
    if (code === 56 || code === 57 || code === 66 || code === 67) return 'freezing'
    if (code >= 71 && code <= 77) return rainMm > 0.1 ? 'sleet' : 'snow'
    if (code === 85 || code === 86) return 'snow'
    if (code >= 51 && code <= 55) return 'drizzle'
    if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return snowCm > 0 ? 'sleet' : 'rain'
  }
  if (snowCm > 0) return rainMm > 0.1 ? 'sleet' : 'snow'
  if (rainMm > 0) return 'rain'
  return 'none'
}

type Hourly = Partial<Record<(typeof HOURLY)[number] | 'time', Array<number | null>>>

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** The Open-Meteo answer (one object, or an array for several locations) → samples */
export function parseOpenMeteo(json: unknown, samples: Array<{ km: number; p: LngLat }>): WeatherSample[] {
  const list = (Array.isArray(json) ? json : [json]) as Array<{ hourly?: Hourly }>
  return samples.map((s, i) => {
    const h = list[i]?.hourly ?? {}
    const at = (k: keyof Hourly) => num(h[k]?.[0])
    const t = at('temperature_2m')
    const td = at('dew_point_2m')
    const rain = (at('rain') ?? 0) + (at('showers') ?? 0)
    const snow = at('snowfall') ?? 0
    const code = at('weather_code')
    const isDay = at('is_day')
    return {
      km: s.km,
      lng: s.p[0],
      lat: s.p[1],
      tempC: t,
      cloudCover: at('cloud_cover'),
      cloudLow: at('cloud_cover_low'),
      cloudMid: at('cloud_cover_mid'),
      cloudHigh: at('cloud_cover_high'),
      cloudBaseM: t !== null && td !== null ? Math.max(0, Math.round((t - td) * 125)) : null,
      precipMm: at('precipitation'),
      precipType: precipTypeOf(code, rain, snow),
      snowfallCm: at('snowfall'),
      weatherCode: code,
      windKmh: at('wind_speed_10m'),
      windFromDeg: at('wind_direction_10m'),
      gustKmh: at('wind_gusts_10m'),
      visibilityM: at('visibility'),
      isDay: isDay === null ? null : isDay > 0,
    }
  })
}
