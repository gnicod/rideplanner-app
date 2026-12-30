import { readFileSync } from 'node:fs'
import { landmarkPacks } from './vite'
import { afterEach, expect, it, vi } from 'vitest'
import { createModelPacks, decodePack, type ModelPack } from '@terrae/engine/model-packs'
import { models } from './src/shared-scene/world-model'
import { landmarkSources } from './src/shared-scene/world-model-library'
import { encodePack } from '@terrae/engine/vite'

afterEach(() => vi.unstubAllGlobals())

it('preserves every Blender position, triangle, colour and joint', () => {
  for (const library of [models, landmarkSources]) {
    const { entries, source } = encodePack(library)
    const result = decodePack({ url: 'test', entries }, source)
    for (const [name, { p, f, ...metadata }] of Object.entries(library)) {
      expect(JSON.stringify(result.get(name))).toBe(JSON.stringify({ ...metadata, p, f }))
    }
    expect(() => decodePack({ url: 'test', entries }, source.subarray(0, -1))).toThrow()
  }
})

const mesh = { p: [0, -0.001, 1], f: [0, 0, 0, 0], c: ['ffffff'] }
const { entries, source } = encodePack({ tree: mesh })
const common = { entries, url: 'common' }
const cliff: ModelPack = { url: 'cliff', entries: [['face', 3, 4, { c: mesh.c }]], worlds: ['jura'], scenic: true }
const respond = () => Promise.resolve(new Response(source))

it('selects packs per ride and keeps references alive until the last release', async () => {
  const request = vi.fn(respond)
  vi.stubGlobal('fetch', request)
  const { models, prepareModels } = createModelPacks([common, cliff])
  const tree = models.tree
  const [a, b] = await Promise.all([prepareModels(), prepareModels('norway')])
  expect(request).toHaveBeenCalledTimes(1)
  a()
  a()
  expect(tree.p).toEqual(mesh.p)
  expect(() => models.face.p).toThrow()
  b()
  expect(() => tree.p).toThrow()
  for (const world of ['jura', undefined]) {
    const release = await prepareModels(world, true)
    expect(models.face.f).toEqual(mesh.f)
    release()
  }
})

it('rolls back a partial load and retries on the next mount', async () => {
  const request = vi.fn(respond).mockResolvedValueOnce(new Response(null, { status: 503 }))
  vi.stubGlobal('fetch', request)
  const { models, prepareModels } = createModelPacks([common, cliff])
  await expect(prepareModels('jura')).rejects.toThrow('common')
  const release = await prepareModels('jura')
  expect(models.tree.p).toEqual(mesh.p)
  release()
  expect(() => models.face.p).toThrow()
})

it('ships each landmark once and keeps distant meshes with their originals', () => {
  const packs = landmarkPacks(file => JSON.parse(readFileSync(
    new URL('./src/shared-scene/' + file + '.json', import.meta.url), 'utf8')))
  const names = packs.flatMap(pack => Object.keys(pack.models))
  expect(names.sort()).toEqual(Object.keys(landmarkSources).sort())
  for (const pack of packs) {
    for (const name of Object.keys(pack.models)) {
      if (name.endsWith('-far')) expect(pack.models).toHaveProperty(name.slice(0, -4))
    }
  }
  const visible = (id: string) => packs.filter(p => p.worlds.includes(id) || p.worlds.includes('*'))
    .flatMap(p => Object.keys(p.models))
  expect(visible('grand-2027').filter(key => key.startsWith('gt-'))).toHaveLength(42)
  expect(visible('grand-2027')).toContain('gt-sacre-coeur')
  expect(visible('jura')).not.toContain('gt-sacre-coeur')
  expect(visible('ardennaise')).toContain('huy-chapel')
  expect(visible('flandrienne')).toContain('paterberg-mill-far')
  expect(visible('jura')).not.toContain('stockeu-fermette')
  expect(visible('norway')).toContain('turf-home')
  expect(visible('catalunya')).not.toContain('turf-home')
  expect(visible('bali')).toContain('penjor')
  expect(visible('egypt')).toContain('sphinx')
  expect(visible('rio')).toContain('wave-mosaic')
  expect(visible('siljan')).toContain('falu-house')
})
