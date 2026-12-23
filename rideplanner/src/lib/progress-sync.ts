import { PHOTO_KEY, PROGRESS_KEY } from '../../backend/src/shared/progress'
import { canSync } from './access'
import { request } from './indoor/coach-request'
import type { TokenGetter } from './indoor/ride-sync'
import { photoKeys, readPhoto, restorePhoto } from './free-ride/landmark-photos'

type Entries = Record<string, string>
type Snapshot = { revision: number; entries: Entries | null }
type Section = 'progress' | 'photos'

// The wire format never includes the subject. Only map known Ride keys for this owner.
function storageKey(name: string, subject: string) {
  if (name.startsWith('summits:')) return 'rideplanner:' + name + '/' + subject
  if (name.startsWith('road-replay:v1/')) return 'rideplanner:' + name.replace('/', '/' + subject + '/')
  return 'rideplanner:' + name + ':' + subject
}

function localNames(storage: Storage, subject: string) {
  const names = new Set<string>()
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key?.startsWith('rideplanner:')) continue
    const name = key.slice('rideplanner:'.length)
      .replace('road-replay:v1/' + subject + '/', 'road-replay:v1/')
      .replace(/[:/][^:/]+$/, tail => tail.slice(1) === subject ? '' : tail)
    if (PROGRESS_KEY.test(name) && key === storageKey(name, subject)) names.add(name)
  }
  return names
}

type Span = [string, number, number]
function unionRoads(rows: Span[]) {
  const result: Span[] = []
  for (const row of rows.sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1])) {
    const prev = result.at(-1)
    if (prev && prev[0] === row[0] && prev[2] >= row[1]) prev[2] = Math.max(prev[2], row[2])
    else result.push(row)
  }
  return result
}

export function mergeEntry(name: string, local: string, remote: string, pending: boolean): string {
  if (local === remote) return local
  try {
    if (name.startsWith('explored:')) return JSON.stringify(unionRoads([...JSON.parse(remote), ...JSON.parse(local)]))
    if (name.startsWith('summits:')) {
      const best = new Map()
      for (const item of [...JSON.parse(remote), ...JSON.parse(local)]) {
        const id = item.key + '/' + item.trainer
        if (!best.has(id) || item.time < best.get(id).time) best.set(id, item)
      }
      return JSON.stringify([...best.values()].sort((a, b) => b.gain - a.gain).slice(0, 40))
    }
    if (name.startsWith('climb:') || name.startsWith('road-replay:v1/'))
      return JSON.parse(local).at(-1) < JSON.parse(remote).at(-1) ? local : remote
    if (name === 'journey:v1') {
      const a = JSON.parse(local), b = JSON.parse(remote)
      if (a && b && a.start === b.start && a.dream === b.dream)
        return JSON.stringify({ ...(pending ? a : b), days: [...new Set([...a.days, ...b.days])].sort() })
    }
  } catch { /* Leave a damaged entry to its reader's validation. */ }
  return pending ? local : remote
}

export function reconcile(storage: Storage, owner: string, remote: Entries) {
  const subject = encodeURIComponent(owner)
  const names = localNames(storage, subject)
  for (const name of Object.keys(remote)) if (PROGRESS_KEY.test(name)) names.add(name)
  const entries: Entries = {}
  const pending = new Map<string, string>()
  let changed = false
  for (const name of names) {
    const key = storageKey(name, subject)
    const value = storage.getItem(key)
    const other = remote[name]
    const dirty = value !== null && storage.getItem('pending:' + key) === value
    const merged = value === null ? other : other === undefined ? value : mergeEntry(name, value, other, dirty)
    if (typeof merged !== 'string') continue
    if (value !== merged) {
      storage.setItem(key, merged)
      changed = true
    }
    if (dirty) {
      storage.setItem('pending:' + key, merged)
      pending.set(key, merged)
    }
    if (merged !== other) entries[name] = merged
  }
  return { entries, changed, acknowledge() {
    for (const [key, value] of pending)
      if (storage.getItem('pending:' + key) === value) storage.removeItem('pending:' + key)
  } }
}

async function reconcilePhotos(owner: string, remote: Entries) {
  const keys = await photoKeys(owner)
  const entries: Entries = {}
  let changed = false
  for (const [key, data] of Object.entries(remote)) {
    if (!PHOTO_KEY.test(key) || keys.has(key)) continue
    await restorePhoto(owner, key, data)
    changed = true
  }
  for (const key of keys) if (PHOTO_KEY.test(key) && !remote[key]) entries[key] = await readPhoto(owner, key)
  return { entries, changed, acknowledge() {} }
}

export async function syncProgress(owner: string, token: TokenGetter, section: Section) {
  const path = '/rides/progress/' + section
  const getToken = async () => {
    const result = canSync(owner) && await token()
    return result && canSync(owner) ? result : null
  }
  const cache = 'rideplanner:photos-synced:' + encodeURIComponent(owner)
  for (let attempt = 0; attempt < 3 && canSync(owner); attempt++) {
    const signature = section === 'photos' ? [...await photoKeys(owner)].sort().join(',') : ''
    const since = section === 'photos' && localStorage.getItem(cache + ':keys') === signature
      ? localStorage.getItem(cache) : null
    const result = await request<Snapshot>(path + (since ? '?since=' + since : ''), getToken,
      { cache: 'no-store', signal: AbortSignal.timeout(10000) })
    if (!result.ok || !canSync(owner) || !Number.isInteger(result.data?.revision)) return false
    const { entries, revision } = result.data
    if (entries === null) return true
    const batch = section === 'photos' ? await reconcilePhotos(owner, entries) : reconcile(localStorage, owner, entries)
    let saved = revision
    // Bound a photo backfill below the reverse proxy's request limit.
    const changes = Object.entries(batch.entries)
    const limit = section === 'photos' ? 64 : Math.max(1, changes.length)
    let conflict = false
    for (let offset = 0; offset < changes.length; offset += limit) {
      const response = await request<{ revision: number }>(path, getToken, {
        method: 'PUT', body: JSON.stringify({ revision: saved, entries: Object.fromEntries(changes.slice(offset, offset + limit)) }), signal: AbortSignal.timeout(15000),
      })
      if (!response.ok && response.status === 409) {
        conflict = true
        break
      }
      if (!response.ok || !canSync(owner)) return false
      saved = response.data.revision
    }
    if (conflict) continue
    batch.acknowledge()
    if (section === 'photos') {
      localStorage.setItem(cache, String(saved))
      localStorage.setItem(cache + ':keys', [...new Set([...Object.keys(entries), ...Object.keys(batch.entries)])].sort().join(','))
    }
    return true
  }
  return false
}
