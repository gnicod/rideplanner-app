// Small, immutable regional PMTiles archives. Updating a download replaces a
// single IndexedDB record (metadata + Blob) only after verification succeeds.
import { parseCatalog, type Region } from '../../../backend/src/shared/world-packs/regions'
export { parseCatalog, type Region }

export interface DownloadedRegion extends Region { blob: Blob }

const manifest = import.meta.env.VITE_WORLD_PACKS_URL || '/world-packs/manifest.json'
export const packsEnabled = manifest !== 'off'
const store = 'regions'
let current: Promise<DownloadedRegion[]> | undefined
let catalog: Promise<Region[]> | undefined
let refresh = 0

export function archiveUrl(region: Region) {
  return new URL(region.file, new URL(manifest, location.href)).href
}

export function listRegions(): Promise<Region[]> {
  if (!packsEnabled) return Promise.resolve([])
  if (!catalog || Date.now() >= refresh) {
    refresh = Date.now() + 15 * 60_000
    catalog = fetch(manifest, { credentials: 'omit', cache: 'no-cache', signal: AbortSignal.timeout(3000) })
      .then(async res => {
        if (!res.ok) throw new Error('Catalog unavailable')
        return parseCatalog(await res.json())
      })
      .catch(() => {
        refresh = Date.now() + 30_000
        return []
      })
  }
  return catalog
}

function database<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('rideplanner-world-packs', 1)
    req.onupgradeneeded = () => req.result.createObjectStore(store, { keyPath: 'id' })
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('Storage blocked'))
    req.onsuccess = () => {
      const db = req.result
      try {
        const tx = db.transaction(store, mode)
        const op = run(tx.objectStore(store))
        tx.oncomplete = () => resolve(op.result)
        tx.onabort = () => reject(tx.error ?? op.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export function installedRegions(): Promise<DownloadedRegion[]> {
  return current ??= database<DownloadedRegion[]>('readonly', s => s.getAll()).catch(() => {
    current = undefined
    return []
  })
}

export async function removeRegion(id: string) {
  await database('readwrite', s => s.delete(id))
  current = undefined
}

export async function downloadRegion(region: Region, signal: AbortSignal, progress: (fraction: number) => void) {
  const capacity = await navigator.storage?.estimate?.()
  if (capacity?.quota && capacity.quota - (capacity.usage ?? 0) < region.bytes) {
    throw new DOMException('Storage full', 'QuotaExceededError')
  }
  const res = await fetch(archiveUrl(region), { signal, credentials: 'omit' })
  if (!res.ok || !res.body) throw new Error('Pack unavailable')
  const reader = res.body.getReader()
  const pieces: BlobPart[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > region.bytes) {
      await reader.cancel()
      throw new Error('Pack larger than expected')
    }
    pieces.push(value)
    progress(size / region.bytes)
  }
  if (size !== region.bytes) throw new Error('Incomplete pack')
  const blob = new Blob(pieces)
  pieces.length = 0
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))
  if (Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') !== region.sha256) throw new Error('Corrupt pack')
  signal.throwIfAborted()
  await database('readwrite', s => s.put({ ...region, blob }))
  current = undefined
}
