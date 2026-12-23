import { describe, expect, it, vi } from 'vitest'
import { FakeAudioContext, FakeNode, FakeParam } from './fake-audio-context'
import { phraseAt, relativeCall, supporterVoice } from './supporter-call'

describe('supporter voices', () => {
  it('uses the course language with occasional French across regions', () => {
    expect(phraseAt('tossa', 7)).toBe('vamos')
    expect(phraseAt('canaries', 1)).toBe('vamos')
    expect(phraseAt('gardena', 1)).toBe('vai')
    expect(phraseAt('tuscany', 7)).toBe('vai')
    for (const id of ['dolomites', 'asturias', 'faucille', 'japan']) expect(phraseAt(id, 4)).toBe('allez')
    expect(phraseAt('japan', 1)).toBeUndefined()
  })
  it('alternates the two speakers on Gardena and keeps regional calls elsewhere', () => {
    expect([9, 10, 11, 12, 13, 14].map(i => phraseAt('gardena', i)))
      .toEqual(['vai', 'forza', 'vai', 'allez', 'vai', 'bravo'])
    expect([9, 10, 11, 12].map(i => phraseAt('maresme', i)))
      .toEqual(['vamos', 'animo', 'vamos', 'allez'])
    expect(phraseAt('asturias', 10)).toBe('animo')
    expect(phraseAt('faucille', 10)).toBe('courage')
  })
  const caller = { s: 100, x: 100, y: 1.6, z: 5, index: 7 }
  const at = (x: number) => relativeCall(caller, 'tossa', x, { x, y: 0, z: 1 }, 1, 0)!
  it('places a supporter relative to the rider through a pass and a turn', () => {
    expect(at(95)).toMatchObject({ right: 4, ahead: 5 })
    expect(at(105)).toMatchObject({ right: 4, ahead: -5 })
    expect(relativeCall(caller, 'tossa', 105, { x: 105, y: 0, z: 1 }, 0, 1)).toMatchObject({ right: 5, ahead: 4 })
  })
  it('loads once, plays once per pass, tracks the mouth and stops on mute', async () => {
    const pan = Object.assign(new FakeNode(), { positionX: new FakeParam(), positionY: new FakeParam(), positionZ: new FakeParam(), panningModel: '' })
    const ctx = Object.assign(new FakeAudioContext(), {
      createPanner: () => pan, decodeAudioData: async () => ({ duration: 1.5 }),
    })
    const fetch = vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(8) }))
    vi.stubGlobal('fetch', fetch)
    try {
      const speak = supporterVoice(ctx as unknown as AudioContext, ctx.destination as unknown as AudioNode)
      expect(speak(at(76), 30, 0, true)).toBeUndefined()
      expect(fetch).not.toHaveBeenCalled()
      speak(at(76), 30, 1, true)
      await new Promise(resolve => setTimeout(resolve, 0))
      expect(speak(at(95), 30, 1, true)).toBeDefined()
      expect(pan.panningModel).toBe('HRTF')
      expect(pan.positionZ.value).toBe(-5)
      ctx.currentTime = 1
      speak(at(103), 30, 1, true)
      expect(pan.positionZ.target).toBe(3)
      speak(at(103), 30, 0, false)
      expect(ctx.live).toBe(0)
      ctx.currentTime = 12
      expect(speak(at(95), 30, 1, true)).toBeUndefined()
      expect(fetch).toHaveBeenCalledTimes(1)
    } finally { vi.unstubAllGlobals() }
  })
})
