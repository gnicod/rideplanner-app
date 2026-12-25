import { expect, it } from 'vitest'
import { readVegetation, writeVegetation, VEGETATION_KEY } from './view-prefs'

it('only enables enhanced vegetation on explicit opt-in and remembers turning it off', () => {
  const values = new Map<string, string>()
  const device = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
  expect(readVegetation(device)).toBe(false)
  values.set(VEGETATION_KEY, 'invalid')
  expect(readVegetation(device)).toBe(false)
  writeVegetation(device, true)
  expect(readVegetation(device)).toBe(true)
  writeVegetation(device, false)
  expect(readVegetation(device)).toBe(false)
  expect(readVegetation({ getItem() { throw Error('blocked') } })).toBe(false)
  expect(() => writeVegetation(null, true)).not.toThrow()
})
