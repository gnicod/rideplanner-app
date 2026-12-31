import { roadsideAccents } from './roadside-accents'
import type { StageAudience } from '../../../packages/terrae-worlds'

const bank = new URL('./stands/pass.mp3', import.meta.url).href
const verge = new URL('./stands/verge.mp3', import.meta.url).href

// The two loops have different lengths and start positions. Decode each
// at most once per ride. Nothing starts from a download callback, so seeks,
// a muted tab and a disposed context cannot resurrect an old sound.
function layer(ctx: AudioContext, bus: AudioNode, url: string, close: boolean) {
  let load: AbortController | undefined
  let buffer: AudioBuffer | undefined
  let source: AudioBufferSourceNode | undefined
  let gain: GainNode | undefined
  let pan: StereoPannerNode | undefined
  let last = -Infinity
  let retryAt = 0
  let delay = 4
  let target = NaN
  let position = NaN
  let disposed = false
  function stop() {
    source?.stop()
    source?.disconnect()
    gain?.disconnect()
    pan?.disconnect()
    source = gain = pan = undefined
    target = position = NaN
  }
  return {
    drive(level: number, side: number, distance: number, now: number) {
      if (disposed) return
      if (level > 0.002) {
        if (!load) {
          if (now < retryAt) return
          load = new AbortController()
          void fetch(url, { signal: load.signal })
            .then((r) => {
              if (!r.ok) throw new Error('Crowd audio unavailable')
              return r.arrayBuffer()
            })
            .then((data) => (disposed ? undefined : ctx.decodeAudioData(data)))
            .then((b) => {
              if (!disposed) buffer = b
            })
            .catch(() => {
              // Let a ride recover from a dropped connection. No timers,
              // requests or late playback in quiet sections or after exit.
              if (disposed) return
              load = undefined
              retryAt = ctx.currentTime + delay
              delay = Math.min(60, delay * 4)
            })
        }
        if (!buffer) return
        if (!source) {
          source = ctx.createBufferSource()
          gain = ctx.createGain()
          gain.gain.value = 0
          source.buffer = buffer
          source.loop = true
          source.connect(gain)
          if (close && ctx.createStereoPanner) {
            pan = ctx.createStereoPanner()
            pan.pan.value = side
            gain.connect(pan)
            pan.connect(bus)
          } else gain.connect(bus)
          source.start(now, Math.abs(distance / (close ? 7 : 12)) % buffer.duration)
        }
        last = now
      } else if (source && now - last > 1.8) {
        stop()
      }
      // A scheduled ramp keeps running until its target changes.
      if (gain && level !== target) {
        gain.gain.setTargetAtTime(level, now, close ? 0.11 : 0.32)
        target = level
      }
      if (pan && side !== position) {
        pan.pan.setTargetAtTime(side, now, 0.095)
        position = side
      }
    },
    voices: () => (source ? 1 : 0),
    dispose() {
      disposed = true
      load?.abort()
      stop()
      buffer = undefined
    },
  }
}

export function crowdSound(ctx: AudioContext, bus: AudioNode) {
  const accents = roadsideAccents(ctx, bus)
  const stands = layer(ctx, bus, bank, false)
  const palms = layer(ctx, bus, verge, true)
  return {
    drive(people: StageAudience | undefined, now: number) {
      // One crowd even where the finish, a climb and a sprint overlap.
      accents.drive(people, now)
      stands.drive((people?.distant ?? 0) * (accents.voices() ? 1.08 : 1.42), 0, people?.distance ?? 0, now)
      palms.drive((people?.nearby ?? 0) * 1.12, people?.pan ?? 0, people?.distance ?? 0, now)
    },
    voices: () => stands.voices() + palms.voices() + accents.voices(),
    dispose() {
      accents.dispose()
      stands.dispose()
      palms.dispose()
    },
  }
}
