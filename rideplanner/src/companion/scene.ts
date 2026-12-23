import { SEASON_PICKS, type SeasonPick, TIME_PICKS, TIME_PICKS_V2, type TimePickV2 } from '@terrae/engine/environment'
import { WEATHER_PICKS, type WeatherPick } from '../lib/world3d/weather-pick'
import type { RaceViewMode } from '../lib/world3d/view-prefs'

export interface SceneState {
  weather: WeatherPick
  season: SeasonPick
  time: TimePickV2
  solar: number | null
  night: boolean
  live: boolean
  /** Road-race display mode; null outside a road race. */
  raceMode: RaceViewMode | null
}

export interface SceneControls {
  state: SceneState
  weather(value: WeatherPick): void
  season(value: SeasonPick): void
  time(value: TimePickV2): void
  solar(value: number): void
  raceMode(value: RaceViewMode): void
}

export type SceneKey = Exclude<keyof SceneState, 'night' | 'live'>

export function solarOptions(night: boolean) {
  return { min: night ? 0 : 300, max: night ? 1425 : 1200, step: 15 }
}

// Validate on the PC too. A scene can change while a command is in flight.
export function applyScene(controls: SceneControls, key: unknown, value: unknown) {
  const { night, live } = controls.state
  switch (key) {
    case 'weather': {
      const pick = WEATHER_PICKS.find(p => p === value)
      if (pick && (pick !== 'live' || live)) controls.weather(pick)
      break
    }
    case 'season': {
      const pick = SEASON_PICKS.find(p => p === value)
      if (pick) controls.season(pick)
      break
    }
    case 'time': {
      const pick = (night ? TIME_PICKS_V2 : TIME_PICKS).find(p => p === value)
      if (pick) controls.time(pick)
      break
    }
    case 'raceMode': {
      if (controls.state.raceMode && (value === 'tv' || value === 'data')) controls.raceMode(value)
      break
    }
    case 'solar': {
      const { min, max, step } = solarOptions(night)
      if (typeof value === 'number' && value >= min && value <= max && value % step === 0) controls.solar(value)
    }
  }
}
