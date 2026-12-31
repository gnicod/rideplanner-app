import { expect, it } from 'vitest'
import * as THREE from 'three'
import { detailedBuilding } from './architecture'
import { rideModel } from './world-model'
import { markWindows } from './village-glass'
import { markFinishes, villageFinishes } from './village-finishes'

it('packs four deterministic relief patterns into a single wrapping mipmapped tile', () => {
  const a = villageFinishes(), b = villageFinishes()
  expect(a.wrapS).toBe(THREE.RepeatWrapping)
  expect(a.wrapT).toBe(THREE.RepeatWrapping)
  expect(a.generateMipmaps).toBe(true)
  const data = a.image.data, repeat = b.image.data
  if (!(data instanceof Uint8Array) || !(repeat instanceof Uint8Array)) throw Error('Expected RGBA bytes')
  expect(data.byteLength).toBe(256 * 256 * 4)
  expect(data.every((v, i) => v === repeat[i])).toBe(true)
  for (let channel = 0; channel < 4; channel++) {
    const values = data.filter((_, i) => i % 4 === channel)
    expect(new Set(values).size).toBeGreaterThan(80)
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length
    expect(mean).toBeGreaterThan(108)
    expect(mean).toBeLessThan(145)
  }
  a.dispose()
  b.dispose()
})

it.each([
  ['chalet', 'slate', [1, 2, 5]],
  ['casa-red', 'ashlar', [3, 4]],
] as const)('maps opaque faces on %s without changing panes, lamps or geometry', (name, wall, expected) => {
  const base = rideModel(name)
  const g = detailedBuilding(name, base)
  markWindows(g)
  const { aPane, aPart, position } = g.attributes
  const panes = aPane.array.slice(), groups = aPart.array.slice()
  const attributes = Object.keys(g.attributes)
  markFinishes(g, name, wall)
  expect(Object.keys(g.attributes)).toEqual(attributes)
  expect(aPart.array).toEqual(groups)
  expect(aPane.count).toBe(position.count)
  const finishes = new Set<number>()
  let windows = 0
  for (let i = 0; i < aPart.count; i++) {
    if (aPart.getX(i) === 0) finishes.add(aPane.array[i * 2])
    else {
      windows++
      expect(aPane.array[i * 2]).toBe(panes[i * 2])
      expect(aPane.array[i * 2 + 1]).toBe(panes[i * 2 + 1])
    }
  }
  expect(windows).toBeGreaterThan(0)
  expect([...finishes]).toEqual(expect.arrayContaining([...expected]))
  g.dispose()
  if (base !== g) base.dispose()
})
