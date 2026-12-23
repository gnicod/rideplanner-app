// The team pack's copy on this device, in IndexedDB (raw API, no dependency): parsed
// courses of 28 files are megabytes, too big for localStorage. One record, one pack.
// Every call resolves (never rejects): false / null when IndexedDB is missing or refused
// (private mode, blocked storage, quota), and the pack then stays in memory only.
// Next to the pack, a tiny 'meta' record holds when it was written, so a tab can check
// (in the same transaction as its write) that no other tab stored a newer pack meanwhile

import type { StoredPack } from '../lib/team-pack-persist'
import { isNewerPack } from '../lib/team-pack-persist'

const DB_NAME = 'rideplanner:teampack:v1'
const STORE = 'pack'
const KEY = 'current'
const META_KEY = 'meta'
/** A blocked or stuck open (another tab mid-upgrade) must not hang the pack */
const OPEN_TIMEOUT_MS = 3000

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    let settled = false
    const done = (db: IDBDatabase | null) => {
      if (settled) return
      settled = true
      resolve(db)
    }
    try {
      if (typeof indexedDB === 'undefined') return done(null)
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
      }
      req.onsuccess = () => {
        const db = req.result
        // Another tab deleting or upgrading the database: let it, open again next time
        db.onversionchange = () => { db.close(); dbPromise = null }
        done(db)
      }
      req.onerror = () => done(null)
      req.onblocked = () => done(null)
      window.setTimeout(() => done(null), OPEN_TIMEOUT_MS)
    } catch {
      done(null)
    }
  }).then((db) => {
    // Unavailable now may be available later (a stuck open): try again on the next call
    if (!db) dbPromise = null
    return db
  })
  return dbPromise
}

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore, tx: IDBTransaction) => IDBRequest<T> | void): Promise<{ ok: boolean; value?: T }> {
  return openDb().then((db) => new Promise((resolve) => {
    if (!db) return resolve({ ok: false })
    try {
      const tx = db.transaction(STORE, mode)
      const req = work(tx.objectStore(STORE), tx)
      tx.oncomplete = () => resolve({ ok: true, value: req ? req.result : undefined })
      tx.onerror = () => resolve({ ok: false })
      tx.onabort = () => resolve({ ok: false })
    } catch {
      resolve({ ok: false })
    }
  }))
}

const metaSavedAt = (v: unknown): number =>
  typeof v === 'object' && v !== null && typeof (v as { savedAt?: unknown }).savedAt === 'number' ? (v as { savedAt: number }).savedAt : 0

/**
 * The result of a guarded write or delete: done, refused by IndexedDB, or skipped because
 * another tab stored a newer pack (written at `storedAt`) since this tab last saw it
 */
export type GuardedResult = { status: 'ok' } | { status: 'failed' } | { status: 'newer'; storedAt: number }

/**
 * Check the stored pack's time against `base` (the newest pack this tab has seen) and,
 * when nothing newer is there, run `apply`. One transaction: no other tab slips in between
 */
function guarded(base: number, apply: (store: IDBObjectStore) => void): Promise<GuardedResult> {
  let storedAt = 0
  let newer = false
  return run('readwrite', (store) => {
    const meta = store.get(META_KEY)
    meta.onsuccess = () => {
      storedAt = metaSavedAt(meta.result)
      if (isNewerPack(storedAt, base)) newer = true
      else apply(store)
    }
  }).then(({ ok }) => {
    if (!ok) return { status: 'failed' }
    return newer ? { status: 'newer', storedAt } : { status: 'ok' }
  })
}

/** Write the pack unless another tab stored a newer one since `base` */
export function savePackRecord(pack: StoredPack, base: number): Promise<GuardedResult> {
  return guarded(base, (store) => {
    store.put(pack, KEY)
    store.put({ savedAt: pack.savedAt }, META_KEY)
  })
}

/** The stored record, unchecked (see deserializePack), or null */
export async function loadPackRecord(): Promise<unknown> {
  const { ok, value } = await run<unknown>('readonly', (store) => store.get(KEY))
  return ok ? value ?? null : null
}

/** When the stored pack was written (0: none, or written before the time was kept apart) */
export async function loadStoredSavedAt(): Promise<number> {
  const { ok, value } = await run<unknown>('readonly', (store) => store.get(META_KEY))
  return ok ? metaSavedAt(value) : 0
}

/** Forget the stored pack, unless another tab stored a newer one since `base` */
export function clearPackRecord(base: number): Promise<GuardedResult> {
  return guarded(base, (store) => {
    store.delete(KEY)
    store.delete(META_KEY)
  })
}
