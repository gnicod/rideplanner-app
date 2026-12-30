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
  function stop() {
    source?.stop()
    source?.disconnect()
    gain?.disconnect()
    pan?.disconnect()
    source = gain = pan = undefined
  }
  return {
    drive(level: number, side: number, distance: number, now: number) {
      if (level > 0.002) {
        if (!load) {
          load = new AbortController()
          void fetch(url, { signal: load.signal })
            .then((r) => {
              if (!r.ok) throw new Error('Crowd audio unavailable')
              return r.arrayBuffer()
            })
            .then((data) => ctx.decodeAudioData(data))
            .then((b) => {
              if (!load?.signal.aborted) buffer = b
            })
            .catch(() => {
              /* Keep riding if a clip isn't cached offline. */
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
      gain?.gain.setTargetAtTime(level, now, close ? 0.11 : 0.32)
      pan?.pan.setTargetAtTime(side, now, 0.095)
    },
    voices: () => (source ? 1 : 0),
    dispose() {
      load?.abort()
      stop()
      buffer = undefined
    },
  }
}

export function crowdSound(ctx: AudioContext, bus: AudioNode) {
  const stands = layer(ctx, bus, bank, false)
  const palms = layer(ctx, bus, verge, true)
  return {
    drive(people: StageAudience | undefined, now: number) {
      // One crowd even where the finish, a climb and a sprint overlap.
      stands.drive((people?.distant ?? 0) * 1.42, 0, people?.distance ?? 0, now)
      palms.drive((people?.nearby ?? 0) * 1.12, people?.pan ?? 0, people?.distance ?? 0, now)
    },
    voices: () => stands.voices() + palms.voices(),
    dispose() {
      stands.dispose()
      palms.dispose()
    },
  }
}
