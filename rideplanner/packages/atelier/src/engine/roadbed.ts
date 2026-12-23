interface Centre {
  x: number
  y: number
  z: number
}

function cell(axis: Float32Array, value: number) {
  let lo = 0
  let hi = axis.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >>> 1
    if (axis[mid] > value) hi = mid
    else lo = mid
  }
  return lo
}

// A coarse terrain triangle can cross the entire ribbon without a single
// vertex near it. Bound all vertices of every overlapping cell by the same
// grade plane. Linear interpolation then keeps both triangles below the road.
export function carveRoadbed(pos: Float32Array, xs: Float32Array, zs: Float32Array, frames: readonly Centre[]) {
  const width = 4.15
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1]
    const b = frames[i]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const scale = (b.y - a.y) / Math.max(0.001, dx * dx + dz * dz)
    const x0 = cell(xs, Math.min(a.x, b.x) - width)
    const x1 = cell(xs, Math.max(a.x, b.x) + width) + 1
    const z0 = cell(zs, Math.min(a.z, b.z) - width)
    const z1 = cell(zs, Math.max(a.z, b.z) + width) + 1
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) {
        const y = a.y + ((xs[x] - a.x) * dx + (zs[z] - a.z) * dz) * scale
        const k = (z * xs.length + x) * 3 + 1
        pos[k] = Math.min(pos[k], y - 0.18)
      }
    }
  }
}
