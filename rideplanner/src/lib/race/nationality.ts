import { scopedKey } from '../access'
import { savePreference } from '../progress-events'
import { NATIONALITIES, type NationalityCode } from './season-roster'

const key = () => scopedKey('rideplanner:nationality')

export function isNation(value: unknown): value is NationalityCode {
  return typeof value === 'string' && Object.hasOwn(NATIONALITIES, value)
}

export function readNation(): NationalityCode {
  try {
    const saved = localStorage.getItem(key())
    if (isNation(saved)) return saved
  } catch { /* Device storage may be disabled. */ }
  const region = typeof navigator === 'undefined' ? '' : navigator.language.split('-').at(-1)?.toUpperCase()
  return isNation(region) ? region : 'FR'
}

export function saveNation(code: NationalityCode) {
  try {
    savePreference(localStorage, key(), code)
    window.dispatchEvent(new Event('nationality-changed'))
    return true
  } catch { return false }
}
