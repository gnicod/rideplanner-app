// The planner -> Ride app handoff (ride-app-plan.md A4, A5). "Ride indoors" opens the Ride app
// in this tab:
// - a saved, unchanged route opens by id (/ride/#/route/<id>, read from the account);
// - any other route (not saved, or edited since) goes through IndexedDB: the planner writes it
//   here and opens /ride/#/route/planner, which reads it back. The last one stays, so the Ride
//   app's Home can offer it again ("From the planner").
// The planner's URL waits in this tab's sessionStorage: closing the 3D view goes back to it, and
// the planner reopens the saved route that was on screen (an unsaved plan comes back through the
// plan draft, hooks/use-plan-draft). Storage can be blocked: every call fails soft.

import type { ElevationPoint, SurfaceSegment } from '../types'
import { RIDE_APP_PATH } from './ride-app'

/** The route id the Ride app reads from the handoff store */
export const PLANNER_ROUTE_ID = 'planner'

const DB = 'rideplanner-handoff'
const STORE = 'routes'
const RETURN_KEY = 'rideplanner:ride-return'

export interface HandoffRoute {
  name: string
  elevationData: ElevationPoint[]
  totalDistance: number
  /** The planner's surface stretches for this profile (the world's road look and rolling resistance) */
  surface: SurfaceSegment[] | null
  /** ISO; the ride date for the world's Auto season */
  departureTime: string | null
  /** The saved route this came from (edited since), for the race list's link */
  savedRouteId: string | null
  at: number
}

export interface RideReturn {
  /** The planner page to go back to (path + query) */
  url: string
  /** The clean saved route that was on screen, reopened on the way back */
  savedRouteId: string | null
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null)
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE) }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function run<T>(mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest): Promise<T | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE, mode)
      const req = make(tx.objectStore(STORE))
      let result: T | null = null
      req.onsuccess = () => { result = (req.result as T) ?? null }
      tx.oncomplete = () => { db.close(); resolve(result) }
      tx.onerror = () => { db.close(); resolve(null) }
      tx.onabort = () => { db.close(); resolve(null) }
    } catch {
      db.close()
      resolve(null)
    }
  })
}

/** Keep the planner's route for the Ride app; false when storage is blocked */
export async function writeHandoff(route: HandoffRoute): Promise<boolean> {
  return (await run<IDBValidKey>('readwrite', (s) => s.put(route, PLANNER_ROUTE_ID))) !== null
}

export async function readHandoff(): Promise<HandoffRoute | null> {
  const r = await run<HandoffRoute>('readonly', (s) => s.get(PLANNER_ROUTE_ID))
  return r && Array.isArray(r.elevationData) ? r : null
}

export function setRideReturn(r: RideReturn): void {
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify(r))
  } catch {
    // Blocked storage: closing the view goes to the Ride app's Home instead
  }
}

function parseReturn(raw: string | null): RideReturn | null {
  if (!raw) return null
  try {
    const r = JSON.parse(raw) as Partial<RideReturn>
    // Same-origin planner paths only, never the Ride app itself
    if (typeof r.url !== 'string' || !r.url.startsWith('/') || r.url.startsWith('//') || r.url.startsWith(RIDE_APP_PATH)) return null
    return { url: r.url, savedRouteId: typeof r.savedRouteId === 'string' ? r.savedRouteId : null }
  } catch {
    return null
  }
}

/** The way back, if this tab came from the planner (left in place: the planner takes it) */
export function peekRideReturn(): RideReturn | null {
  try {
    return parseReturn(sessionStorage.getItem(RETURN_KEY))
  } catch {
    return null
  }
}

/** Read and remove the way back (the planner, once it is back) */
export function takeRideReturn(): RideReturn | null {
  const r = peekRideReturn()
  try {
    sessionStorage.removeItem(RETURN_KEY)
  } catch {
    // nothing to remove
  }
  return r
}

/** The Ride app URL for a route, keeping this page's query (?ff= flags, review params) */
export function rideRouteUrl(routeId: string, search: string): string {
  return `${RIDE_APP_PATH}${search}#/route/${encodeURIComponent(routeId)}`
}
