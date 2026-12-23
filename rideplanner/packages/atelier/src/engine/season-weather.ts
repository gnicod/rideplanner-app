import type { AtelierSeason, AtelierWeatherSpec } from '../types'

/** Per-season shader weights shared by the Atelier and Gold engines */
export interface AtelierSeasonValues {
  /** 0..1 golden-amber autumn foliage & dry grass */
  autumn: number
  /** 0..1 fresh bright spring greens */
  spring: number
  /** 0..1 snow lying on upward-facing surfaces */
  snow: number
}

export const CLEAR_ATELIER_WEATHER: AtelierWeatherSpec = { overcast: 0, fogDensity: 0, wet: 0 }

/** Season look: mountain worlds hold far more winter snow than coastal ones */
export function atelierSeasonValues(season: AtelierSeason, mountain = false): AtelierSeasonValues {
  switch (season) {
    case 'autumn':
      return { autumn: 1, spring: 0, snow: 0 }
    case 'spring':
      return { autumn: 0, spring: 1, snow: 0 }
    case 'winter':
      return { autumn: 0.25, spring: 0, snow: mountain ? 0.9 : 0.6 }
    default:
      return { autumn: 0, spring: 0, snow: 0 }
  }
}

/** Clamp a weather spec into the ranges the shaders expect */
export function clampAtelierWeather(w: AtelierWeatherSpec): AtelierWeatherSpec {
  return {
    overcast: Math.min(1, Math.max(0, w.overcast)),
    fogDensity: Math.min(0.02, Math.max(0, w.fogDensity)),
    wet: Math.min(1, Math.max(0, w.wet)),
  }
}
