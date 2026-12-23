import { useCallback, useState } from 'react'

// The roadbook's optional team name. The backend has no field for it, and a print header
// doesn't justify a column: it stays on this device, one per route (saved routes by id,
// the route not saved yet under one draft key)
const PREFIX = 'rideplanner:teamName:'
export const TEAM_NAME_MAX = 40

function keyFor(routeId: string | null) {
  return `${PREFIX}${routeId ?? 'draft'}`
}

/** The stored team name of a route (null: the route not saved yet), '' when none */
export function readTeamName(routeId: string | null): string {
  return read(routeId)
}

/** Store a team name outside the hook (a restored Team pack puts its name back) */
export function writeTeamName(routeId: string | null, name: string) {
  const value = name.slice(0, TEAM_NAME_MAX)
  try {
    if (value.trim()) localStorage.setItem(keyFor(routeId), value)
    else localStorage.removeItem(keyFor(routeId))
  } catch {
    // Storage blocked: the name still prints this time
  }
}

function read(routeId: string | null): string {
  try {
    return localStorage.getItem(keyFor(routeId)) ?? ''
  } catch {
    return ''
  }
}

export function useTeamName(routeId: string | null): [string, (name: string) => void] {
  const [state, setState] = useState(() => ({ routeId, name: read(routeId) }))
  // Another route: its own name (adjust state during render, per the React docs)
  if (state.routeId !== routeId) setState({ routeId, name: read(routeId) })

  const setName = useCallback((name: string) => {
    const value = name.slice(0, TEAM_NAME_MAX)
    setState({ routeId, name: value })
    writeTeamName(routeId, value)
  }, [routeId])

  return [state.routeId === routeId ? state.name : read(routeId), setName]
}
