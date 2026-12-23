import type { ElevationPoint, StageSplit, WindPoint } from '../types'
import { bearingBetween } from '../utils/geo'
import { headwindFactor, rideTimes, secondsAtDistance, type Rider } from '../lib/ride-time'
import { clampStages, clockAtOnDays } from '../lib/stages'
import { parseHourly, type HourlyForecast } from '../lib/forecast'
import { multiPointUrl, parseMultiPoint, stageValues, type StagePoint, type StageValue } from '../lib/pack-forecast'

interface OpenMeteoHourly {
  time: number[]
  wind_speed_10m: number[]
  wind_direction_10m: number[]
  temperature_2m: number[]
  weather_code: number[]
  precipitation_probability?: (number | null)[]
  precipitation?: (number | null)[]
}

/**
 * A wind sample that also keeps the sample's whole hourly series (temperature, rain), so the
 * roadbook can read the forecast at each ETA without another call
 */
export interface ForecastPoint extends WindPoint {
  forecast: HourlyForecast
}

export function hasForecast(point: WindPoint): point is ForecastPoint {
  return 'forecast' in point && !!(point as ForecastPoint).forecast
}

async function fetchWindAtTime(
  lat: number,
  lng: number,
  time: Date,
): Promise<{ speed: number; direction: number; temperature: number; weatherCode: number; forecast: HourlyForecast }> {
  const dateStr = time.toISOString().slice(0, 10)
  const nextDate = new Date(time)
  nextDate.setDate(nextDate.getDate() + 1)
  const nextDateStr = nextDate.toISOString().slice(0, 10)

  // timeformat=unixtime returns absolute UTC epoch seconds, so closest-hour
  // matching below works regardless of the browser/location timezone. (With
  // timezone=auto the returned ISO strings have no offset and get parsed as
  // local time, selecting the wrong hour.)
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&hourly=wind_speed_10m,wind_direction_10m,temperature_2m,weather_code,precipitation_probability,precipitation&wind_speed_unit=kmh&timezone=GMT&timeformat=unixtime&start_date=${dateStr}&end_date=${nextDateStr}`

  const res = await fetch(url)
  if (!res.ok) throw new Error(`Open-Meteo error: ${res.status}`)
  const data: { hourly: OpenMeteoHourly } = await res.json()

  const { time: times, wind_speed_10m: speeds, wind_direction_10m: directions, temperature_2m: temps, weather_code: codes } = data.hourly

  // Find closest hour to arrival time
  const targetMs = time.getTime()
  let bestIdx = 0
  let bestDiff = Infinity
  for (let i = 0; i < times.length; i++) {
    const diff = Math.abs(times[i] * 1000 - targetMs)
    if (diff < bestDiff) { bestDiff = diff; bestIdx = i }
  }

  return {
    speed: speeds[bestIdx],
    direction: directions[bestIdx],
    temperature: temps[bestIdx],
    weatherCode: codes[bestIdx],
    // The whole series of this call: the roadbook picks the hour nearest each ETA
    forecast: parseHourly(data.hourly as unknown as Record<string, unknown>, Date.now()),
  }
}

export async function fetchWindForRoute(
  elevationData: ElevationPoint[],
  departureTime: Date,
  rider: Rider,
  stages: readonly StageSplit[] = [],
  sampleCount = 10,
): Promise<ForecastPoint[]> {
  if (elevationData.length < 2) return []

  // Arrival times in still air pick the forecast hour at each sample. The ETAs shown to the
  // rider then come from lib/ride-time with these winds applied. On a multi-day route each
  // sample is timed on its own day (that day's departure + riding time since its start),
  // so day 2 gets day 2's forecast, not the evening of day 1
  const cumulativeTimes = rideTimes(elevationData, rider)
  const totalDist = elevationData[elevationData.length - 1].distance
  const splits = clampStages(stages, totalDist)
  const secondsAt = (d: number) => secondsAtDistance(elevationData, cumulativeTimes, d)

  // Pick evenly spaced sample distances (skip exact endpoints to avoid boundary issues)
  const points: ForecastPoint[] = []
  const fetchPromises: Promise<void>[] = []

  const actualCount = Math.min(sampleCount, elevationData.length)
  const step = totalDist / (actualCount + 1)

  for (let s = 0; s < actualCount; s++) {
    const targetDist = step * (s + 1)

    // Find elevation index closest to targetDist
    let idx = 0
    let minDiff = Infinity
    for (let i = 0; i < elevationData.length; i++) {
      const diff = Math.abs(elevationData[i].distance - targetDist)
      if (diff < minDiff) { minDiff = diff; idx = i }
    }

    const pt = elevationData[idx]
    const arrivalTime = clockAtOnDays(splits, departureTime, secondsAt, pt.distance)
      ?? new Date(departureTime.getTime() + cumulativeTimes[idx] * 1000)

    // Route bearing at this point
    const nextIdx = Math.min(idx + 1, elevationData.length - 1)
    const prevIdx = Math.max(idx - 1, 0)
    const routeBearing = nextIdx !== prevIdx
      ? bearingBetween(elevationData[prevIdx].lat, elevationData[prevIdx].lng, elevationData[nextIdx].lat, elevationData[nextIdx].lng)
      : 0

    // Placeholder — filled in after fetch
    const slot: ForecastPoint = {
      lat: pt.lat,
      lng: pt.lng,
      distance: pt.distance,
      speed: 0,
      direction: 0,
      routeBearing,
      headwindFactor: 0,
      temperature: 0,
      weatherCode: 0,
      arrivalTime,
      forecast: parseHourly(undefined, 0),
    }
    points.push(slot)

    const i = s
    fetchPromises.push(
      fetchWindAtTime(pt.lat, pt.lng, arrivalTime).then(({ speed, direction, temperature, weatherCode, forecast }) => {
        points[i].speed = speed
        points[i].direction = direction
        points[i].temperature = temperature
        points[i].weatherCode = weatherCode
        points[i].forecast = forecast
        // Open-Meteo direction is where the wind comes FROM: +1 = pure headwind, -1 = tailwind
        points[i].headwindFactor = headwindFactor(routeBearing, direction)
      }),
    )
  }

  await Promise.all(fetchPromises)
  return points
}

/**
 * The team pack's forecast for one stage: ONE Open-Meteo call for all its points (start and
 * finish), each point's value at its own ETA. Throws on a failed call or an odd answer
 */
export async function fetchStageForecast(points: readonly StagePoint[]): Promise<StageValue[]> {
  if (points.length === 0) return []
  const res = await fetch(multiPointUrl(points))
  if (!res.ok) throw new Error(`Open-Meteo error: ${res.status}`)
  return stageValues(points, parseMultiPoint(await res.json(), points.length, Date.now()))
}
