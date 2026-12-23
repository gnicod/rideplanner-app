import { canSync, currentOwner } from './access'

export function progressChanged(section = 'progress') {
  if (typeof window !== 'undefined' && canSync(currentOwner()))
    window.dispatchEvent(new CustomEvent('ride-progress', { detail: section }))
}

// A pending preference survives reloads offline, including an explicit reset.
export function savePreference(storage: Pick<Storage, 'setItem'>, key: string, value: string) {
  storage.setItem(key, value)
  if (canSync(currentOwner())) {
    storage.setItem('pending:' + key, value)
    progressChanged()
  }
}
