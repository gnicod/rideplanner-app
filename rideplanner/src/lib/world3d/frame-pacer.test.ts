import { describe, expect, it } from 'vitest'
import { RideFramePacer, readRideFrameRate, writeRideFrameRate, type RideFrameRate } from './frame-pacer'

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

  it.each([30, 60, 75, 90, 120, 144, 165, 240])('keeps 30 FPS on a %i Hz refresh clock without accumulating drift', hz => {
    const pacer = new RideFramePacer(() => '30')
    const times = Array.from({ length: 60 * hz }, (_, i) => Math.round(i * 1000 / hz))
    const draws = times.filter(now => pacer.due(now, true))
    expect(Math.abs(draws.length - 1800)).toBeLessThanOrEqual(1)
    const gaps = draws.slice(1).map((t, i) => t - draws[i])
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(22)
    expect(Math.max(...gaps)).toBeLessThanOrEqual(45)
  })

  it.each([59.94, 119.88])('holds a regular cadence on a %s Hz fractional clock', hz => {
    const pacer = new RideFramePacer(() => '30')
    const times = Array.from({ length: Math.round(60 * hz) }, (_, i) => i * 1000 / hz)
    const draws = times.filter(now => pacer.due(now, true))
    expect(draws.length).toBeGreaterThanOrEqual(1798)
    expect(draws.length).toBeLessThanOrEqual(1801)
  })

  it('takes a near-period callback after an early draw and repays the advance', () => {
    const pacer = new RideFramePacer(() => '30')
    // At 60.5 ms the second opportunity after the last draw is 6.17 ms
    // early. Waiting until 80 ms instead would leave a 50 ms interval.
    const ticks = [0, 15, 30, 45, 60.5, 80, 90, 106, 113, 121, 139]
    expect(ticks.filter(t => pacer.due(t, true))).toEqual([0, 30, 60.5, 90, 121])
  })

  it('keeps the minimum spacing and long-term cap on an uneven stream of callbacks', () => {
    const pacer = new RideFramePacer(() => '30')
    const ticks = [0]
    for (let i = 0; i < 1800; i++) {
      const ms = i * 1000 / 30
      ticks.push(ms + 12, ms + 23, ms + 28, ms + 31)
    }
    const draws = ticks.filter(t => pacer.due(t, true))
    expect(Math.abs(draws.length - 1800)).toBeLessThanOrEqual(1)
    const gaps = draws.slice(1).map((t, i) => t - draws[i])
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(22)
    expect(Math.max(...gaps)).toBeLessThan(42)
  })

  it('avoids a short catch-up draw after a late callback', () => {
    const pacer = new RideFramePacer(() => '30')
    expect([0, 49, 70, 83, 100, 116].map(t => pacer.due(t, true))).toEqual([true, true, false, true, false, true])
  })

  it('lets a slow display draw every refresh and resumes after a stall without a burst', () => {
    const pacer = new RideFramePacer(() => '30')
    for (let i = 0; i < 50; i++) expect(pacer.due(i * 41.67, true)).toBe(true)
    const stamps = [8000, 8017, 8033, 8050, 8067]
    expect(stamps.map(t => pacer.due(t, true))).toEqual([true, false, true, false, true])
  })

  it('draws loading and paused frames immediately, including when switching rate', () => {
    let rate: RideFrameRate = '30'
    const pacer = new RideFramePacer(() => rate)
    expect(pacer.due(0, false)).toBe(true)
    expect(pacer.limited).toBe(false)
    expect(pacer.due(8, true)).toBe(true)
    expect(pacer.limited).toBe(true)
    expect(pacer.due(16, true)).toBe(false)
    expect(pacer.due(24, false)).toBe(true)
    expect(pacer.limited).toBe(false)
    expect(pacer.due(32, true)).toBe(true)
    rate = 'uncapped'
    expect(pacer.due(40, true)).toBe(true)
    expect(pacer.limited).toBe(false)
    rate = '30'
    expect(pacer.due(48, true)).toBe(true)
  })

  it('separates a deliberate wait from GPU pressure and forgets stale costs on tab changes', () => {
    const pacer = new RideFramePacer(() => '30')
    pacer.due(0, true)
    expect(pacer.pressure(33.3, 10)).toBeLessThan(30)
    pacer.noteGpu(20)
    expect(pacer.due(14, true)).toBe(false)
    expect(pacer.due(40, true)).toBe(true)
    expect(pacer.pressure(40, 11)).toBe(20)
    expect(pacer.pressure(40, 27)).toBe(27)
    expect(pacer.pressure(53, 12)).toBe(53)
    expect(pacer.due(80, true)).toBe(true)
    expect(pacer.pressure(40, 11)).toBe(40)
    pacer.reset()
    expect(pacer.pressure(32, 10)).toBe(32)
    expect(pacer.due(81, true)).toBe(true)
    expect(pacer.pressure(33, 10)).not.toBe(20)
  })
})
