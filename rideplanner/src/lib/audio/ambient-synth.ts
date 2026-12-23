// The ambient sound's raw material, made in the browser: no recordings, so nothing to download and
// no licence to carry (founder budget was 1.5 MB of audio; this is 0 bytes over the wire). Noise
// buffers for wind, tyres, water and rain, and the one-off sounds (birds, cowbells, cheers,
// thunder, a church bell) as short oscillator and noise phrases with envelopes.
//
// Everything here takes the AudioContext it should build on, so the tests run it on a fake one.

export interface NoiseBuffers {
  white: AudioBuffer
  pink: AudioBuffer
  /** 16 freewheel clicks a second at rate 1 */
  clicks: AudioBuffer
  /** Gravel crunch: dense random impulses */
  crunch: AudioBuffer
  /** Cobble rumble: 20 stone bumps a second at rate 1 */
  bumps: AudioBuffer
}

/** Buffers are made at this rate (the engine resamples): half the memory and time of 44.1 kHz */
export const BUFFER_RATE = 22050

function fill(ctx: BaseAudioContext, seconds: number, f: (d: Float32Array) => void): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.round(seconds * BUFFER_RATE), BUFFER_RATE)
  f(buf.getChannelData(0))
  return buf
}

/** A seeded generator so the buffers are the same every time (and tests can pin them) */
function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

// Two nearby supporters clap at slightly different tempos. Each palm strike has
// a short, bright attack and a softer, lower resonance. Only built on first use.
export function makeApplause(ctx: BaseAudioContext) {
  const rand = lcg(71)
  return fill(ctx, 4, d => {
    for (const tempo of [.42, .34]) {
      for (let t = rand() * .24; t < 3.9; t += tempo + (rand() - .5) * .075) {
        const start = Math.floor(t * BUFFER_RATE)
        const strength = .48 + rand() * .46
        let body = 0
        for (let i = 0; i < .095 * BUFFER_RATE; i++) {
          const noise = rand() * 2 - 1
          body += .36 * (noise - body)
          const ms = i * 1000 / BUFFER_RATE
          d[start + i] += strength * Math.min(1, ms) *
            (.57 * noise * Math.exp(-ms / 7) + body * Math.exp(-ms / 21))
        }
      }
    }
  })
}

export function makeNoiseBuffers(ctx: BaseAudioContext): NoiseBuffers {
  const white = fill(ctx, 2, (d) => {
    const r = lcg(1)
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1
  })
  // Pink noise (Paul Kellet's filter), scaled to about the same level as the white
  const pink = fill(ctx, 3, (d) => {
    const r = lcg(2)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    for (let i = 0; i < d.length; i++) {
      const w = r() * 2 - 1
      b0 = 0.99886 * b0 + w * 0.0555179
      b1 = 0.99332 * b1 + w * 0.0750759
      b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.8665 * b3 + w * 0.3104856
      b4 = 0.55 * b4 + w * 0.5329522
      b5 = -0.7616 * b5 - w * 0.016898
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
      b6 = w * 0.115926
    }
  })
  const clicks = fill(ctx, 1, (d) => {
    const r = lcg(3)
    const per = Math.round(BUFFER_RATE / 16)
    const len = Math.round(BUFFER_RATE * 0.004)
    for (let c = 0; c < 16; c++) {
      const a = 0.6 + 0.4 * r()
      for (let i = 0; i < len; i++) d[c * per + i] = (r() * 2 - 1) * a * Math.exp((-5 * i) / len)
    }
  })
  const crunch = fill(ctx, 1, (d) => {
    const r = lcg(4)
    const len = Math.round(BUFFER_RATE * 0.0015)
    for (let n = 0; n < 450; n++) {
      const at = Math.floor(r() * (d.length - len))
      const a = (r() * r()) * 1.2
      for (let i = 0; i < len; i++) d[at + i] += (r() * 2 - 1) * a * Math.exp((-4 * i) / len)
    }
    for (let i = 0; i < d.length; i++) d[i] = Math.max(-1, Math.min(1, d[i]))
  })
  const bumps = fill(ctx, 1, (d) => {
    const r = lcg(5)
    const per = Math.round(BUFFER_RATE / 20)
    const len = Math.round(BUFFER_RATE * 0.03)
    for (let c = 0; c < 20; c++) {
      const a = 0.35 + 0.65 * r()
      const at = c * per + Math.floor(r() * per * 0.3)
      const f = 70 + 50 * r()
      for (let i = 0; i < len && at + i < d.length; i++) d[at + i] += Math.sin((2 * Math.PI * f * i) / BUFFER_RATE) * a * Math.exp((-6 * i) / len) + (r() * 2 - 1) * 0.15 * a * Math.exp((-12 * i) / len)
    }
  })
  return { white, pink, clicks, crunch, bumps }
}

/** The pieces a one-off sound is wired from */
export interface ShotEnv {
  ctx: BaseAudioContext
  /** Where it plays (the engine's bus) */
  dest: AudioNode
  buffers: NoiseBuffers
  rng: () => number
}

/** A one-off sound: when it is over (context seconds) and the nodes to let go of */
export interface Shot {
  endsAt: number
  nodes: AudioNode[]
  sources: Array<AudioScheduledSourceNode>
}

function panner(env: ShotEnv, pan: number): AudioNode {
  const ctx = env.ctx
  if (typeof ctx.createStereoPanner !== 'function') return env.dest
  const p = ctx.createStereoPanner()
  p.pan.value = pan
  p.connect(env.dest)
  return p
}

/** Start a noise buffer for `dur` s from a random point */
function noise(env: ShotEnv, buf: AudioBuffer, t: number, dur: number): AudioBufferSourceNode {
  const s = env.ctx.createBufferSource()
  s.buffer = buf
  s.loop = true
  s.start(t, env.rng() * Math.max(0, buf.duration - 0.1))
  s.stop(t + dur)
  return s
}

/** Birds: a tweet series or a falling whistle (no fast two-note trill: it sounded like a phone ring), somewhere to the left or right */
export function birdShot(env: ShotEnv, t: number, level: number): Shot {
  const { ctx, rng } = env
  const g = ctx.createGain()
  const o = ctx.createOscillator()
  o.type = 'sine'
  const pan = panner(env, rng() * 1.6 - 0.8)
  o.connect(g)
  g.connect(pan)
  const peak = 0.3 * level * (0.3 + 0.7 * rng())
  g.gain.setValueAtTime(0, t)
  const kind = rng() < 0.65 ? 0 : 2
  const f0 = 2200 + rng() * 2400
  let end = t
  if (kind === 0) {
    // Tweets: 2 to 4 notes, each a small slide
    const n = 2 + Math.floor(rng() * 3)
    const up = rng() < 0.5 ? 1.3 : 0.75
    for (let i = 0; i < n; i++) {
      const a = t + i * 0.17
      const f = f0 * (1 + 0.08 * i)
      o.frequency.setValueAtTime(f, a)
      o.frequency.linearRampToValueAtTime(f * up, a + 0.09)
      g.gain.setValueAtTime(0, a)
      g.gain.linearRampToValueAtTime(peak, a + 0.015)
      g.gain.linearRampToValueAtTime(0, a + 0.1)
      end = a + 0.12
    }
  } else {
    // A falling whistle, twice
    for (let i = 0; i < 2; i++) {
      const a = t + i * 0.5
      o.frequency.setValueAtTime(3900, a)
      o.frequency.exponentialRampToValueAtTime(2400, a + 0.35)
      g.gain.setValueAtTime(0, a)
      g.gain.linearRampToValueAtTime(peak, a + 0.05)
      g.gain.linearRampToValueAtTime(0, a + 0.38)
      end = a + 0.4
    }
  }
  o.start(t)
  o.stop(end + 0.05)
  return { endsAt: end + 0.1, nodes: [o, g, pan], sources: [o] }
}

/** Cowbells: 2 to 5 clinks of a dull bell, unevenly spaced, a little to one side */
export function cowbellShot(env: ShotEnv, t: number, level: number): Shot {
  const { ctx, rng } = env
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 900
  bp.Q.value = 1.5
  const pan = panner(env, rng() * 1.4 - 0.7)
  bp.connect(pan)
  const nodes: AudioNode[] = [bp, pan]
  const sources: AudioScheduledSourceNode[] = []
  const n = 2 + Math.floor(rng() * 4)
  const f1 = 480 + rng() * 140
  let at = t
  for (let k = 0; k < n; k++) {
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.35 * level * (0.6 + 0.4 * rng()), at + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.4)
    g.connect(bp)
    nodes.push(g)
    for (const f of [f1, f1 * 1.51]) {
      const o = ctx.createOscillator()
      o.type = 'triangle'
      o.frequency.value = f
      o.connect(g)
      o.start(at)
      o.stop(at + 0.45)
      sources.push(o)
      nodes.push(o)
    }
    at += 0.16 + 0.35 * rng()
  }
  return { endsAt: at + 0.5, nodes, sources }
}

/** A crowd cheer: a swell of voices and one whoop, 3 s */
export function cheerShot(env: ShotEnv, t: number, level: number): Shot {
  const { ctx, rng } = env
  const n = noise(env, env.buffers.pink, t, 3.2)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 800 + rng() * 500
  bp.Q.value = 0.8
  const g = ctx.createGain()
  const peak = 1.1 * level
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(peak, t + 0.45)
  g.gain.setValueAtTime(peak * 0.9, t + 1.5)
  g.gain.linearRampToValueAtTime(0, t + 3)
  const pan = panner(env, rng() * 1.6 - 0.8)
  n.connect(bp)
  bp.connect(g)
  g.connect(pan)
  const w = ctx.createOscillator()
  const wg = ctx.createGain()
  w.type = 'triangle'
  w.frequency.setValueAtTime(330, t + 0.3)
  w.frequency.linearRampToValueAtTime(520, t + 0.8)
  wg.gain.setValueAtTime(0, t + 0.3)
  wg.gain.linearRampToValueAtTime(0.06 * level, t + 0.5)
  wg.gain.linearRampToValueAtTime(0, t + 1.1)
  w.connect(wg)
  wg.connect(pan)
  w.start(t + 0.3)
  w.stop(t + 1.2)
  return { endsAt: t + 3.3, nodes: [n, bp, g, pan, w, wg], sources: [n, w] }
}

/** Thunder: a crack and a long falling rumble */
export function thunderShot(env: ShotEnv, t: number, level: number): Shot {
  const { ctx, rng } = env
  const pan = panner(env, rng() * 1.2 - 0.6)
  const crack = noise(env, env.buffers.white, t, 0.3)
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.value = 1500
  const cg = ctx.createGain()
  cg.gain.setValueAtTime(0.5 * level, t)
  cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
  crack.connect(hp)
  hp.connect(cg)
  cg.connect(pan)
  const rum = noise(env, env.buffers.pink, t, 6)
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(700, t)
  lp.frequency.exponentialRampToValueAtTime(90, t + 5.5)
  const rg = ctx.createGain()
  rg.gain.setValueAtTime(0, t)
  rg.gain.linearRampToValueAtTime(1.3 * level, t + 0.06)
  rg.gain.linearRampToValueAtTime(0.5 * level, t + 0.7)
  rg.gain.linearRampToValueAtTime(1.0 * level, t + 1.2)
  rg.gain.linearRampToValueAtTime(0.4 * level, t + 2.2)
  rg.gain.linearRampToValueAtTime(0.7 * level, t + 2.8)
  rg.gain.linearRampToValueAtTime(0, t + 5.8)
  rum.connect(lp)
  lp.connect(rg)
  rg.connect(pan)
  return { endsAt: t + 6.1, nodes: [crack, hp, cg, rum, lp, rg, pan], sources: [crack, rum] }
}

/** A church bell struck three times, far off */
export function bellShot(env: ShotEnv, t: number, level: number): Shot {
  const { ctx, rng } = env
  const pan = panner(env, rng() * 1.4 - 0.7)
  const nodes: AudioNode[] = [pan]
  const sources: AudioScheduledSourceNode[] = []
  const base = 330 + rng() * 120
  for (let k = 0; k < 3; k++) {
    const at = t + k * 2.4
    for (const [mul, amp, decay] of [[1, 0.3, 2.6], [2.76, 0.12, 1.5], [5.4, 0.05, 0.8]] as const) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.value = base * mul
      g.gain.setValueAtTime(0.0001, at)
      g.gain.linearRampToValueAtTime(amp * level, at + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, at + decay)
      o.connect(g)
      g.connect(pan)
      o.start(at)
      o.stop(at + decay + 0.05)
      nodes.push(o, g)
      sources.push(o)
    }
  }
  return { endsAt: t + 2 * 2.4 + 2.8, nodes, sources }
}

export type RadioCueKind = 'info' | 'urgent' | 'warn'

/** Race Radio walkie-talkie PTT squelch burst + earpiece tone phrase + trailing squelch tail */
export function radioCueShot(env: ShotEnv, t: number, level: number, kind: RadioCueKind): Shot {
  const { ctx } = env
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.value = 1850
  bp.Q.value = 2.2
  bp.connect(env.dest)
  const nodes: AudioNode[] = [bp]
  const sources: AudioScheduledSourceNode[] = []

  const squelch = (at: number, dur: number, amp: number) => {
    const n = noise(env, env.buffers.white, at, dur + 0.01)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(amp * level, at + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    n.connect(g)
    g.connect(bp)
    nodes.push(n, g)
    sources.push(n)
  }

  // Opening PTT click-hiss
  squelch(t, 0.04, 0.28)
  const tones = kind === 'urgent' ? [1320, 1660, 1980] : kind === 'warn' ? [960, 660] : [1040, 1380]
  let at = t + 0.045
  for (const freq of tones) {
    const dur = kind === 'urgent' ? 0.05 : 0.045
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.value = freq
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(0.24 * level, at + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    o.connect(g)
    g.connect(bp)
    o.start(at)
    o.stop(at + dur + 0.01)
    nodes.push(o, g)
    sources.push(o)
    at += dur + 0.015
  }
  // Trailing squelch tail
  squelch(at, 0.03, 0.18)
  return { endsAt: at + 0.06, nodes, sources }
}
