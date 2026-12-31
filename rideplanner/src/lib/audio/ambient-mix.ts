import type { StageAudience } from '../../../packages/terrae-worlds'
// The ambient mix: which sound layers play, and how loud, for the state of the ride. Pure (no Web
// Audio): the engine (ambient-engine.ts) only turns these numbers into node parameters, so the
// rules are tested without a sound card. Every layer is driven by something the world knows:
// speed and wind, the road surface, the biome and season, water, houses, the weather, the race.
//
// Loudness is relative to the engine's master limiter. The user's Sound settings scale each
// layer by volume squared (a perceptual curve: the slider's middle is about -12 dB).

import type { Band, RenderBiome, Surface, Season, PrecipType, SkyKind } from '@terrae/engine/environment'
import { LAYERS, type LayerId, type SoundSettings } from './sound-settings'

export interface AmbientState {
  /** The ride is on (a trainer or the slider is moving the rider); false in the get-ready preview */
  riding: boolean
  draft?: number
  speedKmh: number
  powerW: number
  surface: Surface
  /** The road is wet (rain now or in the hour) */
  wet: boolean
  /** The weather's wind (km/h) and the part of it in the rider's face (negative: a tailwind) */
  windKmh: number
  headwindKmh: number
  sky: SkyKind
  precip: PrecipType
  /** 0 day .. 1 night (the sun's height, smoothed) */
  night: number
  season: Season
  biome: RenderBiome
  band: Band
  altitudeM: number
  /** What is around the road (world-chunk soundscape) */
  built: boolean
  lake: boolean
  sea: boolean
  river: boolean
  /** Open grass or meadow beside the road */
  open: boolean
  wood: boolean
  tunnel: boolean
  /** 0..1: a famous climb's last km, or the finish of a race, with a crowd waiting */
  crowd: number
  /** The crowd is a race's (louder, denser) */
  crowdRace: boolean
  stageAudience?: StageAudience
  reaction?: number
  /** Proximity to a small group of visible roadside fans, independent of finish crowds. */
  roadsideCrowd?: number
  supporter?: import('./supporter-call').SupporterCall
  /** Race: the moto's and the team car's distance ahead of the rider (m, negative = behind); null = none */
  motoGapM: number | null
  carGapM: number | null
  /** Race: nearby peloton density (0..1) and share coasting/braking (0..1) */
  peloton?: number
  pelotonCoasting?: number
}

export type EventKind = 'bird' | 'cowbell' | 'cheer' | 'thunder' | 'bell'

export interface Mix {
  /** 0..1 after the mute switch */
  master: number
  /** 0 open air .. 1 inside a tunnel (outside sounds duck, the rest echoes) */
  tunnel: number
  wind: { gain: number; cutoff: number }
  tyres: { asphalt: number; gravel: number; cobbles: number; rate: number; wet: number }
  freewheel: { gain: number; rate: number }
  insects: { cicada: number; cricket: number }
  water: { river: number; waves: number }
  village: number
  rain: { gain: number; bright: number }
  stageAudience?: StageAudience
  crowd: { roar: number; applause: number }
  engines: { moto: number; motoHz: number; car: number; carHz: number }
  peloton: { whirr: number; whirrHz: number; clicks: number; clickRate: number }
  /** One-off sounds: how many a second, and how loud each is (0..1) */
  events: Record<EventKind, { rate: number; level: number }>
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** The settings' volume as a gain: squared, so the slider feels even */
export const volumeGain = (v: number): number => v * v

/** A calm default for the first frames and tests */
export const IDLE_STATE: AmbientState = {
  riding: false, speedKmh: 0, powerW: 0, surface: 'asphalt', wet: false, windKmh: 0, headwindKmh: 0, sky: 'clear', precip: 'none', night: 0,
  season: 'summer', biome: 'oceanic', band: 'lowland', altitudeM: 200, built: false, lake: false, sea: false, river: false, open: true, wood: false,
  tunnel: false, crowd: 0, crowdRace: false, motoGapM: null, carGapM: null, peloton: 0, pelotonCoasting: 0,
}

const BIRD_SEASON: Record<Season, number> = { spring: 1, summer: 0.75, autumn: 0.35, winter: 0.12 }
const BIRD_BIOME: Record<RenderBiome, number> = {
  'hot-desert': 0.15, 'cold-desert': 0.15, steppe: 0.5, savanna: 0.8, rainforest: 1, monsoon: 0.9, mediterranean: 0.8, subtropical: 0.9,
  oceanic: 1, continental: 0.9, boreal: 0.6, tundra: 0.2, ice: 0.03,
}
const BIRD_BAND: Record<Band, number> = { lowland: 1, montane: 1, subalpine: 0.7, alpine: 0.35, nival: 0.05 }
const INSECT_SEASON: Record<Season, number> = { spring: 0.45, summer: 1, autumn: 0.35, winter: 0 }
/** Insect chorus by biome (hot, dry-summer lands loudest); the cold ones have almost none */
const INSECT_BIOME: Record<RenderBiome, number> = {
  'hot-desert': 0.3, 'cold-desert': 0.15, steppe: 0.7, savanna: 1, rainforest: 1, monsoon: 1, mediterranean: 1, subtropical: 0.9,
  oceanic: 0.4, continental: 0.5, boreal: 0.3, tundra: 0, ice: 0,
}

/** Rain strength 0..1 from the precipitation (the sky when the precipitation is not named) */
export function rainLevel(sky: SkyKind, precip: PrecipType): number {
  switch (precip) {
    case 'drizzle': return 0.35
    case 'rain': return 0.7
    case 'thunder':
    case 'hail': return 1
    case 'sleet': return 0.45
    case 'freezing': return 0.4
    case 'snow': return 0
    default: return sky === 'storm' ? 1 : sky === 'rain' ? 0.7 : 0
  }
}

/** Layers that are the world outside: a tunnel shuts them out */
const OUTSIDE_DUCK = 0.92

export function mixFor(s: AmbientState, set: SoundSettings): Mix {
  const vol = (id: LayerId) => volumeGain(set.layers[id])
  const tun = s.tunnel ? 1 : 0
  const open = 1 - OUTSIDE_DUCK * tun
  const v = Math.max(0, s.speedKmh)
  const rain = rainLevel(s.sky, s.precip)
  const snowing = s.sky === 'snow' || s.precip === 'snow' || s.precip === 'sleet'
  const hush = snowing ? 0.3 : 1
  const night = clamp(s.night, 0, 1)

  // Wind: the air over the rider (speed plus the headwind) plus a little of the weather's own gusts
  const air = Math.max(0, v + s.headwindKmh) * (1 - .25 * (1 - (s.draft ?? 1))) + 0.3 * s.windKmh * (s.wood ? 0.7 : 1)
  // Trees and façades cut the high-frequency rush. Retain the tyre
  // layer when sheltered so the change of road still reads clearly.
  const shelter = s.wood ? .72 : s.built ? .84 : 1
  const wind = {
    gain: clamp(0.5 * Math.pow(air / 55, 1.15), 0, 0.7) * (snowing ? 0.75 : 1) * open * shelter * vol('wind'),
    cutoff: clamp(250 + 55 * air * shelter, 250, 3400) + 450 * smooth(55, 75, air * shelter),
  }

  // Tyres: the road surface, louder with speed; cobbles rumble with the stones, wet asphalt hisses
  const level = 0.3 * (1 - Math.exp(-v / 18)) * (v < 1 ? 0 : 1)
  const wetK = s.wet ? 1.12 + .19 * smooth(5, 40, v) : 1
  const by: Record<Surface, [number, number, number]> = {
    asphalt: [1, 0, 0], concrete: [1, 0, 0], gravel: [0, 1, 0], path: [0, 0.6, 0], cobbles: [0, 0, 1.4], paving: [0.5, 0, 0.5],
  }
  const [wa, wg, wc] = by[s.surface]
  const tv = vol('tyres') * (1 + 0.5 * tun)
  const tyres = {
    asphalt: level * wa * wetK * tv,
    gravel: level * wg * tv * (s.wet ? .85 : 1),
    cobbles: level * wc * tv,
    rate: clamp(v / 25, 0.3, 2),
    wet: s.wet && wa > 0 ? 1 : 0,
  }

  // Freewheel: coasting (power about 0) while still rolling. 16 ticks a second at rate 1; a freewheel
  // clicks about 1.35 times per km/h
  const coasting = s.powerW < 10 && v > 3
  const freewheel = {
    gain: coasting ? 0.2 * smooth(3, 12, v) * vol('freewheel') * (1 + 0.3 * tun) : 0,
    rate: clamp((1.35 * v) / 16, 0.1, 3),
  }

  // Birds: by biome, season and altitude, in woods more than in towns, quiet at night, in rain and snow
  const dry = 1 - 0.8 * rain
  const birdF = BIRD_SEASON[s.season] * BIRD_BIOME[s.biome] * BIRD_BAND[s.band] * (s.wood ? 1.25 : s.built ? 0.8 : 1) * (1 - 0.92 * night) * dry * hush * (s.sky === 'storm' ? 0.2 : 1)
  const birdOn = vol('birds') > 0 && birdF > 0.005
  const bird = { rate: birdOn ? 0.45 * Math.min(1.4, birdF) * open : 0, level: clamp(0.35 + 0.65 * birdF, 0, 1) * vol('birds') }

  // Insects: a day chorus (cicadas, grasshoppers) and a night one (crickets) while it is warm
  const bugF = INSECT_SEASON[s.season] * INSECT_BIOME[s.biome] * (s.altitudeM > 2200 ? 0.2 : 1) * (1 - 0.9 * rain) * hush * (s.open || s.wood ? 1 : 0.5) * open
  const hotDry = s.biome === 'mediterranean' || s.biome === 'savanna' || s.biome === 'steppe' || s.biome === 'hot-desert' || s.biome === 'subtropical' || s.biome === 'monsoon' || s.biome === 'rainforest'
  const insects = {
    cicada: 0.12 * bugF * (hotDry ? 1 : 0.4) * (1 - night) * vol('insects'),
    cricket: 0.12 * bugF * night * vol('insects'),
  }

  // Water: a river babbles, a lake laps, the sea breaks
  const water = {
    river: (s.river ? 0.28 : 0) * open * vol('water'),
    waves: (s.sea ? 0.4 : s.lake ? 0.12 : 0) * open * vol('water'),
  }

  // Village: a murmur in built-up land, a church bell now and then by day
  const village = (s.built ? 0.14 * (1 - 0.5 * night) * (1 - 0.5 * rain) * hush : 0) * open * vol('village')
  const bell = { rate: s.built && night < 0.5 && vol('village') > 0 && !s.tunnel ? 1 / 110 : 0, level: 0.5 * vol('village') }

  // Cowbells: alpine pastures by day, between spring and autumn
  const pasture = s.open && !s.built && (s.band === 'montane' || s.band === 'subalpine' || s.band === 'alpine') && s.altitudeM >= 700 && s.altitudeM <= 2700
  const cow = pasture && s.season !== 'winter' && vol('cowbells') > 0
  const cowbell = { rate: cow ? 0.22 * (s.season === 'spring' ? 0.6 : 1) * (1 - night) * (1 - 0.7 * rain) * open : 0, level: 0.6 * vol('cowbells') }

  // Rain and thunder
  const rainMix = { gain: 0.5 * rain * open * vol('rain'), bright: s.precip === 'hail' ? 1 : s.precip === 'drizzle' ? 0.2 : 0.5 }
  const storm = (s.sky === 'storm' || s.precip === 'thunder') && vol('rain') > 0
  const thunder = { rate: storm ? 1 / 28 : 0, level: 0.8 * vol('rain') }

  // Crowd: a roar and cheers at the last km of a famous climb, louder and denser in a race
  const fans = clamp(s.roadsideCrowd ?? 0, 0, 1)
  const finish = clamp(s.crowd, 0, 1)
  const c = Math.max(finish, fans)
  const crowdOn = vol('crowd') > 0 && c > 0
  const race = s.crowdRace
  const reaction = clamp(s.reaction ?? 0, 0, 1)
  // Make space for the individual claps and bells instead of stacking
  // broadband roar on top of the wind at sprint speed.
  const excitement = reaction * c * open * vol('crowd')
  wind.gain *= 1 - .24 * excitement
  cowbell.rate += .85 * excitement * vol('cowbells')
  const crowd = {
    roar: Math.max(finish * (race ? .5 : .18), fans * .24) * (1 - reaction * .14) * open * vol('crowd'),
    applause: (fans * .48 + c * reaction * .62) * open * vol('crowd'),
  }
  const cheer = { rate: crowdOn ? c * ((race ? 0.5 : 0.2) + .32 * reaction) * open : 0, level: 0.7 * vol('crowd') }

  // The wide recording follows both verges. The close recording leans
  // towards the denser side and recedes quickly once the rider passes.
  const audience = s.stageAudience
  let stageAudience: AmbientState['stageAudience']
  if (audience) {
    const level = s.riding || c > 0 ? open * vol('crowd') : 0
    crowd.roar = level * Math.max(audience.distant * .61, fans * .33, finish * .68)
    crowd.applause = 0
    cheer.rate = 0
    stageAudience = {
      distance: audience.distance,
      distant: crowd.roar,
      nearby: level * Math.max(audience.nearby, fans * .65, finish * .6) * (.83 + .17 * reaction),
      pan: audience.pan,
      cue: audience.cue,
      // Let the call straddle the pass even on a walking-speed ascent.
      cueLeadM: Math.min(8, Math.max(1, s.speedKmh / 3.6)),
      cueGain: s.riding && s.speedKmh > 0 && !s.supporter && audience.cue
        ? level * (audience.cue.clip === 'clang' || audience.cue.clip === 'rattle' ? 0.48 * vol('cowbells') : 0.79)
        : 0,
    }
    wind.gain *= 1 - .18 * crowd.roar
    bird.rate *= Math.max(0, 1 - 2 * crowd.roar)
  }

  // Engines: the race moto ahead (heard from 140 m), a team car close behind (heard from 50 m)
  const near = (gap: number | null, ahead: number, behind: number) => {
    if (gap === null) return 0
    const d = gap >= 0 ? gap / ahead : -gap / behind
    return d >= 1 ? 0 : (1 - d) * (1 - d)
  }
  const engines = {
    moto: 0.34 * near(s.motoGapM, 140, 60) * vol('engines'),
    motoHz: 42 + 1.6 * v,
    car: 0.26 * near(s.carGapM, 50, 50) * vol('engines'),
    carHz: 30 + 1.1 * v,
  }
  const pelDensity = clamp(s.peloton ?? 0, 0, 1)
  const pelCoast = clamp(s.pelotonCoasting ?? 0, 0, 1)
  const pelVol = vol('peloton')
  const peloton = {
    whirr: 0.26 * pelDensity * smooth(5, 32, v) * pelVol * (1 + 0.35 * tun),
    whirrHz: clamp(260 + 11 * v, 280, 820),
    clicks: pelDensity * (0.04 + 0.22 * pelCoast) * smooth(6, 22, v) * pelVol * (1 + 0.3 * tun),
    clickRate: clamp((1.55 * v) / 16, 0.2, 3.2),
  }

  return {
    master: set.muted ? 0 : volumeGain(set.master),
    tunnel: tun,
    wind,
    tyres,
    freewheel,
    insects,
    water,
    village,
    rain: rainMix,
    crowd,
    stageAudience,
    engines,
    peloton,
    events: { bird, cowbell, cheer, thunder, bell },
  }
}

const EPS = 0.004

/** The layers making sound in a mix (the voices the engine keeps alive), in LAYERS order */
export function activeLayers(m: Mix): LayerId[] {
  const on: Record<LayerId, boolean> = {
    wind: m.wind.gain > EPS,
    tyres: m.tyres.asphalt + m.tyres.gravel + m.tyres.cobbles > EPS,
    freewheel: m.freewheel.gain > EPS,
    birds: m.events.bird.rate > 0,
    insects: m.insects.cicada + m.insects.cricket > EPS,
    water: m.water.river + m.water.waves > EPS,
    village: m.village > EPS || m.events.bell.rate > 0,
    cowbells: m.events.cowbell.rate > 0,
    rain: m.rain.gain > EPS || m.events.thunder.rate > 0,
    crowd: m.crowd.roar > EPS || (m.stageAudience?.nearby ?? 0) > EPS || m.events.cheer.rate > 0,
    engines: m.engines.moto + m.engines.car > EPS,
    peloton: m.peloton.whirr > EPS || m.peloton.clicks > EPS,
    radio: false,
  }
  return LAYERS.filter((id) => on[id])
}

/**
 * Which one-off sounds start in `dtS` seconds: each kind fires with the probability its rate gives
 * (Poisson), `rng` in [0, 1) so tests can pin it. At most `max` at once.
 */
export function eventsDue(events: Mix['events'], dtS: number, rng: () => number, max = 3): EventKind[] {
  const out: EventKind[] = []
  const dt = clamp(dtS, 0, 1.5)
  for (const kind of Object.keys(events) as EventKind[]) {
    const { rate } = events[kind]
    if (rate > 0 && rng() < 1 - Math.exp(-rate * dt)) out.push(kind)
    if (out.length >= max) break
  }
  return out
}
