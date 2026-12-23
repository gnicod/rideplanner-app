// The indoor IndexedDB: remembered sensors (v1) and recorded rides (v2). Storage can be
// blocked (private window): opening resolves to null and every caller fails soft.

const DB = 'rideplanner-indoor'
const VERSION = 2
export const DEVICES = 'devices'
export const RIDES = 'rides'

export function openIndoorDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null)
      const req = indexedDB.open(DB, VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(DEVICES)) db.createObjectStore(DEVICES, { keyPath: 'kind' })
        if (!db.objectStoreNames.contains(RIDES)) db.createObjectStore(RIDES, { keyPath: 'id' }).createIndex('routeKey', 'routeKey')
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/** Run one request in a transaction; null when storage is unavailable or the request fails */
export async function idbRequest<T>(store: string, mode: IDBTransactionMode, make: (s: IDBObjectStore) => IDBRequest): Promise<T | null> {
  const db = await openIndoorDb()
  if (!db) return null
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(store, mode)
      const req = make(tx.objectStore(store))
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
