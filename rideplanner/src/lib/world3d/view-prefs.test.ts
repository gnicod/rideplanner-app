import { describe, expect, it } from 'vitest'
import { RACE_BROADCAST_KEY, RACE_VIEW_MODE_KEY, readRaceViewMode, writeRaceViewMode } from './view-prefs'

function storage(values: Record<string, string> = {}): Pick<Storage, 'getItem' | 'setItem'> {
  return {
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => { values[key] = value },
  }
}

describe('race view mode preference', () => {
  it('defaults to Data mode and migrates the old broadcast boolean', () => {
    expect(readRaceViewMode(storage())).toBe('data')
    expect(readRaceViewMode(storage({ [RACE_BROADCAST_KEY]: '1' }))).toBe('tv')
    expect(readRaceViewMode(storage({ [RACE_BROADCAST_KEY]: '0' }))).toBe('data')
  })

  it('prefers the saved mode and writes it for the next ride', () => {
    const values = { [RACE_BROADCAST_KEY]: '1', [RACE_VIEW_MODE_KEY]: 'data' }
    const store = storage(values)
    expect(readRaceViewMode(store)).toBe('data')
    writeRaceViewMode(store, 'tv')
    expect(values[RACE_VIEW_MODE_KEY]).toBe('tv')
    expect(readRaceViewMode(store)).toBe('tv')
  })
})
