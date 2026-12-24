import { scopedKey } from '../access'
import { TEAM_KITS, type PlayerTeam } from './riders'

export const TEAM_NAME_LIMIT = 40
const key = () => scopedKey('rideplanner:race-team')

export function readPlayerTeam(): PlayerTeam | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(key()) ?? 'null')
    const name = typeof saved?.name === 'string' ? saved.name.trim() : ''
    const kit = TEAM_KITS.find(k => k.primary === saved?.primary)
    if (name && name.length <= TEAM_NAME_LIMIT && kit) return { name, kit }
  } catch {
    // Storage disabled or a malformed preference. Keep generated teams available.
  }
}

export function savePlayerTeam(team: PlayerTeam | undefined) {
  try {
    if (team) localStorage.setItem(key(), JSON.stringify({ name: team.name.trim(), primary: team.kit.primary }))
    else localStorage.removeItem(key())
    return true
  } catch {
    return false
  }
}
