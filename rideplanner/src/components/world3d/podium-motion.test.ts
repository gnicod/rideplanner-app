import { expect, it } from 'vitest'
import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'
import { podiumRider } from './podium-rider'
import { podiumMotion, type PodiumJoint } from './podium-motion'

function rider(rank: number, x: number, z: number) {
  const mesh = { p: [] as number[], c: [] as number[] }
  const joints: PodiumJoint[] = []
  const floor = new Color('#d8dbe0')
  podiumRider(mesh, new Vector3(1500, 420, -430), x, z, rank, { body: '#e32f3f', band: '#fafafa' }, joints, floor)
  const g = new BufferGeometry()
  const position = new Float32BufferAttribute(mesh.p, 3)
  g.setAttribute('position', position)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  const normal = g.attributes.normal
  if ('isInterleavedBufferAttribute' in normal) throw new Error('Expected separate normals')
  const pose = podiumMotion(g, joints, x, z)
  return { pose, g, joints, position, normal, colours: mesh.c, floor }
}

it.each([1, 2, 3])('poses rank %i about the joints without moving the feet or losing the shadow', rank => {
  const { pose, g, joints, position, normal, colours, floor } = rider(rank, -.6, .8)
  const atRest = position.array.slice()
  expect(joints.map(j => j.part)).toEqual(rank === 1 ? ['head', 'arm', 'arm'] : ['head'])
  expect(colours[0]).toBeLessThan(floor.r)
  expect(colours).toContain(floor.r)
  expect(position.getY(0)).toBeCloseTo(420.0015, 4)
  for (const t of [.5, 1.25, 2.4, 3.8, 4.7, 5.85]) {
    pose(t)
    expect(position.updateRanges).toHaveLength(joints.length)
    expect(position.updateRanges).toEqual(normal.updateRanges)
    const p = new Vector3()
    let maxError = 0, maxNormalError = 0, margin = Infinity
    for (const { first, end, pivot } of joints) {
      let moved = 0
      for (let i = first; i < end; i += 3) {
        const d = p.fromArray(atRest, i).distanceTo(pivot)
        const r = p.fromArray(position.array, i).distanceTo(pivot)
        maxError = Math.max(maxError, Math.abs(d - r))
        margin = Math.min(margin, g.boundingSphere!.radius - p.distanceTo(g.boundingSphere!.center))
        moved = Math.max(moved, p.distanceTo(new Vector3().fromArray(atRest, i)))
        maxNormalError = Math.max(maxNormalError, Math.abs(p.fromArray(normal.array, i).length() - 1))
      }
      expect(moved).toBeGreaterThan(.0001)
    }
    expect(maxError).toBeLessThan(.0002)
    expect(maxNormalError).toBeLessThan(.00001)
    expect(margin).toBeGreaterThan(0)
    expect(position.array.subarray(0, joints[0].first).every((v, i) => atRest[i] === v)).toBe(true)
  }
})

it('recovers the exact pose after a skipped frame, reduced motion or the end of the shot', () => {
  const { pose, position, normal } = rider(1, 0, -1)
  const start = position.array.slice(), normals = normal.array.slice()
  pose(0)
  expect(position.version).toBe(0)
  pose(2)
  const salute = position.array.slice()
  pose(4)
  pose(2)
  expect(position.array.every((v, i) => salute[i] === v)).toBe(true)
  for (const t of [0, 6, 90]) {
    pose(1)
    pose(t)
    expect(position.array.every((v, i) => start[i] === v)).toBe(true)
    expect(normal.array.every((v, i) => normals[i] === v)).toBe(true)
    const version = position.version
    pose(t)
    expect(position.version).toBe(version)
  }
})
