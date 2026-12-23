import { afterEach, expect, it, vi } from 'vitest'
import { guardRequests, setOwner } from './access'
import { reportPage, reportRideScreen, track } from './analytics'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('requires explicit HTTPS configuration, respects opt-outs and strips private URLs', () => {
  const request = vi.fn().mockResolvedValue({})
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('navigator', { doNotTrack: '1' })
  vi.stubGlobal('location', { hostname: 'example.org', pathname: '/ride/private', search: '?token=private' })
  vi.stubGlobal('localStorage', { getItem: () => '1' })
  vi.stubEnv('VITE_UMAMI_WEBSITE_ID', 'site')
  vi.stubEnv('VITE_UMAMI_ENDPOINT', 'https://stats.example.org/api/send')
  reportPage()
  vi.stubGlobal('navigator', { doNotTrack: '0' })
  reportPage()
  vi.stubGlobal('localStorage', { getItem: () => null })
  vi.stubEnv('VITE_UMAMI_ENDPOINT', 'http://stats.example.org/api/send')
  reportPage()
  expect(request).not.toHaveBeenCalled()
  vi.stubEnv('VITE_UMAMI_ENDPOINT', 'https://stats.example.org/api/send')
  reportPage()
  reportPage()
  expect(request).toHaveBeenCalledTimes(2)
  expect(request.mock.calls[0][1].body).not.toContain('private')
  expect(request.mock.calls[0][1].referrerPolicy).toBe('no-referrer')
})

it('allows only the configured guest collector and never sends identifiers or API tokens', async () => {
  const request = vi.fn().mockResolvedValue({})
  const token = vi.fn()
  vi.stubGlobal('window', globalThis)
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('location', new URL('https://example.org/ride/?token=private#/route/private'))
  vi.stubGlobal('localStorage', { getItem: () => null })
  vi.stubEnv('VITE_UMAMI_RIDE_ID', 'ride')
  vi.stubEnv('VITE_API_URL', 'https://example.org/api')
  const endpoint = 'https://example.org/api/send'
  vi.stubEnv('VITE_UMAMI_ENDPOINT', endpoint)
  setOwner()
  const restore = guardRequests(token)
  try {
    reportRideScreen('rider')
    reportRideScreen('rider')
    reportRideScreen('devices')
    expect(request.mock.calls.map(([, options]) => JSON.parse(options.body).payload.name))
      .toEqual(['ride_view_rider', 'garage_open', 'ride_view_devices'])
    const init = request.mock.calls[0][1]
    expect(init).toMatchObject({ keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' })
    await expect(fetch(endpoint + '?private', init)).rejects.toThrow()
    await expect(fetch(endpoint, { method: 'POST' })).rejects.toThrow()
    setOwner('private')
    track('ride_start', { mode: 'sim' })
    expect(token).not.toHaveBeenCalled()
    expect(JSON.stringify(request.mock.calls)).not.toContain('private')
    expect(JSON.parse(request.mock.calls[3][1].body).payload).toMatchObject({
      website: 'ride', url: '/ride/', data: { access: 'account', mode: 'sim' },
    })
    vi.stubEnv('VITE_LOCAL_ONLY', '1')
    track('ride_finish')
    expect(request).toHaveBeenCalledTimes(4)
  } finally {
    restore()
    setOwner()
  }
})
