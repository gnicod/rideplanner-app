import { Group, Object3D } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { PlacementGroup } from '../../packages/terrae-worlds/src/shared-scene/placement-group'

describe('Fixed scenery placements', () => {
  it('skips repeated visits but keeps hidden views current when a tile moves', () => {
    const tile = new Group()
    const trees = new PlacementGroup()
    const stand = new Group()
    const shadow = new Object3D()
    shadow.visible = false
    shadow.position.set(1, 0, 3)
    stand.add(shadow)
    trees.add(stand)
    tile.add(trees)
    const update = vi.spyOn(stand, 'updateMatrixWorld')
    tile.updateMatrixWorld(true)
    tile.updateMatrixWorld(true)
    expect(update).toHaveBeenCalledOnce()
    tile.position.x = 23
    tile.updateMatrixWorld()
    shadow.visible = true
    tile.updateMatrixWorld(true)
    expect(update).toHaveBeenCalledTimes(2)
    expect(shadow.matrixWorld.elements.slice(12, 15)).toEqual([24, 0, 3])
    trees.position.z = -2
    tile.updateMatrixWorld()
    expect(shadow.matrixWorld.elements[14]).toBe(1)
  })

  it('initializes newly attached stands even at an unchanged origin', () => {
    const tile = new PlacementGroup()
    tile.position.x = 80
    tile.updateMatrixWorld()
    const shrub = new Object3D()
    shrub.position.x = -12
    tile.add(shrub)
    tile.updateMatrixWorld()
    expect(shrub.matrixWorld.elements[12]).toBe(68)
  })
})
