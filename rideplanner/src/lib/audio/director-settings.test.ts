import { afterEach, expect, it, vi } from 'vitest'
import { DIRECTOR_LEVELS, getRadioVoice, getSound, parseSound, resetSoundStore, setSound, SOUND_KEY } from './sound-settings'

afterEach(() => {
  resetSoundStore()
  vi.unstubAllGlobals()
})

it('loads older sound profiles without changing the mix or opting a rider back into voice', () => {
  const values = new Map([
    [SOUND_KEY, JSON.stringify({ master: .3, layers: { radio: .4 } })],
    ['rideplanner:race-radio-voice', '0'],
  ])
  vi.stubGlobal('window', { localStorage: { getItem: values.get.bind(values), setItem: values.set.bind(values) } })
  expect(getSound()).toMatchObject({ director: 'regular', master: .3, layers: { radio: .4 } })
  expect(parseSound({ director: 'loud' }).director).toBe('regular')
  for (const director of DIRECTOR_LEVELS) {
    setSound({ director })
    resetSoundStore()
    expect(getSound()).toMatchObject({ director, master: .3, layers: { radio: .4 } })
    expect(getRadioVoice()).toBe(false)
  }
})
