import { afterEach, describe, expect, it, vi } from 'vitest'
import { RideFramePacer, readRideFrameRate, writeRideFrameRate, type RideFrameRate } from './frame-pacer'

afterEach(() => vi.unstubAllGlobals())

describe('ride frame rate', () => {
  it('defaults to 30 FPS and remembers an explicit choice without depending on storage', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
    }
    expect(readRideFrameRate(storage)).toBe('30')
    writeRideFrameRate(storage, 'uncapped')
    expect(readRideFrameRate(storage)).toBe('uncapped')
    expect(readRideFrameRate(storage, '30')).toBe('30')
    expect(readRideFrameRate(storage, 'bad')).toBe('uncapped')
    writeRideFrameRate(storage, '30')
    expect(readRideFrameRate(storage)).toBe('30')
    const blocked = () => { throw Error('private browsing') }
    expect(readRideFrameRate({ getItem: blocked })).toBe('30')
    expect(() => writeRideFrameRate({ setItem: blocked }, 'uncapped')).not.toThrow()
  })

  function setup() {
    const timer = vi.fn((_fn: () => void, _delay: number) => 87)
    const cancelTimer = vi.fn()
    const frame = vi.fn(() => 32)
    const cancelFrame = vi.fn()
    vi.stubGlobal('window', { setTimeout: timer, clearTimeout: cancelTimer })
    vi.stubGlobal('requestAnimationFrame', frame)
    vi.stubGlobal('cancelAnimationFrame', cancelFrame)
    let rate: RideFrameRate = '30'
    const pacer = new RideFramePacer(() => rate)
    const draw = vi.fn()
    const next = (now: number, riding = true) => pacer.schedule(draw, now, riding)
    const delay = () => timer.mock.calls.at(-1)![1]
    return { pacer, next, delay, timer, cancelTimer, frame, cancelFrame, uncap: () => { rate = 'uncapped' } }
  }

  it('carries fractional milliseconds and rebases after a stall without a short catch-up frame', () => {
    const { next, delay, frame } = setup()
    let now = 0
    for (let i = 0; i < 1800; ++i) {
      next(now)
      expect([33, 34]).toContain(delay())
      now += delay()
    }
    expect(now).toBe(60_000)
    expect(frame).not.toHaveBeenCalled()
    next(60_019)
    expect(delay()).toBe(33)
    next(95_000)
    expect(delay()).toBe(33)
  })

  it('leaves loading and pauses on the display clock and changes modes during a ride', () => {
    const { next, frame, timer, cancelFrame, cancelTimer, pacer, uncap } = setup()
    next(0, false)
    expect(timer).not.toHaveBeenCalled()
    next(16)
    expect(pacer.limited).toBe(true)
    next(49, false)
    expect(pacer.limited).toBe(false)
    next(65)
    uncap()
    next(98)
    expect(pacer.limited).toBe(false)
    expect(frame).toHaveBeenCalledTimes(3)
    expect(timer).toHaveBeenCalledTimes(2)
    pacer.cancel()
    expect(cancelFrame).toHaveBeenCalledWith(32)
    expect(cancelTimer).not.toHaveBeenCalled()
  })

  it('cancels the next timed draw on disposal and forgets stale costs on tab changes', () => {
    const { pacer, next, cancelTimer, cancelFrame } = setup()
    next(0)
    expect(pacer.pressure(33.3, 10)).toBeLessThan(30)
    pacer.noteGpu(20)
    expect(pacer.pressure(34, 11)).toBe(20)
    expect(pacer.pressure(34, 27)).toBe(27)
    expect(pacer.pressure(53, 12)).toBe(53)
    pacer.reset()
    expect(pacer.pressure(32, 10)).toBe(32)
    next(6000)
    expect(pacer.pressure(33, 10)).not.toBe(20)
    pacer.cancel()
    expect(cancelTimer).toHaveBeenCalledWith(87)
    expect(cancelFrame).not.toHaveBeenCalled()
  })
})
