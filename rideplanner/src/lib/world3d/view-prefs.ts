// The 3D view's remembered light, weather and TV camera picks (per device): read by the view (World3dView) and set
// there or in the Ride app's Garage as the default for the next ride.

import { SEASON_PICKS, type SeasonPick, TIME_PICKS_V2, type TimePickV2 } from '@terrae/engine/environment'
import { WEATHER_PICKS, type WeatherPick } from './weather-pick'
import { DEFAULT_TV_PICK, TV_PICKS, type TvPick } from './tv-director'
export {
  DEFAULT_WORLD_THEME,
  THEME_KEY,
  WORLD_THEMES,
  isWorldTheme,
  parseThemeParam,
  readThemePick,
  themeKey,
  writeThemePick,
  type WorldTheme,
} from '@terrae/engine/environment'

export const SEASON_KEY = 'rideplanner:world3d-season'
export const TIME_KEY = 'rideplanner:world3d-time'
export const WEATHER_KEY = 'rideplanner:world3d-weather'
export const TV_KEY = 'rideplanner:world3d-tv'
export const RACE_BROADCAST_KEY = 'rideplanner:race-broadcast'
export const RACE_VIEW_MODE_KEY = 'rideplanner:race-view-mode'
export type RaceViewMode = 'tv' | 'data'

function read<T extends string>(storage: Pick<Storage, 'getItem'> | null, key: string, picks: readonly T[], fallback = 'auto' as T): T {
  try {
    const v = storage?.getItem(key) ?? null
    return (picks as readonly string[]).includes(v ?? '') ? (v as T) : fallback
  } catch {
    return fallback
  }
}

function write(storage: Pick<Storage, 'setItem'> | null, key: string, v: string): void {
  try {
    storage?.setItem(key, v)
  } catch {
    // Blocked storage: the pick holds for this visit only
  }
}

export const readSeasonPick = (s: Pick<Storage, 'getItem'> | null): SeasonPick => read(s, SEASON_KEY, SEASON_PICKS)
export const readTimePick = (s: Pick<Storage, 'getItem'> | null): TimePickV2 => read(s, TIME_KEY, TIME_PICKS_V2)
export const writeSeasonPick = (s: Pick<Storage, 'setItem'> | null, p: SeasonPick): void => write(s, SEASON_KEY, p)
export const writeTimePick = (s: Pick<Storage, 'setItem'> | null, p: TimePickV2): void => write(s, TIME_KEY, p)
export const readWeatherPick = (s: Pick<Storage, 'getItem'> | null, fallback: WeatherPick = 'live'): WeatherPick => read(s, WEATHER_KEY, WEATHER_PICKS, fallback)
export const writeWeatherPick = (s: Pick<Storage, 'setItem'> | null, p: WeatherPick): void => write(s, WEATHER_KEY, p)
export const readTvPick = (s: Pick<Storage, 'getItem'> | null): TvPick => read(s, TV_KEY, TV_PICKS, DEFAULT_TV_PICK)
export const writeTvPick = (s: Pick<Storage, 'setItem'> | null, p: TvPick): void => write(s, TV_KEY, p)
export const readRaceBroadcast = (s: Pick<Storage, 'getItem'> | null): boolean => {
  try {
    return s?.getItem(RACE_BROADCAST_KEY) === '1'
  } catch {
    return false
  }
}
export const writeRaceBroadcast = (s: Pick<Storage, 'setItem'> | null, on: boolean): void => write(s, RACE_BROADCAST_KEY, on ? '1' : '0')

/** TV broadcast graphics or the previous data HUD. The old overlay boolean migrates on first read. */
export const readRaceViewMode = (s: Pick<Storage, 'getItem'> | null): RaceViewMode => {
  try {
    const value = s?.getItem(RACE_VIEW_MODE_KEY)
    if (value === 'tv' || value === 'data') return value
  } catch {
    return 'data'
  }
  return readRaceBroadcast(s) ? 'tv' : 'data'
}
export const writeRaceViewMode = (s: Pick<Storage, 'setItem'> | null, mode: RaceViewMode): void => write(s, RACE_VIEW_MODE_KEY, mode)

export const VEGETATION_KEY = 'rideplanner:world3d-enhanced-vegetation'
export const readVegetation = (s: Pick<Storage, 'getItem'> | null): boolean =>
  read(s, VEGETATION_KEY, ['0', '1'] as const, '0') === '1'
export const writeVegetation = (s: Pick<Storage, 'setItem'> | null, enabled: boolean): void =>
  write(s, VEGETATION_KEY, enabled ? '1' : '0')
