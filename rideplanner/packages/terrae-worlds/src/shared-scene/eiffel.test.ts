import { Box3, Mesh, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createEiffel } from './eiffel'

it('centres the Paris tower on its piers and keeps both lower archways open', () => {
  const tower = createEiffel(165)
  const bounds = new Box3().setFromObject(tower)
  expect(bounds.min.y).toBe(0)
  expect(bounds.max.y).toBeCloseTo(165)
  expect(bounds.min.x).toBeCloseTo(-31.225)
  expect(bounds.max.z).toBeCloseTo(31.225)
  expect(tower.children).toHaveLength(1)
  const mesh = tower.children[0]
  if (!(mesh instanceof Mesh) || Array.isArray(mesh.material)) throw new Error('Expected one batched tower mesh')
  for (const axis of ['x', 'z'] as const) {
    // Coordinates in full-size metres, mapped to the half-scale model.
    const crosses = (offset: number, elevation: number) => {
      const start = new Vector3(offset / 2, elevation / 2, offset / 2)
      const direction = new Vector3()
      start[axis] = -80
      direction[axis] = 1
      return new Raycaster(start, direction).intersectObject(mesh).length > 0
    }
    expect(crosses(50, 3)).toBe(true) // stone base
    expect(crosses(0, 30)).toBe(false)
    expect(crosses(25, 30)).toBe(true) // arch springs from the leg
    expect(crosses(0, 53)).toBe(true) // first gallery
    expect(crosses(0, 70)).toBe(false)
    expect(crosses(0, 320)).toBe(true) // antenna
  }
  mesh.geometry.dispose()
  mesh.material.dispose()
})
