import type { Director } from '../race/team-director'
import type { Advice } from '../race/director'
import type { RadioKey } from '../race/race-view'
import { getRadioVoice, getSound, subscribeSound } from './sound-settings'

export interface RadioCall {
  key: RadioKey | `team${Director['call']}` | Advice | 'teamWin' | 'fight' | 'launch' | 'victory'
  variant: number
  language: string
}

// Vite fingerprints the files. Only URLs enter the JS bundle, and the ride
// service worker caches each transmission after its first use.
const clips = import.meta.glob<string>('./director/*.mp3', { eager: true, import: 'default', query: '?url' })

export function transmission({ language, key, variant }: RadioCall) {
  const code = language.slice(0, 2).toLowerCase()
  const lang = code === 'fr' || code === 'es' ? code : 'en'
  // The escort and sit-in instructions already exist in the tactical library.
  if (key === 'teamwheel') key = 'helper'
  if (key === 'teamsit') key = 'cover'
  const count = key === 'attack' ? 3 : key === 'mark' ? 2 : 1
  const take = variant % count
  return clips[`./director/${lang}-${key}${take ? take + 1 : ''}.mp3`]
}

export function raceRadio(ctx: AudioContext, dest: AudioNode, enabled = () => getRadioVoice() && getSound().director !== 'off') {
  const buffers = new Map<string, AudioBuffer>()
  const gain = ctx.createGain()
  gain.connect(dest)
  let source: AudioBufferSourceNode | undefined
  let pending: AbortController | undefined
  let last: string | undefined
  let lastAt = -Infinity

  function stop() {
    pending?.abort()
    pending = undefined
    source?.stop()
    source = undefined
  }
  const unsubscribe = subscribeSound(() => {
    if (!enabled()) stop()
  })

  async function play(call: RadioCall, urgent: boolean) {
    if (!gain.gain.value || !enabled() || (!urgent && (pending || source))) return
    const url = transmission(call)
    if (!url || (url === last && ctx.currentTime - lastAt < 12)) return
    stop()
    const request = new AbortController()
    pending = request
    const timeout = setTimeout(() => request.abort(), 3000)
    try {
      let buffer = buffers.get(url)
      if (!buffer) {
        const response = await fetch(url, { signal: request.signal })
        if (!response.ok) return
        buffer = await ctx.decodeAudioData(await response.arrayBuffer())
        if (request.signal.aborted) return
        buffers.set(url, buffer)
      }
      const voice = ctx.createBufferSource()
      voice.buffer = buffer
      voice.connect(gain)
      voice.onended = () => {
        voice.disconnect()
        if (source === voice) source = undefined
      }
      voice.start()
      source = voice
      last = url
      lastAt = ctx.currentTime
    } catch {
      // Cancelled, offline or unsupported audio. Never fall back to captions or device TTS.
    } finally {
      clearTimeout(timeout)
      if (pending === request) pending = undefined
    }
  }

  return {
    stop,
    volume(value: number) {
      gain.gain.value = value
      if (!value) stop()
    },
    play,
    dispose() {
      stop()
      unsubscribe()
      buffers.clear()
      gain.disconnect()
    },
  }
}
