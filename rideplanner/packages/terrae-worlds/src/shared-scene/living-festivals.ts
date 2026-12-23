import { Stage, both, cream, gold, ink, red, turn, wood } from './living-stage'
import { person } from './living-village'
import { burst, lights } from './living-sky'

export function parade(g: Stage) {
  const k = g.site.kind
  const y = g.land(0, 7.88, 1.9)
  if (y === null) {
    lights(g)
    return
  }
  if (k === 'dragon') {
    for (let i = 0; i < 17; i++) {
      const x = i - 8,
        z = 7.6 + Math.sin(i * 0.68)
      const floor = g.land(x, z, 1)
      if (i % 3 === 0 && floor !== null) {
        person(g, x, floor, z, g.a)
        g.bar([x, floor + 1, z], [x, y + 3.44, z], 0.085, wood)
      }
      g.motion(0, 0.63, 0.24, 2.4, i * -0.81)
      g.oval(x, y + 3.36, z, 0.83, 0.76, 0.76, i % 2 ? g.a : gold, 8)
      g.tri([x - 0.68, y + 3.7, z], [x + 0.61, y + 3.7, z], [x - 0.55, y + 4.83, z], red)
      if (i === 16) {
        g.oval(x + 0.55, y + 3.52, z, 1.2, 1.19, 1.13, g.a, 10)
        g.box(x + 1.62, y + 3.28, z, 1.6, 0.41, 1.48, gold)
        g.box(x + 1.58, y + 2.6, z, 1.54, 0.32, 1.49, red)
        for (const s of both) {
          g.bar([x, y + 4, z + s * 0.66], [x - 1.11, y + 5.88, z + s * 1.1], 0.21, gold)
          g.oval(x + 1.09, y + 3.89, z + s * 0.84, 0.44, 0.49, 0.33, cream)
          g.oval(x + 1.24, y + 3.92, z + s * 1.1, 0.19, 0.25, 0.13, ink)
          for (let l = 0; l < 4; l++)
            g.tri(
              [x + 0.97 + l * 0.38, y + 3.1, z + s * 0.72],
              [x + 1.28 + l * 0.38, y + 3.1, z + s * 0.72],
              [x + 1.13 + l * 0.38, y + 2.75, z + s * 0.72],
              cream,
            )
        }
      }
    }
    g.motion()
    burst(g)
    lights(g)
    return
  }
  if (k === 'castellers') {
    for (let j = 0; j < 4; j++)
      for (let n = 0; n < 4 - j; n++) person(g, (n - (3 - j) / 2) * 0.61, y + j * 1.36, 7.8, g.a, j === 3 ? 0.67 : 1, j === 3)
    return
  }
  const start = g.cursor
  if (k === 'calavera') {
    g.oval(0, y + 3.42, 7.8, 2.54, 2.34, 1.21, cream, 12)
    g.box(0, y + 1.78, 7.8, 3.55, 1.94, 1.83, cream)
    for (const s of both) {
      g.oval(s * 0.98, y + 3.53, 6.6, 0.92, 0.92, 0.33, g.a, 10)
      g.oval(s * 0.98, y + 3.53, 6.35, 0.61, 0.68, 0.26, ink, 10)
      g.oval(s * 0.98, y + 3.53, 6.12, 0.21, 0.23, 0.14, gold)
      g.tri([0, y + 2.91, 6.35], [s * 0.38, y + 2.26, 6.35], [0, y + 2.31, 6.35], ink)
    }
    for (let i = -3; i <= 3; i++) {
      g.box(i * 0.42, y + 1.5, 6.851, 0.053, 0.68, 0.15, ink)
      g.oval(i * 0.74, y + 5.67 - i * i * 0.11, 7.14, 0.59, 0.56, 0.58, i % 2 ? gold : g.a)
    }
    g.box(0, y + 1.51, 6.83, 2.86, 0.074, 0.14, ink)
  } else if (k === 'midsummer') {
    g.box(0, y + 4.8, 7.8, 0.31, 10.6, 0.35, wood)
    g.box(0, y + 8.66, 7.8, 7.8, 0.28, 0.33, wood)
    for (const s of both)
      for (let j = 0; j < 18; j++) {
        const a = (j * turn) / 18
        g.oval(s * 2.88 + 1.18 * Math.cos(a), y + 7.34 + 1.18 * Math.sin(a), 7.8, 0.32, 0.32, 0.34, j % 2 ? '#338851' : g.b)
      }
  } else {
    for (let i = -9; i <= 9; i++) {
      const a = i * 0.142
      const x = Math.sin(a) * 4.84
      const h = y + Math.cos(a) * 4.84
      g.motion(0.19, 0.21, 0, 2.45, a)
      g.bar([0, y + 1.47, 7.8], [x, h, 7.8], 0.18, gold)
      g.oval(x, h, 7.8, 0.54, 1.37, 0.46, i % 2 ? g.a : g.b)
    }
    g.motion()
    g.oval(0, y + 2.18, 7.44, 1.79, 1.79, 0.44, gold, 12)
  }
  const wide = k !== 'calavera'
  g.angleDisplay(start, 7.8, wide ? 9.8 : 8.67, wide ? 0.82 : 1)
  g.footprint(0, 8.5, 2.4)
  g.footprint(0, 6.7, 1, true)
  for (const s of both)
    for (const n of [4, 6, 8]) {
      const floor = g.land(s * n, 6.74)
      if (floor !== null) person(g, s * n, floor, 6.74, n === 6 ? g.a : g.b, 1, true)
    }
  burst(g, true)
}

export function fair(g: Stage) {
  const k = g.site.kind
  if (k === 'penguins') {
    for (let j = 0; j < 12; j++) {
      const x = (j - 6) * 1.23,
        z = 7.53 + Math.sin(j) * 1.31
      const y = g.land(x, z)
      if (y === null) continue
      g.motion(0.1, 0.04, 0, 4, j)
      g.oval(x, y + 0.69, z, 0.39, 0.83, 0.33, ink)
      g.oval(x, y + 0.56, z - 0.16, 0.32, 0.64, 0.28, cream)
      g.oval(x, y + 1.21, z - 0.32, 0.12, 0.1, 0.25, gold)
      for (const s of both) g.bar([x + s * 0.21, y + 1, z], [x + s * 0.58, y + 0.45, z], 0.13, ink)
    }
    g.motion()
  } else if (k === 'vintage') {
    // A village concours of parked classics, without any team equipment.
    for (const j of [-1, 0, 1]) {
      const x = 5.5 * j,
        z = 7.31
      const y = g.land(x, z, 2)
      if (y === null) continue
      g.footprint(x, z, 1.67)
      const c = j < 0 ? g.a : j > 0 ? '#279887' : g.b
      g.box(x, y + 0.65, z, 4.32, 0.69, 1.86, c)
      g.oval(x - 0.4, y + 1.13, z, 1.39, 0.68, 0.91, '#29526a', 8)
      g.box(x - 0.4, y + 1.71, z, 2.08, 0.14, 1.55, c)
      g.box(x + 2.18, y + 0.67, z, 0.09, 0.55, 0.88, ink)
      for (const d of both) {
        g.oval(x + 2.16, y + 0.83, z + d * 0.68, 0.12, 0.22, 0.21, cream)
        for (const a of both) {
          g.oval(x + a * 1.36, y + 0.44, z + d * 0.88, 0.51, 0.5, 0.21, ink, 8)
          g.oval(x + a * 1.36, y + 0.44, z + d * 1.056, 0.29, 0.29, 0.083, cream, 8)
          g.bar([x - 0.4 + a * 1.04, y + 1.68, z + d * 0.69], [x - 0.4 + a * 1.42, y + 0.96, z + d * 0.8], 0.104, c)
        }
      }
    }
  } else if (k === 'pagoda') {
    const y = g.land(0, 10, 2)
    if (y === null) {
      lights(g)
      return
    }
    g.box(0, y + 6, 10, 3.71, 13.8, 3.81, red)
    for (let i = 0; i < 4; i++) {
      const h = y + 3 + i * 3
      g.rings(
        0,
        h,
        10,
        [
          [0, 5 - i * 0.43],
          [0.38, 4 - i * 0.38],
          [1.81, 1.5],
        ],
        '#254551',
        8,
      )
      for (const s of both) {
        g.glow = 1.36
        g.oval(s * 2.14, h - 0.91, 8, 0.56, 0.78, 0.56, gold)
        g.glow = 0
      }
    }
    g.rings(
      0,
      y + 13,
      10,
      [
        [0, 0.79],
        [4, 0],
      ],
      gold,
    )
    lights(g)
  }
}

// Lantern strings face both travel directions. Keep even the lowest tassel
// above the clearance envelope. Patterns vary with the region's palette.
export function lanternArch(g: Stage) {
  for (const x of [-14, 14]) {
    const a = g.land(x, 6.62),
      b = g.land(x, -6.62)
    if (a === null || b === null) continue
    for (const s of both) {
      const y = s === 1 ? a : b
      g.box(x, (9 + y) / 2 - 0.5, 6.62 * s, 0.17, 10 - y, 0.17, wood)
    }
    for (const s of both) g.footprint(x, s * 4.85, 1, true)
    for (let i = -6; i <= 6; i++) {
      const h = 7.4 + i * i * 0.036
      g.bar([x, h - 0.035 * i, i - 0.52], [x, h + 0.035 * i, i + 0.52], 0.047, ink)
      g.motion(0.091, 0.071, 0.11, 1.4, i * 0.54)
      g.glow = 1.04
      const c = i % 2 ? g.a : g.b
      if (['china', 'japan', 'vietnam', 'bali'].includes(g.site.region)) {
        g.oval(x, h - 0.41, i, 0.36, 0.48, 0.36, c, 8)
        g.box(x, h - 0.92, i, 0.088, 0.36, 0.09, gold)
      } else g.tri([x, h, i - 0.48], [x, h, i + 0.48], [x, h - 0.98, i], c)
      g.glow = 0
      g.motion()
    }
  }
}
