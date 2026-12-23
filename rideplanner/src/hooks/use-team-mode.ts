import { useEffect } from 'react'
import { BOOTED_AT_TEAM, pathForMode, useAppMode } from '../store/app-mode-store'
import { useTeamPackStore } from '../store/team-pack-store'
import { useRouteStore } from '../store/route-store'
import { writeTeamName } from './use-team-name'

/** Team tools on (the roadbook team name, Present mode) */
export function useTeamMode(): boolean {
  return useAppMode((s) => s.mode === 'team')
}

// The /team landing runs once per page, StrictMode's second effect run included
let landed = false

function syncPath() {
  const next = pathForMode(useAppMode.getState().mode, window.location.pathname)
  if (next === null) return
  const { search, hash } = window.location
  window.history.replaceState(window.history.state, '', next + search + hash)
}

/**
 * Keeps the mode and the app in step. Mount once, in App, after usePlanDraft (a restored
 * draft picks the Plan panel; the /team landing comes after it):
 * - the URL reads /team while team tools are on, / otherwise
 * - a pack opened (imported, restored) turns team tools on; a pack found on this device
 *   does too, unless the rider switched them off
 * - opened on /team: race week. The stored pack reopens in Routes (the address asked for
 *   it), else Import waits for the stage files
 */
export function useTeamModeSync() {
  useEffect(() => {
    syncPath()
    const offMode = useAppMode.subscribe((s, prev) => { if (s.mode !== prev.mode) syncPath() })

    const land = () => {
      const pack = useTeamPackStore.getState()
      if (!pack.pendingRestore || pack.rows !== null) return
      landed = true
      const { teamName } = pack.pendingRestore.pack
      if (teamName.trim()) writeTeamName(null, teamName)
      pack.restorePack()
      useRouteStore.getState().setActivePanel('routes')
    }
    if (BOOTED_AT_TEAM && !landed) {
      const pack = useTeamPackStore.getState()
      useRouteStore.getState().setActivePanel(pack.rows !== null ? 'routes' : 'upload')
      land()
    }

    const offPack = useTeamPackStore.subscribe((s, prev) => {
      if (s.rows !== null && prev.rows === null) useAppMode.getState().setMode('team')
      if (s.pendingRestore && !prev.pendingRestore) {
        if (BOOTED_AT_TEAM && !landed) land()
        else useAppMode.getState().suggestTeam()
      }
    })
    return () => {
      offMode()
      offPack()
    }
  }, [])
}
