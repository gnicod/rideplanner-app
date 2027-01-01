import { Color } from 'three'
import { expandRideModel } from '@terrae/engine/scene-kit'
import { describe, expect, it } from 'vitest'
import source from './tree-models.json'
import { farTree, isTreeModel, plantModel, stageTree, treeModel } from './tree-models'

const species = Object.keys(source).filter(isTreeModel)

describe('Blender trees', () => {
  it('ships a cheaper far version of every species', () => {
    expect(species.length).toBeGreaterThan(10)
    for (const name of species) {
      const near = treeModel(name).index!.count / 3
      expect(near, name).toBeLessThan(900)
      expect(farTree(name).index!.count, name).toBeLessThan((near * 3) / 2)
    }
  })

  it('stands on the ground with usable normals', () => {
    for (const name of species) {
      const geo = treeModel(name)
      geo.computeBoundingBox()
      expect(geo.boundingBox!.min.y, name).toBeLessThan(0)
      const n = geo.getAttribute('normal')
      for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)), name).toBeCloseTo(1, 3)
    }
  })

  it('flares only the buried roots and leaves the shared Blender data intact', () => {
    for (const name of ['oak', 'oak-far', 'jura-spruce', 'jura-spruce-far', 'orchard-elm'] as const) {
      const { p, f } = source[name]
      const original = new Float32Array(p)
      const tree = treeModel(name)
      const points = tree.attributes.position
      let roots = 0
      for (let i = 0; i < points.count; i++) {
        const [x, y, z] = original.subarray(i * 3, i * 3 + 3)
        if (y === -1) {
          expect(points.getY(i)).toBe(y)
          expect(Math.hypot(points.getX(i), points.getZ(i))).toBeGreaterThan(Math.hypot(x, z))
          expect(tree.attributes.aCrown.getX(i)).toBe(0)
          roots++
        } else if (points.getX(i) !== x || points.getY(i) !== y || points.getZ(i) !== z) {
          throw Error('Changed a branch or leaf on ' + name)
        }
      }
      expect(roots).toBeGreaterThan(0)
      expect(tree.index!.count).toBe(f.length * 3 / 4)
      expect(new Float32Array(p)).toEqual(original)
    }
  })

  it('keeps plants out of the tree material', () => {
    expect(isTreeModel('wild-bank')).toBe(false)
    expect(plantModel('wild-bank').getAttribute('position').count).toBeGreaterThan(0)
  })

  it('cools only the lower trunk on both sides of a tree transition', () => {
    for (const name of ['oak', 'oak-far', 'silver-fir', 'silver-fir-far'] as const) {
      const tree = treeModel(name)
      const { position, color, aCrown } = tree.attributes
      const { c, f } = source[name]
      const ink = c.map(hex => new Color('#' + hex))
      let base = 0, leaves = 0
      for (let i = 0; i < f.length; i += 4) {
        const k = f[i], y = position.getY(k)
        const pigment = ink[f[i + 3]]
        if (aCrown.getX(k)) {
          if (color.getX(k) !== 1 || color.getY(k) !== 1 || color.getZ(k) !== 1) throw Error('Crown tint')
          leaves++
        } else if (y < 0) {
          expect(color.getX(k)).toBeLessThan(pigment.r)
          expect(color.getY(k) / color.getX(k)).toBeGreaterThan(pigment.g / pigment.r)
          base++
        } else if (y >= 2.4) {
          expect(color.getX(k)).toBe(Math.fround(pigment.r))
        }
      }
      expect(base, name).toBeGreaterThan(0)
      expect(leaves, name).toBeGreaterThan(0)
    }
  })

  it('keeps every blossom, folds the rim and leaves the golden centres out of the flower tint', () => {
    const { p, f, c } = source['flower-bush']
    const g = plantModel('flower-bush')
    const { position, color, aLeaf, normal } = g.attributes
    for (const a of [position, color, aLeaf, normal]) {
      expect(a.count).toBe(position.count)
      expect(a.array.every(Number.isFinite)).toBe(true)
    }
    expect(position.array.slice(0, p.length)).toEqual(new Float32Array(p))
    const amber = new Color('#ffbf43')
    const centres = new Set<number>()
    const indices = g.index!.array
    let j = 0
    for (let i = 0; i < f.length; i += 4) {
      const a = f[i], b = f[i + 1], centre = f[i + 2]
      if (c[f[i + 3]] !== 'ffffff') {
        expect(Array.from(indices.slice(j, j + 3))).toEqual([a, b, centre])
        for (const k of [a, b, centre]) expect(aLeaf.getX(k)).toBe(0)
        j += 3
        continue
      }
      centres.add(centre)
      const notch = indices[j + 1]
      expect(notch).toBeGreaterThanOrEqual(p.length / 3)
      expect(Array.from(indices.slice(j, j + 6))).toEqual([a, notch, centre, notch, b, centre])
      for (const k of [a, b, notch]) expect(aLeaf.getX(k)).toBe(1)
      expect(aLeaf.getX(centre)).toBe(0)
      expect(color.getX(centre)).toBeCloseTo(amber.r)
      expect(color.getY(centre)).toBeCloseTo(amber.g)
      expect(color.getZ(centre)).toBeCloseTo(amber.b)
      j += 6
    }
    expect(centres.size).toBe(54)
    expect(indices.length).toBe(j)
    expect(position.count).toBeLessThan(f.length / 4 * 3)
    g.dispose()
  })

  it('shades the roots without changing flower masks, geometry or folds', () => {
    for (const name of ['wild-bank', 'dry-bank'] as const) {
      const before = expandRideModel(name, source[name])
      const plant = plantModel(name)
      for (const attr of ['position', 'normal', 'aCrown'])
        expect(plant.getAttribute(attr).array).toEqual(before.getAttribute(attr).array)
      const position = plant.getAttribute('position')
      const colour = plant.getAttribute('color')
      const original = before.getAttribute('color')
      let roots = 0, flowers = 0
      for (let i = 0; i < colour.count; i++) {
        if (original.getX(i) === 1) {
          for (let j = 0; j < 3; j++) {
            if (colour.getComponent(i, j) !== original.getComponent(i, j)) throw Error('Flower mask')
          }
          flowers++
        } else if (position.getY(i) <= 0) {
          if (!(colour.getY(i) < original.getY(i) * .5)) throw Error('Unshaded root')
          roots++
        }
      }
      expect(roots, name).toBeGreaterThan(0)
      expect(flowers, name).toBeGreaterThan(0)
    }
  })

  it('shades the underside of roadside stage trees', () => {
    const { f, c } = stageTree('fig')!
    const used = new Set(f.filter((_, i) => i % 4 === 3).map((i) => c[i]))
    expect(used).toContain('72a644')
    expect(used).toContain('4c8238')
    expect(stageTree('lotus')).toBeUndefined()
  })
})
