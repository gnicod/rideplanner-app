import { scopedKey } from '../access'
import type { Hierarchy } from './team-director'

const key = (year: number) => scopedKey(`rideplanner:team-v1:${year}`)

export function readHierarchy(year: number): Hierarchy | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key(year)) ?? 'null')
    if (Number.isInteger(value?.trust) && value.trust >= 0 && value.trust <= 100)
      return { trust: value.trust, captain: typeof value.captain === 'string' ? value.captain : undefined }
  } catch { /* Optional local history. */ }
}

export function saveHierarchy(year: number, ranking: Hierarchy) {
  try { localStorage.setItem(key(year), JSON.stringify(ranking)) } catch { /* Storage unavailable. */ }
}
