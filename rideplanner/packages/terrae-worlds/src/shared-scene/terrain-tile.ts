import { BufferAttribute, BufferGeometry, Color } from 'three'

type Surface = (x: number, z: number) => number
type Paint = (x: number, z: number, height: number, slope: number, colour: Color) => void

// The two passes share the same row budget. A continuous ride can prepare
// the next fine tile a few rows at a time. Starts, seeks and coarse tiles
// finish immediately through the same code, including any interrupted work.
export function terrainTile(x0: number, z0: number, cells: number, step: number,
  height: Surface, paint: Paint, cut?: (x: number, z: number) => boolean) {
  const side = cells + 3
  const heights = new Float32Array(side * side)
  const positions = new Float32Array(heights.length * 3)
  const normals = new Float32Array(positions.length)
  const colours = new Float32Array(positions.length)
  const Index = heights.length > 65535 ? Uint32Array : Uint16Array
  const indices = new Index((side - 1) ** 2 * 6)
  const colour = new Color()
  let row = 0, count = 0

  function advance(): BufferGeometry
  function advance(rows: number): BufferGeometry | undefined
  function advance(rows = Infinity): BufferGeometry | undefined {
    const end = Math.min(row + rows, 2 * side)
    // The extra ring is real ground for the boundary normals. Only the
    // positions on the skirt drop below the surface to hide LOD seams.
    for (; row < Math.min(end, side); row++) {
      const z = z0 + (row - 1) * step
      for (let i = 0; i < side; i++) {
        heights[row * side + i] = height(x0 + (i - 1) * step, z)
      }
    }
    for (; row < end; row++) {
      const j = row - side
      const cj = Math.max(1, Math.min(cells + 1, j))
      const z = z0 + (cj - 1) * step
      for (let i = 0; i < side; i++) {
        const ci = Math.max(1, Math.min(cells + 1, i))
        const x = x0 + (ci - 1) * step
        const a = j * side + i
        const centre = cj * side + ci
        const y = heights[centre]
        const dx = (heights[centre + 1] - heights[centre - 1]) / (2 * step)
        const dz = (heights[centre + side] - heights[centre - side]) / (2 * step)
        const k = a * 3
        positions[k] = x
        positions[k + 1] = ci !== i || cj !== j ? y - 25 : y
        positions[k + 2] = z
        const norm = 1 / Math.hypot(dx, 1, dz)
        normals[k] = -dx * norm
        normals[k + 1] = norm
        normals[k + 2] = -dz * norm
        paint(x, z, y, Math.hypot(dx, dz), colour)
        colour.toArray(colours, k)
        if (j === side - 1 || i === side - 1) continue
        // The stream bed owns both sides of the cut, including the skirt.
        if (cut?.(x0 + (i - 1) * step, z0 + (j - 1) * step)) continue
        indices[count++] = a
        indices[count++] = a + side
        indices[count++] = a + 1
        indices[count++] = a + 1
        indices[count++] = a + side
        indices[count++] = a + side + 1
      }
    }
    if (row < 2 * side) return
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(positions, 3))
    geo.setAttribute('color', new BufferAttribute(colours, 3))
    geo.setAttribute('normal', new BufferAttribute(normals, 3))
    geo.setIndex(new BufferAttribute(indices.subarray(0, count), 1))
    return geo
  }
  return advance
}
