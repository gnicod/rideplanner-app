import { pendingStravaUpload, uploadFinishedRide } from './finish-upload'
import { setOwner, DEVICE } from '../access'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { activityTitle, type RideRecord } from './recorder'

const queued: RideRecord[] = []
vi.mock('./ride-store', () => ({
  saveRide: vi.fn(async () => {}),
  queuedRides: vi.fn(async () => queued.filter((r) => r.upload === 'queued')),
}))

const { deleteRemote, flushQueue, toUpload, uploadRide } = await import('./ride-sync')

const ride = (over: Partial<RideRecord> = {}): RideRecord => ({
  owner: 'alice', id: 'ride-1',
  routeKey: '120:34512:abc',
  startedAt: Date.UTC(2026, 9, 4, 7),
  updatedAt: 0,
  status: 'done',
  difficulty: 1,
  erg: false,
  samples: [
    { ts: Date.UTC(2026, 9, 4, 7), mt: 0, dist: 1000, lat: 45, lon: 6, ele: 400, speed: 8.333, w: 200, rpm: 88, bpm: 140 },
    { ts: Date.UTC(2026, 9, 4, 7, 0, 1), mt: 1, dist: 1008.34, lat: 45, lon: 6, ele: 400, speed: 8.333 },
  ],
  ...over,
})

const token = async () => 'tok'
const noToken = async () => null

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn(handler)
  vi.stubGlobal('fetch', fn)
  return fn
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

it('saves the selected workout or world title only on eligible trainer records', () => {
  setOwner('alice')
  const title = activityTitle('  Sweet spot  ', 'Costa Brava')
  expect(title).toBe('Sweet spot')
  expect(activityTitle(' ', 'Costa Brava')).toBe('Costa Brava')
  expect(activityTitle()).toBeUndefined()
  const saved = ride({ trainer: true, activityTitle: title })
  expect(toUpload(saved, false).achievements?.activityTitle).toBe(title)
  expect(toUpload({ ...saved, trainer: false }, false).achievements?.activityTitle).toBeUndefined()
  setOwner('bob')
  expect(toUpload(saved, false).achievements).toBeUndefined()
  setOwner()
})

describe('compact upload (C4, E1)', () => {
  it('parallel arrays, -1 for no reading, heart rate only with the opt-in', () => {
    const u = toUpload(ride(), false)
    expect(u.track).toEqual({ t: [0, 1], ts: [0, 1], d: [1000, 1008.3], speed: [8.33, 8.33], w: [200, -1], rpm: [88, -1] })
    expect(u.startDist).toBe(1000)
    expect(u.startedAt).toBe('2026-10-04T07:00:00.000Z')
    expect(toUpload(ride(), true).track.bpm).toEqual([140, -1])
  })
})

describe('upload and retry queue', () => {
  beforeEach(() => {
    setOwner('alice')
    queued.length = 0
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('saved: the account id is kept for Delete; heart rate stays home without the opt-in', async () => {
    const f = mockFetch((url) => (url.endsWith('/rides/settings') ? json({ saveHr: false }) : json({ id: 'acc-1' }, 201)))
    const r = ride()
    expect(await uploadRide(r, token)).toBe('saved')
    expect(r.upload).toBe('done')
    expect(r.accountId).toBe('acc-1')
    const post = f.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(JSON.parse(String(post[1]!.body)).track.bpm).toBeUndefined()
    expect((post[1]!.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })

  it('with the opt-in the heart rate goes up', async () => {
    const f = mockFetch((url) => (url.endsWith('/rides/settings') ? json({ saveHr: true }) : json({ id: 'acc-2' }, 201)))
    await uploadRide(ride(), token)
    const post = f.mock.calls.find(([, init]) => init?.method === 'POST')!
    expect(JSON.parse(String(post[1]!.body)).track.bpm).toEqual([140, -1])
  })

  it('offline or a server error: queued; guest and unowned rides never leave the device', async () => {
    mockFetch(() => { throw new TypeError('Failed to fetch') })
    const a = ride()
    expect(await uploadRide(a, token)).toBe('saveQueued')
    expect(a.upload).toBe('queued')
    mockFetch((url) => (url.endsWith('/settings') ? json({ saveHr: false }) : json({}, 503)))
    expect(await uploadRide(ride(), token)).toBe('saveQueued')
    expect(await uploadRide(ride(), noToken)).toBe('saveQueued')
    const getToken = vi.fn(token)
    for (const owner of [DEVICE, undefined, 'bob']) {
      const b = ride({ owner })
      expect(await uploadRide(b, getToken)).toBe('savedLocal')
      expect(b.upload).toBeUndefined()
    }
    expect(getToken).not.toHaveBeenCalled()
  })

  it('a rejected ride stays on the device', async () => {
    mockFetch((url) => (url.endsWith('/settings') ? json({ saveHr: false }) : json({ message: 'bad' }, 400)))
    expect(await uploadRide(ride(), token)).toBe('savedLocal')
  })

  it('the next open uploads the queue', async () => {
    queued.push(ride({ id: 'q1', upload: 'queued' }), ride({ id: 'q2', upload: 'queued' }), ride({ id: 'd', upload: 'done' }))
    const f = mockFetch((url) => (url.endsWith('/settings') ? json({ saveHr: false }) : json({ id: 'x' }, 201)))
    expect(await flushQueue(token)).toBe(2)
    expect(f.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(2)
  })

  it('delete on the account: owner call, a missing one counts as gone', async () => {
    const f = mockFetch(() => new Response(null, { status: 404 }))
    expect(await deleteRemote(ride({ accountId: 'acc-1' }), token)).toBe('ok')
    expect(f.mock.calls[0][0]).toMatch(/\/rides\/acc-1$/)
    expect(await deleteRemote(ride(), token)).toBe('ok')
    mockFetch(() => new Response(null, { status: 500 }))
    expect(await deleteRemote(ride({ accountId: 'acc-1' }), token)).toBe('failed')
    mockFetch(() => { throw new TypeError('Failed to fetch') })
    expect(await deleteRemote(ride({ accountId: 'acc-1' }), token)).toBe('offline')
  })
})

it('includes the signed-in workout summary without account identifiers or heart rate', () => {
  setOwner('alice')
  const workout = { id: 'tempo', adapted: false, completed: true, verdict: 'steady' as const }
  const up = toUpload(ride({ coach: { owner: 'alice', race: false, workout } }), false)
  expect(up.achievements).toMatchObject({ review: workout, completed: true, ascent: 0 })
  expect(JSON.stringify(up)).not.toContain('alice')
  expect(up.track.bpm).toBeUndefined()
  setOwner()
})

describe('automatic Strava submission at finish', () => {
  const id = 'ride-1800000000000-abcde'
  beforeEach(() => setOwner('alice'))
  afterEach(() => { vi.unstubAllGlobals(); setOwner() })

  it.each(['ready', 'processing', 'done', 'duplicate', 'failed', 'unknown', 'disconnected'])('handles %s without a mounted summary', async phase => {
    const f = mockFetch(url => {
      if (url.endsWith('/strava/status')) return json({ enabled: true, connected: phase !== 'disconnected' })
      if (url.endsWith('/rides')) return json({ id: 'account' })
      return json({ rideId: id, phase, description: 'RidePlanner', activityId: '123' })
    })
    const record = ride({ id, trainer: true })
    expect(await uploadFinishedRide(record, token, 'es')).toBe('saved')
    await pendingStravaUpload(id)
    await uploadFinishedRide(record, token, 'es')
    const posts = f.mock.calls.filter(([url]) => url.endsWith('/strava/uploads'))
    expect(posts).toHaveLength(phase === 'ready' ? 1 : 0)
    if (phase === 'ready') {
      expect(posts[0][1]?.method).toBe('POST')
      expect(JSON.parse(String(posts[0][1]?.body))).toEqual({ rideId: id, previewedDescription: 'RidePlanner' })
    }
  })

  it('does not publish simulated, offline or previously queued rides', async () => {
    const f = mockFetch(url => json({}, url.endsWith('/rides') ? 201 : 200))
    await uploadFinishedRide(ride({ id, trainer: false }), token, 'en')
    await uploadFinishedRide(ride({ id, trainer: true, upload: 'queued' }), token, 'en')
    await uploadFinishedRide(ride({ id, trainer: true }), noToken, 'en')
    expect(f.mock.calls.some(([url]) => url.includes('/strava/'))).toBe(false)
  })
})
