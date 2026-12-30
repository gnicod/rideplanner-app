import { crowdSound } from './crowd-sound'
import { raceRadio, type RadioCall } from './race-radio-voice'
// The ambient sound engine: turns the mix (ambient-mix.ts) into Web Audio. Cheap on phones by
// design: a continuous layer's sources exist only while the layer is audible (they stop a few
// seconds after it fades out), one-off sounds are capped, the context is suspended while the tab
// is hidden or the sound is muted, and everything ends in one limiter.
//
//   layers -> bus -> tunnel low-pass -> master -> limiter -> speakers
//                 \-> echo (delay + feedback), mixed in by the tunnel
//
// The context is built by the caller after a tap (browsers keep audio locked until then).

import { supporterVoice } from './supporter-call'
import { activeLayers, eventsDue, mixFor, volumeGain, type AmbientState, type EventKind, type Mix, IDLE_STATE } from './ambient-mix'
import { bellShot, birdShot, cheerShot, cowbellShot, makeApplause, makeNoiseBuffers, radioCueShot, thunderShot, type NoiseBuffers, type RadioCueKind, type Shot, type ShotEnv } from './ambient-synth'
import type { LayerId, SoundSettings } from './sound-settings'

export interface EngineStatus {
  /** The context is running (not suspended by a hidden tab or the mute) */
  running: boolean
  /** Layers making sound now */
  layers: LayerId[]
  /** Continuous sound sources alive */
  voices: number
  /** One-off sounds playing */
  shots: number
  /** Master gain target */
  master: number
}

export interface AmbientEngine {
  /** The ride's state, about 8 times a second */
  update(state: AmbientState): void
  setSettings(s: SoundSettings): void
  /** The tab is hidden (true): the context suspends; shown again: it resumes */
  setHidden(hidden: boolean): void
  /** Play a Race Radio walkie-talkie squelch/earpiece cue */
  playSignal(go: boolean): void
  playRadio(kind: RadioCueKind, call?: RadioCall): void
  status(): EngineStatus
  dispose(): void
}

/** At most this many one-off sounds at once (a phone mixes a handful of voices, not a crowd) */
export const MAX_SHOTS = 4
/** A faded-out layer lets go of its sources after this many seconds */
export const IDLE_STOP_S = 4
const EPS = 0.002

/** A continuous layer: its sources exist while it is audible */
interface Gate<T extends { stop(): void; voices: number }> {
  out: GainNode
  drive(target: number, tc: number, now: number): T | null
  voices(): number
  dispose(): void
}

function gate<T extends { stop(): void; voices: number }>(ctx: BaseAudioContext, dest: AudioNode, build: (out: GainNode) => T): Gate<T> {
  const out = ctx.createGain()
  out.gain.value = 0
  out.connect(dest)
  let inner: T | null = null
  let quietSince = -1
  return {
    out,
    drive(target, tc, now) {
      if (target > EPS) {
        quietSince = -1
        if (!inner) inner = build(out)
      } else if (inner) {
        if (quietSince < 0) quietSince = now
        else if (now - quietSince > IDLE_STOP_S) {
          inner.stop()
          inner = null
          quietSince = -1
        }
      }
      out.gain.setTargetAtTime(target, now, tc)
      return inner
    },
    voices: () => inner?.voices ?? 0,
    dispose() {
      inner?.stop()
      inner = null
      out.disconnect()
    },
  }
}

function loop(ctx: BaseAudioContext, buf: AudioBuffer, rate = 1): AudioBufferSourceNode {
  const s = ctx.createBufferSource()
  s.buffer = buf
  s.loop = true
  s.playbackRate.value = rate
  s.start()
  return s
}

function filter(ctx: BaseAudioContext, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  return f
}

/** A slow oscillator that wobbles `target` by `depth` around its own value */
function lfo(ctx: BaseAudioContext, hz: number, depth: number, target: AudioParam, type: OscillatorType = 'sine'): { stop(): void; osc: OscillatorNode } {
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.value = hz
  const d = ctx.createGain()
  d.gain.value = depth
  o.connect(d)
  d.connect(target)
  o.start()
  return { osc: o, stop: () => { o.stop(); o.disconnect(); d.disconnect() } }
}

export function createAmbientEngine(ctx: AudioContext, initial: SoundSettings, rng: () => number = Math.random): AmbientEngine {
  const buffers: NoiseBuffers = makeNoiseBuffers(ctx)
  let radio: ReturnType<typeof raceRadio> | undefined
  let settings = initial
  let state: AmbientState = IDLE_STATE
  let mix: Mix = mixFor(state, settings)
  let hidden = false
  let running = false
  let lastTick = -1
  let disposed = false
  const shots: Shot[] = []

  // ----- the chain: bus -> tunnel low-pass -> master -> limiter -----
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -12
  limiter.knee.value = 8
  limiter.ratio.value = 12
  limiter.attack.value = 0.003
  limiter.release.value = 0.2
  limiter.connect(ctx.destination)
  const master = ctx.createGain()
  master.gain.value = 0
  master.connect(limiter)
  const tunnelLp = filter(ctx, 'lowpass', 20000, 0.5)
  tunnelLp.connect(master)
  const bus = ctx.createGain()
  bus.connect(tunnelLp)
  // The tunnel's echo: a 60 ms delay with a darkening feedback
  const delay = ctx.createDelay(0.5)
  delay.delayTime.value = 0.06
  const fb = ctx.createGain()
  fb.gain.value = 0.5
  const fbLp = filter(ctx, 'lowpass', 1800, 0.5)
  const wet = ctx.createGain()
  wet.gain.value = 0
  bus.connect(delay)
  delay.connect(fbLp)
  fbLp.connect(fb)
  fb.connect(delay)
  delay.connect(wet)
  wet.connect(master)

  // Slow wobbles (a river's babble, a crowd's swell, the waves) share one oscillator per rate: a
  // voice saved on a phone for each layer that has one
  const slow = new Map<number, OscillatorNode>()
  const wobble = (hz: number, depth: number, target: AudioParam): (() => void) => {
    let o = slow.get(hz)
    if (!o) {
      o = ctx.createOscillator()
      o.frequency.value = hz
      o.start()
      slow.set(hz, o)
    }
    const d = ctx.createGain()
    d.gain.value = depth
    o.connect(d)
    d.connect(target)
    return () => d.disconnect()
  }

  // ----- continuous layers -----
  const wind = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.pink)
    const hp = filter(ctx, 'highpass', 60)
    const lp = filter(ctx, 'lowpass', 600, 0.8)
    src.connect(hp)
    hp.connect(lp)
    lp.connect(out)
    return { lp, voices: 1, stop: () => { src.stop(); src.disconnect(); lp.disconnect(); hp.disconnect() } }
  })
  const tyreAsphalt = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.white)
    const lo = filter(ctx, 'lowpass', 700)
    const hiss = filter(ctx, 'highpass', 3000)
    const hissGain = ctx.createGain()
    hissGain.gain.value = 0
    src.connect(lo)
    lo.connect(out)
    src.connect(hiss)
    hiss.connect(hissGain)
    hissGain.connect(out)
    return { hissGain, voices: 1, stop: () => { src.stop(); src.disconnect(); lo.disconnect(); hiss.disconnect(); hissGain.disconnect() } }
  })
  const tyreGravel = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.crunch)
    const hp = filter(ctx, 'highpass', 1200)
    src.connect(hp)
    hp.connect(out)
    return { src, voices: 1, stop: () => { src.stop(); src.disconnect(); hp.disconnect() } }
  })
  const tyreCobbles = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.bumps)
    const lp = filter(ctx, 'lowpass', 500)
    src.connect(lp)
    lp.connect(out)
    return { src, voices: 1, stop: () => { src.stop(); src.disconnect(); lp.disconnect() } }
  })
  const freewheel = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.clicks)
    const hp = filter(ctx, 'highpass', 1800)
    const lp = filter(ctx, 'lowpass', 7000)
    src.connect(hp)
    hp.connect(lp)
    lp.connect(out)
    return { src, voices: 1, stop: () => { src.stop(); src.disconnect(); hp.disconnect(); lp.disconnect() } }
  })
  const cicada = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.white)
    const bp = filter(ctx, 'bandpass', 5200, 7)
    const am = ctx.createGain()
    am.gain.value = 0.55
    const a = lfo(ctx, 38, 0.45, am.gain)
    const b = wobble(0.33, 0.3, am.gain)
    src.connect(bp)
    bp.connect(am)
    am.connect(out)
    return { voices: 2, stop: () => { src.stop(); a.stop(); b(); src.disconnect(); bp.disconnect(); am.disconnect() } }
  })
  const cricket = gate(ctx, bus, (out) => {
    const o = ctx.createOscillator()
    o.type = 'sine'
    o.frequency.value = 4400
    const g1 = ctx.createGain()
    g1.gain.value = 0.5
    const g2 = ctx.createGain()
    g2.gain.value = 0.5
    const a = lfo(ctx, 31, 0.5, g1.gain, 'square')
    const b = lfo(ctx, 2.7, 0.5, g2.gain, 'square')
    o.connect(g1)
    g1.connect(g2)
    g2.connect(out)
    o.start()
    return { voices: 2, stop: () => { o.stop(); a.stop(); b.stop(); o.disconnect(); g1.disconnect(); g2.disconnect() } }
  })
  const river = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.pink)
    const bp = filter(ctx, 'bandpass', 900, 0.6)
    const m = ctx.createGain()
    m.gain.value = 0.8
    const a = wobble(0.33, 0.18, m.gain)
    src.connect(bp)
    bp.connect(m)
    m.connect(out)
    return { voices: 1, stop: () => { src.stop(); a(); src.disconnect(); bp.disconnect(); m.disconnect() } }
  })
  const waves = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.pink)
    const lp = filter(ctx, 'lowpass', 600)
    const m = ctx.createGain()
    m.gain.value = 0.55
    const a = wobble(0.11, 0.45, m.gain)
    src.connect(lp)
    lp.connect(m)
    m.connect(out)
    return { voices: 1, stop: () => { src.stop(); a(); src.disconnect(); lp.disconnect(); m.disconnect() } }
  })
  const village = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.pink)
    const bp = filter(ctx, 'bandpass', 520, 0.5)
    src.connect(bp)
    bp.connect(out)
    return { voices: 1, stop: () => { src.stop(); src.disconnect(); bp.disconnect() } }
  })
  const rain = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.white)
    const hp = filter(ctx, 'highpass', 1500)
    const lp = filter(ctx, 'lowpass', 9000)
    src.connect(hp)
    hp.connect(lp)
    lp.connect(out)
    return { hp, voices: 1, stop: () => { src.stop(); src.disconnect(); hp.disconnect(); lp.disconnect() } }
  })
  let claps: AudioBuffer | undefined
  const applause = gate(ctx, bus, out => {
    const src = loop(ctx, claps ??= makeApplause(ctx))
    const bp = filter(ctx, 'bandpass', 1450, .72)
    src.connect(bp)
    bp.connect(out)
    return { voices: 1, stop: () => { src.stop(); src.disconnect(); bp.disconnect() } }
  })
  const stands = crowdSound(ctx, bus)
  const roar = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.pink)
    const bp = filter(ctx, 'bandpass', 950, 0.5)
    const m = ctx.createGain()
    m.gain.value = 0.8
    const a = wobble(0.33, 0.2, m.gain)
    src.connect(bp)
    bp.connect(m)
    m.connect(out)
    return { voices: 1, stop: () => { src.stop(); a(); src.disconnect(); bp.disconnect(); m.disconnect() } }
  })
  const moto = gate(ctx, bus, (out) => {
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = 60
    const sub = ctx.createOscillator()
    sub.type = 'square'
    sub.frequency.value = 30
    const subGain = ctx.createGain()
    subGain.gain.value = 0.5
    const lp = filter(ctx, 'lowpass', 650)
    const a = lfo(ctx, 5.5, 22, o.detune)
    o.connect(lp)
    sub.connect(subGain)
    subGain.connect(lp)
    lp.connect(out)
    o.start()
    sub.start()
    return { o, sub, voices: 3, stop: () => { o.stop(); sub.stop(); a.stop(); o.disconnect(); sub.disconnect(); subGain.disconnect(); lp.disconnect() } }
  })
  const car = gate(ctx, bus, (out) => {
    const o = ctx.createOscillator()
    o.type = 'sawtooth'
    o.frequency.value = 40
    const lp = filter(ctx, 'lowpass', 260)
    o.connect(lp)
    lp.connect(out)
    o.start()
    return { o, voices: 1, stop: () => { o.stop(); o.disconnect(); lp.disconnect() } }
  })
  const pelotonWhirr = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.pink)
    const bp = filter(ctx, 'bandpass', 520, 1.1)
    const m = ctx.createGain()
    m.gain.value = 0.85
    const a = wobble(0.45, 0.15, m.gain)
    src.connect(bp)
    bp.connect(m)
    m.connect(out)
    return { bp, voices: 1, stop: () => { src.stop(); a(); src.disconnect(); bp.disconnect(); m.disconnect() } }
  })
  const pelotonClicks = gate(ctx, bus, (out) => {
    const src = loop(ctx, buffers.clicks)
    const bp = filter(ctx, 'bandpass', 3400, 0.8)
    src.connect(bp)
    bp.connect(out)
    return { src, voices: 1, stop: () => { src.stop(); src.disconnect(); bp.disconnect() } }
  })
  const gates = [wind, tyreAsphalt, tyreGravel, tyreCobbles, freewheel, cicada, cricket, river, waves, village, rain, roar, applause, moto, car, pelotonWhirr, pelotonClicks]

  const supporter = supporterVoice(ctx, bus)
  const env: ShotEnv = { ctx, dest: bus, buffers, rng }

  function retune(now: number) {
    const m = mix
    master.gain.setTargetAtTime(m.master, now, 0.15)
    tunnelLp.frequency.setTargetAtTime(20000 - m.tunnel * 17000, now, 0.25)
    wet.gain.setTargetAtTime(0.55 * m.tunnel, now, 0.25)
    const w = wind.drive(m.wind.gain, 0.5, now)
    w?.lp.frequency.setTargetAtTime(m.wind.cutoff * (0.9 + 0.2 * rng()), now, 0.6)
    const ta = tyreAsphalt.drive(m.tyres.asphalt, 0.35, now)
    ta?.hissGain.gain.setTargetAtTime(m.tyres.wet * 0.45, now, 0.5)
    const tg = tyreGravel.drive(m.tyres.gravel, 0.35, now)
    tg?.src.playbackRate.setTargetAtTime(m.tyres.rate, now, 0.3)
    const tc = tyreCobbles.drive(m.tyres.cobbles, 0.35, now)
    tc?.src.playbackRate.setTargetAtTime(m.tyres.rate, now, 0.3)
    const fw = freewheel.drive(m.freewheel.gain, 0.15, now)
    fw?.src.playbackRate.setTargetAtTime(m.freewheel.rate, now, 0.2)
    cicada.drive(m.insects.cicada, 2, now)
    cricket.drive(m.insects.cricket, 2, now)
    river.drive(m.water.river, 1.5, now)
    waves.drive(m.water.waves, 1.5, now)
    village.drive(m.village, 1.5, now)
    const r = rain.drive(m.rain.gain, 1.5, now)
    r?.hp.frequency.setTargetAtTime(900 + 2200 * m.rain.bright, now, 1)
    applause.drive(m.crowd.applause, .16, now)
    stands.drive(running ? m.stageAudience : undefined, now)
    roar.drive(m.stageAudience ? 0 : m.crowd.roar, m.crowd.applause > 0 ? .25 : 1, now)
    const mo = moto.drive(m.engines.moto, 0.3, now)
    mo?.o.frequency.setTargetAtTime(m.engines.motoHz, now, 0.3)
    mo?.sub.frequency.setTargetAtTime(m.engines.motoHz / 2, now, 0.3)
    car.drive(m.engines.car, 0.3, now)?.o.frequency.setTargetAtTime(m.engines.carHz, now, 0.3)
    pelotonWhirr.drive(m.peloton.whirr, 0.35, now)?.bp.frequency.setTargetAtTime(m.peloton.whirrHz, now, 0.3)
    pelotonClicks.drive(m.peloton.clicks, 0.2, now)?.src.playbackRate.setTargetAtTime(m.peloton.clickRate, now, 0.25)
  }

  function prune(now: number) {
    for (let i = shots.length - 1; i >= 0; i--) {
      if (shots[i].endsAt > now) continue
      for (const n of shots[i].nodes) n.disconnect()
      shots.splice(i, 1)
    }
  }

  function fire(kind: EventKind, now: number) {
    const level = mix.events[kind].level
    if (level <= 0 || shots.length >= MAX_SHOTS) return
    const t = now + 0.02
    const make = { bird: birdShot, cowbell: cowbellShot, cheer: cheerShot, thunder: thunderShot, bell: bellShot }[kind]
    shots.push(make(env, t, level))
  }

  /** Run only while it can be heard: a hidden tab or a muted sound suspends the whole context */
  function syncRun() {
    const want = !disposed && !hidden && !settings.muted && settings.master > 0
    if (want === running) return
    running = want
    void (want ? ctx.resume() : ctx.suspend())?.catch?.(() => undefined)
  }

  function apply(withEvents: boolean) {
    if (disposed) return
    syncRun()
    mix = mixFor(state, settings)
    const now = ctx.currentTime
    retune(now)
    prune(now)
    const voice = supporter(state.supporter, state.speedKmh, running ? volumeGain(settings.layers.crowd) * .78 : 0,
      withEvents && shots.length < MAX_SHOTS)
    if (voice) shots.push(voice)
    if (withEvents && running) {
      const dt = lastTick < 0 ? 0 : now - lastTick
      for (const kind of eventsDue(mix.events, dt, rng)) fire(kind, now)
    }
    lastTick = now
  }

  // The first frame: quiet, then the state decides
  running = false
  syncRun()
  apply(false)

  return {
    update(s) {
      state = s
      apply(true)
    },
    setSettings(s) {
      settings = s
      radio?.volume(volumeGain(s.layers.radio))
      if (s.muted || !s.master) radio?.stop()
      apply(false)
    },
    setHidden(h) {
      hidden = h
      if (h) radio?.stop()
      apply(false)
    },
    playSignal(go) {
      if (disposed || !running || settings.layers.radio <= 0) return
      const t = ctx.currentTime
      prune(t)
      const tone = ctx.createOscillator()
      const gain = ctx.createGain()
      tone.frequency.value = go ? 1320 : 880
      const end = t + (go ? 0.38 : 0.14)
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(.22 * volumeGain(settings.layers.radio), t + .008)
      gain.gain.exponentialRampToValueAtTime(.0001, end)
      tone.connect(gain)
      gain.connect(env.dest)
      tone.start(t)
      tone.stop(end)
      shots.push({ endsAt: end, nodes: [tone, gain], sources: [tone] })
    },
    playRadio(kind, call) {
      if (disposed || !running || settings.layers.radio <= 0) return
      const now = ctx.currentTime
      prune(now)
      const level = volumeGain(settings.layers.radio)
      if (level <= 0) return
      if (call) {
        radio ??= raceRadio(ctx, master)
        radio.volume(level)
        radio.play(call, kind !== 'info')
        return
      }
      shots.push(radioCueShot(env, now + 0.01, level, kind))
    },
    status() {
      return {
        running,
        layers: activeLayers(mix),
        voices: gates.reduce((n, g) => n + g.voices(), stands.voices()),
        shots: shots.length,
        master: mix.master,
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      stands.dispose()
      radio?.dispose()
      for (const g of gates) g.dispose()
      for (const o of slow.values()) { o.stop(); o.disconnect() }
      slow.clear()
      for (const sh of shots) for (const n of sh.nodes) n.disconnect()
      shots.length = 0
      for (const n of [bus, delay, fb, fbLp, wet, tunnelLp, master, limiter]) n.disconnect()
      void ctx.close()?.catch?.(() => undefined)
    },
  }
}
