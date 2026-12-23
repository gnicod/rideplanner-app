import * as crypto from 'crypto'
import { BadGatewayException, BadRequestException, Injectable, OnModuleDestroy } from '@nestjs/common'
import { JsonCache } from '../shared/cache/json-cache'
import { USER_AGENT_HEADERS } from '../shared/http/user-agent'
import {
  openMeteoUrl,
  parseOpenMeteo,
  sampleAlong,
  WEATHER_CREDIT,
  weatherHour,
  type WorldWeather,
} from './world-weather'

type LngLat = [number, number]

/** Weather changes: answers are kept 30 minutes */
export const WEATHER_TTL_S = 30 * 60
const FETCH_TIMEOUT_MS = 15_000
const CACHE_VERSION = 1

export type JsonFetcher = (url: string) => Promise<unknown>

export const httpJsonFetcher: JsonFetcher = async (url) => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS)
  try {
    const res = await fetch(url, { headers: USER_AGENT_HEADERS, signal: ctrl.signal })
    if (!res.ok) throw new Error(`Open-Meteo: HTTP ${res.status}`)
    return (await res.json()) as unknown
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Current or forecast weather sampled every ~10 km along a route, for the 3D world's sky
 * (clouds, rain or snow, wind, haze, day/night). One Open-Meteo call per route and hour,
 * cached 30 minutes by the sampled points and the hour
 */
@Injectable()
export class WorldWeatherService implements OnModuleDestroy {
  private readonly cache = new JsonCache<WorldWeather>(WorldWeatherService.name, WEATHER_TTL_S, 64)
  fetchJson: JsonFetcher = httpJsonFetcher

  onModuleDestroy() {
    this.cache.close()
  }

  along(line: LngLat[], time: Date, now = new Date()): Promise<WorldWeather> {
    const hour = weatherHour(time, now)
    if (!hour) throw new BadRequestException('time must be within 90 days back and 15 days ahead')
    const samples = sampleAlong(line)
    const key = crypto.createHash('sha1')
    key.update(`${CACHE_VERSION}|${hour.toISOString()}|`)
    for (const s of samples) key.update(`${s.p[0].toFixed(2)},${s.p[1].toFixed(2)};`)
    return this.cache.get(`world-weather:v${CACHE_VERSION}:${key.digest('hex')}`, async () => {
      let json: unknown
      try {
        json = await this.fetchJson(
          openMeteoUrl(
            samples.map((s) => s.p),
            hour,
          ),
        )
      } catch (err) {
        throw new BadGatewayException(`weather unavailable: ${(err as Error).message}`)
      }
      return { v: 1, credit: WEATHER_CREDIT, time: hour.toISOString(), samples: parseOpenMeteo(json, samples) }
    })
  }
}
