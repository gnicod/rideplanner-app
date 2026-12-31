import { masonry } from './highland-models'
import type { Point } from './frontier-models'
import type { TourSite } from './tour-sites'

// Attachment points on the road-facing (-Z) sides of the village kit,
// in unscaled local metres. The chalets have an existing balcony. The
// Mediterranean houses already have striped awnings below the upper sill.
export const frontages = {
  chalet: { rail: 4.43, top: 3.24 },
  'casa-red': { rail: 4.18, top: 4.21 },
  'casa-blue': { rail: 4.18, top: 4.21 },
  'casa-tall': { rail: 4.68, top: 4.21 },
  locanda: { wall: 3.1, top: 3.54 },
  cottage: { wall: 3.36, top: 2.67 },
  house: { wall: 3.0, top: 3.47 },
  bastide: { wall: 4.44, top: 4.0 },
}

export function cafeFront(site: TourSite) {
  const { block, quad, tri, finish } = masonry()
  const timber = '#422d25',
    metal = '#223538',
    canvas = '#ffefc8'
  const stripe =
    site.motif === 'fishing'
      ? '#16738c'
      : site.motif === 'vineyard'
        ? '#922942'
        : site.motif === 'chalet' || site.motif === 'pasture'
          ? '#195d45'
          : site.flags[0].startsWith('#f')
            ? site.flags[1]
            : site.flags[0]
  // Canvas on a roller, striped on both faces. A hanging scallop
  // extends below the front tube, lit separately from the top.
  block(0, -0.12, -0.1, 5.34, 0.16, 0.48, timber)
  block(0, -0.64, -2.14, 5.25, 0.066, 0.081, metal)
  for (let i = 0; i < 13; i++) {
    const x = (i - 6.5) * 0.4,
      ink = i % 2 ? canvas : stripe
    const a: Point = [x, 0, -0.29],
      b: Point = [x + 0.4, 0, -0.29],
      c: Point = [x + 0.4, -0.56, -2.21],
      d: Point = [x, -0.56, -2.21]
    quad(a, b, c, d, ink)
    quad(d, c, b, a, ink)
    const l: Point = [x, -0.79, -2.23],
      r: Point = [x + 0.4, -0.79, -2.23],
      m: Point = [x + 0.2, -0.875, -2.24]
    quad(d, c, r, l, ink)
    tri(l, r, m, ink)
  }
  for (const sign of [-1, 1]) {
    const x = sign * 2.46
    block(x, -0.74, -1.15, 0.064, 0.078, 2.1, metal)
    block(x, -0.84, -0.09, 0.12, 0.87, 0.19, timber)
  }
  // An enamel coffee sign hangs perpendicular to the shopfront.
  // Both faces use solid colours so it stays legible at grazing angles.
  const x = 2.99
  block(x, -0.055, -1.09, 0.085, 0.09, 2.59, metal)
  for (const z of [-1.12, -1.82]) block(x, -0.38, z, 0.048, 0.4, 0.048, metal)
  block(x, -1.19, -1.47, 0.15, 1.01, 1.31, timber)
  block(x, -1.115, -1.47, 0.16, 0.86, 1.17, stripe)
  block(x, -0.92, -1.47, 0.17, 0.35, 0.55, canvas, 1.28)
  block(x, -1.012, -1.47, 0.18, 0.05, 0.8, canvas)
  block(x, -0.81, -1.115, 0.17, 0.16, 0.21, canvas)
  for (const z of [-1.64, -1.49, -1.34]) block(x, -0.515, z, 0.17, 0.14, 0.037, canvas)
  return finish()
}

// A folded supporters' cloth with its top wrapped over a timber rail.
// The flower troughs, brackets and cloth share one instanced mesh.
export function balconyColours(site: TourSite) {
  const { block, tri, quad, finish } = masonry()
  block(0, -0.1, -0.05, 6.37, 0.13, 0.19, '#673628')
  for (const side of [-1, 1]) {
    const x = side * 2.39
    block(x, -0.29, -0.13, 1.68, 0.35, 0.53, '#98462f', 1.09)
    block(x, 0.035, -0.13, 1.87, 0.082, 0.6, '#da8854')
    block(x, 0.09, -0.18, 1.79, 0.15, 0.46, '#41612e')
    // A mix of trailing leaves and geranium heads.
    for (let i = 0; i < 11; i++) {
      const u = x - 0.79 + i * 0.158
      const y = 0.18 + 0.115 * Math.sin(3.92 * i + side)
      const z = -0.43 + 0.06 * Math.cos(i)
      const ring: Point[] = [
        [u - 0.18, y, z],
        [u, y + 0.145, z],
        [u + 0.18, y, z],
        [u, y - 0.16, z],
      ]
      const ink = i % 3 === 0 ? '#fff2c9' : i % 2 ? '#ee2c37' : '#bd1453'
      for (let j = 0; j < 4; j++) {
        tri(ring[j], ring[(j + 1) % 4], [u, y, z - 0.159], ink)
        tri(ring[(j + 1) % 4], ring[j], [u, y - 0.38 - 0.13 * Math.sin(i), z + 0.04], '#44732d')
      }
    }
  }
  const point = (i: number, j: number): Point => {
    const f = i / 18,
      v = j / 3
    return [
      (f - 0.5) * (2.97 - v * 0.14),
      0.054 - v * (1.15 + 0.23 * Math.sin(Math.PI * f) + 0.046 * Math.sin(i * 1.6)),
      -0.164 - 0.088 * v - 0.092 * Math.sin(i * 1.37 + v) * v,
    ]
  }
  for (let i = 0; i < 18; i++) {
    const ink = site.flags[Math.floor(i / 6)]
    for (let j = 0; j < 3; j++) quad(point(i, j), point(i + 1, j), point(i + 1, j + 1), point(i, j + 1), ink)
    quad(point(i, 0), [point(i, 0)[0], 0.045, 0.04], [point(i + 1, 0)[0], 0.045, 0.04], point(i + 1, 0), ink)
  }
  return finish()
}

// A small pavement café replaces the occasional car parked across the
// footpath. The pole passes through the table and carries a sewn valance.
export function cafeTable(site: TourSite) {
  const { tri, quad, block, finish } = masonry()
  const frame = '#333a3f',
    timber = '#955933',
    linen = '#fff3cd'
  const ink = site.flags[0].startsWith('#f') ? site.flags[1] : site.flags[0]
  block(0, -0.065, 0, 0.53, 0.112, 0.53, frame)
  block(0, 0.04, 0, 0.064, 2.95, 0.064, timber)
  block(0, 0.75, 0, 0.919, 0.077, 0.81, linen)
  for (const side of [-1, 1]) {
    const x = side * 0.87
    block(x, 0.425, 0, 0.487, 0.065, 0.51, timber)
    for (const j of [-1, 1]) {
      block(x + side * 0.211, -0.108, j * 0.223, 0.044, 1.08, 0.044, frame)
      block(x - side * 0.194, -0.098, j * 0.223, 0.044, 0.55, 0.044, frame)
    }
    block(x + side * 0.219, 0.68, 0, 0.067, 0.094, 0.5, timber)
    block(x + side * 0.219, 0.846, 0, 0.068, 0.115, 0.5, timber)
    block(side * 0.32, 0.828, -side * 0.19, 0.12, 0.17, 0.12, side > 0 ? '#ec752e' : '#47a3b4', 1.18)
    block(side * 0.32, 0.998, -side * 0.19, 0.135, 0.029, 0.135, linen)
  }
  const tip: Point = [0, 3.01, 0]
  const at = (i: number, y: number, r: number): Point => [
    r * Math.cos((i * Math.PI) / 6),
    y,
    r * Math.sin((i * Math.PI) / 6),
  ]
  for (let i = 0; i < 12; i++) {
    const colour = i % 2 ? linen : ink
    const a = at(i, 2.41, 1.38),
      b = at(i + 1, 2.41, 1.38),
      c = at(i + 0.5, 2.355, 1.32)
    tri(tip, b, c, colour)
    tri(tip, c, a, colour)
    tri(tip, c, b, colour)
    tri(tip, a, c, colour)
    quad(a, c, at(i + 0.5, 2.172, 1.32), at(i, 2.27, 1.38), colour)
    quad(c, b, at(i + 1, 2.27, 1.38), at(i + 0.5, 2.172, 1.32), colour)
  }
  return finish()
}
