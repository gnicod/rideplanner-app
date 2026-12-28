import { setOwner } from '../access'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LocalRace } from './race-local'
import { createStageRace, applyStageResults, type StageRaceState } from './stage'
import type { RaceResults } from './race'

// Race sync (ride-app-plan.md A2) on an in-memory device store: create and stage results go to
// the account in order, wait in the queue when they can't, are never sent twice, and a 409 (the
// stage was ridden on another device) hands the state to the account's copy.

const store = new Map<string, LocalRace>()
vi.mock('./race-local', () => ({
  saveLocalRace: vi.fn(async (r: LocalRace) => { store.set(r.clientId, structuredClone(r)) }),
  getLocalRace: vi.fn(async (id: string) => (store.has(id) ? structuredClone(store.get(id)!) : null)),
  queuedRaces: vi.fn(async () => [...store.values()].filter((r) => r.upload === 'queued').map((r) => structuredClone(r))),
  deleteLocalRace: vi.fn(async (id: string) => { store.delete(id) }),
}))

const { addStageResult, createRace, deleteRace, flushRaceQueue, toWire } = await import('./race-sync')

const token = async () => 'tok'
const noToken = async () => null
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn(handler)
  vi.stubGlobal('fetch', fn)
  return fn
}

const state0 = (): StageRaceState => createStageRace({ size: 20, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, 2, 7)

const newRace = () => ({
  clientId: 'race-1',
  name: 'Tour de Test',
  kind: 'stage' as const,
  config: { size: 20, difficulty: 'amateur' },
  stages: [
    { routeId: 'a', name: 'S1', distanceM: 1000, profile: [[0, 1], [1000, 2]] as [number, number][] },
    { routeId: 'b', name: 'S2', distanceM: 1000, profile: [[0, 1], [1000, 2]] as [number, number][] },
  ],
  state: state0(),
})

/** Results for the field: rider order by id, the last one a DNF (NaN times, as results() gives) */
function results(state: StageRaceState): RaceResults {
  const ids = state.field.riders.map((r) => r.id)
  return {
    rows: ids.map((id, i) => (i === ids.length - 1
      ? { id, position: i + 1, time: NaN, rawTime: NaN, gap: NaN, finished: false, d: 500 }
      : { id, position: i + 1, time: 3600 + i, rawTime: 3600 + i, gap: i, finished: true, d: 1000 })),
    lines: [],
    points: { [ids[0]]: 25 },
    kom: { [ids[1]]: 5 },
    bonusS: { [ids[0]]: 10 },
  }
}

const posts = (f: ReturnType<typeof mockFetch>) => f.mock.calls.filter(([, init]) => init?.method === 'POST').map(([url]) => String(url).replace(/^.*\/v1/, ''))

describe('race sync', () => {
  beforeEach(() => {
    setOwner('alice')
    store.clear()
  })

  it('keeps guest races off the account after login', async () => {
    setOwner()
    const auth = vi.fn(token)
    const { status, race } = await createRace(newRace(), auth)
    expect(status).toBe('savedLocal')
    expect(race.upload).toBeUndefined()
    setOwner('bob')
    expect(await flushRaceQueue(auth)).toBe(0)
    expect(auth).not.toHaveBeenCalled()
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it.each([['tour-', 5], ['world-japan-', 6]] as const)('uploads %s stages and standings in order', async (prefix, count) => {
    const calls = mockFetch(() => json({ id: 'remote' }))
    const input = newRace()
    input.stages = Array.from({ length: count }, (_, i) => ({ ...input.stages[0], routeId: prefix + i }))
    input.state = createStageRace(input.state.config, count, 7)
    const getToken = vi.fn(token)
    const { race, status } = await createRace(input, getToken)
    expect(status).toBe('saved')
    for (let i = 1; i <= count; i++) {
      const current = store.get(race.clientId)!
      await addStageResult(race.clientId, results(current.state), {}, getToken)
      expect(store.get(race.clientId)?.state.done).toBe(i)
      expect(store.get(race.clientId)?.stageResults).toHaveLength(i)
    }
    await flushRaceQueue(getToken)
    expect(posts(calls)).toEqual(['/races', ...input.stages.map((_, i) => '/races/remote/stages/' + (i + 1) + '/result')])
  })

  it('queues an offline championship with its result on an authored course', async () => {
    const input = newRace()
    const championship = { edition: 1, discipline: 'itt', ordinaryCount: 8 }
    const { race } = await createRace({ ...input, kind: 'one-day', config: { championship },
      stages: [{ ...input.stages[0], format: 'itt', routeId: 'tour-chalain' }],
      state: createStageRace(input.state.config, 1, 7) }, noToken)
    await addStageResult(race.clientId, results(race.state), {}, noToken)
    const f = mockFetch(url => url.endsWith('/races') ? json({id:'worlds'}) : json({}))
    expect(await flushRaceQueue(token)).toBe(1)
    expect(posts(f)).toEqual(['/races','/races/worlds/stages/1/result'])
    expect(JSON.parse(String(f.mock.calls[0][1]!.body)).config.championship).toEqual(championship)
  })

  it('the wire format: no lines, a DNF has time 0 and no NaN', () => {
    const w = toWire(results(state0()))
    expect(w).not.toHaveProperty('lines')
    const dnf = w.rows[w.rows.length - 1]
    expect(dnf).toEqual({ id: dnf.id, position: w.rows.length, time: 0, finished: false, d: 500 })
    expect(JSON.stringify(w)).not.toContain('null')
  })

  it('creates on the account, then posts stage results in order; the device state already has the stage', async () => {
    const f = mockFetch((url) => (url.endsWith('/races') ? json({ id: 'acc-1' }, 201) : json({ state: { done: 99 } })))
    const { race, status } = await createRace(newRace(), token)
    expect(status).toBe('saved')
    expect(race.accountId).toBe('acc-1')
    const body = JSON.parse(String(f.mock.calls[0][1]!.body))
    expect(body.state.done).toBe(0)
    expect((f.mock.calls[0][1]!.headers as Record<string, string>).Authorization).toBe('Bearer tok')

    const r1 = results(race.state)
    const out = await addStageResult('race-1', r1, { rideId: 'ride-9', effortH: { 0: 1.5 } }, token)
    expect(out!.status).toBe('saved')
    expect(out!.race.pending).toEqual([])
    expect(out!.race.upload).toBe('done')
    // Applied on the device with the frontend maths (not taken from the response)
    expect(out!.race.state).toEqual(applyStageResults(race.state, r1, { 0: 1.5 }))
    expect(posts(f)).toEqual(['/races', '/races/acc-1/stages/1/result'])
    const sent = JSON.parse(String(f.mock.calls[1][1]!.body))
    expect(sent.rideId).toBe('ride-9')
    expect(sent.results).toEqual(toWire(r1))
  })

  it('account temporarily offline: kept on the device and queued; the next open sends the create and every stage, once', async () => {
    const { race, status } = await createRace(newRace(), noToken)
    expect(status).toBe('saveQueued')
    expect(store.get('race-1')!.upload).toBe('queued')
    mockFetch(() => { throw new TypeError('offline') })
    const s1 = await addStageResult('race-1', results(race.state), {}, token)
    expect(s1!.status).toBe('saveQueued')
    expect(store.get('race-1')!.pending.map((p) => p.stage)).toEqual([1])
    // Stage 2 on the device while still offline: the next stage is 2, not 1 again
    const s2 = await addStageResult('race-1', results(s1!.race.state), {}, token)
    expect(s2!.race.state.done).toBe(2)
    expect(store.get('race-1')!.pending.map((p) => p.stage)).toEqual([1, 2])

    const f = mockFetch((url) => (url.endsWith('/races') ? json({ id: 'acc-2' }, 201) : json({ state: {} })))
    expect(await flushRaceQueue(token)).toBe(1)
    expect(posts(f)).toEqual(['/races', '/races/acc-2/stages/1/result', '/races/acc-2/stages/2/result'])
    const saved = store.get('race-1')!
    expect(saved.pending).toEqual([])
    expect(saved.upload).toBe('done')
    expect(saved.state.done).toBe(2)
    // Nothing left to send
    expect(await flushRaceQueue(token)).toBe(0)
    expect(posts(f)).toHaveLength(3)
  })

  it('a server error on a stage keeps it (and the ones after) queued; a refused race stays on the device', async () => {
    mockFetch((url) => (url.endsWith('/races') ? json({ id: 'acc-3' }, 201) : json({ message: 'down' }, 503)))
    const { race } = await createRace(newRace(), token)
    const out = await addStageResult('race-1', results(race.state), {}, token)
    expect(out!.status).toBe('saveQueued')
    expect(store.get('race-1')!.pending).toHaveLength(1)

    store.clear()
    mockFetch(() => json({ message: 'bad' }, 400))
    const refused = await createRace({ ...newRace(), clientId: 'race-2' }, token)
    expect(refused.status).toBe('savedLocal')
    expect(store.get('race-2')!.upload).toBeUndefined()
  })

  it('409: the stage was ridden on another device, the account state wins', async () => {
    const theirs = applyStageResults(state0(), results(state0()))
    mockFetch((url, init) => {
      if (url.endsWith('/races')) return json({ id: 'acc-4' }, 201)
      if (init?.method === 'POST') return json({ message: 'stage 1 is not the next stage' }, 409)
      return json({ id: 'acc-4', state: theirs })
    })
    const { race } = await createRace(newRace(), token)
    const mine = { ...results(race.state), points: { [race.state.field.riders[3].id]: 25 } }
    const out = await addStageResult('race-1', mine, {}, token)
    expect(out!.status).toBe('saved')
    expect(out!.race.pending).toEqual([])
    expect(out!.race.state).toEqual(JSON.parse(JSON.stringify(theirs)))
  })

  it('no stage past the last; delete goes to the account first, then the device', async () => {
    const f = mockFetch((url, init) => (init?.method === 'DELETE' ? new Response(null, { status: 204 }) : url.endsWith('/races') ? json({ id: 'acc-5' }, 201) : json({})))
    const { race } = await createRace({ ...newRace(), kind: 'one-day', stages: newRace().stages.slice(0, 1), state: createStageRace({ size: 20, difficulty: 'amateur', user: { ftpW: 250, weightKg: 70 } }, 1, 7) }, token)
    const done = await addStageResult('race-1', results(race.state), {}, token)
    expect(done!.race.state.done).toBe(1)
    expect(await addStageResult('race-1', results(race.state), {}, token)).toBeNull()
    expect(await deleteRace(store.get('race-1')!, token)).toBe('ok')
    expect(f.mock.calls.some(([url, init]) => init?.method === 'DELETE' && String(url).endsWith('/races/acc-5'))).toBe(true)
    expect(store.has('race-1')).toBe(false)
  })
})
