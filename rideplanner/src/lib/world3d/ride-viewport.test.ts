import { describe, expect, it, vi } from 'vitest'
import { DETAIL_LEVELS } from '@terrae/engine/environment'
import { readRideSize, rideViewport, writeRideSize, type RideSize } from './ride-viewport'

describe('ride resolution', () => {
  it('only remembers a supported choice and tolerates blocked storage', () => {
    const values = new Map<string, string>()
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value) } }
    expect(readRideSize(storage)).toBe('auto')
    writeRideSize(storage, '1080p')
    expect(readRideSize(storage)).toBe('1080p')
    writeRideSize(storage, 'auto')
    expect(readRideSize(storage)).toBe('auto')
    expect(readRideSize({ getItem: () => '720p' })).toBe('auto')
    const blocked = () => { throw new Error('blocked') }
    expect(readRideSize({ getItem: blocked })).toBe('auto')
    expect(() => writeRideSize({ setItem: blocked }, '1080p')).not.toThrow()
    expect(readRideSize(null)).toBe('auto')
  })

  it('keeps tier identity, materials and shadow settings through live changes', () => {
    let pick: RideSize = 'auto'
    const stage = vi.fn(() => ({ clientWidth: 2560, clientHeight: 1440 }))
    const view = rideViewport(stage, () => pick)
    const ultra = DETAIL_LEVELS.ultra
    const { detail, quality } = view.options(ultra)
    expect(detail).toEqual(ultra)
    expect(quality).toBe('auto')
    expect(stage).not.toHaveBeenCalled()
    pick = '1080p'
    expect(view.detail(ultra)).toBe(detail)
    expect(detail).toEqual({ ...ultra, pixelRatio: .75 })
    expect(ultra.pixelRatio).toBe(3)
    expect(view.quality(ultra)).toBe('full')
    expect(view.quality(ultra, 'off')).toBe('off')
    expect(view.quality(DETAIL_LEVELS.low)).toBe(DETAIL_LEVELS.low.post)
    pick = 'auto'
    expect(detail.pixelRatio).toBe(ultra.pixelRatio)
    expect(view.quality(ultra)).toBe('auto')
    expect(view.quality(ultra, 'light')).toBe('light')
  })

  it.each([
    [2560, 1440, 1, 1920, 1080],
    [2048, 1152, 1.25, 1920, 1080],
    [1280, 720, 2, 1920, 1080],
    [1280, 720, 1, 1280, 720],
    [3840, 2160, 1, 1920, 1080],
    [2560, 1080, 1, 1920, 810],
    [1920, 1200, 1, 1728, 1080],
    [1440, 2560, 1, 1080, 1920],
  ])('fits %i × %i at DPR %f without stretching', (clientWidth, clientHeight, dpr, w, h) => {
    const view = rideViewport(() => ({ clientWidth, clientHeight }), () => '1080p')
    const ratio = Math.min(dpr, view.detail(DETAIL_LEVELS.ultra).pixelRatio)
    expect([Math.floor(clientWidth * ratio), Math.floor(clientHeight * ratio)]).toEqual([w, h])
  })

  it('measures the current stage after mounting, resizing and rotating without another tier change', () => {
    let host: { clientWidth: number; clientHeight: number } | null = null
    const view = rideViewport(() => host, () => '1080p')
    const level = view.detail(DETAIL_LEVELS.low)
    expect(level.pixelRatio).toBe(DETAIL_LEVELS.low.pixelRatio)
    host = { clientWidth: 0, clientHeight: 0 }
    expect(level.pixelRatio).toBe(DETAIL_LEVELS.low.pixelRatio)
    host = { clientWidth: 2560, clientHeight: 1440 }
    expect(level.pixelRatio).toBe(.75)
    host = { clientWidth: 1080, clientHeight: 1920 }
    expect(level.pixelRatio).toBe(1)
    host = { clientWidth: 600, clientHeight: 375 }
    expect(level.pixelRatio).toBe(DETAIL_LEVELS.low.pixelRatio)
  })
})
