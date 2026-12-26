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

  it('keeps plants out of the tree material', () => {
    expect(isTreeModel('wild-bank')).toBe(false)
    expect(plantModel('wild-bank').getAttribute('position').count).toBeGreaterThan(0)
  })

  it('shades the underside of roadside stage trees', () => {
    const { f, c } = stageTree('fig')!
    const used = new Set(f.filter((_, i) => i % 4 === 3).map((i) => c[i]))
    expect(used).toContain('72a644')
    expect(used).toContain('4c8238')
    expect(stageTree('lotus')).toBeUndefined()
  })
})
