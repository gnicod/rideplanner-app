// The rider's weather pick for the 3D world (Light › Weather, the Garage's default): Live, the
// real weather at the route (world-weather.ts), or one fixed weather. A fixed pick becomes a
// WeatherMood and goes through the world's setWeather, the path the live weather and the
// ?w3dweather= review override take, so every effect that follows the weather follows it. Pure.

import type { Season, SkyKind, WeatherMood } from '@terrae/engine/environment'

export type WeatherPick = 'live' | 'showers' | 'fronts' | SkyKind

export const WEATHER_PICKS: WeatherPick[] = ['live', 'fronts', 'showers', 'clear', 'partly', 'overcast', 'fog', 'rain', 'storm', 'snow']

/** The i18n key of a pick's label (world3d.weatherLive, world3d.weatherRain...) */
export const weatherKey = (p: WeatherPick): string => `world3d.weather${p[0].toUpperCase()}${p.slice(1)}`

/** A fixed weather as the world's mood: cloud, haze, precipitation, wet road and wind for that sky */
export function pickedMood(sky: SkyKind): WeatherMood {
  const cloud = sky === 'clear' ? 0.05 : sky === 'partly' ? 0.5 : 1
  const haze = sky === 'fog' ? 0.8 : sky === 'clear' ? 0.05 : 0.2
  const precip = sky === 'rain' ? 'rain' : sky === 'storm' ? 'thunder' : sky === 'snow' ? 'snow' : 'none'
  const windKmh = sky === 'storm' ? 40 : sky === 'rain' || sky === 'snow' ? 18 : sky === 'fog' ? 3 : 12
  return { sky, haze, cloud, precip, wet: sky === 'rain' || sky === 'storm', windKmh, windFromDeg: 250, night: false }
}

/** An optional simulated front. Distance, rather than a timer, keeps the
 * sky in sync with a paused ride and repeatable after a seek or restart.
 * A break in the rain lets the existing road wetness model dry the surface. */
export function passingShowers(distanceM: number): WeatherMood {
  const s = Math.max(0, Math.floor(distanceM / 25) * 25)
  const cycle = s % 6200
  const crest = cycle < 2800 ? 1250 : 3960
  const width = cycle < 2800 ? 450 : 235
  const offset = cycle - crest
  const u = Math.max(0, 1 - Math.max(0, Math.abs(offset) - width) / 765)
  const front = u * u * (3 - 2 * u)
  const sky = front === 1 ? 'rain' : front > .78 ? 'overcast' : front > .1 ? 'partly' : 'clear'
  const mood = pickedMood(sky)
  const phase = cycle * Math.PI * 2 / 6200
  const gust = Math.sin(phase * 8) * Math.sin(phase * 11)
  mood.cloud = .08 + .92 * front
  mood.haze = .05 + .23 * front
  mood.windKmh = Math.round(8 + 14 * front + (2 + 5 * front) * gust)
  mood.windFromDeg = Math.round(236 + 16 * Math.sin(phase * 2) + 10 * front)
  return mood
}

// Ride through valley fog, broken cloud and a passing storm, returning to
// clear air behind it. Terrain height changes what falls from the cloud.
// The progression follows distance, so a pause or seek cannot move it.
export function mountainFronts(distanceM:number, altitude:number, season:Season, latitude:number):WeatherMood {
  const d = Math.max(0, Math.floor(distanceM/25)*25)
  const cycle = Math.floor(d / 14400)
  const u = d % 14400
  const pulse = (centre:number, width:number) => {
    const k = Math.max(0,1-Math.abs(centre-u)/width)
    return k*k*(3-2*k)
  }
  const bank = pulse(1775,1600)
  const squall = pulse(6750+Math.sin(cycle*2.7)*1170,2900)
  const last = pulse(11475,1740)
  const cloud = Math.max(.39*bank,squall,last*.86)
  const tropical = Math.abs(latitude)<22
  const snowline = tropical ? 4100 : season==='winter' ? 350 : season==='summer' ? 2600 : 1550
  const snow = altitude >= snowline
  const mood = pickedMood(bank>.54 && altitude<1900 ? 'fog' :
    cloud>.65 && snow ? 'snow' : cloud>.92 ? 'storm' :
    cloud>.64 ? 'rain' : cloud>.47 ? 'overcast' : cloud>.08 ? 'partly' : 'clear')
  mood.haze = .05+.7*bank+.23*cloud
  mood.cloud = .07+.93*cloud
  mood.windKmh = Math.round(7+30*squall+10*last+4*Math.sin(d/297))
  mood.windFromDeg = Math.round(229+54*Math.sin(d/1410)+23*squall)
  return mood
}
