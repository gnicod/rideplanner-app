import { describe, expect, it } from 'vitest'
import { Color, LinearMipmapLinearFilter, Matrix4, RGBAFormat, RepeatWrapping, Vector3 } from 'three'
import { branchTile } from '../../packages/terrae-worlds/src/shared-scene/branch-tile'
import { models } from '../../packages/terrae-worlds/src/shared-scene/world-model'
import { groveModel } from '../../packages/terrae-worlds/src/shared-scene/grove-model'
import { treeModel } from '../../packages/terrae-worlds/src/shared-scene/tree-models'
import { crownTips, paintCrown, tintStand, weatherSpruce } from '../../packages/terrae-worlds/src/shared-scene/canopy-light'

describe('Regional vegetation', () => {
  it('keeps every exported triangle, its winding and its face pigment across ink seams', () => {
    for (const name of [
      'fir',
      'fir-far',
      'spruce',
      'jura-spruce',
      'beech',
      'arolla',
      'wind-larch',
      'broadleaf',
      'poplar',
      'holm-oak',
      'shrub',
      'hedge',
      'palm',
      'parasol',
      'parasol-far',
      'olive',
      'cypress',
      'blooms',
      'garrigue',
      'garrigue-far',
      'dwarf-pine',
    ] as const) {
      const g = groveModel(name)
      const { p, f, c } = models[name]
      const inks = c.map((hex) => new Color('#' + hex).toArray())
      const { position, normal, color } = g.attributes
      expect(g.index!.count).toBe((f.length / 4) * 3)
      expect(position.count).toBeLessThan(g.index!.count)
      // Compare against the raw Blender face list, including any seam duplicates.
      for (let i = 0; i < g.index!.count; i++) {
        const face = 4 * Math.floor(i / 3)
        const v = g.index!.getX(i)
        const orig = f[face + (i % 3)]
        for (let a = 0; a < 3; a++) {
          if (
            position.array[v * 3 + a] !== Math.fround(p[orig * 3 + a]) ||
            color.array[v * 3 + a] !== Math.fround(inks[f[face + 3]][a])
          ) {
            throw new Error('Changed corner ' + i + ' on ' + name)
          }
        }
      }
      expect(Array.from(normal.array).every(Number.isFinite)).toBe(true)
      g.dispose()
    }
  })
  it('shapes the course fir with the same treatment even when the lower fan comes first', () => {
    const tree = groveModel('fir')
    const { position, aCrown } = tree.attributes
    tree.computeBoundingBox()
    const top = tree.boundingBox!.max.y
    const start = position.array.slice()
    const index = tree.index!.array.slice()
    weatherSpruce(tree)
    expect(tree.index!.array).toEqual(index)
    expect(tree.boundingBox!.max.y).toBe(top)
    expect(tree.boundingSphere!.radius).toBeGreaterThan(0)
    let changed = 0
    for (let i = 0; i < position.count; i++) {
      const before = start.slice(3 * i, 3 * i + 3)
      const after = position.array.slice(3 * i, 3 * i + 3)
      if (!aCrown.getX(i)) expect(after).toEqual(before)
      else if (after.some((x, j) => x !== before[j])) changed++
    }
    expect(changed).toBeGreaterThan(60)
    tree.dispose()
  })

  it.each(['silver-fir', 'fir', 'wind-larch', 'larch', 'jura-spruce'] as const)(
    'preserves the root, apex, bark and triangle count for %s',
    (name) => {
      const g = treeModel(name)
      const indices = g.index!.array.slice()
      const { position: p, color: c, aCrown: crown } = g.attributes
      const xyz = p.array.slice()
      const bark = c.array.slice()
      g.computeBoundingBox()
      const top = g.boundingBox!.max.y
      weatherSpruce(g)
      expect(g.index!.array).toEqual(indices)
      const normal = g.attributes.normal
      for (let i = 0; i < normal.count; i++) {
        if (crown.getX(i)) expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1, 4)
      }
      paintCrown(g)
      const dye = c.array.slice()
      paintCrown(g)
      expect(c.array).toEqual(dye)
      expect(g.boundingBox!.max.y).toBe(top)
      expect(p.array).not.toEqual(xyz)
      for (let i = 0; i < crown.count; i++) {
        if (crown.getX(i)) continue
        expect(p.array.slice(i * 3, i * 3 + 3)).toEqual(xyz.slice(i * 3, i * 3 + 3))
        expect(c.array.slice(i * 3, i * 3 + 3)).toEqual(bark.slice(i * 3, i * 3 + 3))
      }
      g.dispose()
    },
  )
  it('uses the same mip-filtered light pattern in independently disposable tree materials', () => {
    const a = branchTile(), b = branchTile()
    expect(a).not.toBe(b)
    expect(a.format).toBe(RGBAFormat)
    expect(a.generateMipmaps).toBe(true)
    expect(a.minFilter).toBe(LinearMipmapLinearFilter)
    expect([a.wrapS, a.wrapT]).toEqual([RepeatWrapping, RepeatWrapping])
    const pixels = a.image.data, other = b.image.data
    if (!(pixels instanceof Uint8Array && other instanceof Uint8Array)) throw Error('Expected packed branch paint')
    expect(a.userData.branchPaint).toBe(true)
    expect(pixels.byteLength).toBe(256 * 256 * 4)
    for (let channel = 0; channel < 4; channel++) {
      const field = pixels.filter((_, i) => i % 4 === channel)
      expect(field.some(v => v < 100)).toBe(true)
      expect(field.some(v => v > 150)).toBe(true)
    }
    expect(pixels.some(v => v < 70)).toBe(true)
    expect(pixels.some(v => v > 200)).toBe(true)
    expect(pixels.every((v, i) => v === other[i])).toBe(true)
    pixels[0] = 0
    a.dispose()
    expect(other[0]).toBeGreaterThan(0)
    b.dispose()
  })

  it('separates street tree leaves from fir needles while retaining similar light at a distance', () => {
    const leaves = branchTile('broadleaf'), fir = branchTile()
    const rounded = leaves.image.data, pointed = fir.image.data
    if (!(rounded instanceof Uint8Array && pointed instanceof Uint8Array)) throw Error('Expected packed branch paint')
    const a = rounded.filter((_, i) => i % 4 === 3), b = pointed.filter((_, i) => i % 4 === 3)
    expect(leaves.format).toBe(RGBAFormat)
    expect(a.length).toBe(b.length)
    const mean = (pixels: Uint8Array) => pixels.reduce((sum, v) => sum + v, 0) / pixels.length
    expect(Math.abs(mean(a) - mean(b))).toBeLessThan(4)
    expect(a.filter((v, i) => Math.abs(v - b[i]) > 12).length).toBeGreaterThan(a.length / 2)
    leaves.dispose()
    fir.dispose()
  })

  it('unfolds both faces of each fir spray and keeps the original bark projection', () => {
    const tree = treeModel('silver-fir')
    const { position, aCrown } = tree.attributes
    const index = tree.index!.array.slice()
    weatherSpruce(tree)
    paintCrown(tree)
    const leaf = tree.attributes.aLeaf
    expect(leaf.itemSize).toBe(3)
    expect(tree.index!.array).toEqual(index)
    let sides = 0
    for (let j = 0; j < index.length; j += 3) {
      const a = index[j], b = index[j + 1], c = index[j + 2]
      expect(leaf.getX(a)).toBe(aCrown.getX(a))
      if (!leaf.getX(a)) {
        expect(leaf.getZ(a)).toBeCloseTo(position.getY(a) * .095)
        continue
      }
      const area = (leaf.getY(b) - leaf.getY(a)) * (leaf.getZ(c) - leaf.getZ(a))
                 - (leaf.getY(c) - leaf.getY(a)) * (leaf.getZ(b) - leaf.getZ(a))
      expect(Math.abs(area)).toBeGreaterThan(.001)
      sides++
    }
    expect(sides).toBeGreaterThan(300)
    const tips = crownTips(tree)!
    expect(tips.attributes.aLeaf.itemSize).toBe(4)
    for (let i = 0; i < tips.attributes.aLeaf.count; i++) expect(tips.attributes.aLeaf.getW(i)).toBeLessThan(0)
    tree.dispose()
    expect(crownTips(tree)).toBeUndefined()
    const oak = treeModel('oak')
    paintCrown(oak)
    expect(crownTips(oak)).toBeUndefined()
    oak.dispose()
  })

  it('retains the exact world-space gust for a leaning, nonuniformly scaled tree', () => {
    const tree = new Matrix4()
      .makeRotationY(0.2)
      .multiply(new Matrix4().makeRotationZ(-0.14))
      .scale(new Vector3(1.3, 1.76, 0.94))
    const wind = new Vector3(0.003, 0, -0.008)
    const axes = [0, 1, 2].map((j) => new Vector3().setFromMatrixColumn(tree, j))
    const local = new Vector3().fromArray(axes.map((axis) => wind.dot(axis) / axis.lengthSq()))
    expect(local.applyMatrix4(tree).distanceTo(wind)).toBeLessThan(1e-10)
    const palette = () => {
      const green = new Color('#386d4a')
      tintStand(green, tree, 'alps', 'summer')
      return green
    }
    expect(palette()).toEqual(palette())
    const before = palette()
    tree.setPosition(83, 0, 35)
    expect(palette()).not.toEqual(before)
  })
})
