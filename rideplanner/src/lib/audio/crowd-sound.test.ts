import { describe, expect, it, vi } from 'vitest'
import { stageAudience } from '../../../packages/terrae-worlds/src/shared-scene/stage-audience'
import { IDLE_STATE, mixFor } from './ambient-mix'
import { ambientStateFrom } from './ambient-state'
import { DEFAULT_SOUND } from './sound-settings'
import { crowdSound } from './crowd-sound'
import { FakeAudioContext } from './fake-audio-context'

const route = stageAudience(1000)
for (let i = 0; i < 35; i++) {
  route.add(102, -1)
  route.add(302, 1)
}
describe('Grand Tour roadside sound', () => {
  it('uses the occupied side, anticipates spectators, falls away faster behind and supports seeks', () => {
    expect(route.at(102).pan).toBeLessThan(0)
    expect(route.at(302).pan).toBeGreaterThan(0)
    expect(route.at(60).distant).toBeGreaterThan(0)
    expect(route.at(60).nearby).toBe(0)
    expect(route.at(144).distant).toBe(0)
    expect(route.at(102).nearby).toBe(1)
    expect(route.at(800).nearby).toBe(0)
    expect(route.at(102).nearby).toBe(1)
  })
  it('leaves real gaps in the last kilometre, and respects volume, pause and tunnels', () => {
    const state = ambientStateFrom({
      hud: {
        stageAudience: route.at(102),
        distanceM: 102,
        speedKmh: 20,
        scape: 0,
        heading: 0,
        altitudeM: 500,
        surfaceId: 0,
        finished: false,
        tunnel: false,
      },
      riding: true,
      powerW: 280,
      climbs: [],
      mood: null,
      where: null,
      season: 'summer',
      sunElDeg: 30,
      race: { finishM: 950, komM: [180], done: false, carM: null, motoM: null },
    })
    expect(state.crowd).toBe(0)
    const full = mixFor(state, DEFAULT_SOUND)
    expect(full.stageAudience!.distant).toBeGreaterThan(0)
    expect(full.stageAudience!.nearby).toBeGreaterThan(0.5)
    expect(full.events.cheer.rate).toBe(0)
    expect(mixFor({ ...state, tunnel: true }, DEFAULT_SOUND).stageAudience!.nearby).toBeLessThan(
      full.stageAudience!.nearby,
    )
    expect(mixFor({ ...state, riding: false }, DEFAULT_SOUND).stageAudience!.nearby).toBe(0)
    const quiet = mixFor(state, { ...DEFAULT_SOUND, layers: { ...DEFAULT_SOUND.layers, crowd: 0 } })
    expect(quiet.stageAudience!.distant + quiet.stageAudience!.nearby).toBe(0)
    expect(mixFor(IDLE_STATE, DEFAULT_SOUND).stageAudience).toBeUndefined()
  })
  it('decodes only audible layers once and releases sources after leaving a stand', async () => {
    const ctx = new FakeAudioContext()
    const fetcher = vi.fn(async () => new Response(new Uint8Array([0])))
    vi.stubGlobal('fetch', fetcher)
    const decoder = vi.fn(async () => ctx.createBuffer(1, 48000, 48000))
    Object.assign(ctx, { decodeAudioData: decoder })
    const sound = crowdSound(ctx as unknown as AudioContext, ctx.destination as unknown as AudioNode)
    try {
      sound.drive(route.at(500), 0)
      expect(fetcher).not.toHaveBeenCalled()
      sound.drive(route.at(60), 1)
      expect(fetcher).toHaveBeenCalledTimes(1)
      sound.drive(route.at(102), 2)
      await vi.waitFor(() => expect(decoder).toHaveBeenCalledTimes(2))
      expect(sound.voices()).toBe(0)
      sound.drive(route.at(102), 3)
      expect(sound.voices()).toBe(2)
      expect(ctx.panners[0].pan.target).toBeLessThan(0)
      sound.drive(route.at(302), 3.2)
      expect(ctx.panners[0].pan.target).toBeGreaterThan(0)
      sound.drive(undefined, 6)
      expect(ctx.live).toBe(0)
      sound.drive(route.at(102), 7)
      expect(fetcher).toHaveBeenCalledTimes(2)
    } finally {
      sound.dispose()
      vi.unstubAllGlobals()
    }
    expect(ctx.live).toBe(0)
  })
})
