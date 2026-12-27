// The 3D view's ambient sound (lib/audio): starts on the first tap (browsers keep audio locked
// until then), follows the HUD about 8 times a second, listens to the Sound settings and sleeps
// with the tab. The hook only gathers what the view knows; the rules are in lib/audio/ambient-mix.ts.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createAmbientEngine, type AmbientEngine } from '../../lib/audio/ambient-engine'
import type { RadioCueKind } from '../../lib/audio/ambient-synth'
import { ambientStateFrom, type AmbientInputs } from '../../lib/audio/ambient-state'
import { speakRaceRadio } from '../../lib/audio/race-radio-voice'
import { getSound } from '../../lib/audio/sound-settings'
import { biomeAt, type Season, type WeatherMood } from '@terrae/engine/environment'
import type { ClimbMark } from '../../../packages/terrae-cycling/riding'
import type { HudState } from './world-scene'
import { useSoundSettings } from './use-sound-settings'

interface Point { distance: number; lat: number; lng: number }

/** The point at a distance (binary search; the profile is sorted by distance) */
function pointAt(points: readonly Point[], d: number): Point | null {
  if (!points.length) return null
  let lo = 0
  let hi = points.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid].distance < d) lo = mid + 1
    else hi = mid
  }
  return points[lo]
}

export interface AmbientSoundInput {
  hud: HudState | null
  riding: boolean
  /** The rider's power now, W (a ref: it changes more often than the HUD) */
  powerRef: { current: number }
  /** The weather the world draws now */
  moodRef: { current: WeatherMood | null }
  /** The weather's night counts only on Auto time of day (a painted light is its own time) */
  liveNight: boolean
  sunElDeg: number
  season: Season
  points: readonly Point[]
  climbsRef: { current: readonly ClimbMark[] }
  race: () => AmbientInputs['race']
}

export interface AmbientSound {
  /** The sound is on (a tap has unlocked it) */
  started: boolean
  /** Layers making sound now, space separated (tests and review) */
  layers: string
  /** Play a Race Radio walkie-talkie cue (and optional spoken DS voice) */
  playSignal(go: boolean): void
  playRadio(kind: RadioCueKind, text?: string): void
}

type AudioCtor = typeof AudioContext

export function useAmbientSound(i: AmbientSoundInput): AmbientSound {
  const { i18n } = useTranslation()
  const langRef = useRef(i18n.language)
  useEffect(() => { langRef.current = i18n.language }, [i18n.language])
  const engineRef = useRef<AmbientEngine | null>(null)
  const [started, setStarted] = useState(false)
  const [layers, setLayers] = useState('')
  const settings = useSoundSettings()
  const whereRef = useRef<{ s: number; biome: AmbientInputs['where'] }>({ s: -1e9, biome: null })

  const start = useCallback(() => {
    if (engineRef.current) return
    const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor }
    const Ctor = w.AudioContext ?? w.webkitAudioContext
    if (!Ctor) return
    try {
      const engine = createAmbientEngine(new Ctor(), getSound())
      engine.setHidden(document.hidden)
      engineRef.current = engine
      setStarted(true)
    } catch {
      // No Web Audio here: the ride goes on in silence
    }
  }, [])

  // The first tap or key press anywhere unlocks the sound (click and touchend: iOS allows audio on those)
  useEffect(() => {
    if (started) return
    const go = () => start()
    const evs = ['click', 'touchend', 'keydown'] as const
    for (const e of evs) window.addEventListener(e, go, { capture: true })
    return () => { for (const e of evs) window.removeEventListener(e, go, { capture: true }) }
  }, [started, start])

  useEffect(() => { engineRef.current?.setSettings(settings) }, [settings, started])

  useEffect(() => {
    if (!started) return
    const onVis = () => engineRef.current?.setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [started])

  useEffect(() => () => {
    engineRef.current?.dispose()
    engineRef.current = null
    setStarted(false)
  }, [])

  const { hud, riding, powerRef, moodRef, liveNight, sunElDeg, season, points, climbsRef, race } = i
  useEffect(() => {
    const engine = engineRef.current
    if (!engine || !hud) return
    // The biome and band under the rider: looked up again every 200 m
    const w = whereRef.current
    if (Math.abs(hud.distanceM - w.s) > 200) {
      const p = pointAt(points, hud.distanceM)
      let biome: AmbientInputs['where'] = null
      if (p) {
        try {
          const b = biomeAt(p.lng, p.lat, hud.altitudeM)
          biome = { biome: b.biome, band: b.band }
        } catch {
          biome = null
        }
      }
      whereRef.current = { s: hud.distanceM, biome }
    }
    const mood = moodRef.current
    engine.update(ambientStateFrom({
      riding,
      hud,
      powerW: powerRef.current,
      mood: mood && !liveNight ? { ...mood, night: false } : mood,
      sunElDeg,
      season,
      where: whereRef.current.biome,
      climbs: climbsRef.current,
      race: race(),
    }))
    setLayers(engine.status().layers.join(' '))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one update per HUD frame; the rest is read fresh from refs
  }, [hud])

  const playRadio = useCallback((kind: RadioCueKind, text?: string) => {
    engineRef.current?.playRadio(kind)
    if (text) speakRaceRadio(text, langRef.current || 'en', kind !== 'info')
  }, [])

  const playSignal = useCallback((go: boolean) => engineRef.current?.playSignal(go), [])
  return { started, layers, playRadio, playSignal }
}
