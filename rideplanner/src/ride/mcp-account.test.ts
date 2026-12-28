import { afterEach, expect, test, vi } from 'vitest'
import { setOwner } from '../lib/access'
import { coachRequest } from './mcp-coach'

afterEach(() => {
  setOwner()
  vi.unstubAllGlobals()
})

test('account plan updates preserve exceptions and require live access to account history', async () => {
  setOwner('rider')
  const original = { goal: 'ftp', minutes: 45, rides: 2, days: [1, 4], startsOn: '2026-01-01',
    changes: [{ date: '2030-01-01', intensity: 'off' }] }
  const writes: unknown[] = []
  let offline = false
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.includes('/intervals/context')) return Response.json({ enabled: false })
    if (url.endsWith('/rides/recent')) return offline ? new Response(null, { status: 503 }) : Response.json([])
    if (!url.endsWith('/rides/plan')) throw Error('Unexpected request')
    if (init?.method === 'PUT') writes.push(JSON.parse(String(init.body)))
    return Response.json({ plan: original })
  })
  const apply = () => coachRequest({ name: 'ride_set_availability', args: { availability: { tue: 20, fri: 30 }, save: true } },
    'rider', async () => 'test', 240, true, () => true)
  await apply()
  expect(writes).toEqual([{ ...original, dayMinutes: [0,20,0,0,30,0,0] }])
  offline = true
  await expect(apply()).rejects.toThrow(/account/)
  expect(writes).toHaveLength(1)
})

test('an account-only race exposes stage results without sending its profile or account identifier', async () => {
  setOwner('rider')
  const line = { id: 'private-id', clientId: 'race', name: 'Test tour', updatedAt: '2026-12-28T12:00:00Z',
    summary: { stages: 2, done: 1 } }
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/races')) return Response.json([line])
    if (!url.endsWith('/races/private-id')) throw Error('Unexpected request')
    return Response.json({ ...line, stages: [{ name: 'Opener', profile: [[0, 100]] }],
      state: { field: { riders: [{ id: 1, name: 'Me', isUser: true }] } },
      results: [{ stage: 1, results: { rows: [{ id: 1, finished: true, position: 1, time: 600 }], points: {}, kom: {} } }] })
  })
  const result = await coachRequest({ name: 'ride_stage_results', args: { raceId: 'race', stage: 1, limit: 10, offset: 0 } },
    'rider', async () => 'test', 240, false, () => true)
  expect(result).toMatchObject({ stage: 'Opener', rider: { place: 1, timeS: 600 } })
  expect(JSON.stringify(result)).not.toMatch(/private-id|profile/)
})
