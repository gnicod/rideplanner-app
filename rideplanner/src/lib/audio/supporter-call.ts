import type { Shot } from './ambient-synth'

const clips = {
  forza: new URL('./supporters/forza.mp3', import.meta.url).href,
  bravo: new URL('./supporters/bravo.mp3', import.meta.url).href,
  animo: new URL('./supporters/animo.mp3', import.meta.url).href,
  courage: new URL('./supporters/courage.mp3', import.meta.url).href,
  allez: new URL('./supporters/allez.mp3', import.meta.url).href,
  vamos: new URL('./supporters/vamos.mp3', import.meta.url).href,
  vai: new URL('./supporters/vai.mp3', import.meta.url).href,
}
type Phrase = keyof typeof clips
export interface Caller { index: number; s: number; x: number; y: number; z: number }
export interface SupporterCall {
  id: number
  gap: number
  phrase: Phrase
  right: number
  up: number
  ahead: number
}

export function phraseAt(region: string, index: number): Phrase | undefined {
  if (index % 4 === 0) return 'allez'
  // Keep the speaker stable if the rider pauses, reloads or changes direction.
  const second = index % 4 === 2
  switch (region) {
    case 'ES': case 'coast': case 'tossa': case 'garraf': case 'maresme': case 'montseny':
    case 'montserrat': case 'cingles': case 'asturias': case 'canaries': case 'catalunya': return second ? 'animo' : 'vamos'
    case 'IT': case 'gardena': case 'dolomites': case 'tuscany':
      return second ? (index % 8 === 2 ? 'forza' : 'bravo') : 'vai'
    case 'FR': case 'atlantic': case 'pyrenees': case 'jura': case 'faucille': case 'chalain': case 'herisson': case 'clairvaux':
    case 'sapins': case 'galibier': case 'baume': case 'alps': case 'provence': return second ? 'courage' : 'allez'
    default: return index % 3 === 0 ? 'allez' : undefined
  }
}

// Listener fixed to the rider's ears. The Web Audio default looks along -Z.
export function relativeCall(c: Caller, region: string, s: number, rider: { x: number; y: number; z: number }, tx: number, tz: number): SupporterCall | undefined {
  const phrase = phraseAt(region, c.index)
  if (!phrase) return
  const dx = c.x - rider.x, dz = c.z - rider.z
  return { id: c.s, gap: c.s - s, phrase, right: -tz * dx + tx * dz, up: c.y - rider.y - 1.48, ahead: tx * dx + tz * dz }
}

export function supporterVoice(ctx: AudioContext, bus: AudioNode) {
  const buffers = new Map<Phrase, AudioBuffer | null>()
  let active: { id: number; pan: PannerNode; gain: GainNode; src: AudioBufferSourceNode; end: number } | undefined
  let last = -Infinity
  let lastId: number | undefined
  function move(pan: PannerNode, point: SupporterCall, now: number) {
    pan.positionX.setTargetAtTime(point.right, now, .055)
    pan.positionY.setTargetAtTime(point.up, now, .055)
    pan.positionZ.setTargetAtTime(-point.ahead, now, .055)
  }
  return (point: SupporterCall | undefined, speed: number, volume: number, canStart: boolean): Shot | undefined => {
    const now = ctx.currentTime
    if (active && now >= active.end) active = undefined
    if (active && (!volume || point?.id !== active.id)) {
      active.src.stop()
      active = undefined
    }
    if (!point || !volume || !ctx.createPanner) return
    // Match the quiet recordings against wind and nearby clapping before
    // distance attenuation. They peak between -11 and -8 dBFS.
    const level = volume * (point.phrase === 'allez' ? 4 : 5.5)
    if (active) {
      move(active.pan, point, now)
      active.gain.gain.setTargetAtTime(level, now, .15)
      return
    }
    const key = point.phrase
    if (!buffers.has(key)) {
      buffers.set(key, null)
      // No audio download until a voiced group is within 38 metres.
      void fetch(clips[key]).then(r => r.arrayBuffer()).then(b => ctx.decodeAudioData(b))
        .then(b => buffers.set(key, b)).catch(() => { /* Keep the group silent if this asset is unavailable. */ })
    }
    const buffer = buffers.get(key)
    if (!buffer || !canStart || lastId === point.id || now - last < 8 || speed < 1 ||
        point.gap < 0 || point.gap > Math.max(2, speed * .8 / 3.6)) return
    const src = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createPanner()
    pan.panningModel = 'HRTF'
    pan.distanceModel = 'inverse'
    pan.refDistance = 3
    pan.rolloffFactor = 1.1
    pan.positionX.value = point.right
    pan.positionY.value = point.up
    pan.positionZ.value = -point.ahead
    gain.gain.value = level
    src.buffer = buffer
    src.connect(pan)
    pan.connect(gain)
    gain.connect(bus)
    src.start(now)
    lastId = point.id
    last = now
    active = { id: point.id, src, pan, gain, end: now + buffer.duration }
    return { endsAt: active.end, nodes: [src, pan, gain], sources: [src] }
  }
}
