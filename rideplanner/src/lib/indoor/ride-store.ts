import { currentOwner } from '../access'
// Recorded rides on this device (spec C1): the ride in progress is saved at least every 10 s,
// so a reload can offer "Resume ride" or "Delete ride". Account upload is B3.

import { RIDES, idbRequest, openIndoorDb } from './indoor-db'
import type { RideRecord } from './recorder'

export async function saveRide(ride: RideRecord): Promise<boolean> {
  // A structured clone of the record as it is now (the recorder keeps appending)
  const key = await idbRequest<string>(RIDES, 'readwrite', (st) => st.put({ ...ride, samples: ride.samples.slice() }))
  return key === ride.id
}

export async function deleteRide(id: string): Promise<void> {
  await idbRequest(RIDES, 'readwrite', (st) => st.delete(id))
}

/** The unfinished ride on this route, if any (the latest one) */
export async function activeRideFor(routeKey: string): Promise<RideRecord | null> {
  const all = (await idbRequest<RideRecord[]>(RIDES, 'readonly', (st) => st.index('routeKey').getAll(routeKey))) ?? []
  const active = all.filter((r) => (r.owner ?? r.coach?.owner) === currentOwner() && r.status === 'active' && r.samples.length > 0).sort((a, b) => b.updatedAt - a.updatedAt)
  return active[0] ?? null
}

/** Finished rides on this route (ghost candidates), newest first */
export async function doneRidesFor(routeKey: string): Promise<RideRecord[]> {
  const all = (await idbRequest<RideRecord[]>(RIDES, 'readonly', (st) => st.index('routeKey').getAll(routeKey))) ?? []
  return all.filter((r) => (r.owner ?? r.coach?.owner) === currentOwner() && r.status === 'done' && r.samples.length > 1).sort((a, b) => b.startedAt - a.startedAt)
}

// Recorder IDs start with the start time in milliseconds. Use a bounded
// primary key range so opening Today never reads the entire ride archive.
export async function recentCoachRides(owner?: string): Promise<RideRecord[]> {
  if (!owner || typeof IDBKeyRange === 'undefined') return []
  const now = Date.now()
  const range = IDBKeyRange.bound(`ride-${now - 3 * 86_400_000}-`, `ride-${now + 1}-`)
  const rides = await idbRequest<RideRecord[]>(RIDES, 'readonly', st => st.getAll(range))
  return (rides ?? []).filter(r => r.status === 'done' && r.coach?.owner === owner)
}

/** Rides whose account upload failed and waits for the next open */
export async function queuedRides(): Promise<RideRecord[]> {
  const all = (await idbRequest<RideRecord[]>(RIDES, 'readonly', (st) => st.getAll())) ?? []
  return all.filter((r) => r.owner === currentOwner() && r.status === 'done' && r.upload === 'queued')
}

/** Read recent rides one at a time. Never hold two weeks of 1 Hz tracks in the dashboard. */
export async function recentRideSummaries<T>(owner: string, since: number, summarize: (ride: RideRecord) => T, before = Date.now() + 1, includeNonCoach = false): Promise<T[]> {
  if (!owner || typeof IDBKeyRange === 'undefined') return []
  const db = await openIndoorDb()
  if (!db) return []
  return new Promise(resolve => {
    const rows: T[] = []
    try {
      const range = IDBKeyRange.bound(`ride-${since}-`, `ride-${before}-`)
      const tx = db.transaction(RIDES, 'readonly')
      const req = tx.objectStore(RIDES).openCursor(range, 'prev')
      req.onsuccess = () => {
        const cursor = req.result
        if (!cursor) return
        const ride = cursor.value as RideRecord
        if (ride.status === 'done' && (includeNonCoach ? ride.owner ?? ride.coach?.owner : ride.coach?.owner) === owner && ride.samples?.length > 1) rows.push(summarize(ride))
        cursor.continue()
      }
      tx.oncomplete = () => { db.close(); resolve(rows) }
      tx.onabort = () => { db.close(); resolve([]) }
    } catch {
      db.close()
      resolve([])
    }
  })
}
