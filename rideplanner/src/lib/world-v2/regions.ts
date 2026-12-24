// Small, immutable regional PMTiles archives. Updating a download replaces a
// single IndexedDB record (metadata + Blob) only after verification succeeds.
import { createRegionalPacks, type DownloadedRegion, type Region } from '@terrae/engine/pmtiles'
export type { DownloadedRegion, Region }

const manifest = import.meta.env.VITE_WORLD_PACKS_URL || '/world-packs/manifest.json'
export const packsEnabled = manifest !== 'off'
const store = 'regions'
let current: Promise<DownloadedRegion[]> | undefined

// URLs and persistent storage belong to the host. One provider serves
// streamed scenes, the free-ride graph and the regional download screen.
const packs = createRegionalPacks(packsEnabled ? {
  manifest: typeof location === 'undefined' ? undefined : new URL(manifest, location.href),
  installed: installedRegions,
} : {})
export const { listRegions, worldFetch: regionalFetch } = packs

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
  const verified = await packs.download(region, signal, progress)
  signal.throwIfAborted()
  await database('readwrite', s => s.put(verified))
  current = undefined
}
