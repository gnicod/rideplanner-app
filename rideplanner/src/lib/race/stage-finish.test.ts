import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { setOwner } from '../access'
import { getLocalRace, saveLocalRace, type LocalRace } from './race-local'
import { saveStageFinish, flushRaceQueue } from './race-sync'
import { createStageRace } from './stage'
import { createRace, results, runToEnd } from './race'
import { nextStageRef } from './stage-race'
import { championships } from './championships'

function trial() {
  const state = createStageRace({
    size: 10, difficulty: 'amateur', user: { ftpW: 200, weightKg: 75 },
    seasonYear: 2026, worldField: { discipline: 'itt', country: 'FR' },
  }, 1, 7)
  const start: LocalRace = {
    owner: 'alice', clientId: 'worlds-test', accountId: 'remote', kind: 'one-day', name: 'Worlds',
    config: { championship: { edition: 1, discipline: 'itt', ordinaryCount: 8 } },
    stages: [{ name: 'Coast', routeId: 'world-test', format: 'itt', distanceM: 1000, profile: [[0,0],[1000,0]] }],
    initialState: state, state, pending: [], upload: 'done', updatedAt: 1,
  }
  const next = nextStageRef(start)!
  const race = createRace(next.config, [{distance: 0, elevation: 0}, {distance: 1000, elevation: 0}], next.seed)
  runToEnd(race, 220)
  return { start, result: results(race) }
}

beforeEach(() => {
  setOwner('alice')
  vi.stubGlobal('indexedDB', new IDBFactory())
})
afterEach(() => {
  setOwner()
  vi.unstubAllGlobals()
})

it('restores a missing local championship from the start snapshot, then uploads it once', async () => {
  const { start, result } = trial()
  const upload = vi.fn(async () => new Response('{}'))
  vi.stubGlobal('fetch', upload)
  const offline = async () => null
  expect(await saveStageFinish(start, 1, result, {}, offline)).toBe(true)
  expect(start.state.done).toBe(0)
  expect(start.pending).toEqual([])
  const saved = (await getLocalRace(start.clientId))!
  expect(saved.pending).toHaveLength(1)
  expect(saved.completedAt).toBeGreaterThan(0)
  expect(championships([saved]).next.discipline).toBe('road')
  expect(await saveLocalRace(start)).toBe(false)
  expect(await saveStageFinish(start, 1, result, {}, offline)).toBe(true)
  expect(await flushRaceQueue(async () => 'token')).toBe(1)
  expect(upload).toHaveBeenCalledTimes(1)
  expect(upload).toHaveBeenCalledWith(expect.stringContaining('/races/remote/stages/1/result'), expect.anything())
  expect((await getLocalRace(start.clientId))?.state.done).toBe(1)
})

it('requires an acknowledged upload if IndexedDB is unavailable and supports retry', async () => {
  const { start, result } = trial()
  vi.stubGlobal('indexedDB', undefined)
  const token = async () => 'token'
  vi.stubGlobal('fetch', async () => new Response('', { status: 503 }))
  expect(await saveStageFinish(start, 1, result, {}, token)).toBe(false)
  vi.stubGlobal('fetch', async () => new Response('{}'))
  expect(await saveStageFinish(start, 1, result, {}, token)).toBe(true)
  expect(start.state.done).toBe(0)
})

it('never applies a finish to the wrong stage or another owner', async () => {
  const { start, result } = trial()
  const token = vi.fn(async () => 'token')
  expect(await saveStageFinish(start, 2, result, {}, token)).toBe(false)
  setOwner('bob')
  expect(await saveStageFinish(start, 1, result, {}, token)).toBe(false)
  expect(token).not.toHaveBeenCalled()
  expect(await getLocalRace(start.clientId)).toBeNull()
})
