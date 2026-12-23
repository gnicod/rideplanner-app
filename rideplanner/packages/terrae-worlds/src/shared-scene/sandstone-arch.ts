import { BufferGeometry, Float32BufferAttribute } from 'three'

// Sweep irregular cross sections between buried feet. The narrow crown
// and flared asymmetric shoulders share rings so the underside stays closed.
export function sandstoneArch() {
  const vertices: number[] = []
  const triangles: number[] = []
  const sides = 11
  const steps = 30
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI * (i - 2) / (steps - 4)
    const u = Math.cos(a)
    const v = Math.sin(a)
    const width = 5.7 + 7 * u ** 4 + 1.4 * Math.sin(5 * a + .2)
    for (let j = 0; j < sides; j++) {
      const b = 2 * Math.PI * j / sides
      const r = width * (1 + .11 * Math.sin(i * 1.7 + j * 3.2) + .07 * Math.cos(i * 3.4 - j))
      const face = r * Math.cos(b)
      vertices.push(36 * u + 2.4 * v + face * u, 41 * v + 2 * Math.sin(3 * a) + face * v,
        3 * Math.sin(a * 2) + r * Math.sin(b) * 1.22)
      if (!i) continue
      const p = i * sides + j
      const q = i * sides + (j + 1) % sides
      triangles.push(p - sides, p, q, p - sides, q, q - sides)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  geo.setIndex(triangles)
  geo.computeVertexNormals()
  return geo
}
