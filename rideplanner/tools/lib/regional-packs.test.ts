import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { regionalReader, requestedTile, rangeSource } from '../../src/lib/world-v2/regional-fetch'
import { decodeTile, expandTile } from '../../src/lib/world-v2/pack-codec'
import { RoadGraph } from '../../src/lib/free-ride/road-graph'
import type { RoadsTile } from '@terrae/engine/core'
import type { Region } from '../../src/lib/world-v2/regions'

const data = new Uint8Array(readFileSync(new URL('../world-packs/fixtures/sample.pmtiles', import.meta.url)))
const sha256 = createHash('sha256').update(data).digest('hex')
const region: Region = {
  id: 'test', name: 'Test', bounds: [0, 0, 0.36, 0.36], file: 'test-' + sha256.slice(0, 16) + '.pmtiles',
  bytes: data.byteLength, sha256,
}
const manifest = { version: 1, regions: [region] }
const read = regionalReader(rangeSource({ ...region, blob: new Blob([data]) }))
const tile = { z: 13, x: 4098, y: 4095, layer: 'graph' } as const
const url = '/v1/world/roads?z=13&x=4098&y=4095'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('the synthetic archive written by world:pack', () => {
  it('restores full ways, shared >32-bit ids and attributes across tiles without duplicate junctions', async () => {
    const graph = new RoadGraph()
    for (const x of [4097, 4098, 4096]) {
      const result = await read({ ...tile, x })
      const g = (result as { graph: RoadsTile }).graph
      expect(g.ways).toHaveLength(x === 4098 ? 2 : 1)
      const way = g.ways.find(w => w.id === 5200000001)!
      expect(way).toMatchObject({ k: 'residential', name: 'Río', surface: 'asphalt', br: 1, ow: -1 })
      expect(way.n.map(i => g.ids[i])).toEqual([9100000001, 9100000002])
      graph.addTile(g)
    }
    expect(graph.lng).toEqual([0.012, 0.105, 0.106])
    expect(graph.ways).toHaveLength(2)
    expect(graph.at.get(1)).toHaveLength(2)
  })

  it('preserves barriers, crossings, distant marks, empty tiles and missing coverage', async () => {
    expect(await read({ ...tile, layer: 'features' })).toMatchObject({ features: [
      { k: 'power_tower', p: [0.106, 0.024] }, { k: 'wall', l: [[0.012, 0.022], [0.106, 0.024]] },
    ] })
    expect(await read({ ...tile, layer: 'elements' })).toMatchObject({
      elements: [{ id: 9100000002, lon: 0.105, lat: 0.022, tags: { crossing: 'marked' } }],
    })
    expect(await read({ z: 10, x: 512, y: 511, layer: 'marks' })).toEqual({ marks: [{ k: 'p', p: [0.106, 0.024], h: 32 }] })
    expect(await read({ ...tile, x: 4100 })).toMatchObject({ graph: { ways: [] } })
    expect(await read({ ...tile, x: 4095 })).toBeUndefined()
  })

  it('rejects broken tiles and missing references instead of returning partial data', async () => {
    expect(() => decodeTile(new Uint8Array([82, 80, 1, 255]).buffer, 0, 0)).toThrow()
    await expect(expandTile({ graph: { ...tile, c: [], ids: [], ways: [] },
      refs: [{ tile: 4, road: true, id: 1 }], details: new Map() }, async () => undefined)).rejects.toThrow()
  })

  it('matches exact Terrae tile boxes at four decimals, never a corridor or an arbitrary box', () => {
    expect(requestedTile(url)).toEqual(tile)
    expect(requestedTile('/api/v1/world/extras?bbox=0.0879,0.0000,0.1318,0.0439')).toEqual({ ...tile, layer: 'features' })
    expect(requestedTile('/v1/pois/crossings?bbox=0.0879,0.0000,0.1318,0.0439')).toEqual({ ...tile, layer: 'elements' })
    expect(requestedTile('/v1/world/marks?bbox=0,0,0.3516,0.3516')).toEqual({ z: 10, x: 512, y: 511, layer: 'marks' })
    expect(requestedTile('/v1/world/extras?line=foo')).toBeUndefined()
    expect(requestedTile('/v1/pois/crossings?bbox=0,0,0.1,0.1')).toBeUndefined()
    expect(requestedTile('/v1/world/roads?z=13&x=9000&y=5')).toBeUndefined()
  })
})

describe('regional transport', () => {
  it('streams before the API, persists downloads, keeps good data on failed updates and supports removal', async () => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.stubGlobal('location', new URL('https://example.test/ride/'))
    vi.stubGlobal('navigator', {})
    const net = vi.fn(async (input: string, init?: RequestInit) => {
      if (input.endsWith('manifest.json')) return Response.json(manifest)
      if (!input.endsWith('.pmtiles')) return Response.json({ fallback: true })
      const range = new Headers(init?.headers).get('Range')
      if (!range) return new Response(data)
      const [from, to] = range.slice(6).split('-').map(Number)
      return new Response(data.slice(from, to + 1), { status: 206 })
    })
    vi.stubGlobal('fetch', net)
    const { regionalFetch } = await import('../../src/lib/world-v2/regional-fetch')
    const { downloadRegion, installedRegions, removeRegion } = await import('../../src/lib/world-v2/regions')
    const source = async () => (await regionalFetch(url)).headers.get('X-OSM-Source')
    expect(await source()).toBe('pmtiles')
    const signal = new AbortController().signal
    await downloadRegion(region, signal, vi.fn())
    await expect(downloadRegion({ ...region, sha256: '0'.repeat(64) }, signal, vi.fn())).rejects.toThrow()
    expect((await installedRegions())[0].sha256).toBe(sha256)
    net.mockClear()
    expect(await source()).toBe('download')
    expect(net).not.toHaveBeenCalled()
    await removeRegion(region.id)
    expect(await source()).toBe('pmtiles')
    expect(await (await regionalFetch(url.replace('4098', '8000'))).json()).toEqual({ fallback: true })
    await expect(regionalFetch(url, { signal: AbortSignal.abort() })).rejects.toThrow()
  })

  it('falls back to the existing API when a host ignores Range and browser storage is blocked', async () => {
    vi.stubGlobal('location', new URL('https://example.test/ride/'))
    vi.stubGlobal('indexedDB', undefined)
    const net = vi.fn(async (input: string) => input.endsWith('manifest.json') ? Response.json(manifest)
      : input.endsWith('.pmtiles') ? new Response(data) : Response.json({ fallback: true }))
    vi.stubGlobal('fetch', net)
    const { regionalFetch } = await import('../../src/lib/world-v2/regional-fetch')
    expect(await (await regionalFetch(url)).json()).toEqual({ fallback: true })
    expect(net).toHaveBeenCalledTimes(3)
  })
})
