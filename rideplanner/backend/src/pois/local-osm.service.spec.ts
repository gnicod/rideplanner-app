import { Logger } from '@nestjs/common'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { LocalOsmService } from './local-osm.service'

describe('World PMTiles reads without a database', () => {
  const dir = mkdtempSync(join(tmpdir(), 'world-packs-'))
  const prev = process.env.WORLD_PACKS_DIR
  const fixture = readFileSync(join(__dirname, '../../../tools/world-packs/fixtures/sample.pmtiles'))
  const sha256 = createHash('sha256').update(fixture).digest('hex')
  const file = 'test-' + sha256.slice(0, 16) + '.pmtiles'
  const region = { id: 'test', name: 'Test', file, bytes: fixture.length, sha256, bounds: [0, 0, 0.36, 0.36] }
  const whole = { west: 0.005, south: 0.01, east: 0.11, north: 0.03 }
  let service: LocalOsmService

  beforeEach(() => {
    process.env.WORLD_PACKS_DIR = dir
    writeFileSync(join(dir, file), fixture)
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ version: 1, regions: [region] }))
    service = new LocalOsmService()
  })
  afterEach(() => {
    if (prev === undefined) delete process.env.WORLD_PACKS_DIR
    else process.env.WORLD_PACKS_DIR = prev
    jest.restoreAllMocks()
  })
  afterAll(() => rmSync(dir, { recursive: true }))

  it('resolves referenced ways and distinguishes an empty graph from a miss', async () => {
    const graph = await service.roadsTile(4098, 4095)
    expect(graph?.ways).toHaveLength(2)
    const road = graph!.ways.find((w) => w.id === 5200000001)!
    expect(road.n.map((i) => graph!.ids[i])).toEqual([9100000001, 9100000002])
    expect(road).toMatchObject({ name: 'Río', ow: -1, br: 1 })
    expect((await service.roadsTile(4100, 4095))?.ways).toEqual([])
    expect(await service.roadsTile(4095, 4095)).toBeNull()
  })

  it('reads rounded landmark tiles and rejects partial coverage of a box', async () => {
    expect(await service.marksBox({ west: 0, south: 0, east: 0.3516, north: 0.3516 })).toEqual([
      { k: 'p', p: [0.106, 0.024], h: 32 },
    ])
    expect(await service.extrasBox({ ...whole, east: 0.38 })).toBeNull()
    expect(
      await service.crossingsAlong([
        [0.105, 0.022],
        [-0.01, 0.022],
      ]),
    ).toBeNull()
  })

  it('deduplicates across tiles and includes a line with both endpoints outside the box', async () => {
    expect(await service.extrasBox(whole)).toHaveLength(2)
    expect(await service.extrasBox({ ...whole, west: 0.05, east: 0.06 })).toMatchObject([{ k: 'wall' }])
    expect(await service.crossingsBox({ ...whole, east: 0.1 })).toEqual([])
    expect(await service.crossingsBox(whole)).toMatchObject([{ id: 9100000002, tags: { crossing: 'marked' } }])
  })

  it('filters corridors by feature radius and measures the interior of line segments', async () => {
    expect(
      await service.extrasAlong([
        [0.06, 0.015],
        [0.06, 0.035],
      ]),
    ).toMatchObject([{ k: 'wall' }])
    expect(
      await service.extrasAlong([
        [0.09, 0.03],
        [0.11, 0.03],
      ]),
    ).toMatchObject([{ k: 'power_tower' }])
    expect(
      await service.crossingsAlong([
        [0.09, 0.03],
        [0.11, 0.03],
      ]),
    ).toEqual([])
    expect(
      await service.crossingsAlong([
        [0.09, 0.021],
        [0.11, 0.021],
      ]),
    ).toMatchObject([{ id: 9100000002 }])
  })

  it('falls back on damage or when packs are disabled', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
    writeFileSync(join(dir, file), fixture.subarray(0, -1))
    expect(await service.roadsTile(4098, 4095)).toBeNull()
    writeFileSync(join(dir, file), fixture)
    process.env.WORLD_PACKS_DIR = 'off'
    expect(await new LocalOsmService().crossingsBox(whole)).toBeNull()
  })
})
