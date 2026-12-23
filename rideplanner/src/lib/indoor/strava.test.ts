import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEVICE, setOwner } from '../access'
import { captureStravaCallback, connectStrava, finishStravaLink, stravaJob } from './strava'
import { toUpload } from './ride-sync'
import { Recorder } from './recorder'

const rideId = 'ride-1800000000000-abcde'
const token = async () => 'synthetic'
const origin = 'https://ride.rideplanner.app'
const endpoint = origin + '/ride/strava-callback'
const request = vi.fn()
const memory = new Map<string, string>()
const assign = vi.fn()
const replace = vi.fn()
beforeEach(() => {
  setOwner('owner')
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('location', { origin, pathname: '/ride/strava-callback', assign })
  vi.stubGlobal('history', { replaceState: replace })
  vi.stubGlobal('sessionStorage', {
    setItem: (key: string, value: string) => memory.set(key, value),
    getItem: (key: string) => memory.get(key),
    removeItem: (key: string) => memory.delete(key),
  })
})
afterEach(() => {
  memory.clear()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  setOwner()
})
const json = (body: object) => new Response(JSON.stringify(body))
async function link() {
  request.mockResolvedValueOnce(json({ url: 'https://www.strava.com/oauth/authorize?state=challenge&scope=activity:write&redirect_uri=' + encodeURIComponent(endpoint) }))
  expect(await connectStrava(token, rideId)).toBe(true)
  expect([...memory.values()].map(v => Object.keys(JSON.parse(v)))).toEqual([['state', 'rideId']])
}

it('keeps only a same-tab challenge, strips OAuth parameters, exchanges once and never auto-uploads', async () => {
  await link()
  location.search = '?scope=read,activity:write&state=challenge&code=test'
  captureStravaCallback()
  expect(replace).toHaveBeenLastCalledWith(null, '', '/ride/#/strava/' + rideId)
  expect(memory.size).toBe(0)
  request.mockResolvedValueOnce(json({ connected: true }))
  expect(await finishStravaLink(token, rideId)).toBe('linked')
  expect(await finishStravaLink(token, rideId)).toBeNull()
  expect(request.mock.calls.map(([url]) => url.split('/').pop())).toEqual(['connect', 'exchange'])
})

it.each(['state=other&code=a&scope=activity:write', 'state=challenge&error=access_denied', 'state=challenge&code=a', 'state=challenge&code=a&scope=read'])('rejects invalid callback %s', async query => {
  await link()
  location.search = '?' + query
  captureStravaCallback()
  expect(await finishStravaLink(token, rideId)).toBe('denied')
  expect(request).toHaveBeenCalledTimes(1)
})

it('recognizes only native owner-bound pre-marker recordings when syncing queued samples', () => {
  const start = 1700000000000
  const rec = Recorder.start('120:34512:abc', start, 1)
  for (const [i, w] of [null, null, 190].entries()) {
    rec.tick({ now: start + i * 1000, paused: false, dist: i * 4, speed: 4, lat: 1, lon: 2, ele: 0, w })
  }
  const r = rec.ride
  r.status = 'done'
  r.upload = 'queued'
  const dto = toUpload(r, false)
  expect(dto.finishedTrainer).toBe(true)
  expect(dto.track.w).toEqual([-1, -1, 190])
  expect(dto.track.ts).toEqual([0, 1, 2])
  for (const changes of [{ trainer: false }, { owner: 'other' }, { owner: DEVICE }, { owner: undefined },
    { id: 'ride-' + start + '-00000000-0000-0000-0000-000000000000' }, { routeKey: 'demo' }]) {
    expect(toUpload({ ...r, ...changes }, false).finishedTrainer).toBeUndefined()
  }
})

it('requires a finished recorded trainer ride of this owner, never the demo slider', () => {
  const recorder = Recorder.start('route', Date.now(), 1)
  recorder.tick({ now: Date.now(), paused: false, dist: 0, speed: 5, lat: 1, lon: 2, ele: 0, w: 200 })
  const r = recorder.ride
  expect(toUpload({ ...r, trainer: true }, false).finishedTrainer).toBeUndefined()
  r.status = 'done'
  expect(toUpload(r, false).finishedTrainer).toBeUndefined()
  r.trainer = true
  expect(toUpload(r, false).finishedTrainer).toBe(true)
  for (const owner of [undefined, DEVICE, 'other']) expect(toUpload({ ...r, owner }, false).finishedTrainer).toBeUndefined()
})

it('blocks a guest, an account switch, and a response for a different session', async () => {
  setOwner()
  expect(await stravaJob(token, rideId, true)).toBeNull()
  setOwner('owner')
  expect(await stravaJob(async () => { setOwner('other'); return 'test' }, rideId, true)).toBeNull()
  expect(request).not.toHaveBeenCalled()
  request.mockResolvedValueOnce(json({ rideId: 'other', phase: 'done', activityId: '123' }))
  expect(await stravaJob(token, rideId)).toBeNull()
  request.mockResolvedValueOnce(json({ rideId, phase: 'done', activityId: null }))
  expect(await stravaJob(token, rideId)).toBeNull()
})

async function settingsLink() {
  request.mockResolvedValueOnce(json({ url: 'https://www.strava.com/oauth/authorize?state=account&scope=activity:write&redirect_uri=' + encodeURIComponent(endpoint) }))
  expect(await connectStrava(token, null)).toBe(true)
  expect(request.mock.calls[0][0]).toMatch(/strava\/connection$/)
  expect(request.mock.calls[0][1].body).toBeUndefined()
}

it('returns account OAuth to Connections and exchanges once with no ride or upload', async () => {
  await settingsLink()
  location.search = '?scope=read%20activity:write&state=account&code=test'
  captureStravaCallback()
  expect(replace).toHaveBeenLastCalledWith(null, '', '/ride/#/connections')
  expect(memory.size).toBe(0)
  request.mockResolvedValueOnce(json({ enabled: true, connected: true }))
  expect(await finishStravaLink(token, null)).toBe('linked')
  expect(await finishStravaLink(token, null)).toBeNull()
  expect(request.mock.calls[1][0]).toMatch(/strava\/connection\/exchange$/)
  expect(Object.keys(JSON.parse(request.mock.calls[1][1].body)).sort()).toEqual(['code', 'scope', 'state'])
  expect(request).toHaveBeenCalledTimes(2)
})

it('does not exchange an account callback in a ride or without its original tab', async () => {
  await settingsLink()
  location.search = '?scope=activity:write&state=account&code=test'
  captureStravaCallback()
  expect(await finishStravaLink(token, rideId)).toBe('denied')
  captureStravaCallback()
  expect(await finishStravaLink(token, null)).toBe('denied')
  expect(request).toHaveBeenCalledTimes(1)
})

it('rejects a ride challenge in settings and refuses account linking by guests', async () => {
  await link()
  location.search = '?scope=activity:write&state=challenge&code=test'
  captureStravaCallback()
  expect(await finishStravaLink(token, null)).toBe('denied')
  setOwner()
  expect(await connectStrava(token, null)).toBe(false)
  expect(request).toHaveBeenCalledTimes(1)
})
