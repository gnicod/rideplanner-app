import { Color, type BufferGeometry } from 'three'
import { describe, expect, it } from 'vitest'
import { terrainTile } from '../../packages/terrae-worlds/src/shared-scene/terrain-tile'
import { groundColour } from '../../packages/terrae-worlds/src/shared-scene/ground-colour'

const surface = (x: number, z: number) => 50 + 0.02 * x + Math.sin(z * .023) * 17
const paint = (x: number, z: number, height: number, slope: number, out: Color) =>
  out.setRGB(x / 1900, height / 30, z / 600 + slope)

function same(a: BufferGeometry, b: BufferGeometry) {
  for (const key of ['position', 'color', 'normal']) {
    const data = (g: BufferGeometry) => Buffer.from(g.getAttribute(key).array.buffer)
    expect(data(a).equals(data(b))).toBe(true)
  }
  expect(a.index!.array.every((v, i) => v === b.index!.array[i])).toBe(true)
  expect(a.index!.count).toBe(b.index!.count)
}

describe('terrain handoff', () => {
  it('limits each slice to four rows, keeping the partial grid out of the scene', () => {
    let calls = 0
    const build = terrainTile(0, -800, 64, 12.5, (x, z) => {
      calls++
      return surface(x, z)
    }, (x, z, y, slope, colour) => {
      calls++
      paint(x, z, y, slope, colour)
    })
    for (let i = 1; i <= 33; i++) {
      expect(build(4)).toBeUndefined()
      expect(calls).toBe(4 * i * 67)
    }
    const result = build(4)!
    expect(calls).toBe(2 * 67 * 67)
    expect(result.index!.count).toBe(66 * 66 * 6)
    same(result, terrainTile(0, -800, 64, 12.5, surface, paint)()!)
  })

  it.each([8, 16, 64])('finishes an interrupted %i-cell grid immediately without resampling', cells => {
    const side = cells + 3
    for (const budget of [1, side - 1, side, side + 1, side * 2 - 1]) {
      let reads = 0
      const build = terrainTile(-800, 0, cells, 800 / cells, (x, z) => {
        reads++
        return surface(x, z)
      }, paint)
      expect(build(budget)).toBeUndefined()
      same(build()!, terrainTile(-800, 0, cells, 800 / cells, surface, paint)()!)
      expect(reads).toBe(side * side)
    }
  })

  it('keeps large grids addressable without widening the normal ride tiles', () => {
    const small = terrainTile(0, 0, 64, 12.5, surface, paint)()
    expect(small.index!.array).toBeInstanceOf(Uint16Array)
    const wide = terrainTile(0, 0, 254, 1, surface, paint)()
    const indices = wide.index!.array
    expect(indices).toBeInstanceOf(Uint32Array)
    expect(indices[indices.length - 1]).toBe(257 * 257 - 1)
  })

  it('keeps the original winding and removes the whole stream cut including its skirt', () => {
    const build = terrainTile(-800, 800, 2, 400, surface, paint, (x, z) => x === -800 || z === 800)
    build(6)
    const result = build()!
    const starts = [0, 2, 3, 10, 12, 13, 15, 17, 18]
    expect(Array.from(result.index!.array)).toEqual(starts.flatMap(a => [a, a+5, a+1, a+1, a+5, a+6]))
  })

  it('matches boundary normals across neighbours and drops only the skirt', () => {
    const tile = (x: number) => terrainTile(x, 0, 64, 12.5, surface, paint)()!
    const a = tile(-800), b = tile(0)
    for (const key of ['position', 'normal', 'color']) {
      const left = a.getAttribute(key), right = b.getAttribute(key)
      for (let i = 1; i <= 65; i++) {
        const p = i * 67 + 65, q = i * 67 + 1
        expect(left.getX(p)).toBe(right.getX(q))
        expect(left.getY(p)).toBe(right.getY(q))
        expect(left.getZ(p)).toBe(right.getZ(q))
        expect(left.getX(p + 1)).toBe(left.getX(p))
        expect(left.getY(p + 1)).toBe(key === 'position' ? Math.fround(left.getY(p) - 25) : left.getY(p))
        expect(left.getZ(p + 1)).toBe(left.getZ(p))
      }
    }
  })

  it('decodes the biome inks once and leaves the palette intact when mixing', () => {
    const leaf = groundColour('#407827')
    new Color().copy(leaf).lerp(groundColour('#3d3845'), .6).multiplyScalar(.8)
    expect(groundColour('#407827')).toBe(leaf)
    expect(leaf.toArray()).toEqual(new Color('#407827').toArray())
  })
})
