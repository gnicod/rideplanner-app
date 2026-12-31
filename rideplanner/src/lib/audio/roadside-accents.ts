import type { StageAudience } from '../../../packages/terrae-worlds'

// A single, gap-padded mono sprite of individual roadside sounds. The
// start and length include the natural release of each voice or bell.
const sprite = new URL('./stands/roadside.mp3', import.meta.url).href
const clips = {
  allez: [0, 2.25],
  courage: [2.5, 1.4],
  forza: [4.5, 1.62],
  vai: [6.5, 1.88],
  clang: [8.5, 1.8],
  rattle: [10.5, 3.45],
} as const

export function roadsideAccents(ctx: AudioContext, bus: AudioNode) {
  let load: AbortController | undefined
  let audio: AudioBuffer | undefined
  let retry = 0
  let retryDelay = 4
  let disposed = false
  let lastAt = -Infinity
  let nextTime = 0
  let active: { source: AudioBufferSourceNode; gain: GainNode; pan?: StereoPannerNode; end: number } | undefined
  function stop() {
    if (!active) return
    active.source.stop()
    active.source.disconnect()
    active.gain.disconnect()
    active.pan?.disconnect()
    active = undefined
  }
  return {
    drive(people: StageAudience | undefined, now: number) {
      if (disposed) return
      const cue = people?.cue
      const level = people?.cueGain ?? 0
      if (active && (now >= active.end || !level || cue?.at !== lastAt)) stop()
      if (!people || !cue || !level) return
      const gap = cue.at - people.distance
      // The sound opens out towards the occupied verge at the closest
      // point, then narrows behind the rider. Keep the centre for the pack.
      const bearing = (cue.side * 0.8) / Math.sqrt(1 + (gap / 4) ** 2)
      const volume = level / Math.sqrt(1 + (gap / 9) ** 2)
      if (active) {
        // Fall away as the rider passes the spectator on this verge.
        active.gain.gain.setTargetAtTime(volume, now, 0.1)
        active.pan?.pan.setTargetAtTime(bearing, now, 0.07)
        return
      }
      if (lastAt === cue.at || now < nextTime || gap < -2) return
      if (!audio) {
        if (load || now < retry) return
        load = new AbortController()
        void fetch(sprite, { signal: load.signal })
          .then((r) => {
            if (!r.ok) throw new Error('Roadside sounds unavailable')
            return r.arrayBuffer()
          })
          .then((data) => (disposed ? undefined : ctx.decodeAudioData(data)))
          .then((b) => {
            if (!disposed) audio = b
          })
          .catch(() => {
            if (disposed) return
            load = undefined
            retry = ctx.currentTime + retryDelay
            retryDelay = Math.min(60, retryDelay * 4)
          })
        return
      }
      if (gap > (people.cueLeadM ?? 8) || people.nearby < 0.01) return
      const [offset, duration] = clips[cue.clip]
      const source = ctx.createBufferSource()
      const gain = ctx.createGain()
      const pan = ctx.createStereoPanner?.()
      // Passes are spaced 52 m apart. Avoid a pitch cycle that divides
      // that spacing and gives every fan the same delivery.
      const rate = 0.96 + (cue.at % 17) * 0.005
      source.buffer = audio
      source.playbackRate.value = rate
      source.connect(gain)
      gain.gain.value = volume
      if (pan) {
        pan.pan.value = bearing
        gain.connect(pan)
        pan.connect(bus)
      } else gain.connect(bus)
      source.start(now, offset, duration)
      active = { source, gain, pan, end: now + duration / rate }
      lastAt = cue.at
      nextTime = now + 5.2
    },
    voices: () => (active ? 1 : 0),
    dispose() {
      disposed = true
      load?.abort()
      audio = undefined
      stop()
    },
  }
}
