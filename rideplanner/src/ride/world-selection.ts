import { scopedKey } from '../lib/access'
import { savePreference } from '../lib/progress-events'
import { WORLD_TOURS } from './scenic-tours'

const WORLD_KEY = 'rideplanner:open-world'

export function lastWorld() {
  try {
    const id = localStorage.getItem(scopedKey(WORLD_KEY))
    return WORLD_TOURS.find(tour => tour.id === id) ?? WORLD_TOURS[0]
  } catch { return WORLD_TOURS[0] }
}

export function rememberWorld(id: string) {
  try { savePreference(localStorage, scopedKey(WORLD_KEY), id) } catch { /* Storage is optional */ }
}
