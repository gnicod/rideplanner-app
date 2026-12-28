import { describe, expect, it } from 'vitest'
import { createAmbientEngine, IDLE_STOP_S, MAX_SHOTS } from './ambient-engine'
import { IDLE_STATE, mixFor, type AmbientState } from './ambient-mix'
import { FakeAudioContext } from './fake-audio-context'
import { DEFAULT_SOUND, type SoundSettings } from './sound-settings'

const setup = (settings: SoundSettings = DEFAULT_SOUND, rng: () => number = () => 0.999) => {
  const ctx = new FakeAudioContext()
  const engine = createAmbientEngine(ctx as unknown as AudioContext, settings, rng)
  return { ctx, engine }
}
const ride = (over: Partial<AmbientState> = {}): AmbientState => ({ ...IDLE_STATE, riding: true, speedKmh: 32, powerW: 220, ...over })
/** Time passes between HUD frames */
const tick = (ctx: FakeAudioContext, s: number) => { ctx.currentTime += s }

describe('the engine builds on a tap and plays within a budget', () => {
  it('starts running, quiet, with a limiter before the speakers', () => {
    const { ctx, engine } = setup()
    expect(ctx.resumes).toBe(1)
    expect(engine.status().running).toBe(true)
    expect(ctx.compressors).toHaveLength(1)
    expect(ctx.compressors[0].connections).toContain(ctx.destination)
    expect(engine.status().shots).toBe(0)
  })

  it('a normal ride on asphalt needs a handful of voices, not a crowd', () => {
    const { ctx, engine } = setup()
    engine.update(ride({ windKmh: 12, headwindKmh: 4 }))
    const s = engine.status()
    expect(s.layers).toEqual(expect.arrayContaining(['wind', 'tyres']))
    expect(s.voices).toBeLessThanOrEqual(6)
    expect(ctx.live).toBeLessThanOrEqual(6)
  })

  it('the worst scene (storm at night, river, village, crowd, moto, car, coasting) stays under 18 sources', () => {
    const { ctx, engine } = setup()
    engine.update(ride({ built: true, river: true, sky: 'storm', precip: 'thunder', crowd: 1, crowdRace: true, motoGapM: 10, carGapM: -12, powerW: 0, night: 1, biome: 'savanna' }))
    expect(ctx.live).toBeLessThanOrEqual(18)
    expect(engine.status().layers.length).toBeGreaterThanOrEqual(8)
  })
})

describe('crossfades', () => {
  it('every level change is a smooth approach, never a jump', () => {
    const { ctx, engine } = setup()
    engine.update(ride())
    tick(ctx, 0.2)
    engine.update(ride({ surface: 'gravel' }))
    const tcs = [...ctx.gains, ...ctx.biquads].flatMap((n) => ('gain' in n ? n.gain.targets : n.frequency.targets)).map((t) => t.tc)
    expect(tcs.length).toBeGreaterThan(10)
    expect(Math.min(...tcs)).toBeGreaterThanOrEqual(0.15)
  })

  it('asphalt gives way to gravel: the new voice starts at once, the old one fades and lets go later', () => {
    const { ctx, engine } = setup()
    engine.update(ride({ surface: 'asphalt' }))
    const before = ctx.live
    tick(ctx, 0.2)
    engine.update(ride({ surface: 'gravel' }))
    expect(ctx.live).toBe(before + 1)
    // Still there a moment later (fading), gone after the idle time
    tick(ctx, 1)
    engine.update(ride({ surface: 'gravel' }))
    expect(ctx.live).toBe(before + 1)
    tick(ctx, IDLE_STOP_S + 1)
    engine.update(ride({ surface: 'gravel' }))
    tick(ctx, 0.2)
    engine.update(ride({ surface: 'gravel' }))
    expect(ctx.live).toBe(before)
  })

  it('stopping lets every continuous source go', () => {
    const { ctx, engine } = setup()
    engine.update(ride({ powerW: 0 }))
    expect(engine.status().voices).toBeGreaterThan(0)
    tick(ctx, 1)
    engine.update(ride({ speedKmh: 0, powerW: 0 }))
    tick(ctx, IDLE_STOP_S + 1)
    engine.update(ride({ speedKmh: 0, powerW: 0 }))
    tick(ctx, 0.5)
    engine.update(ride({ speedKmh: 0, powerW: 0 }))
    expect(engine.status().layers).not.toContain('wind')
    expect(engine.status().layers).not.toContain('tyres')
    expect(engine.status().layers).not.toContain('freewheel')
  })
})

describe('mute, settings, hidden tab', () => {
  it('muting zeroes the master and suspends the context; unmuting resumes it', () => {
    const { ctx, engine } = setup()
    engine.update(ride())
    expect(engine.status().master).toBeGreaterThan(0)
    engine.setSettings({ ...DEFAULT_SOUND, muted: true })
    expect(engine.status().master).toBe(0)
    expect(engine.status().running).toBe(false)
    expect(ctx.state).toBe('suspended')
    engine.setSettings({ ...DEFAULT_SOUND, muted: false })
    expect(engine.status().running).toBe(true)
    expect(ctx.state).toBe('running')
    expect(engine.status().master).toBeGreaterThan(0)
  })

  it('a hidden tab suspends the context and a visible one resumes it', () => {
    const { ctx, engine } = setup()
    engine.setHidden(true)
    expect(ctx.state).toBe('suspended')
    expect(engine.status().running).toBe(false)
    engine.setHidden(false)
    expect(ctx.state).toBe('running')
    expect(engine.status().running).toBe(true)
  })

  it('a tab that starts hidden stays quiet; a master of 0 counts as muted', () => {
    const { ctx, engine } = setup()
    engine.setHidden(true)
    engine.setSettings({ ...DEFAULT_SOUND, master: 0 })
    engine.setHidden(false)
    expect(engine.status().running).toBe(false)
    expect(ctx.state).toBe('suspended')
  })

  it('the master volume follows the setting (squared)', () => {
    const { engine } = setup({ ...DEFAULT_SOUND, master: 0.5 })
    expect(engine.status().master).toBeCloseTo(0.25)
    engine.setSettings({ ...DEFAULT_SOUND, master: 1 })
    expect(engine.status().master).toBeCloseTo(1)
  })

  it('a layer set to 0 builds no voice for it', () => {
    const { engine } = setup({ ...DEFAULT_SOUND, layers: { ...DEFAULT_SOUND.layers, wind: 0 } })
    engine.update(ride({ speedKmh: 45 }))
    expect(engine.status().layers).not.toContain('wind')
    expect(engine.status().layers).toContain('tyres')
  })
})

describe('one-off sounds', () => {
  it('birds fire from the state, to the left or right, and are let go when they end', () => {
    let i = 0
    // A spread of draws: 0 always fires; the rest place the bird
    const draws = [0, 0.1, 0.9, 0.3, 0.7, 0.2, 0.8, 0.4, 0.6, 0.5]
    const { ctx, engine } = setup(DEFAULT_SOUND, () => (i === 0 ? (i++, 0) : draws[i++ % draws.length]))
    engine.update(ride({ season: 'spring', speedKmh: 0 }))
    tick(ctx, 1)
    engine.update(ride({ season: 'spring', speedKmh: 0 }))
    expect(engine.status().shots).toBeGreaterThanOrEqual(1)
    expect(ctx.panners.length).toBeGreaterThanOrEqual(1)
    for (const p of ctx.panners) expect(Math.abs(p.pan.value)).toBeLessThanOrEqual(1)
    const first = ctx.panners[0]
    tick(ctx, 20)
    engine.update(ride({ season: 'winter', biome: 'ice', speedKmh: 0 }))
    expect(first.disconnected).toBe(true)
  })

  it('never more than MAX_SHOTS at once, and a muted layer fires none', () => {
    const { ctx, engine } = setup(DEFAULT_SOUND, () => 0)
    const busy = ride({ season: 'spring', band: 'subalpine', altitudeM: 1600, crowd: 1, crowdRace: true, built: false, sky: 'storm', precip: 'thunder' })
    for (let k = 0; k < 12; k++) {
      tick(ctx, 0.25)
      engine.update(busy)
    }
    expect(engine.status().shots).toBeLessThanOrEqual(MAX_SHOTS)
    expect(engine.status().shots).toBeGreaterThan(0)
    const quiet = setup({ ...DEFAULT_SOUND, layers: { ...DEFAULT_SOUND.layers, birds: 0, cowbells: 0, crowd: 0, rain: 0, village: 0 } }, () => 0)
    for (let k = 0; k < 12; k++) {
      tick(quiet.ctx, 0.25)
      quiet.engine.update(busy)
    }
    expect(quiet.engine.status().shots).toBe(0)
  })

  it('no one-off sounds while muted', () => {
    const { ctx, engine } = setup({ ...DEFAULT_SOUND, muted: true }, () => 0)
    for (let k = 0; k < 6; k++) {
      tick(ctx, 0.25)
      engine.update(ride({ season: 'spring' }))
    }
    expect(engine.status().shots).toBe(0)
  })
})

describe('tunnels', () => {
  it('the master filter closes and the echo opens inside, and back outside', () => {
    const { ctx, engine } = setup()
    const tunnelLp = ctx.biquads[0]
    engine.update(ride())
    expect(tunnelLp.frequency.target).toBe(20000)
    tick(ctx, 0.2)
    engine.update(ride({ tunnel: true }))
    expect(tunnelLp.frequency.target).toBeLessThan(4000)
    tick(ctx, 0.2)
    engine.update(ride({ tunnel: false }))
    expect(tunnelLp.frequency.target).toBe(20000)
  })
})

describe('dispose', () => {
  it('lets every source go, closes the context and ignores later updates', () => {
    const { ctx, engine } = setup()
    engine.update(ride({ powerW: 0 }))
    engine.dispose()
    expect(ctx.live).toBe(0)
    expect(ctx.closed).toBe(true)
    const n = ctx.sources.length
    engine.update(ride({ surface: 'cobbles' }))
    expect(ctx.sources.length).toBe(n)
  })
})

describe('race radio cue', () => {
  it('plays walkie-talkie squelch and tones when active, and stays silent when muted or radio=0', () => {
    const { ctx, engine } = setup()
    engine.update(ride())
    const oscBefore = ctx.oscs.length
    engine.playRadio('urgent')
    expect(engine.status().shots).toBe(1)
    expect(ctx.oscs.length).toBeGreaterThan(oscBefore)

    const muted = setup({ ...DEFAULT_SOUND, muted: true })
    muted.engine.playRadio('urgent')
    expect(muted.engine.status().shots).toBe(0)

    const off = setup({ ...DEFAULT_SOUND, layers: { ...DEFAULT_SOUND.layers, radio: 0 } })
    off.engine.update(ride())
    off.engine.playRadio('info')
    expect(off.engine.status().shots).toBe(0)
  })
})

it('releases the roadside applause and roar sources after leaving a group', () => {
  const { ctx, engine } = setup()
  engine.update(ride())
  const baseline = engine.status().voices
  engine.update(ride({ roadsideCrowd: 1 }))
  expect(engine.status().voices).toBe(baseline + 2)
  expect(engine.status().layers).toContain('crowd')
  engine.update(ride())
  tick(ctx, IDLE_STOP_S + .2)
  engine.update(ride())
  expect(engine.status().voices).toBe(baseline)
  engine.dispose()
})

it('softens the wind on a wheel and brightens it at descent speeds', () => {
  const wind = (speedKmh: number, draft = 1) => mixFor(ride({ speedKmh, draft }), DEFAULT_SOUND).wind
  expect(wind(40, .64).gain).toBeLessThan(wind(40).gain)
  expect(wind(75).cutoff).toBeGreaterThan(wind(60).cutoff)
})

it('raises applause near spectators only and respects crowd volume', () => {
  const s = ride({ crowd: .8, crowdRace: true, reaction: 1 })
  const live = mixFor(s, DEFAULT_SOUND)
  expect(live.crowd.applause).toBeGreaterThan(0)
  expect(live.events.cowbell.rate).toBeGreaterThan(0)
  expect(mixFor(s, { ...DEFAULT_SOUND, layers: { ...DEFAULT_SOUND.layers, cowbells: 0 } }).events.cowbell.rate).toBe(0)
  expect(live.events.cheer.rate).toBeGreaterThan(mixFor({ ...s, reaction: 0 }, DEFAULT_SOUND).events.cheer.rate)
  expect(mixFor({ ...s, crowd: 0 }, DEFAULT_SOUND).crowd.roar).toBe(0)
  const muted = mixFor(s, { ...DEFAULT_SOUND, layers: { ...DEFAULT_SOUND.layers, crowd: 0 } })
  expect(muted.crowd).toEqual({ roar: 0, applause: 0 })
  expect(muted.events.cheer.rate).toBe(0)
})
