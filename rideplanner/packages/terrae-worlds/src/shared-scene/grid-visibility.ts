import { Box3, Matrix4, Vector3, type Mesh } from 'three'

// Unique, static, row-major grids only. Clip whole bands at either end of
// the index buffer. Interior holes cost a few triangles but no extra calls.
// Include both boundary rows so no triangle crossing a band edge is lost.
export function clipGrid(mesh: Mesh, columns: number, rows: number, padding = 0) {
  const geo = mesh.geometry
  const positions = geo.getAttribute('position')
  if (geo.index?.count !== columns * rows * 6 || positions.count !== (columns + 1) * (rows + 1)) return
  const bands: Box3[] = []
  const point = new Vector3()
  const height = 8
  for (let y = 0; y < rows; y += height) {
    const box = new Box3()
    const end = (Math.min(rows, y + height) + 1) * (columns + 1)
    for (let i = y * (columns + 1); i < end; i++) box.expandByPoint(point.fromBufferAttribute(positions, i))
    bands.push(box.expandByScalar(padding))
  }
  clipBands(mesh, bands, height * columns * 6)
}

// Each mesh owns its index buffer. Keep everything between the first and
// last visible band, including partial bands at either boundary.
export function clipBands(mesh: Mesh, bands: Box3[], stride: number) {
  const geo = mesh.geometry
  const count = geo.index!.count
  const whole = new Box3()
  for (const band of bands) whole.union(band)
  // Most tiles never move after the ride origin is applied.
  const transform = new Matrix4()
  const bounds = whole.clone()
  const world = bands.map(band => band.clone())
  mesh.intersectsFrustum = frustum => {
    if (!transform.equals(mesh.matrixWorld)) {
      transform.copy(mesh.matrixWorld)
      bounds.copy(whole).applyMatrix4(transform)
      for (let i = 0; i < bands.length; i++) world[i].copy(bands[i]).applyMatrix4(transform)
    }
    if (!frustum.intersectsBox(bounds)) return false
    let first = 0
    let last = bands.length - 1
    while (first <= last && !frustum.intersectsBox(world[first])) first++
    if (first > last) return false
    while (last > first && !frustum.intersectsBox(world[last])) last--
    const start = first * stride
    geo.setDrawRange(start, Math.min(count, (last + 1) * stride) - start)
    return true
  }
}
