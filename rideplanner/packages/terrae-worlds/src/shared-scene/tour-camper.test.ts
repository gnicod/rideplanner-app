import { expect, it } from 'vitest'
import { Vector3 } from 'three'
import { camper } from './tour-camper'
import { indexStageModel, stageDepth } from './tour-visibility'

it('faces the wheel rims towards the road on both sides of the motorhome', () => {
  const mesh = camper()
  const { position: p, normal: n } = mesh.attributes
  const side = [0, 0]
  const normal = new Vector3()
  for (let i = 0; i < p.count; i++) {
    if (normal.fromBufferAttribute(n, i).lengthSq() < .99) throw Error('Degenerate face')
    if (p.getY(i) > .78 || Math.abs(p.getZ(i)) < 1.239 || Math.abs(n.getZ(i)) < .8) continue
    const x = p.getX(i)
    if (Math.min(Math.abs(x + 2.32), Math.abs(x - 2.02)) > .431) continue
    if (n.getZ(i) * p.getZ(i) <= 0) throw Error('Inward wheel')
    side[Number(p.getZ(i) > 0)]++
  }
  expect(side[0]).toBeGreaterThan(0)
  expect(side[1]).toBe(side[0])
  indexStageModel(mesh)
  const depth = stageDepth(mesh)
  expect(mesh.index!.count / 3).toBeLessThan(1476)
  expect(depth.index!.count).toBe(mesh.index!.count)
  mesh.computeBoundingBox()
  expect(mesh.boundingBox!.max.z).toBeLessThanOrEqual(2.21)
  expect(mesh.boundingBox!.min.z).toBeGreaterThanOrEqual(-2.21)
  mesh.dispose()
})
