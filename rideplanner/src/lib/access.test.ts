import { describe, expect, it, vi } from 'vitest'
import { guestRequest } from './access'

describe('guest traffic', () => {
  const origin = 'https://example.org'
  const api = new URL('/api/v1', origin)
  const allow = (path: string, method = 'GET', hosted = true) =>
    guestRequest(new URL(path, origin), method, origin, api, hosted)

  it('only reads individual shared routes and places on a hosted API', () => {
    const id = 'cf598046-7a13-4330-a1b0-604b0e3cf534'
    for (const prefix of ['routes/public', 'routes/shared', 'pois/public', 'pois/shared']) {
      const url = '/api/v1/' + prefix + '/' + id
      expect(allow(url)).toBe(true)
      expect(allow(url, 'POST')).toBe(false)
      expect(allow(url, 'GET', false)).toBe(false)
    }
    for (const path of ['routes/public', 'world/cells', 'routing/calculate', 'presence', 'rides']) {
      expect(allow('/api/v1/' + path)).toBe(false)
    }
  })

  it('restricts a replacement style provider to its own origin', () => {
    vi.stubEnv('VITE_STYLE_URL', 'https://tiles.example.org/style.json')
    try {
      expect(allow('https://tiles.example.org/tiles/1')).toBe(true)
      expect(allow('https://tiles.example.org.evil.invalid/tiles/1')).toBe(false)
      expect(allow('https://tiles.openfreemap.org/planet')).toBe(false)
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('allows static assets and OpenFreeMap only', () => {
    expect(allow('/assets/world.js')).toBe(true)
    expect(allow('https://tiles.openfreemap.org/planet')).toBe(true)
    expect(allow('https://tiles.openfreemap.org.example.org/planet')).toBe(false)
    expect(allow('https://example.org/metrics', 'POST')).toBe(false)
  })
})

it('creates FIT and GPX without a backend, preserving the absence of heights', async () => {
  const { apiClient } = await import('../services/api-client')
  const points = [{ lng: 1, lat: 1, distance: 0, elevation: 0 }, { lng: 2, lat: 1, distance: 100, elevation: 0 }]
  const gpx = await apiClient.exportCurrentGpx(points, 'One & Two')
  expect(await gpx.text()).toContain('One &amp; Two')
  expect(await gpx.text()).not.toContain('<ele>')
  const fit = await apiClient.exportCurrentFit(points.map(p => [p.lng, p.lat]))
  expect(await fit.slice(8, 12).text()).toBe('.FIT')
})

it('keeps guest progress distinct from both accounts on a shared browser', async () => {
  const { scopedKey, setOwner, canSync, DEVICE } = await import('./access')
  setOwner()
  const key = scopedKey('progress')
  setOwner('alice')
  expect(scopedKey('progress')).not.toBe(key)
  expect(canSync(DEVICE)).toBe(false)
  expect(canSync('alice')).toBe(true)
  setOwner('bob')
  expect(canSync('alice')).toBe(false)
  expect(canSync(undefined)).toBe(false)
  setOwner()
  expect(scopedKey('progress')).toBe(key)
})

it('cancels a pending API authorization when the signed-in account changes', async () => {
  const { guardRequests, setOwner } = await import('./access')
  const send = vi.fn()
  vi.stubGlobal('window', { fetch: send })
  vi.stubGlobal('location', new URL('https://example.org'))
  vi.stubEnv('VITE_API_URL', '/api/v1')
  setOwner('alice')
  const restore = guardRequests(async () => 'alice-token')
  try {
    const pending = window.fetch('/api/v1/rides')
    setOwner('bob')
    await expect(pending).rejects.toThrow('Account changed')
    expect(send).not.toHaveBeenCalled()
  } finally {
    restore()
    setOwner()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})
