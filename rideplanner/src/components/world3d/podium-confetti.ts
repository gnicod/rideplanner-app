import { Color, Euler, Matrix4, Vector3, type BufferAttribute } from 'three'

// Two pairs of launchers on the front corners. The paper shares the
// podium's solid mesh, so each piece needs neither a draw nor a DOM layer.
const colours = ['#ffe477', '#ffecfa', '#f65945', '#47e1e4', '#ffbfc6', '#fff8d8'].map(c => new Color(c))
const corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]
const count = 64
const gravity = 9.81

export function podiumConfetti(mesh: { p: number[], c: number[] }, origin: Vector3, fx: number, fz: number) {
  const offset = mesh.p.length / 3
  const forward = new Vector3(fx, 0, fz)
  const left = new Vector3(-fz, 0, fx)
  const up = new Vector3(0, 1, 0)
  const basis = new Matrix4().makeBasis(forward, up, left)
  const spin = new Matrix4(), orientation = new Matrix4(), angles = new Euler()
  const centre = new Vector3(), across = new Vector3(), along = new Vector3(), face = new Vector3()
  let seed = 3759
  const sample = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296
  const paper = Array.from({ length: count }, (_, i) => {
    const tint = colours[i % colours.length]
    for (let j = 0; j < 6; j++) {
      mesh.p.push(origin.x, origin.y, origin.z)
      mesh.c.push(tint.r, tint.g, tint.b)
    }
    const height = 3.2 + 2.45 * sample()
    return {
      side: i % 2 ? 1 : -1,
      launch: (i < 32 ? .12 : .66) + sample() * .28,
      peak: Math.sqrt(2 * height / gravity),
      height,
      front: .85 + 2.35 * sample(),
      drift: 4.65 * sample() - 1.65,
      phase: 6.28 * sample(),
      speed: 3 + 6 * sample(),
      fall: 1.38 + .9 * sample(),
      size: .022 + .019 * sample(),
    }
  })
  return (time: number, position: BufferAttribute, normal: BufferAttribute) => {
    for (const [i, p] of paper.entries()) {
      const t = time - p.launch
      const down = Math.max(0, t - p.peak)
      // Ballistic rise followed by a drag-limited descent. The vertical
      // velocity is continuous at the crest and approaches -fall.
      const tau = p.fall / gravity
      const height = p.height - (down ? p.fall * (down + tau * Math.expm1(-down / tau)) : .5 * gravity * (p.peak - t) ** 2)
      const first = offset + 6 * i
      if (t <= 0 || height <= 0 || time >= 6) {
        for (let j = first; j < first + 6; j++) {
          position.setXYZ(j, origin.x, origin.y, origin.z)
          normal.setXYZ(j, 0, 0, 0)
        }
        continue
      }
      const k = 1 - Math.exp(-1.35 * t)
      const roll = p.phase + p.speed * t
      const z = p.side * (3.15 - k * (p.drift + .23 * Math.sin(roll)))
      const x = 1.15 + k * (p.front - 1.15 + .16 * Math.cos(roll))
      centre.copy(origin).addScaledVector(left, z).addScaledVector(forward, x)
      centre.y += height
      const width = p.size * Math.min(1, height * 6, 4 * (6 - time))
      spin.makeRotationFromEuler(angles.set(roll * .54, roll * .71, roll))
      orientation.multiplyMatrices(basis, spin)
      across.setFromMatrixColumn(orientation, 0).multiplyScalar(width)
      along.setFromMatrixColumn(orientation, 1).multiplyScalar(width * 1.82)
      face.setFromMatrixColumn(orientation, 2)
      for (let j = 0; j < 6; j++) {
        const u = corners[j * 2], v = corners[j * 2 + 1]
        position.setXYZ(first + j, centre.x + u * across.x + v * along.x,
          centre.y + u * across.y + v * along.y, centre.z + u * across.z + v * along.z)
        normal.setXYZ(first + j, face.x, face.y, face.z)
      }
    }
    position.addUpdateRange(offset * 3, 18 * count)
    normal.addUpdateRange(offset * 3, 18 * count)
  }
}
