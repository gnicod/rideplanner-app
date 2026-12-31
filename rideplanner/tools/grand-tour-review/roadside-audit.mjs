import { Matrix4 } from 'three'

// Review the source batches once at the opening camera, outside the
// benchmark window. Check in metres at chest height, including pole lean.
// These are proximity warnings. A hand or a sign can reach farther.
export function roadsideAudit(root) {
  const people = new Set(['summit-fans', 'fan', 'walker', 'race-supporters'])
  const bins = new Map(),
    poles = []
  const pose = new Matrix4()
  const counts = { people: 0, poles: 0, closePairs: 0, closePoles: 0 }
  const limit = 0.35 ** 2

  function neighbours(x, y, z, vertical = 0.8) {
    let count = 0
    // Nearby cells only. Ignore spectators on a different level at
    // bridges, retaining walls and the next switchback.
    for (let i = Math.floor(x) - 1; i <= Math.floor(x) + 1; i++) {
      for (let j = Math.floor(z) - 1; j <= Math.floor(z) + 1; j++) {
        const cell = bins.get(i + ',' + j)
        if (!cell) continue
        for (const p of cell) {
          if (Math.abs(y - p.y) < vertical && (x - p.x) ** 2 + (z - p.z) ** 2 < limit) count++
        }
      }
    }
    return count
  }

  root.traverse((mesh) => {
    if (!mesh.isInstancedMesh || (!people.has(mesh.name) && mesh.name !== 'box')) return
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, pose)
      pose.premultiply(mesh.matrixWorld)
      const m = pose.elements
      const x = m[12],
        y = m[13],
        z = m[14]
      if (mesh.name === 'box') {
        // plantFlag has two square post profiles. Exclude fittings,
        // lamp columns, bunting and building components in this batch.
        const width = Math.hypot(m[0], m[1], m[2])
        if (Math.min(Math.abs(width - 0.056), Math.abs(width - 0.065)) > 0.0001) continue
        if (Math.abs(width - Math.hypot(m[8], m[9], m[10])) > 0.0001) continue
        const height = Math.hypot(m[4], m[5], m[6])
        if (height <= 3 || height >= 6.2) continue
        // The bottom of the post extends 23 cm below the verge.
        const t = (1.12 + 0.23) / height - 0.5
        poles.push([x + t * m[4], y + t * m[5] - 1.12, z + t * m[6]])
      } else {
        counts.closePairs += neighbours(x, y, z)
        counts.people++
        const key = Math.floor(x) + ',' + Math.floor(z)
        const cell = bins.get(key) ?? []
        cell.push({ x, y, z })
        bins.set(key, cell)
      }
    }
  })
  counts.poles = poles.length
  for (const [x, y, z] of poles) if (neighbours(x, y, z, 0.9)) counts.closePoles++
  return counts
}
