import { canSync, DEVICE, currentOwner } from '../access'
import { idbRequest, RIDES } from './indoor-db'
import type { RideRecord, RideSample } from './recorder'

export async function deviceHistory() {
  const all = await idbRequest<RideRecord[]>(RIDES, 'readonly', store => store.getAll())
  if (!all) throw new Error('Storage unavailable')
  return all.filter(r => r.status === 'done' && r.owner === DEVICE)
}

// Restore only sample data. Ignore all external IDs, ownership and upload flags.
export function restoredRide(input: unknown, owner: string): RideRecord {
  const r = input as Partial<RideRecord>
  if (!r || typeof r.routeKey !== 'string' || typeof r.startedAt !== 'number' ||
    !Number.isSafeInteger(r.startedAt) || r.startedAt <= 0 || r.startedAt > Date.now() ||
    !Array.isArray(r.samples) || r.samples.length < 2) throw new Error('Invalid ride')
  const samples = r.samples.map((s: RideSample) => {
    const { ts, mt, dist, lat, lon, ele, speed, w, rpm, bpm } = s
    if (![ts, mt, dist, lat, lon, ele, speed].every(Number.isFinite) ||
      ![w, rpm, bpm].every(n => n === undefined || Number.isFinite(n))) throw new Error('Invalid sample')
    return { ts, mt, dist, lat, lon, ele, speed, w, rpm, bpm }
  })
  return {
    id: 'ride-' + r.startedAt + '-' + crypto.randomUUID(), owner,
    coach: { owner, race: r.coach?.race === true }, routeKey: r.routeKey,
    worldId: typeof r.worldId === 'string' ? r.worldId : undefined,
    status: 'done', startedAt: r.startedAt, updatedAt: Date.now(),
    difficulty: typeof r.difficulty === 'number' && r.difficulty >= 0 && r.difficulty <= 1 ? r.difficulty : 1,
    erg: r.erg === true, samples,
  }
}

export async function restoreHistory(input: unknown) {
  if (!Array.isArray(input) || !input.length) throw new Error('Empty backup')
  const owner = currentOwner()
  const records = input.map(r => restoredRide(r, owner))
  if (canSync(owner)) for (const record of records) record.upload = 'queued'
  const key = await idbRequest<string>(RIDES, 'readwrite', store => {
    for (const record of records.slice(1)) store.add(record)
    return store.add(records[0])
  })
  if (!key) throw new Error('Storage unavailable')
  return records.length
}

export async function clearHistory() {
  const rides = await deviceHistory()
  if (!rides.length) return
  const result = await idbRequest<number>(RIDES, 'readwrite', store => {
    for (const ride of rides) store.delete(ride.id)
    return store.count()
  })
  if (result === null) throw new Error('Storage unavailable')
}
