import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three'
import { it, expect } from 'vitest'
import { podiumConfetti } from './podium-confetti'
import { podiumMotion } from './podium-motion'

it('throws all 64 pieces from two sides, leaves the stand alone and clears on reduced motion or skip', () => {
  const mesh = { p: [4, 5, 6, 4, 5, 7, 4, 6, 7], c: Array.from({ length: 9 }, () => 1) }
  const origin = new Vector3(200, 30, -150)
  const paper = podiumConfetti(mesh, origin, 0, 1)
  expect(mesh.p.length).toBe(9 + 64 * 18)
  expect(mesh.c.length).toBe(mesh.p.length)
  const solid = new BufferGeometry()
  const position = new Float32BufferAttribute(mesh.p, 3)
  solid.setAttribute('position', position)
  solid.computeVertexNormals()
  solid.computeBoundingSphere()
  const initial = position.array.slice()
  const pose = podiumMotion(solid, [], 0, 1, paper)
  pose(0)
  expect(position.version).toBe(0)
  pose(1.25)
  const active = position.array.slice()
  expect(position.updateRanges).toEqual([{ start: 9, count: 64 * 18 }])
  expect([...position.array.slice(0, 9)]).toEqual(mesh.p.slice(0, 9))
  const p = new Vector3()
  let right = 0
  for (let i = 3; i < position.count; i += 6) {
    const normal = new Vector3().fromBufferAttribute(solid.attributes.normal, i)
    expect(normal.length()).toBeCloseTo(1)
    p.fromBufferAttribute(position, i)
    expect(p.y).toBeGreaterThan(origin.y)
    if (p.x > origin.x) right++
  }
  expect(right).toBe(32)
  for (const t of [2.4, 3, 4.5, 5.9]) {
    pose(t)
    expect(position.array.every(Number.isFinite)).toBe(true)
  }
  pose(1.25)
  expect(position.array.every((v, i) => active[i] === v)).toBe(true)
  pose(0)
  expect(position.array.every((v, i) => initial[i] === v)).toBe(true)
  pose(2)
  pose(7)
  expect(position.array.every((v, i) => initial[i] === v)).toBe(true)
})
