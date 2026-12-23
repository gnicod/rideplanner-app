// The scenic (Atelier / Gold) worlds' weather: a WeatherMood (picked or live) as the engine's
// AtelierWeatherSpec (grey light, ground fog, wet road) and as a greyed copy of the time-of-day
// light (sky, fog, sun). The targets follow biome-sky.ts weatherSky so v1 and scenic agree. Pure.

import * as THREE from 'three'
import type { AtelierLightSpec, AtelierWeatherSpec } from '../../../packages/atelier/src'
import type { SkyKind, WeatherMood } from '@terrae/engine/environment'

export type ScenicMood = Pick<WeatherMood, 'sky' | 'haze'> & Partial<Pick<WeatherMood, 'wet'>>

interface SkyLook {
  overcast: number
  fog: number
  wet: number
  top: string
  fogCol: string
  k: number
  kf: number
  sun: number
}

const SKY_LOOKS: Record<SkyKind, SkyLook> = {
  clear: { overcast: 0, fog: 0, wet: 0, top: '#ffffff', fogCol: '#ffffff', k: 0, kf: 0, sun: 1 },
  partly: { overcast: 0.18, fog: 0, wet: 0, top: '#ffffff', fogCol: '#ffffff', k: 0, kf: 0, sun: 0.92 },
  overcast: { overcast: 0.85, fog: 0.00022, wet: 0, top: '#9aa4ae', fogCol: '#c9ced2', k: 0.7, kf: 0.55, sun: 0.55 },
  fog: { overcast: 0.8, fog: 0.0062, wet: 0.15, top: '#b4bcc2', fogCol: '#dfe3e6', k: 0.6, kf: 0.8, sun: 0.5 },
  rain: { overcast: 0.92, fog: 0.0011, wet: 0.85, top: '#8a949e', fogCol: '#b9bfc4', k: 0.75, kf: 0.65, sun: 0.42 },
  storm: { overcast: 1, fog: 0.0016, wet: 1, top: '#5f6a76', fogCol: '#9ea6ae', k: 0.75, kf: 0.55, sun: 0.32 },
  snow: { overcast: 0.82, fog: 0.0013, wet: 0.1, top: '#a8b0b8', fogCol: '#e4e8ec', k: 0.6, kf: 0.6, sun: 0.6 },
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0))

/** The engine's weather for a mood (null = clear, dry air) */
export function scenicWeatherOf(mood: ScenicMood | null): AtelierWeatherSpec {
  if (!mood) return { overcast: 0, fogDensity: 0, wet: 0 }
  const s = SKY_LOOKS[mood.sky] ?? SKY_LOOKS.clear
  return {
    overcast: s.overcast,
    fogDensity: s.fog + clamp01(mood.haze) * 0.00035,
    wet: mood.wet ? Math.max(s.wet, 0.7) : s.wet,
  }
}

const lerpHex = (from: string, to: string, k: number): string =>
  `#${new THREE.Color(from).lerp(new THREE.Color(to), k).getHexString()}`

/** The time-of-day light under a mood's sky: greyer sky and fog, a weaker, whiter sun */
export function weatherLight(spec: AtelierLightSpec, mood: ScenicMood | null): AtelierLightSpec {
  if (!mood || mood.sky === 'clear') return spec
  const s = SKY_LOOKS[mood.sky] ?? SKY_LOOKS.clear
  const sun = new THREE.Color(spec.sunColor).lerp(new THREE.Color('#e6e9ee'), s.overcast * 0.6).multiplyScalar(s.sun)
  return {
    ...spec,
    sunColor: `#${sun.getHexString()}`,
    sunIntensity: spec.sunIntensity * s.sun,
    skyTop: lerpHex(spec.skyTop, s.top, s.k),
    skyMid: lerpHex(spec.skyMid, s.top, s.k * 0.8),
    skyBot: lerpHex(spec.skyBot, s.fogCol, s.kf),
    fogColor: lerpHex(spec.fogColor, s.fogCol, s.kf),
    hemiSky: lerpHex(spec.hemiSky, s.fogCol, s.kf * 0.8),
    shadowTint: lerpHex(spec.shadowTint, s.fogCol, s.overcast * 0.3),
  }
}

/** Falling precipitation for a mood and season: snow when it snows (or the winter look with no weather) */
export function scenicPrecip(mood: ScenicMood | null, season: string): { snow: boolean; rain: number } {
  return {
    snow: mood?.sky === 'snow' || (!mood && season === 'winter'),
    rain: mood?.sky === 'storm' ? 1 : mood?.sky === 'rain' ? 0.6 : 0,
  }
}
