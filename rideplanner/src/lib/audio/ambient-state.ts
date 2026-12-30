import type { StageAudience } from '../../../packages/terrae-worlds'
// What the 3D world knows, as the ambient mix's input (ambient-mix.ts AmbientState): the HUD's
// speed, surface and soundscape bits, the weather's wind against our heading, the sun's height for
// night, the biome and season, the climbs' crowds and the race's moto and car. Pure.

import { type Band, type RenderBiome, type Season, SCAPE, SURFACES, type WeatherMood } from '@terrae/engine/environment'
import type { ClimbMark } from '../../../packages/terrae-cycling/riding'
import type { AmbientState } from './ambient-mix'

export interface AmbientHud {
  draft?: number
  speedKmh: number
  surfaceId: number
  distanceM: number
  altitudeM: number
  /** Radians, 0 = north, clockwise */
  heading: number
  /** Soundscape bits at the rider (lib/world3d/soundscape.ts) */
  scape: number
  stageAudience?: StageAudience
  roadsideCrowd?: number
  supporter?: import('./supporter-call').SupporterCall
  tunnel: boolean
  finished: boolean
}

export interface AmbientInputs {
  riding: boolean
  hud: AmbientHud | null
  powerW: number
  mood: WeatherMood | null
  /** The sun's height over the horizon, degrees (the light the world is painted in) */
  sunElDeg: number
  season: Season
  where: { biome: RenderBiome; band: Band } | null
  climbs: readonly ClimbMark[]
  /** A race on the road: its finish and the props near the rider, world metres; null = no race */
  race: {
    finishM: number
    motoM: number | null
    carM: number | null
    done: boolean
    grid?: boolean
    komM?: readonly number[]
    reaction?: number
    peloton?: number
    pelotonCoasting?: number
  } | null
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** 0 by day .. 1 at night: the sun's height, with a dusk and dawn of a few degrees either side of the horizon */
export function nightOf(sunElDeg: number): number {
  return 1 - smooth(-6, 3, sunElDeg)
}

/** The wind part along our heading, km/h: positive = in the face. `fromDeg`: where the wind blows from */
export function headwindOf(windKmh: number, fromDeg: number, headingRad: number): number {
  return windKmh * Math.cos(((fromDeg * Math.PI) / 180) - headingRad)
}

/** A climb worth a crowd: a named col, or a long one */
const famous = (c: ClimbMark) => c.name !== null || c.gain >= 500

/** The crowd at a distance: 0..1, and whether it is a race's */
export function crowdAt(s: number, climbs: readonly ClimbMark[], race: AmbientInputs['race']): { level: number; race: boolean } {
  let level = 0
  for (const c of climbs) {
    if (!famous(c)) continue
    // The last km before the col, and a few tens of metres past it
    if (s < c.endS - 1000 || s > c.endS + 60) continue
    const l = s <= c.endS ? 0.35 + 0.65 * smooth(c.endS - 1000, c.endS - 50, s) : 1 - smooth(c.endS, c.endS + 60, s)
    level = Math.max(level, l)
  }
  let isRace = false
  if (race) {
    isRace = true
    const l = race.done ? 1 : s > race.finishM + 30 ? 0 : 0.3 + 0.7 * smooth(race.finishM - 600, race.finishM - 30, s)
    if (s >= race.finishM - 600 || race.done) level = Math.max(level, l)
    if (race.komM) {
      for (const kmAt of race.komM) {
        if (s < kmAt - 350 || s > kmAt + 50) continue
        const kl = s <= kmAt ? 0.35 + 0.65 * smooth(kmAt - 350, kmAt - 20, s) : 1 - smooth(kmAt, kmAt + 50, s)
        level = Math.max(level, kl)
      }
    }
  }
  return { level: level > 0 ? level : 0, race: isRace && level > 0 }
}

export function ambientStateFrom(i: AmbientInputs): AmbientState {
  const h = i.hud
  const m = i.mood
  // A stage preview can be moving without an indoor session. The world
  // reports zero speed on pause, while waiting for terrain and at the finish.
  const riding = i.riding || !!(h?.stageAudience && !h.finished && h.speedKmh > 0)
  const speed = h && riding ? h.speedKmh : 0
  const scape = h?.scape ?? 0
  const s = h?.distanceM ?? 0
  // The actual stands replace the generic last-kilometre crowd. The finish
  // gantry has its own spectators, independent of the route's roadside bins.
  const stageAudience = h?.stageAudience
  const race = i.race
  let crowd = { level: 0, race: false }
  if (stageAudience && race) {
    const nearLine = i.riding && s <= race.finishM + 30
    const level = race.done ? 1 : nearLine ? smooth(race.finishM - 155, race.finishM - 20, s) : 0
    crowd = { level, race: level > 0 }
  } else if (h && !stageAudience) crowd = crowdAt(s, i.climbs, race)
  const quiet = h?.finished || (stageAudience && !riding)
  const roadsideCrowd = quiet ? 0 : h?.roadsideCrowd ?? 0
  return {
    riding,
    speedKmh: speed,
    draft: h?.draft ?? 1,
    powerW: i.powerW,
    surface: SURFACES[h?.surfaceId ?? 0] ?? 'asphalt',
    wet: m?.wet ?? false,
    windKmh: m?.windKmh ?? 0,
    headwindKmh: m && h ? headwindOf(m.windKmh, m.windFromDeg, h.heading) : 0,
    sky: m?.sky ?? 'clear',
    precip: m?.precip ?? 'none',
    night: Math.max(nightOf(i.sunElDeg), m?.night ? 1 : 0),
    season: i.season,
    biome: i.where?.biome ?? 'oceanic',
    band: i.where?.band ?? 'lowland',
    altitudeM: h?.altitudeM ?? 0,
    built: (scape & SCAPE.built) !== 0,
    lake: (scape & SCAPE.lake) !== 0,
    sea: (scape & SCAPE.sea) !== 0,
    river: (scape & SCAPE.river) !== 0,
    open: (scape & SCAPE.open) !== 0,
    wood: (scape & SCAPE.wood) !== 0,
    tunnel: h?.tunnel ?? false,
    stageAudience,
    crowd: crowd.level,
    reaction: i.race?.reaction,
    supporter: h?.finished ? undefined : h?.supporter,
    roadsideCrowd: race?.done ? 1 : race?.grid ? .22 : roadsideCrowd,
    crowdRace: crowd.race,
    motoGapM: i.race && i.race.motoM !== null ? i.race.motoM - s : null,
    carGapM: i.race && i.race.carM !== null ? i.race.carM - s : null,
    peloton: i.race?.peloton ?? 0,
    pelotonCoasting: i.race?.pelotonCoasting ?? 0,
  }
}
