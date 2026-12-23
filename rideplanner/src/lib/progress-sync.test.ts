import { afterEach, expect, it, vi } from 'vitest'
import { DEVICE, setOwner } from './access'
import { mergeEntry, reconcile, syncProgress } from './progress-sync'
import { savePreference } from './progress-events'

function device() {
  const values = new Map<string, string>()
  return {
    get length() { return values.size },
    key: (i: number) => [...values.keys()][i] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
    clear: () => values.clear(),
  }
}
afterEach(() => { setOwner(); vi.unstubAllGlobals() })

const roads = 'rideplanner:explored:v1:jura:auth0%7Ca'
const owner = 'auth0|a'
it('merges overlapping roads across devices without sending guest or unrelated storage', () => {
  const a = device(), b = device()
  a.setItem(roads, '[["hill",0,45]]')
  a.setItem('rideplanner:explored:v1:jura:device%3Alocal', '[["guest",0,100]]')
  a.setItem('rideplanner:finish:b', 'gold')
  a.setItem('token:auth0%7Ca', 'private')
  b.setItem(roads, '[["hill",30,60],["hill",70,80]]')
  const first = reconcile(a, owner, {})
  expect(first.entries).toEqual({ 'explored:v1:jura': '[["hill",0,45]]' })
  const second = reconcile(b, owner, first.entries)
  expect(reconcile(a, owner, second.entries).entries).toEqual({})
  expect(a.getItem(roads)).toBe('[["hill",0,60],["hill",70,80]]')
  expect(b.getItem(roads)).toBe(a.getItem(roads))
})
it('restores preferences and retains edits made offline or during an upload', () => {
  setOwner(owner)
  const storage = device(), key = 'rideplanner:finish:auth0%7Ca'
  reconcile(storage, owner, { finish: 'ice' })
  expect(storage.getItem(key)).toBe('ice')
  savePreference(storage, key, 'gold')
  const queued = reconcile(storage, owner, { finish: 'ember' })
  expect(queued.entries.finish).toBe('gold')
  savePreference(storage, key, 'standard')
  queued.acknowledge()
  expect(reconcile(storage, owner, { finish: 'gold' }).entries.finish).toBe('standard')
})
it('merges credited dates and fastest results', () => {
  const journey = (day: string) => JSON.stringify({ start: '2026-01-01', dream: 'fit', days: [day] })
  expect(JSON.parse(mergeEntry('journey:v1', journey('2026-01-02'), journey('2026-01-01'), false)).days)
    .toEqual(['2026-01-01', '2026-01-02'])
  expect(mergeEntry('climb:v1:a:trainer', '[0,10]', '[0,12]', false)).toBe('[0,10]')
  expect(mergeEntry('summits:v1:jura', '[{"key":"a","time":12}]', '[{"key":"a","time":9}]', false))
    .toBe('[{"key":"a","time":9}]')
})
it('re-reads after a conflicting save and never requests a guest token', async () => {
  const storage = device()
  storage.setItem(roads, '[["a",0,20]]')
  vi.stubGlobal('localStorage', storage)
  const token = vi.fn(async () => 'synthetic')
  expect(await syncProgress(DEVICE, token, 'progress')).toBe(false)
  expect(token).not.toHaveBeenCalled()
  setOwner(owner)
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ revision: 0, entries: {} }))
    .mockResolvedValueOnce(new Response(null, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ revision: 1, entries: { 'explored:v1:jura': '[["a",15,30]]' } }))
    .mockResolvedValueOnce(Response.json({ revision: 2 }))
  vi.stubGlobal('fetch', fetch)
  expect(await syncProgress(owner, token, 'progress')).toBe(true)
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({ revision: 1, entries: { 'explored:v1:jura': '[["a",0,30]]' } })
})
it('discards an account response after a session change', async () => {
  const storage = device()
  vi.stubGlobal('localStorage', storage)
  setOwner(owner)
  vi.stubGlobal('fetch', async () => {
    setOwner('bob')
    return Response.json({ revision: 1, entries: { finish: 'gold' } })
  })
  expect(await syncProgress(owner, async () => 'synthetic', 'progress')).toBe(false)
  expect(storage.length).toBe(0)
})
