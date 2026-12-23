import { model, type Point } from './frontier-models'

// Combine all of a building's stonework in one instanced, vertex-coloured mesh.
export function masonry() {
  const { tri, shell, finish } = model()
  function quad(a: Point, b: Point, c: Point, d: Point, colour: string) {
    tri(a, b, c, colour)
    tri(a, c, d, colour)
  }
  function block(x: number, y: number, z: number, w: number, h: number, d: number, ink: string, taper = 1) {
    const row = (y: number, r: number): Point[] => [
      [x - w*r/2, y, z - d*r/2], [x + w*r/2, y, z - d*r/2],
      [x + w*r/2, y, z + d*r/2], [x - w*r/2, y, z + d*r/2],
    ]
    const top = row(y + h, taper)
    const foot = row(y, 1)
    shell(foot, top, ink)
    quad(top[0], top[3], top[2], top[1], ink)
    quad(foot[0], foot[1], foot[2], foot[3], ink)
  }
  return { tri, quad, block, shell, finish }
}

// Recessed arched lights in the upper storey, battered stone plinth and
// a walkable-looking parapet with a continuous silhouette on all four faces.
function towerSilhouette() {
  const { block, quad, finish } = masonry()
  block(0, -17, 0, 25, 26, 25, '#927667', .76)
  block(0, 9, 0, 18.4, 9.4, 18.4, '#c09770')
  block(0, 18.4, 0, 19.4, 2.3, 19.4, '#dabd96')
  for (const sign of [-1, 1]) {
    for (const u of [-5.7, 0, 5.7]) {
      const a = u - sign * 1.22, b = u + sign * 1.22, d = sign * 9.28
      quad([a, 11.6, d], [b, 11.6, d], [b, 15.9, d], [a, 15.9, d], '#352f35')
      quad([d, 11.6, b], [d, 11.6, a], [d, 15.9, a], [d, 15.9, b], '#352f35')
    }
  }
  return finish()
}

function watchtower() {
  const { tri, block, finish } = masonry()
  block(0, -17, 0, 25, 26, 25, '#927667', .76)
  for (let y = -2; y < 9; y += 2.4) {
    const w = 25.3 - (y + 17) * 6 / 26
    block(0, y, 0, w, .29, w, '#aa8c72')
  }
  block(0, 8.7, 0, 19.8, .83, 19.8, '#d4ae83')
  block(0, 9.5, 0, 18.4, 8.9, 18.4, '#c09770')
  block(0, 17.9, 0, 19, .45, 19, '#785344')
  block(0, 18.34, 0, 19.4, .54, 19.4, '#dabd96')
  for (const sign of [-1, 1]) {
    for (const axis of [0, 1]) {
      const wall = (u: number, y: number, z: number, w: number, h: number, d: number, ink: string) =>
        axis ? block(sign * z, y, u, d, h, w, ink) : block(u, y, sign * z, w, h, d, ink)
      wall(0, 18.87, 9, 18.9, .88, 1, '#ac8160')
      for (let j = -3; j <= 3; j++) wall(j * 3, 19.7, 9, 1.77, 1.58, 1.18, '#dfbe90')
      for (const u of [-5.7, 0, 5.7]) {
        wall(u, 11.6, 9.21, 2.45, 3.2, .14, '#352f35')
        wall(u, 11.32, 9.25, 2.94, .36, .44, '#e3b689')
        const face = (a: number): Point => {
          const v = u + 1.22 * Math.cos(a)
          const y = 14.76 + 1.22 * Math.sin(a)
          return axis ? [sign * 9.28, y, v] : [v, y, sign * 9.28]
        }
        for (let i = 1; i < 6; i++) {
          const a = i * Math.PI / 6
          const b = (i + 1) * Math.PI / 6
          if ((sign === 1) !== !!axis) tri(face(0), face(a), face(b), '#352f35')
          else tri(face(0), face(b), face(a), '#352f35')
        }
      }
    }
  }
  return finish()
}

// A freestanding stucco gateway. Each wedge has front, back, soffit and
// coping so the opening reads from either approach, even in silhouette.
function hacienda() {
  const { block, quad, finish } = masonry()
  for (const sign of [-1, 1]) {
    const x = sign * 5.28
    block(x, -6, 0, 2.6, 10.1, 2.8, '#e9a43e')
    block(x, -.2, 0, 2.9, 1.2, 3.1, '#aa613a')
    block(x, 3.83, 0, 2.91, .46, 3.14, '#ffd48a')
    block(sign * 7.7, -5, 0, 2.32, 11.6, 2.4, '#e9a43e')
    block(sign * 7.7, 6.56, 0, 2.56, .34, 2.73, '#a5472d')
    block(sign * 7.7, 6.9, 0, .87, 1.48, .87, '#efbc5e', .14)
    block(sign * 11.6, -6, 0, 5.6, 9.2, 1.5, '#d59041')
    block(sign * 11.6, 3.16, 0, 5.8, .32, 1.75, '#b5522a')
    for (const side of [-1, 1]) {
      block(x, 2.2, side * 1.54, .58, .92, .4, '#573732')
      block(x, 2.38, side * 1.64, .33, .54, .29, '#ffdc6b')
    }
  }
  const arc = (i: number, r: number, z: number): Point => {
    const a = i * Math.PI / 20
    return [r * Math.cos(a), 4.1 + r * Math.sin(a), z]
  }
  for (let i = 0; i < 20; i++) {
    for (const [low, high, ink] of [[4, 4.45, '#cd6731'], [4.45, 6.63, '#ecaa43'], [6.63, 6.91, '#aa4a2d']] as const) {
      quad(arc(i, low, -1.4), arc(i+1, low, -1.4), arc(i+1, high, -1.4), arc(i, high, -1.4), ink)
      quad(arc(i, low, 1.4), arc(i, high, 1.4), arc(i+1, high, 1.4), arc(i+1, low, 1.4), ink)
    }
    quad(arc(i, 4, -1.4), arc(i, 4, 1.4), arc(i+1, 4, 1.4), arc(i+1, 4, -1.4), '#a5562d')
    quad(arc(i, 6.91, -1.4), arc(i+1, 6.91, -1.4), arc(i+1, 6.91, 1.4), arc(i, 6.91, 1.4), '#ad542e')
  }
  block(0, 10.4, 0, 2.55, 1.08, 3, '#eab95f')
  block(0, 11.44, 0, 2.9, .36, 3.23, '#ae4a2a')
  return finish()
}

// Curved blue agave blades. The fold catches a different light on each
// side. A staggered low ring and upright spears leave gaps between leaves.
function agave() {
  const { tri, finish } = model()
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4
    const c = Math.cos(a)
    const s = Math.sin(a)
    const reach = 1.27 - .061 * i
    const h = .58 + .067 * i + .16 * Math.sin(i * 5)
    const base: Point = [0, -.22, 0]
    const tip: Point = [reach * c, h, reach * s]
    const fold: Point = [reach * .43 * c, h * .53, reach * .43 * s]
    const ink = i < 6 ? '#477d68' : i < 12 ? '#71ac88' : '#add3a4'
    for (const side of [-1, 1]) {
      const lip: Point = [fold[0] - side * s * .22, fold[1] - .14, fold[2] + side * c * .22]
      const b = side === 1 ? base : tip
      const t = side === 1 ? tip : base
      tri(b, lip, fold, ink)
      tri(lip, t, fold, side === 1 ? '#92bfaa' : '#559a94')
    }
  }
  return finish()
}

// Clustered canopies fill the far slopes. Near the rider the same mesh
// forms small irregular branches and flower heads on the village walls.
function canopy() {
  const { tri, finish } = model()
  for (const [x, y, z, r] of [[-.35, .29, -.23, .66], [.44, .47, .12, .62], [-.12, .76, .27, .61]]) {
    const ring: Point[] = Array.from({ length: 6 }, (_, j) => {
      const a = j * Math.PI / 3 + x
      return [x + r * Math.cos(a), y + .14 * Math.sin(j * 9 + z), z + r * Math.sin(a)]
    })
    for (let j = 0; j < 6; j++) {
      const next = ring[(j + 1) % 6]
      tri(ring[j], [x, y + r * .82, z], next, '#ffffff')
      tri(ring[j], next, [x, y - r, z], '#ffffff')
    }
  }
  return finish()
}

// A crown without a trunk. The full canopy is itself a cluster of leaves,
// so a distant tree model with a tall stem would lift it off the mountain.
function canopySilhouette() {
  const { tri, finish } = model()
  const ring: Point[] = Array.from({ length: 6 }, (_, j) => {
    const a = j * Math.PI / 3
    return [Math.cos(a), .4 + .1 * Math.sin(2 * a), Math.sin(a)]
  })
  for (let i = 0; i < ring.length; i++) {
    const next = ring[(i + 1) % ring.length]
    tri(ring[i], [-.1, 1.26, .15], next, '#ffffff')
    tri(ring[i], next, [0, -.37, 0], '#ffffff')
  }
  return finish()
}

function bracken() {
  const { tri, finish } = model()
  for (let i = 0; i < 10; i++) {
    const a = i * 2.4
    const h = .46 + .12 * (i % 4)
    function blade(r: number, d: number, y: number): Point {
      return [r * Math.cos(a) + d * Math.sin(a), y, r * Math.sin(a) - d * Math.cos(a)]
    }
    const root = blade(0, 0, -.16)
    const tip = blade(1.05, 0, h * .53)
    const mid = blade(.62, 0, h)
    for (const sign of [-1, 1]) {
      const lip = blade(.55, sign * .17, h * .85)
      tri(sign > 0 ? root : tip, mid, lip, i % 2 ? '#4a7c25' : '#879823')
      tri(sign > 0 ? tip : root, lip, mid, sign > 0 ? '#99b22c' : '#729330')
    }
  }
  return finish()
}

// Open timber pavilion on a stone terrace. Each roof face rises at
// the two corners, with an exposed vermilion beam under the eaves.
function pavilion() {
  const { block, quad, finish } = masonry()
  block(0, -6, 0, 12, 6.7, 12, '#7b6661')
  block(0, .66, 0, 12.6, .48, 12.6, '#d4b68b')
  for (const sign of [-1, 1]) for (const u of [-4, 0, 4]) {
    block(u, 1, 4 * sign, .56, 5.2, .56, '#ae291d')
    block(u, 1, 4 * sign, .9, .7, .9, '#efe0b3')
    if (!u) block(4 * sign, 1, u, .56, 5.2, .56, '#ae291d')
  }
  for (const [y, r] of [[6, 7.3], [9.6, 4.55]]) {
    block(0, y - .5, 0, r * 1.48, .63, r * 1.48, '#932317')
    block(0, y, 0, r * 1.31, .48, r * 1.31, '#d6a456')
    for (let side = 0; side < 4; side++) {
      const c = Math.cos(side * Math.PI / 2)
      const s = Math.sin(side * Math.PI / 2)
      const p = (t: number, u: number, h: number): Point => [
        r * u * (t * c - s), y + h, r * u * (t * s + c),
      ]
      const eave = (t: number) => p(t, 1, .32 + .97 * t ** 4)
      for (let j = -4; j < 4; j++) {
        const a = j / 4
        const b = (j + 1) / 4
        quad(eave(a), eave(b), p(b, .14, 3.21), p(a, .14, 3.21), j % 2 ? '#343747' : '#424451')
        quad(p(a, 1, .97 * a ** 4), p(b, 1, .97 * b ** 4), eave(b), eave(a), '#94341f')
      }
    }
  }
  block(0, 7.2, 0, 4.6, 2.4, 4.6, '#a9301a')
  block(0, 12.76, 0, 1.42, 2.71, 1.42, '#c1893c', .12)
  return finish()
}

export const HIGHLAND_MODELS = {
  pavilion,
  canopy,
  bracken,
  watchtower,
  'watchtower-far': towerSilhouette,
  'canopy-far': canopySilhouette,
  hacienda,
  agave,
}
