import type { podiumConfetti } from './podium-confetti'
import { DynamicDrawUsage, Matrix4, Vector3, type BufferGeometry } from 'three'

// Rigid joints in the combined podium mesh. Offsets count scalar components,
// just like BufferAttribute.addUpdateRange. Shoes, deck and torsos stay fixed.
export interface PodiumJoint {
  part: 'head' | 'arm'
  rank: number
  side: number
  first: number
  end: number
  pivot: Vector3
}

export function podiumMotion(geometry: BufferGeometry, joints: PodiumJoint[], fx: number, fz: number, paper?: ReturnType<typeof podiumConfetti>) {
  const pos = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  if ('isInterleavedBufferAttribute' in pos || 'isInterleavedBufferAttribute' in normal) throw new Error('Expected separate podium attributes')
  const forward = new Vector3(fx, 0, fz)
  const left = new Vector3(-fz, 0, fx)
  const turn = new Matrix4()
  const nod = new Matrix4()
  const parts = joints.map(joint => ({
    ...joint,
    points: pos.array.slice(joint.first, joint.end),
    normals: normal.array.slice(joint.first, joint.end),
  }))
  pos.setUsage(DynamicDrawUsage)
  normal.setUsage(DynamicDrawUsage)
  // Arm movement can take the bouquet above the original bounds.
  if (geometry.boundingSphere) {
    geometry.boundingSphere.radius += .3
    if (paper) geometry.boundingSphere.radius = Math.max(geometry.boundingSphere.radius, 8)
  }
  let previous = 0

  return (seconds: number) => {
    // At rest and under reduced motion, keep the exact authored pose.
    const t = seconds < 1 / 60 ? 0 : Math.min(6, seconds)
    if (t === previous) return
    previous = t
    const weight = t === 6 ? 0 : Math.min(1, t * 1.8, (6 - t) * 1.5)
    pos.clearUpdateRanges()
    normal.clearUpdateRanges()
    for (const { part, rank, side, pivot, first, points, normals } of parts) {
      if (part === 'head') {
        // The runners-up turn towards the winner, then back to the cameras.
        const yaw = rank === 1 ? .24 * Math.sin(t * 1.7)
          : (rank === 2 ? 1 : -1) * (.21 + .15 * Math.sin(t * 1.55 + rank))
        turn.makeRotationY(weight * yaw)
        turn.multiply(nod.makeRotationAxis(left, weight * (.076 * Math.sin(t * 3.2 + rank) - .025)))
      } else {
        // Rotate about the shoulder, carrying the hand and flowers together.
        const swing = side > 0 ? .18 * Math.sin(t * 3.7) : .11 * Math.sin(t * 3.7 + .9)
        turn.makeRotationAxis(forward, weight * side * swing)
      }
      const m = turn.elements
      const x0 = pivot.x, y0 = pivot.y, z0 = pivot.z
      if (weight === 0) {
        pos.array.set(points, first)
        normal.array.set(normals, first)
      } else {
        // Always start at bind pose. Missed frames never accumulate drift.
        for (let i = 0; i < points.length; i += 3) {
          const j = first + i
          const x = points[i] - x0, y = points[i + 1] - y0, z = points[i + 2] - z0
          const nx = normals[i], ny = normals[i + 1], nz = normals[i + 2]
          pos.array[j] = x0 + m[0] * x + m[4] * y + m[8] * z
          pos.array[j + 1] = y0 + m[1] * x + m[5] * y + m[9] * z
          pos.array[j + 2] = z0 + m[2] * x + m[6] * y + m[10] * z
          normal.array[j] = m[0] * nx + m[4] * ny + m[8] * nz
          normal.array[j + 1] = m[1] * nx + m[5] * ny + m[9] * nz
          normal.array[j + 2] = m[2] * nx + m[6] * ny + m[10] * nz
        }
      }
      pos.addUpdateRange(first, points.length)
      normal.addUpdateRange(first, normals.length)
    }
    paper?.(t, pos, normal)
    pos.needsUpdate = normal.needsUpdate = true
  }
}
