import { afterEach, describe, expect, it, vi } from 'vitest'

async function boot(search = '', saved: string[] = []) {
  vi.resetModules()
  vi.stubGlobal('window', { location: { search }, localStorage: { getItem: () => JSON.stringify(saved) } })
  return import('./flags')
}

afterEach(() => vi.unstubAllGlobals())

describe('real-road rollout', () => {
  it('uses V2 for planned and free rides without opting riders into diagnostics', async () => {
    const { realRoadV2Enabled, flagRequested } = await boot()
    expect(realRoadV2Enabled(false, false)).toBe(true)
    expect(realRoadV2Enabled(false, true)).toBe(true)
    expect(realRoadV2Enabled(true, false)).toBe(false)
    expect(realRoadV2Enabled(true, true)).toBe(false)
    expect(flagRequested('worldv2')).toBe(false)
  })

  it('keeps the previous beta opt-in separate from the classic switch', async () => {
    const { realRoadV2Enabled, flagRequested } = await boot('', ['worldv2'])
    expect(realRoadV2Enabled(false, false)).toBe(true)
    expect(flagRequested('worldv2')).toBe(true)
  })

  it('honours the classic switch from Settings or a link only on planned rides', async () => {
    for (const flags of [await boot('', ['worldv1', 'worldv2']), await boot('?ff=worldv1')]) {
      expect(flags.realRoadV2Enabled(false, false)).toBe(false)
      expect(flags.realRoadV2Enabled(false, true)).toBe(true)
    }
  })
})
