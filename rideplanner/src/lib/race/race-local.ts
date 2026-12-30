import { canSync, currentOwner } from '../access'
// The device's copy of the rider's races (ride-app-plan.md A2): its own IndexedDB, so a race
// rides offline and follows the account once it syncs (race-sync.ts). Storage can be blocked
// (private window): every call then fails soft (null, [] or nothing).

import type { RaceResults } from './race'
import type { StageRaceState } from './stage'

const DB = 'rideplanner-races'
const VERSION = 1
const RACES = 'races'

export type RaceKind = 'one-day' | 'stage'

/** One stage: the planner route, with the profile snapshot the race keeps */
export interface RaceStageRef {
  routeId: string
  name: string
  distanceM: number
  gainM?: number
  /** [distance m, elevation m] */
  profile: [number, number][]
  /** 'itt': an individual time trial stage (a prologue when it is stage 1); a road stage otherwise */
  format?: 'road' | 'itt'
}

/** What POST /races/:id/stages/:n/result reads of a stage's results */
export type StageResultsWire = Pick<RaceResults, 'points' | 'kom' | 'bonusS'> & {
  rows: Array<{ id: number; position: number; time: number; rawTime?: number; gap?: number; finished: boolean; d?: number }>
}

/** A ridden stage not yet on the account */
export interface PendingStageResult {
  /** 1-based */
  stage: number
  rideId?: string
  results: StageResultsWire
  effortH?: Record<number, number>
}

export interface LocalRace {
  owner?: string
  /** The device's id: the account dedupes a retried create on it */
  clientId: string
  /** The account's id, once created there */
  accountId?: string
  name: string
  kind: RaceKind
  config: Record<string, unknown>
  stages: RaceStageRef[]
  /** The state before stage 1 (what the create sends) */
  initialState: StageRaceState
  /** The latest state, every stage ridden on this device applied */
  state: StageRaceState
  /** Stage results waiting for the account, in stage order */
  pending: PendingStageResult[]
  /** Every ridden stage's results, kept for the race page's Stage results tab (stage 1 first) */
  stageResults?: StageResultsWire[]
  /** queued: something waits for the account; done: in step with it; unset: kept on this device only */
  upload?: 'queued' | 'done'
  stageFinishedAt?: number[]
  completedAt?: number
  updatedAt: number
}

function openRaceDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null)
      const req = indexedDB.open(DB, VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(RACES)) db.createObjectStore(RACES, { keyPath: 'clientId' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function request<T>(mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest): Promise<T | null> {
  const db = await openRaceDb()
  if (!db) return null
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(RACES, mode)
      const req = make(tx.objectStore(RACES))
      let result: T | null = null
      req.onsuccess = () => { result = req.result as T }
      tx.oncomplete = () => { db.close(); resolve(result) }
      tx.onerror = () => { db.close(); resolve(null) }
      tx.onabort = () => { db.close(); resolve(null) }
    } catch {
      db.close()
      resolve(null)
    }
  })
}

/** A delayed upload or account refresh must never roll back a newer finish.
 * Compare and write in the same transaction, including across tabs. */
export async function saveLocalRace(race: LocalRace): Promise<boolean> {
  race.updatedAt = Date.now()
  let written = false
  const result = await request('readwrite', store => {
    const read = store.get(race.clientId)
    read.addEventListener('success', () => {
      const current: LocalRace | undefined = read.result
      if (race.owner !== currentOwner() || (current && (
        current.owner !== race.owner || current.state.done > race.state.done
      ))) return
      store.put(race)
      written = true
    })
    return read
  })
  // A missing previous record yields undefined. Null signals a failed transaction.
  return written && result !== null
}

export async function getLocalRace(clientId: string): Promise<LocalRace | null> {
  const race = await request<LocalRace>('readonly', (s) => s.get(clientId))
  return race?.owner === currentOwner() ? race : null
}

/** Every race on this device, the latest touched first */
export async function localRaces(): Promise<LocalRace[]> {
  const all = (await request<LocalRace[]>('readonly', (s) => s.getAll())) ?? []
  return all.filter(r => r.owner === currentOwner()).sort((a, b) => b.updatedAt - a.updatedAt)
}

// localRaces returns the active owner's most recently updated field first.
export function previousOpponents(races: readonly LocalRace[]): string[] {
  return races[0]?.state.field.riders.flatMap(p => p.rosterId && !p.isUser && p.team !== 0 ? [p.rosterId] : []) ?? []
}

export async function queuedRaces(): Promise<LocalRace[]> {
  return (await localRaces()).filter(r => canSync(r.owner) && (r.upload === 'queued' ||
    (!r.accountId && r.stages.some(s => /^(tour|world)-/.test(s.routeId)))))
}

export async function deleteLocalRace(clientId: string): Promise<void> {
  await request('readwrite', (s) => s.delete(clientId))
}
