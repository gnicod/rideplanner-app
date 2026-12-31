import { afterEach, expect, it, vi } from 'vitest'
import { RADIO_VARIANTS, type RadioKey } from '../race/race-view'
import { FakeAudioContext } from './fake-audio-context'
import { raceRadio, transmission } from './race-radio-voice'
import { getRadioVoice, resetSoundStore, setRadioVoice, setSound } from './sound-settings'

afterEach(() => {
  resetSoundStore()
  vi.unstubAllGlobals()
})

it('has a recording for every race event and language', () => {
  for (const language of ['en-GB', 'es-ES', 'fr-FR']) {
    const urls = new Set<string>()
    for (const key of Object.keys(RADIO_VARIANTS) as RadioKey[]) {
      for (let variant = 0; variant < RADIO_VARIANTS[key]; variant++) {
        const url = transmission({ language, key, variant })
        expect(url).toContain(`/${language.slice(0, 2)}-${key}`)
        urls.add(url)
      }
    }
    for (const key of ['fight', 'launch', 'victory', 'clear', 'split', 'cover', 'shelter', 'helper', 'teamWin'] as const) {
      const url = transmission({ language, key, variant: 0 })
      expect(url).toContain(`/${language.slice(0, 2)}-${key}`)
      urls.add(url)
    }
    for (const key of ['teambreakaway', 'teamcaptain', 'teamcover', 'teamdecline', 'teamease', 'teamfree', 'teamgc', 'teamhelper', 'teamlieutenant', 'teampull', 'teamrecover', 'teamsent', 'teamsprinter', 'teamtempo', 'teamtrain', 'teamwait'] as const) {
      const url = transmission({ language, key, variant: 0 })
      expect(url).toContain(`/${language.slice(0, 2)}-${key}`)
      urls.add(url)
    }
    expect(transmission({ language, key: 'teamwheel', variant: 0 })).toContain('-helper')
    expect(transmission({ language, key: 'teamsit', variant: 0 })).toContain('-cover')
    expect(urls.size).toBe(46)
  }
})

function setup() {
  const ctx = Object.assign(new FakeAudioContext(), { decodeAudioData: vi.fn(async () => ({})) })
  const radio = raceRadio(ctx as unknown as AudioContext, ctx.destination as unknown as AudioNode)
  const fetchClip = vi.fn(async () => new Response(new ArrayBuffer(16)))
  vi.stubGlobal('fetch', fetchClip)
  return { ctx, radio, fetchClip }
}
const call = { language: 'en', key: 'attack', variant: 0 } as const

it('discards stale audio and stops speaking when disabled', async () => {
  const { ctx, radio, fetchClip } = setup()
  expect(getRadioVoice()).toBe(true)
  const first = radio.play(call, false)
  await radio.play(call, false)
  expect(fetchClip).toHaveBeenCalledOnce()
  await radio.play({ ...call, key: 'finish' }, true)
  await first
  expect(ctx.sources).toHaveLength(1)
  expect(ctx.sources[0].started).toBe(true)
  setRadioVoice(false)
  expect(ctx.sources[0].stopped).toBe(true)
  await radio.play(call, true)
  expect(fetchClip).toHaveBeenCalledTimes(2)
  radio.dispose()
})

it('can recover from an offline miss and reuses decoded clips without repeating immediately', async () => {
  const { ctx, radio, fetchClip } = setup()
  fetchClip.mockRejectedValueOnce(new Error('offline'))
  await radio.play(call, false)
  expect(ctx.sources).toHaveLength(0)
  await radio.play(call, false)
  await radio.play(call, true)
  expect(ctx.sources).toHaveLength(1)
  ctx.currentTime += 13
  await radio.play(call, true)
  expect(ctx.sources).toHaveLength(2)
  expect(fetchClip).toHaveBeenCalledTimes(2)
  radio.dispose()
})

it('cancels a pending transmission when the director is switched off mid-race', async () => {
  const { ctx, radio } = setup()
  const pending = radio.play(call, true)
  setSound({ director: 'off' })
  await pending
  expect(ctx.sources).toHaveLength(0)
  expect(getRadioVoice()).toBe(true)
  setSound({ director: 'regular' })
  await radio.play(call, false)
  expect(ctx.sources).toHaveLength(1)
  radio.dispose()
})
