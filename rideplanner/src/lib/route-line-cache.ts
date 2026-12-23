import type {
  Coordinate,
  ElevationPoint,
  NoGoZone,
  POI,
  POICategoryKey,
  RaceLock,
  RoadClassSegment,
  RoadStats,
  RoutingProfile,
  RoutingProvider,
  SurfaceSegment,
} from '../types'

// The routed line of the plan in the planner, kept on this device in IndexedDB so reopening
// the plan (reload, closed tab, login round-trip) puts it back without a routing call. The
// draft (lib/plan-draft, localStorage) keeps what the rider made; this keeps what the router
// answered for it, plus the last water search on that line.
//
// - Keyed by a hash of the points, profile, provider and no-go zones: the line is only
//   reused for exactly the plan it was routed for. Anything else routes as before.
// - A few entries at most (LRU), capped in size: one plan's line is ~1 MB on a long ride.
// - Removed at logout and on Start new, like the draft (shared computers).
// - IndexedDB missing, blocked or throwing: every call resolves to null / false and the
//   plan routes again on restore, as before.

export const LINE_DB_NAME = 'rideplanner-lines'
const LINE_DB_VERSION = 1
const LINE_STORE = 'lines'
export const LINE_CACHE_MAX_ENTRIES = 5
export const LINE_CACHE_MAX_BYTES = 5 * 1024 * 1024
/**
 * Set at logout before the redirect: the page may unload before IndexedDB finishes the
 * delete, so the next load finishes it before reading anything
 */
export const LINE_CLEAR_FLAG = 'rideplanner:lines:clear'
/** A database that doesn't answer in this time is treated as missing */
const OPEN_TIMEOUT_MS = 2000

/** The routed line as PlanPanel puts it in the store (RouteData minus course points) */
export interface SavedRoute {
  coordinates: [number, number][]
  elevationData: ElevationPoint[]
  totalDistance: number
  courseName: string
  autoName?: boolean
  roadStats?: RoadStats | null
  roadClasses?: RoadClassSegment[] | null
  surface?: SurfaceSegment[] | null
}

/** The last POI search on that line: its answer and what it was asked (refillPlan's input) */
export interface SavedSearch {
  pois: POI[]
  /** Searched POIs the rider kept for the export */
  selectedIds: string[]
  categories: POICategoryKey[]
  radius?: number
  staleFrom?: string
  dataDate?: string
}

export interface SavedLine {
  key: string
  /** How many planner points the plan had (debugging and e2e: the hash says nothing) */
  points: number
  route: SavedRoute
  search: SavedSearch | null
}

interface StoredLine extends SavedLine {
  usedAt: number
  bytes: number
}

// ── key ──────────────────────────────────────────────────────────────────────

/** 53-bit string hash (cyrb53), as 14 hex digits */
function hash53(text: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}

type ZoneLike = Pick<NoGoZone, 'profile' | 'geometry' | 'sessionOnly'>

/** One zone as routing sees it: kind, profile and outline (rounded to ~1 m) */
function zoneText(z: ZoneLike): string {
  const ring = (z.geometry?.coordinates?.[0] ?? []).map(([lng, lat]) => `${lng.toFixed(5)},${lat.toFixed(5)}`).join(';')
  return `${z.sessionOnly ? 's' : 'd'}:${z.profile}:${ring}`
}

/**
 * The plan a line was routed for, as a hash: point positions in order (ids and col tags
 * don't change the route), profile, provider and the no-go zones in the store (session
 * zones are sent with the call, saved ones are applied by the backend)
 */
export function routeLineKey(
  waypoints: readonly (Coordinate & { locked?: RaceLock })[],
  profile: RoutingProfile,
  provider: RoutingProvider,
  zones: readonly ZoneLike[],
): string {
  // A race lock (RL2) changes the line: the race slice from that point. Plain plans keep their keys
  const points = waypoints.map((w) => `${w.lat.toFixed(6)},${w.lng.toFixed(6)}${w.locked ? `@${w.locked.lineKey}:${Math.round(w.locked.fromM)}` : ''}`).join('|')
  const zoneList = zones.map(zoneText).sort().join('/')
  const text = `v1#${provider}#${profile}#${points}#${zoneList}`
  return `${hash53(text, 1)}${hash53(text, 2)}`
}

// ── IndexedDB ────────────────────────────────────────────────────────────────

let factoryOverride: IDBFactory | null | undefined
let dbPromise: Promise<IDBDatabase | null> | null = null

/** Tests: a fake IndexedDB, null for "missing", undefined for the browser's own */
export function setLineCacheFactory(factory: IDBFactory | null | undefined) {
  factoryOverride = factory
  dbPromise?.then((db) => db?.close()).catch(() => {})
  dbPromise = null
}

function factory(): IDBFactory | null {
  if (factoryOverride !== undefined) return factoryOverride
  try {
    return typeof indexedDB === 'undefined' ? null : indexedDB
  } catch {
    return null
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    const idb = factory()
    if (!idb) { resolve(null); return }
    const timer = setTimeout(() => resolve(null), OPEN_TIMEOUT_MS)
    const done = (db: IDBDatabase | null) => { clearTimeout(timer); resolve(db) }
    try {
      const req = idb.open(LINE_DB_NAME, LINE_DB_VERSION)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(LINE_STORE)) req.result.createObjectStore(LINE_STORE, { keyPath: 'key' })
      }
      req.onsuccess = () => {
        const db = req.result
        // Another tab upgrading later: let it, this tab opens again on its next call
        db.onversionchange = () => { db.close(); dbPromise = null }
        done(db)
      }
      req.onerror = () => done(null)
      req.onblocked = () => done(null)
    } catch {
      done(null)
    }
  }).then(async (db) => {
    if (db) await finishPendingClear(db)
    return db
  })
  return dbPromise
}

function readClearFlag(): boolean {
  try {
    return localStorage.getItem(LINE_CLEAR_FLAG) === '1'
  } catch {
    return false
  }
}

function setClearFlag(on: boolean) {
  try {
    if (on) localStorage.setItem(LINE_CLEAR_FLAG, '1')
    else localStorage.removeItem(LINE_CLEAR_FLAG)
  } catch {
    // Storage blocked: the clear below still runs while the page lives
  }
}

async function finishPendingClear(db: IDBDatabase) {
  if (!readClearFlag()) return
  if (await clearStore(db)) setClearFlag(false)
}

function clearStore(db: IDBDatabase): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(LINE_STORE, 'readwrite')
      tx.objectStore(LINE_STORE).clear()
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
      tx.onabort = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

function sizeOf(line: SavedLine): number {
  try {
    // UTF-16 code units: close enough to what the browser stores for numbers and ASCII names
    return JSON.stringify(line.route).length + JSON.stringify(line.search).length
  } catch {
    return Infinity
  }
}

/**
 * The entries to delete so `incoming` fits: the least recently used first, until at most
 * LINE_CACHE_MAX_ENTRIES remain and their sizes add up to LINE_CACHE_MAX_BYTES or less
 */
export function linesToEvict(
  existing: readonly { key: string; usedAt: number; bytes: number }[],
  incoming: { key: string; bytes: number },
): string[] {
  const others = existing.filter((e) => e.key !== incoming.key).sort((a, b) => b.usedAt - a.usedAt)
  let total = incoming.bytes
  let count = 1
  const evict: string[] = []
  for (const e of others) {
    if (count + 1 <= LINE_CACHE_MAX_ENTRIES && total + e.bytes <= LINE_CACHE_MAX_BYTES) {
      total += e.bytes
      count += 1
    } else {
      evict.push(e.key)
    }
  }
  return evict
}

/** Monotonic clock for LRU order: two writes in the same millisecond still keep their order */
let lastStamp = 0
function stamp(): number {
  lastStamp = Math.max(Date.now(), lastStamp + 1)
  return lastStamp
}

/** Store a line (replacing the one with the same key) and evict old ones. False when not stored */
export async function putLine(line: SavedLine): Promise<boolean> {
  const bytes = sizeOf(line)
  if (!(bytes <= LINE_CACHE_MAX_BYTES)) return false
  const db = await openDb()
  if (!db) return false
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(LINE_STORE, 'readwrite')
      const store = tx.objectStore(LINE_STORE)
      const all = store.getAll()
      all.onsuccess = () => {
        const existing = (all.result as StoredLine[]).map(({ key, usedAt, bytes: b }) => ({ key, usedAt, bytes: b }))
        for (const key of linesToEvict(existing, { key: line.key, bytes })) store.delete(key)
        const stored: StoredLine = { ...line, usedAt: stamp(), bytes }
        store.put(stored)
      }
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
      tx.onabort = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

/** The line stored for this key (now the most recently used), or null */
export async function getLine(key: string): Promise<SavedLine | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve) => {
    let found: SavedLine | null = null
    try {
      const tx = db.transaction(LINE_STORE, 'readwrite')
      const store = tx.objectStore(LINE_STORE)
      const req = store.get(key)
      req.onsuccess = () => {
        const hit = req.result as StoredLine | undefined
        if (!hit || !isSavedRoute(hit.route)) return
        found = {
          key: hit.key,
          points: typeof hit.points === 'number' ? hit.points : 0,
          route: hit.route,
          search: isSavedSearch(hit.search) ? hit.search : null,
        }
        store.put({ ...hit, usedAt: stamp() })
      }
      tx.oncomplete = () => resolve(found)
      tx.onerror = () => resolve(null)
      tx.onabort = () => resolve(found)
    } catch {
      resolve(null)
    }
  })
}

/** How many lines are stored (tests and e2e) */
export async function countLines(): Promise<number> {
  const db = await openDb()
  if (!db) return 0
  return new Promise((resolve) => {
    try {
      const req = db.transaction(LINE_STORE, 'readonly').objectStore(LINE_STORE).count()
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(0)
    } catch {
      resolve(0)
    }
  })
}

/**
 * Remove every stored line. `beforeUnload`: the page is about to navigate away (logout),
 * so the next load finishes the job if this one doesn't get to
 */
export async function clearLines(beforeUnload = false): Promise<boolean> {
  if (beforeUnload) setClearFlag(true)
  const db = await openDb()
  if (!db) return false
  const ok = await clearStore(db)
  if (ok) setClearFlag(false)
  return ok
}

/** At page load: a logout clear the last page had no time to finish is done now */
export function finishLogoutClear() {
  if (readClearFlag()) void openDb()
}

function isSavedRoute(value: unknown): value is SavedRoute {
  if (!value || typeof value !== 'object') return false
  const r = value as Record<string, unknown>
  return Array.isArray(r.coordinates) && r.coordinates.length >= 2 && Array.isArray(r.elevationData)
    && typeof r.totalDistance === 'number' && typeof r.courseName === 'string'
}

function isSavedSearch(value: unknown): value is SavedSearch {
  if (!value || typeof value !== 'object') return false
  const s = value as Record<string, unknown>
  return Array.isArray(s.pois) && Array.isArray(s.selectedIds) && Array.isArray(s.categories)
}
