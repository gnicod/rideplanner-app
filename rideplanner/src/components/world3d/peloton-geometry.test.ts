import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { indexRigidPart, lightRiderGeometry, seatedHeadGeometry, standingRiderGeometry } from '../../../packages/terrae-cycling/riders'

describe('instanced road riders', () => {
  it('keeps the standing target aligned with the seated mesh for climbing', () => {
    const seated = lightRiderGeometry(), raised = standingRiderGeometry()
    const a = seated.attributes, b = raised.attributes
    expect(a.position.count).toBe(b.position.count)
    expect(a.color.array).toEqual(b.color.array)
    const p = new Vector3(), q = new Vector3()
    let max = 0, moving = 0
    for (let i = 0; i < a.position.count; i++) {
      const travel = p.fromBufferAttribute(a.position, i).distanceTo(q.fromBufferAttribute(b.position, i))
      max = Math.max(max, travel)
      if (travel > .02) moving++
    }
    expect(max).toBeLessThan(.22)
    expect(moving).toBeGreaterThan(300)
    seated.dispose()
    raised.dispose()
  })

  it('rests both tyres on the road in both riding positions', () => {
    for (const mesh of [lightRiderGeometry(), standingRiderGeometry()]) {
      const positions = mesh.attributes.position
      for (const hub of [-.41, .585]) {
        let bottom = Infinity
        for (let i = 0; i < positions.count; i++) {
          if (Math.abs(positions.getX(i) - hub) < .02) bottom = Math.min(bottom, positions.getY(i))
        }
        expect(bottom).toBeCloseTo(0, 6)
      }
      mesh.computeBoundingBox()
      expect(mesh.boundingBox!.min.y).toBeGreaterThanOrEqual(-1e-6)
      mesh.dispose()
    }
  })

  it('can turn the complete helmet as a separate instance and reuse curved surfaces', () => {
    const full = lightRiderGeometry(), body = lightRiderGeometry(true), head = seatedHeadGeometry()
    const corners = full.attributes.position.count
    expect(body.attributes.position.count + head.attributes.position.count).toBe(corners)
    const p = new Vector3()
    let min = 1, total = 0
    for (const mesh of [body, head]) {
      const n = mesh.attributes.normal
      for (let i = 0; i < n.count; i++) min = Math.min(min, p.fromBufferAttribute(n, i).lengthSq())
      indexRigidPart(mesh)
      total += mesh.attributes.position.count
      mesh.dispose()
    }
    expect(min).toBeGreaterThan(.99)
    expect(total).toBeLessThan(corners * .8)
    full.dispose()
  })
})
