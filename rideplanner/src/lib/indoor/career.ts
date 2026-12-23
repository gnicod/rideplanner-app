import { savePreference } from '../progress-events'
export const FINISHES = [
  { trophies: 0, name: 'standard', frame: '#d4d9e1', helmet: '#fffdfa' },
  { trophies: 1, name: 'lagoon', frame: '#16ccba', helmet: '#14546a' },
  { trophies: 5, name: 'ember', frame: '#fc5727', helmet: '#211c32' },
  { trophies: 12, name: 'violet', frame: '#9257ed', helmet: '#c4b5fd' },
  { trophies: 25, name: 'gold', frame: '#ffc340', helmet: '#ffc340' },
  { trophies: 50, name: 'ice', frame: '#93ddff', helmet: '#bdfa78' },
]

export function career(earned: number) {
  const title = earned >= 50 ? 'legend' : earned >= 25 ? 'veteran' : earned >= 12 ? 'captain' : earned >= 5 ? 'regular' : 'rookie'
  return { level: 1 + Math.floor(earned / 4), title }
}

const key = (owner: string) => 'rideplanner:finish:' + encodeURIComponent(owner)

export function chosenFinish(owner?: string) {
  try {
    const id = owner && localStorage.getItem(key(owner))
    return FINISHES.find(f => f.name === id) ?? FINISHES[0]
  } catch { return FINISHES[0] }
}

export function equip(owner: string, name: string, earned: number) {
  const finish = FINISHES.find(f => f.name === name)
  if (!finish || finish.trophies > earned) return false
  try {
    savePreference(localStorage, key(owner), name)
    return true
  } catch { return false }
}
