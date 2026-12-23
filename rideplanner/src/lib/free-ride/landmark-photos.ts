import { progressChanged } from '../progress-events'
import { type Leg, type CompiledWorld, livingPlan } from '../../../packages/terrae-worlds'

export const subjects = ['festival', 'passage', 'haven', 'rare'] as const
export type Subject = (typeof subjects)[number]
type Album = Partial<Record<Subject, Blob>>
type Capture = () => Promise<Blob | null>

export function photoLocations(world: CompiledWorld) {
  // All four subject positions are independent of the weekly programme.
  return livingPlan(world, 0).flatMap((p) => {
    const subject: Subject | null = p.haven
      ? 'haven'
      : p.passage
        ? 'passage'
        : p.scale === 'rare' || p.scale === 'festival'
          ? p.scale
          : null
    if (!subject) return []
    return [{ road: p.road, s: p.s, subject }]
  })
}

// Shoot on the approach while the scene is still ahead of the rider. Only
// accepted movement from WorldExploration reaches this function.
export function subjectOnApproach(places: ReturnType<typeof photoLocations>, leg: Leg): Subject | undefined {
  const dir = Math.sign(leg.s1 - leg.s0)
  return places.find((p) => {
    const gap = (p.s - leg.s1) * dir
    return p.road === leg.road && gap >= 0 && gap <= (p.subject === 'passage' ? 64 : p.subject === 'haven' ? 44 : 32)
  })?.subject
}

// At most four 60 KiB JPEGs per account per world, synced separately
// from activities. Keep the rendering queue independent of storage.
async function albumStore<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const req = indexedDB.open('ride-landmark-photos', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('pictures')
    req.onerror = () => reject(req.error)
    req.onsuccess = () => {
      const db = req.result
      try {
        const tx = db.transaction('pictures', mode)
        const result = operation(tx.objectStore('pictures'))
        tx.oncomplete = () => resolve(result.result)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export async function album(owner: string, id: string): Promise<Album | null> {
  try {
    const pictures: Album = {}
    const rows: unknown[] = await albumStore('readonly', (s) =>
      s.getAll(IDBKeyRange.bound([owner, id], [owner, id, []])),
    )
    for (const row of rows) {
      if (!row || typeof row !== 'object' || !('subject' in row) || !('blob' in row) || !(row.blob instanceof Blob))
        continue
      const type = subjects.find((s) => s === row.subject)
      if (type) pictures[type] = row.blob
    }
    return pictures
  } catch {
    return null
  }
}

export class LandmarkCamera {
  private taken: Set<string> | null = null
  private readonly spots: ReturnType<typeof photoLocations>
  private readonly id: string
  private readonly owner: string
  constructor(world: CompiledWorld, owner: string) {
    this.id = world.def.id
    this.owner = owner
    this.spots = photoLocations(world)
  }
  async load() {
    const pictures = await album(this.owner, this.id)
    if (pictures) this.taken = new Set(Object.keys(pictures))
  }
  onRide(leg: Leg, capture: Capture) {
    const subject = subjectOnApproach(this.spots, leg)
    if (!subject || !this.taken || this.taken.has(subject)) return
    this.taken.add(subject)
    void this.save(subject, capture)
  }
  private async save(subject: Subject, capture: Capture) {
    try {
      const blob = await capture()
      if (!blob?.size) return
      await albumStore('readwrite', (s) => s.put({ subject, blob }, [this.owner, this.id, subject]))
      progressChanged('photos')
    } catch {
      // A private tab or a full store must never interrupt a ride. A
      // future visit can retry, without repeated readbacks on this one.
    }
  }
}

export async function photoKeys(owner: string) {
  const keys = await albumStore('readonly', s => s.getAllKeys(IDBKeyRange.bound([owner], [owner, []])))
  return new Set(keys.map(key => (key as string[]).slice(1).join('/')))
}

export async function readPhoto(owner: string, key: string) {
  const row = await albumStore('readonly', s => s.get([owner, ...key.split('/')]))
  return btoa(String.fromCharCode(...new Uint8Array(await row.blob.arrayBuffer())))
}

export async function restorePhoto(owner: string, key: string, data: string) {
  const [id, subject] = key.split('/')
  if (!subjects.some(s => s === subject)) return
  const blob = new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/jpeg' })
  await albumStore('readwrite', s => s.put({ subject, blob }, [owner, id, subject]))
}
