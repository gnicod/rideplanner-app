import { afterEach, expect, it, vi } from 'vitest'
import { resetSoundStore, setRadioVoice, setSound } from '../lib/audio/sound-settings'
import { radioSender } from './radio'

afterEach(resetSoundStore)
const call = { key: 'attack', language: 'fr', variant: 2 } as const

it('hands off the same recording only while ready and returns playback to the PC on disconnect', () => {
  let ready = false
  const send = vi.fn()
  const route = radioSender(() => ready, send)
  expect(route('info', call)).toBe(false)
  ready = true
  setSound({ master: 0.6, layers: { radio: 0.5 } })
  expect(route('urgent', call)).toBe(true)
  expect(send).toHaveBeenCalledWith({ ...call, kind: 'urgent', volume: 0.3 })
  ready = false
  expect(route('warn', call)).toBe(false)
  expect(send).toHaveBeenCalledTimes(1)
})

it('keeps muted, disabled or zero-volume race radio silent on both devices', () => {
  const send = vi.fn()
  const route = radioSender(() => true, send)
  setRadioVoice(false)
  expect(route('info', call)).toBe(true)
  setRadioVoice(true)
  setSound({ director: 'off' })
  expect(route('urgent', call)).toBe(true)
  setSound({ director: 'regular' })
  for (const settings of [{ muted: true }, { muted: false, master: 0 }, { master: 1, layers: { radio: 0 } }]) {
    setSound(settings)
    expect(route('info', call)).toBe(true)
  }
  expect(send).not.toHaveBeenCalled()
})
