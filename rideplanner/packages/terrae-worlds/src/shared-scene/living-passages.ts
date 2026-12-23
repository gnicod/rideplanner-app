import { Stage, both, cream, gold, ink, turn, wood } from './living-stage'
import { flight } from './living-sky'
import { person, village } from './living-village'

// Clear the whole cross section. On tight bends split the arcade into
// separate spans instead of stretching a wall across the inside lane.
export function passage(g: Stage) {
  const k = g.site.kind
  const tree = k === 'woods' || k === 'bamboo' || k === 'sakura'
  const ice = k === 'ice',
    reef = k === 'reef'
  const stone = ice
    ? '#a1d9fa'
    : reef
      ? '#267899'
      : k === 'lava'
        ? '#514455'
        : k === 'canyon'
          ? '#c36143'
          : k === 'arcade'
            ? '#e4ad78'
            : '#84756f'
  const count = tree ? 6 : 4
  let built = 0
  for (let n = -count; n <= count; n++) {
    const variation = Math.sin(n * 5.41 + (g.site.seed % 43))
    const x = n * (tree ? 4.62 : 5) + (tree ? 0.69 * variation : 0)
    const v = 6.9
    const a = g.land(x, v, 1.58),
      b = g.land(x, -v, 1.58)
    if (a === null || b === null) continue
    built++
    const top = Math.max(0, a, b) + 8.7 + (tree ? variation * 0.86 : 0)
    for (const s of both) {
      const y = s === 1 ? a : b,
        z = v * s
      g.footprint(x, z, tree ? 2.73 : 1.88)
      if (!tree && n % 2 === 0) g.footprint(x, z - s, 1, true)
      if (tree) {
        const bark = k === 'bamboo' ? '#74823b' : wood
        g.bar([x, y - 1, z], [x, top, z - s], 0.64, bark)
        g.bar([x, y + 4, z], [x + 1, top + 1, z * 0.28], 0.47, bark)
        g.motion(0.12, 0.09, 0.13, 1.65, n)
        const c = k === 'sakura' ? (n % 2 ? '#ff8fa8' : '#ffc5d4') : n % 2 ? '#8aac36' : '#48844a'
        g.oval(x, top + 1, z * 0.62, 3.8, 2.4, 4.54, c, 8)
        g.oval(
          x - 1.6,
          top + 1.19,
          z * (0.26 + variation * 0.12),
          2.21,
          1.41,
          2.63,
          k === 'sakura' ? '#ffdee6' : '#85ac39',
          7,
        )
        g.oval(x + 1.6, top, z * 1.1, 2.7, 3.24, 2.92, c)
        g.motion()
        continue
      }
      g.box(x, (top + y) / 2 - 0.5, z, 1.55, top - y + 1, 1.48, stone)
      g.box(x, y + 0.22, z, 2.1, 1.88, 2.04, stone)
      g.bar([x, top - 3.1, z], [x, top, z * 0.55], 1.51, stone, 1.3)
      if (k === 'arcade') {
        const belt = g.site.region === 'egypt' ? '#32677d' : '#934e35'
        for (const y of [top - 3.05, top - 0.4]) g.box(x, y, z, 1.84, 0.26, 1.76, belt)
        g.box(x, top - 0.86, z, 1.81, 0.58, 1.73, '#ffd583')
        g.box(x, top + 0.51, z, 2.21, 0.38, 2.17, belt)
        if (n % 2 === 0) {
          g.box(x, top - 3.92, z - s * 0.85, 0.95, 1.67, 0.04, g.a)
          g.box(x, top - 4.39, z - s * 0.89, 0.96, 0.16, 0.04, g.b)
        }
      }
      if (ice || k === 'canyon' || k === 'lava') {
        g.oval(x, top - 2, z + s * 1.2, 3.2, 5, 2.1, stone, 7)
        g.rings(
          x,
          top,
          z * 0.53,
          [
            [-1.88, 0],
            [0.26, 0.48],
          ],
          ice ? cream : stone,
        )
      }
      if (reef) {
        g.box(x, top / 2, z + s * 2.35, 5, top + 4, 0.22, '#155983')
        g.motion(0.92, 0.44, 0.03, 1.13, n + s)
        g.oval(x, 3 + s + Math.sin(n), z + s, 1, 0.48, 0.21, n % 2 ? gold : cream)
        g.tri(
          [x - 0.74, 3 + s + Math.sin(n), z + s],
          [x - 1.6, 3.69 + s + Math.sin(n), z + s],
          [x - 1.6, 2.4 + s + Math.sin(n), z + s],
          gold,
        )
        g.motion()
      }
      g.glow = 1.5
      g.oval(x, top - 2.7, z - s, 0.25, 0.58, 0.25, k === 'lava' ? '#ff4811' : ice || reef ? '#30ddfc' : gold)
      g.glow = 0
    }
    if (!tree) g.box(x, top, 0, k === 'arcade' ? 1.86 : 5.1, 0.81, 15.46, stone)
  }
  if (!built) flight(g)
}

export function crossing(g: Stage) {
  const rope = g.site.kind === 'rope'
  const top = 11,
    pier = 9
  for (const s of both) {
    const v = pier * s
    if (g.w.roadNear(...coords(g, 0, v)).d < 6.2) {
      flight(g)
      return
    }
  }
  for (const s of both) {
    for (const d of rope ? [21] : [pier, 20, 31, 42, 53]) {
      const y = g.ground(0, s * d)
      if (g.w.roadNear(...coords(g, 0, d * s)).d < 6.2) continue
      if (rope) {
        const height = top + 6
        if (y < height)
          for (const side of both) {
            g.box(side * 1.52, (height + y) * 0.5 - 1, d * s, 0.5, height - y + 2, 0.5, wood)
            g.bar([side * 1.52, height, d * s], [side * 1.52, top + 2.18, s * 8], 0.12, ink)
          }
      } else if (y < top) {
        g.box(0, (top + y) * 0.5 - 1, d * s, 4, top - y + 2, 2.86, '#78635a')
        for (const a of both) g.bar([0, top - 4.1, d * s], [0, top, d * s + a * 4.58], 3.64, '#967c69', 1.64)
      }
    }
  }
  if (rope) {
    for (let i = -21; i <= 21; i++) {
      const y = top + i * i * 0.008
      g.box(0, y, i, 3, 0.18, 0.89, wood)
      for (const s of both) {
        g.box(1.43 * s, y + 0.71, i, 0.081, 1.58, 0.075, ink)
        g.box(1.43 * s, y + 1.46, i, 0.12, 0.08, 1.18, wood)
        g.motion(0.28, 0.11, 0, 2.1, i)
        g.tri([1.43 * s, y + 1.46, i - 0.48], [1.43 * s, y + 1.46, i + 0.48], [1.44 * s, y + 0.29, i], i % 2 ? g.a : g.b)
        g.motion()
      }
    }
    person(g, 0, top + 0.11, 1, g.a)
    return
  }
  g.box(0, top - 0.69, 0, 4.52, 1.36, 112, '#977c68')
  for (const s of both) {
    g.box(s * 2, top + 0.46, 0, 0.26, 0.92, 112, '#ba9b84')
    // Carry both tracks into a rock cutting. Check the far span too, since
    // the next switchback can be closer than the opposite side of the valley.
    const z = 64 * s
    const floor = g.ground(0, z)
    const free = g.w.roadNear(...coords(g, 0, z)).d
    if (free < 23 || floor >= top + 6) continue
    g.rings(
      0,
      top,
      z,
      [
        [Math.min(-8, floor - top - 6), 18],
        [2, 11],
        [7, 8],
        [10, 0],
      ],
      '#716e66',
      9,
      0.85,
    )
    g.rings(
      0,
      top,
      z,
      [
        [5.9, 9],
        [8, 7.4],
        [10.5, 0],
      ],
      '#718448',
      9,
      0.85,
    )
    g.box(0, top + 2.18, s * 54.1, 7.5, 7.3, 3.8, '#988478')
    g.box(0, top + 1.4, s * 52.1, 4.23, 4.8, 0.26, ink)
    g.oval(0, top + 3.42, s * 52.1, 2.12, 1.86, 0.24, ink, 10)
    for (let j = -2; j <= 2; j++) {
      const offset = 12.4 * Math.sin(j * 2.7 + 0.46)
      const depth = z + 10 * Math.cos(j * 2.7 + 0.46)
      const y = g.ground(offset, depth)
      if (y > top + 12) continue
      g.oval(offset, y + 1, depth, 5, 7 + 2 * Math.cos(j), 5, '#69665b')
      g.rings(
        offset,
        y + 6,
        depth,
        [
          [0, 4.7],
          [3.6, 2.6],
          [5.3, 0],
        ],
        '#657943',
      )
    }
  }
  // The locomotive, its carriages and exhaust share a single track-space excursion.
  g.motion(0, 0, 35, 0, 0, 6)
  for (let i = 0; i < 3; i++) {
    const z = 10 - i * 11
    g.box(0, top + 0.76, z, 2.92, 0.58, 10.6, ink)
    const cab = i ? z : z - 3.54
    g.box(0, top + 2.17, cab, 2.88, 2.47, i ? 10.43 : 3.16, i ? '#8e2c32' : '#116651')
    g.box(0, top + 3.49, cab, 3.02, 0.37, i ? 10.6 : 3.67, ink)
    if (!i) {
      // Circular boiler, brass bands and the headlamp on the smokebox door.
      for (let j = 0; j < 12; j++) {
        const a = (j * turn) / 12
        g.box(Math.cos(a) * 1.02, top + 2.04 + Math.sin(a), z + 1.49, 0.54, 0.51, 6.89, '#164d43')
      }
      g.oval(0, top + 2.04, z + 4.96, 1.18, 1.18, 0.36, ink, 10)
      g.glow = 1.96
      g.oval(0, top + 2.04, z + 5.33, 0.44, 0.44, 0.19, gold)
      g.glow = 0
      g.box(0, top + 4.67, z + 2, 1.56, 0.33, 1.56, ink)
      for (const s of both) g.box(1.5 * s, top + 0.95, z + 1, 0.16, 0.17, 7.23, gold)
    }
    for (const s of both)
      for (let j = -2; j <= 2; j++) {
        if (i || j === -2) {
          g.glow = 0.63
          g.box(1.46 * s, top + 2.38, z + 1.86 * j, 0.09, 1.12, 1.37, cream)
          g.glow = 0
        }
        g.oval(1.22 * s, top + 0.54, z + 1.86 * j, 0.27, 0.54, 0.54, ink, 5)
        if (!i) g.oval(1.45 * s, top + 0.54, z + 1.86 * j, 0.09, 0.37, 0.37, '#bc3323')
      }
  }
  g.box(0, top + 3.96, 12, 1, 1.51, 1, ink)
  for (let j = 0; j < 12; j++)
    g.oval(0.48 * Math.sin(j), top + 5.23 + Math.sqrt(j) * 1.76, 12 - j * 1.47, 1 + j * 0.14, 1.34, 1.8, cream)
  g.motion()
}
function coords(g: Stage, u: number, v: number): [number, number] {
  const { x, z } = g.point(u, v)
  return [x, z]
}

export function sea(g: Stage) {
  const k = g.site.kind
  const ship = k === 'cruise',
    whale = k === 'whale',
    market = k === 'floating'
  const spot = g.water(ship ? 31 : whale ? 14 : 21)
  if (!spot) {
    // At inland stations a shore market or a flight of coastal birds.
    if (market || ship) village(g)
    flight(g)
    return
  }
  const { u, y, v } = spot
  if (k === 'surf') {
    // Foam rolls towards the bank. The board and surfer share the crest.
    for (let i = 0; i < 20; i++) {
      const t = (i - 10) * 1.32
      g.motion(0.73, 0.52, 1.8, 0.83, t * 0.12)
      g.oval(u + t, y + 0.28, v, 1.77, 1.04, 2.4, '#31bbc1')
      g.oval(u + t, y + 1.05, v - 0.72, 1.24, 0.39, 0.61, cream)
    }
    g.motion(0.73, 0.52, 1.8, 0.83)
    g.oval(u, y + 1.43, v, 1.81, 0.16, 0.51, g.a)
    for (const s of both) {
      g.bar([u + s * 0.49, y + 1.54, v], [u, y + 2.17, v], 0.16, ink)
      g.bar([u, y + 2.64, v], [u + s * 0.76, y + 2.39, v], 0.12, wood)
    }
    g.box(u, y + 2.47, v, 0.42, 0.71, 0.3, g.b)
    g.oval(u, y + 3, v, 0.19, 0.23, 0.2, wood)
    g.motion()
    return
  }
  if (ship) {
    g.motion(4, 0.25, 0.43, 0.28)
    g.oval(u, y + 0.45, v, 24, 3.84, 5.49, ink, 12)
    for (let i = 0; i < 4; i++) {
      g.box(u, y + 3 + i * 1.71, v, 40 - i * 3.5, 2, 9 - i * 0.8, cream)
      for (const s of both) g.box(u, y + 3.6 + i * 1.71, v + s * (4.54 - i * 0.4), 35 - i * 3.5, 0.67, 0.15, '#204569')
    }
    // Lifeboats and bridge glazing make the white decks readable at a distance.
    for (const s of both) {
      for (let j = -3; j <= 3; j++) g.oval(u + 4.4 * j, y + 4.3, v + s * 4.83, 1.84, 0.61, 0.72, '#e86223')
      g.box(u + 12, y + 9.04, v + 2.74 * s, 7.19, 1.59, 1.18, '#35647c')
    }
    g.box(u - 6, y + 10.2, v, 4.6, 4.1, 3.94, g.a)
    g.box(u - 6, y + 12.14, v, 4.7, 0.76, 4, ink)
    g.motion()
  } else if (!whale) {
    for (let i = 0; i < 5; i++) {
      const x = u + Math.sin((i * turn) / 5) * 12,
        z = v + Math.cos((i * turn) / 5) * 11
      g.motion(2, 0.22, 0.35, 0.52, i)
      g.oval(x, y + 0.24, z, 4.6, 0.89, 1.41, wood)
      if (market) {
        g.box(x, y + 2.23, z, 5, 0.24, 2.53, i % 2 ? g.a : g.b)
        for (const s of both) g.box(x + s * 2, y + 1.46, z, 0.13, 2, 0.14, wood)
        for (let l = -3; l <= 3; l++) g.oval(x + l * 0.69, y + 1, z - 0.52, 0.4, 0.4, 0.4, l % 2 ? gold : '#83aa40')
      } else {
        const h = k === 'tallShips' ? 16 : 10
        g.box(x, y + h / 2, z, 0.17, h, 0.18, wood)
        g.tri([x, y + h, z], [x - 3.76, y + 1.88, z], [x, y + 1.88, z], i % 2 ? g.a : g.b)
        g.tri([x + 0.16, y + h - 1.5, z], [x + 3.54, y + 2, z], [x + 0.16, y + 2, z], cream)
      }
    }
  }
  if (whale) {
    for (let i = 0; i < 18; i++) {
      const a = (i * turn) / 18
      g.motion(1.74 * Math.cos(a), 0, 1.74 * Math.sin(a), 0.28, i * 0.013, 1, 7 + (i % 4))
      g.oval(u + 2, y + 0.68, v + 4, 0.12, 0.58, 0.12, cream, 4)
    }
    g.motion()
  }
  if (whale || k === 'regatta') {
    const r = whale ? 3.5 : 0.85
    for (let i = 0; i < (whale ? 1 : 3); i++) {
      g.motion(4, 1.09 * r, 0, 0.87, i, whale ? 7 : 0)
      const x = u + 5 * i,
        z = v + 4
      g.oval(x, y - 0.22, z, 2.23 * r, 0.76 * r, 0.72 * r, '#344e61', 10)
      g.tri([x - r, y, z], [x, y + 1.25 * r, z], [x + r, y, z], ink)
      for (const s of both) g.tri([x - 1.58 * r, y, z], [x - 2.41 * r, y + 0.45 * r, z + s * r], [x - 2.24 * r, y, z], ink)
    }
  }
  g.motion()
}
