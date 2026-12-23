import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { rideSessionBusy } from '../lib/indoor/shared-session'
import { watchRideUpdates } from './ride-updates'

vi.mock('../lib/indoor/shared-session', () => ({ rideSessionBusy: vi.fn() }))

const current = 'a'.repeat(20)
const next = 'b'.repeat(20)
const reload = vi.fn()
const update = vi.fn(async () => {})
const fetchPage = vi.fn(async () => new Response('<html data-ride-build="' + next + '">'))
const storage = new Map<string, string>()
const hooks = new Map<string, () => Promise<void>>()
const fire = (name: string) => hooks.get(name)!()
const addEventListener = (name: string, handler: () => Promise<void>) => hooks.set(name, handler)

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', { addEventListener, setInterval })
  vi.stubGlobal('document', { hidden: false, documentElement: { dataset: { rideBuild: current } }, querySelector: () => null, addEventListener })
  vi.stubGlobal('location', { hash: '#/settings', reload })
  vi.stubGlobal('navigator', { serviceWorker: { register: async () => ({ update }) } })
  vi.stubGlobal('fetch', fetchPage)
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  })
})
afterEach(() => {
  storage.clear()
  hooks.clear()
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('checks on resume without credentials, retries offline and ignores unchanged or invalid builds', async () => {
  watchRideUpdates(false)
  fetchPage.mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(new Response('<html data-ride-build="' + current + '">'))
    .mockResolvedValueOnce(new Response('<html>'))
  await fire('pageshow')
  await fire('online')
  await fire('visibilitychange')
  expect(reload).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(60_000)
  expect(fetchPage).toHaveBeenLastCalledWith('/ride/index.html', expect.objectContaining({ cache: 'no-store', credentials: 'omit' }))
  expect(update).toHaveBeenCalledTimes(1)
  expect(reload).toHaveBeenCalledTimes(1)
  watchRideUpdates(false)
  await fire('pageshow')
  expect(reload).toHaveBeenCalledTimes(1)
})

it.each(['#/route/1', '#/race/abc/stage/1', '#/free', '#/scenic/1', '#/around', '#/strava'])('defers on %s and checks on returning to the menu', async hash => {
  watchRideUpdates(false)
  location.hash = hash
  await fire('online')
  expect(fetchPage).not.toHaveBeenCalled()
  location.hash = '#/'
  await fire('hashchange')
  await vi.advanceTimersByTimeAsync(0)
  expect(reload).toHaveBeenCalledTimes(1)
})

it('protects OAuth exchanges and edits until leaving that screen', async () => {
  watchRideUpdates(true)
  await fire('pageshow')
  expect(fetchPage).not.toHaveBeenCalled()
  watchRideUpdates(false)
  await fire('input')
  await fire('online')
  expect(fetchPage).not.toHaveBeenCalled()
  await fire('hashchange')
  await vi.advanceTimersByTimeAsync(0)
  expect(reload).toHaveBeenCalledTimes(1)
})

it('rechecks the recorder and live Bluetooth links after a slow version request', async () => {
  watchRideUpdates(false)
  vi.mocked(rideSessionBusy).mockReturnValueOnce(false).mockReturnValueOnce(true)
  await fire('visibilitychange')
  expect(reload).not.toHaveBeenCalled()
  await fire('online')
  expect(reload).toHaveBeenCalledTimes(1)
})

it('does not bounce back to the previous server during a rolling release', async () => {
  watchRideUpdates(false)
  await fire('pageshow')
  document.documentElement.dataset.rideBuild = next
  watchRideUpdates(false)
  fetchPage.mockResolvedValueOnce(new Response('<html data-ride-build="' + current + '">'))
  await fire('online')
  expect(reload).toHaveBeenCalledTimes(1)
})
