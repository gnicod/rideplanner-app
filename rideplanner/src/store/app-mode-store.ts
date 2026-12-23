import { create } from 'zustand'

// Solo or team: one app, and the team tools (roadbook team name, Present mode, the /team
// race-week page) only show for riders who run a team. Kept per device, in its own tiny
// store: route-store stays untouched

export type AppMode = 'solo' | 'team'

export const MODE_KEY = 'rideplanner:mode'
export const TEAM_PATH = '/team'
const TEAM_NAME_PREFIX = 'rideplanner:teamName:'

function readStored(): AppMode | null {
  try {
    const value = localStorage.getItem(MODE_KEY)
    return value === 'solo' || value === 'team' ? value : null
  } catch {
    return null
  }
}

function writeStored(mode: AppMode) {
  try {
    localStorage.setItem(MODE_KEY, mode)
  } catch {
    // Storage blocked: the mode holds until the page closes
  }
}

/** A roadbook team name kept on this device: someone already prints for a team */
function hasTeamName(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(TEAM_NAME_PREFIX) && localStorage.getItem(key)?.trim()) return true
    }
  } catch {
    // Storage blocked: nothing to go on
  }
  return false
}

/** The app was opened on /team (read once, at boot) */
export const BOOTED_AT_TEAM = typeof window !== 'undefined' && window.location.pathname === TEAM_PATH

/**
 * The mode at boot: /team asks for it; else the rider's own choice; else team when a team
 * name is already kept here (a stored pack turns it on once found, see useTeamLanding)
 */
function initialMode(): AppMode {
  if (BOOTED_AT_TEAM) {
    writeStored('team')
    return 'team'
  }
  return readStored() ?? (hasTeamName() ? 'team' : 'solo')
}

interface AppModeStore {
  mode: AppMode
  /** The rider (or /team, or a new pack) chose it: a found pack doesn't override it */
  chosen: boolean
  setMode: (mode: AppMode) => void
  /** Team on, unless the rider switched it off (a pack found on this device) */
  suggestTeam: () => void
}

export const useAppMode = create<AppModeStore>((set, get) => ({
  mode: initialMode(),
  chosen: BOOTED_AT_TEAM || readStored() !== null,
  setMode: (mode) => {
    writeStored(mode)
    set({ mode, chosen: true })
  },
  suggestTeam: () => {
    if (!get().chosen && get().mode !== 'team') set({ mode: 'team' })
  },
}))

export const isTeamMode = () => useAppMode.getState().mode === 'team'

/** The path for a mode: /team while team tools are on, / otherwise (query kept) */
export function pathForMode(mode: AppMode, pathname: string): string | null {
  if (mode === 'team' && pathname === '/') return TEAM_PATH
  if (mode === 'solo' && pathname === TEAM_PATH) return '/'
  return null
}
