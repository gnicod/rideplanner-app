// The ride app's side of window.__world3dDev (E8d): the React effect that installs the dev API while the world is ready, and
// the store read it needs (the ride's departure date, for a season pick). The API itself is world3d-dev.ts (no React, no store)
import { useEffect, type RefObject } from 'react'
import { useRouteStore } from '../../store/route-store'
import { installWorld3dDev, type DevSetters } from './world3d-dev'
import type { WorldHandle } from './world-scene'

/** Installs window.__world3dDev while the world is ready (dev gate only) */
export function useWorld3dDev(worldRef: RefObject<WorldHandle | null>, ready: boolean, { setCam, setSeason, setTime }: DevSetters): void {
  useEffect(() => {
    if (!ready) return
    return installWorld3dDev(() => worldRef.current, { setCam, setSeason, setTime, rideDate: () => useRouteStore.getState().departureTime })
  }, [worldRef, ready, setCam, setSeason, setTime])
}
