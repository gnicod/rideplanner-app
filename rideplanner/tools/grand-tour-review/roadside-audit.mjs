import { Box3, Matrix4, Ray, Vector3 } from 'three'

// Review the source batches once at the opening camera, outside the
// benchmark window. Check in metres at chest height, including pole lean.
// These are proximity warnings. A hand or a sign can reach farther.
export function roadsideAudit(root) {
  const people = new Set(['summit-fans', 'fan', 'walker', 'race-supporters'])
  const bins = new Map(),
    poles = [],
    rocks = []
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
    if (!mesh.isInstancedMesh) return
    if (mesh.name === 'boulder') {
      rocks.push(mesh)
      return
    }
    if (!people.has(mesh.name) && mesh.name !== 'box') return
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
        cell.push({ x, y, z, summit: mesh.name === 'summit-fans' })
        bins.set(key, cell)
      }
    }
  })
  counts.poles = poles.length
  for (const [x, y, z] of poles) if (neighbours(x, y, z, 0.9)) counts.closePoles++
  return { ...counts, buriedSummitFans: countBuriedFans(rocks, bins) }
}

// Test the vertical span of a boulder at each nearby spectator position
// using its actual triangles. A world box includes a lot of empty
// space around sloping faces. Count each person once, even between rocks.
function countBuriedFans(rocks, bins) {
  const box = new Box3(), matrix = new Matrix4()
  const ray = new Ray(new Vector3(), new Vector3(0, -1, 0))
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3()
  const buried = new Set()

  function overlaps(geometry, p) {
    if (!p.summit || buried.has(p) || p.y + 1.7 <= box.min.y || p.y + 0.05 >= box.max.y) return false
    const { index, attributes: { position } } = geometry
    const vertex = (v, i) => v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix)
    ray.origin.set(p.x, box.max.y + 1, p.z)
    let low = Infinity, high = -Infinity
    for (let i = 0, end = index?.count ?? position.count; i < end; i += 3) {
      if (!ray.intersectTriangle(vertex(a, i), vertex(b, i + 1), vertex(c, i + 2), false, hit)) continue
      low = Math.min(low, hit.y)
      high = Math.max(high, hit.y)
    }
    return high > p.y + 0.05 && low < p.y + 1.7
  }

  for (const mesh of rocks) {
    const g = mesh.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      matrix.premultiply(mesh.matrixWorld)
      box.copy(g.boundingBox).applyMatrix4(matrix)
      for (let x = Math.floor(box.min.x); x <= box.max.x; x++) {
        for (let z = Math.floor(box.min.z); z <= box.max.z; z++) {
          const cell = bins.get(x + ',' + z)
          if (cell) for (const p of cell) if (overlaps(g, p)) buried.add(p)
        }
      }
    }
  }
  return buried.size
}
