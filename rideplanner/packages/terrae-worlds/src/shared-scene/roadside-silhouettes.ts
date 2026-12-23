import { model, type Point } from './frontier-models'

// The tree transition fits each of these to the original Blender bounds.
// The white canopy keeps the regional and seasonal instance colours.
function ring(x: number, y: number, z: number, radius: number, n: number): Point[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n
    return [x + radius * Math.cos(a), y, z + radius * Math.sin(a)]
  })
}

function grove(kind: 'cypress' | 'acacia') {
  const { tri, shell, finish } = model()
  const cypress = kind === 'cypress'
  const h = cypress ? 3.7 : 3.27
  shell(ring(0, -0.7, 0, 0.22, 4), ring(0, h, 0, 0.16, 4), '#633e30')
  const crown = (x: number, y: number, z: number, width: number, top: number, foot: number, n: number) => {
    const rim = ring(x, y, z, width, n)
    for (let i = 0; i < n; i++) {
      const next = rim[(i + 1) % n]
      tri(rim[i], [x, top, z], next, '#ffffff')
      tri(rim[i], next, [0, foot, 0], '#ffffff')
    }
  }
  if (cypress) {
    const base = ring(0, 3.5, 0, 1, 6)
    const high = ring(0.04, 6.4, 0, 0.87, 6)
    shell(base, high, '#ffffff')
    for (let i = 0; i < 6; i++) {
      tri(high[i], [0.14, 9.8, 0.03], high[(i + 1) % 6], '#ffffff')
      tri(base[i], base[(i + 1) % 6], [0, 1, 0], '#ffffff')
    }
  } else {
    crown(-1.6, 3.45, -0.25, 2.6, 4.12, 2.24, 6)
    crown(1.38, 3.96, 0.55, 2.89, 4.59, 2.42, 6)
  }
  return finish()
}

function palm(lean: number) {
  const { tri, shell, finish } = model()
  const y = 10.1
  shell(ring(0, -0.75, 0, 0.32, 4), ring(lean, y, 0, 0.2, 4), '#926044')
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 4
    const c = Math.cos(a),
      s = Math.sin(a)
    const r = j % 2 ? 2.18 : 3.15
    const h = j % 2 ? 11.6 : 10.52
    const blade = (d: number, u: number, y: number): Point => [lean + d * c - u * s, y, d * s + u * c]
    const left = blade(0.59 * r, -0.51, h)
    const right = blade(0.59 * r, 0.51, h)
    const tip = blade(r, 0.12, h - 1.17)
    const stem: Point = [lean, y, 0]
    tri(stem, right, left, '#ffffff')
    tri(left, right, tip, '#ffffff')
    // A palm frond has no thickness. Keep both faces when seen from below.
    tri(stem, left, right, '#ffffff')
    tri(tip, right, left, '#ffffff')
  }
  return finish()
}

export const ROADSIDE_SILHOUETTES = {
  'acacia-far': () => grove('acacia'),
  'cypress-far': () => grove('cypress'),
  'date-palm-far': () => palm(0.4),
  'palm-far': () => palm(1.15),
}
