import { describe, expect, it } from 'vitest'
import { raceCueAction, approachingRaceLine, engineTvPick, FIRST_QUIET_S, ShotDirector, type Moment } from './tv-director'
import { readTvPick, writeTvPick } from './view-prefs'

const moment = (t: number, overrides: Partial<Moment> = {}): Moment => ({
  t, busy: false, covered: false, low: true,
  scene: () => ({ hairpins: 0, summitM: null, water: false, village: false, bridge: false, viewM: 0, grade: 0 }),
  ...overrides,
})

describe('always-on TV cameras', () => {
  it('starts on an ordinary flat road and cuts straight between shots during race efforts', () => {
    const d = new ShotDirector('always', () => 0.5)
    let shot = d.tick(moment(0)).started!
    expect(shot).toBeDefined()
    for (let i = 0; i < 10; i++) {
      const cut = d.tick(moment(shot.t0 + shot.dur, { busy: true }))
      expect(cut.ended).toBe(shot)
      expect(cut.started?.kind).not.toBe(shot.kind)
      shot = cut.started!
    }
  })

  it('respects covered roads, manual control, failed placement and switching off', () => {
    const d = new ShotDirector('always')
    d.tick(moment(0))
    expect(d.tick(moment(1, { covered: true })).ended).toBeDefined()
    expect(d.tick(moment(2)).started).toBeDefined()
    d.interrupt(3)
    expect(d.tick(moment(12))).toEqual({})
    expect(d.tick(moment(13)).started).toBeDefined()
    d.cancel(14)
    expect(d.tick(moment(15)).started).toBeDefined()
    expect(d.setPick('off', 16)).toBeTruthy()
    expect(d.tick(moment(100))).toEqual({})
  })

  it('preserves occasional timing and starts immediately when selected mid-ride', () => {
    const d = new ShotDirector('often')
    expect(d.tick(moment(FIRST_QUIET_S - 1))).toEqual({})
    d.setPick('always', 30)
    expect(d.tick(moment(30)).started).toBeDefined()
    d.setPick('sometimes', 31)
    expect(d.tick(moment(32, { busy: true })).ended).toBeDefined()
    expect(d.tick(moment(33))).toEqual({})
  })

  it('remembers the app setting independently of the engine frequency', () => {
    const saved = new Map<string, string>()
    expect(readTvPick({ getItem: () => null })).toBe('sometimes')
    writeTvPick({ setItem: (key, value) => saved.set(key, value) }, 'always')
    const pick = readTvPick({ getItem: key => saved.get(key) ?? null })
    expect(pick).toBe('always')
    expect(engineTvPick(pick)).toBe('often')
  })
})

it('keeps stationary roadside shots out of the rotation and remaps legacy requests', () => {
  for (const low of [true, false]) {
    const d = new ShotDirector('always', () => 0.66)
    expect(d.force('roadside', moment(0, { low }))?.kind).toBe('moto')
    for (let t = 20; t < 300; t += 20) {
      expect(d.tick(moment(t, { low })).started?.kind).not.toBe('roadside')
    }
  }
})

describe('moto view at scoring lines', () => {
  it.each(['sprint', 'kom'] as const)('covers the last 200 m through the %s line', kind => {
    const lines = [{ kind, at: 1000, id: 'line' }]
    expect([799, 800, 999, 1000, 1001].map(s => approachingRaceLine(lines, s))).toEqual([false, true, true, true, false])
    expect(approachingRaceLine([{ kind: 'finish', at: 1000, id: 'finish' }], 950)).toBe(false)
  })

  it('cuts to moto and stays there past the scheduled cut until the rider crosses', () => {
    const d = new ShotDirector('always', () => 0.5)
    d.force('heli-track', moment(0, { low: false }))
    const shot = d.tick(moment(1, { holdMoto: true, busy: true })).started!
    expect(shot.kind).toBe('moto')
    expect(d.tick(moment(40, { holdMoto: true, busy: true }))).toEqual({})
    expect(d.shot).toBe(shot)
    expect(d.tick(moment(41)).started?.kind).toBe('drone-reveal')
  })

  it('respects interruptions, covered roads and the off setting', () => {
    const d = new ShotDirector('always')
    d.tick(moment(0, { holdMoto: true }))
    d.interrupt(1)
    expect(d.tick(moment(2, { holdMoto: true }))).toEqual({})
    expect(d.tick(moment(12, { holdMoto: true, covered: true }))).toEqual({})
    d.setPick('off', 13)
    expect(d.tick(moment(14, { holdMoto: true }))).toEqual({})
  })
})

it('lets a new shot settle and never restarts its move for a caption alone', () => {
  const shot = { kind: 'heli-track' as const, t0: 12, dur: 10, seed: .4 }
  expect(raceCueAction(null, 'moto', 0, false)).toBe('cut')
  expect(raceCueAction(shot, 'moto', 13, false)).toBe('defer')
  expect(raceCueAction(shot, 'moto', 15, false)).toBe('cut')
  expect(raceCueAction(shot, 'heli-track', 18, false)).toBe('keep')
  expect(raceCueAction(shot, 'heli-track', 18, true)).toBe('cut')
})
