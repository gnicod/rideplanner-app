import { Stage, both, cream, gold, ink, red, turn, wood } from './living-stage'

export function person(g: Stage, x: number, y: number, z: number, c: string, h = 1, dance = false, hat = false) {
  const phase = x * 1.7
  const skin = ['#a85836', '#f6ad73', '#ce8352'][Math.floor(Math.abs(x * 2)) % 3]
  for (const s of both) {
    g.bar([x + s * 0.12 * h, y + 0.82 * h, z], [x + s * 0.19 * h, y - 0.08, z + s * 0.08], 0.145 * h, ink)
  }
  g.motion(dance ? 0.12 : 0, dance ? 0.08 : 0.014, 0, dance ? 4 : 2, phase)
  g.rings(
    x,
    y,
    z,
    [
      [0.7 * h, 0.32 * h],
      [1.3 * h, 0.26 * h],
      [1.42 * h, 0.12 * h],
    ],
    c,
    6,
    0.68,
  )
  g.oval(x, y + 1.57 * h, z, 0.16 * h, 0.2 * h, 0.16 * h, skin)
  g.oval(x, y + 1.67 * h, z, 0.18 * h, 0.14 * h, 0.18 * h, ink)
  if (hat)
    g.rings(
      x,
      y + 1.72 * h,
      z,
      [
        [0, 0.44 * h],
        [0.28 * h, 0],
      ],
      gold,
    )
  for (const s of both) {
    if (!dance && s === 1) g.motion(x + s*.21*h, y+1.27*h, 0, 0, phase, 13)
    const endY = y + (dance ? 1.67 : 1.04) * h
    g.bar([x + s * 0.21 * h, y + 1.27 * h, z], [x + s * 0.44 * h, endY, z - 0.22 * h], h * 0.12, c)
    g.oval(x + s * 0.44 * h, endY, z - 0.22 * h, 0.08, 0.08, 0.08, skin, 4)
  }
  g.motion()
}

export function beasts(g: Stage) {
  const k = g.site.kind
  const type =
    k === 'migration'
      ? ['lapland', 'scotland', 'rockies'].includes(g.site.region)
        ? 'reindeer'
        : 'goats'
      : k === 'transhumance' || k === 'shearing' || k === 'sheepdogs'
        ? 'sheep'
        : k
  const count = type === 'bear' ? 2 : type === 'dog' ? 1 : g.big ? 6 : 3
  for (let i = 0; i < count; i++) {
    const dog = type === 'dog' || (k === 'sheepdogs' && i === 0) || type === 'sled'
    const bear = type === 'bear',
      wool = type === 'sheep' || type === 'goats'
    const mount = type === 'horses' || type === 'llamas' || type === 'caravan'
    const yak = type === 'yak' || type === 'buffalo'
    const x = (i - (count - 1) * 0.5) * (dog ? 1.65 : 2.86)
    const z = 7.5 + (i % 2) * 0.74
    const y = g.land(x, z, 1.35)
    if (y === null) continue
    const size = dog ? 0.54 : wool ? 0.67 : bear && i === 1 ? 0.59 : mount ? 1.23 : 1
    g.footprint(x, z, 1.18 * size)
    const body = wool
      ? cream
      : bear
        ? '#6a3924'
        : yak
          ? '#473332'
          : type === 'caravan'
            ? '#d8a565'
            : type === 'reindeer'
              ? '#9e6542'
              : dog
                ? ink
                : [wood, '#e7d8b7', '#68371d'][i % 3]
    const long = mount || type === 'reindeer',
      h = long ? 1.9 : bear ? 0.92 : 1.14
    const X = (n: number) => x + n * size,
      Y = (n: number) => y + n * size
    const nod = i * 4
    for (const a of both)
      for (const b of both) {
        const zz = z + b * 0.22 * size
        g.bar([X(a * 0.5), Y(0.88), zz], [X(a * 0.61), y - 0.09, zz], (bear || yak ? 0.26 : 0.14) * size, body)
        g.box(X(a * 0.62), Y(0.05), zz, 0.2 * size, 0.17 * size, 0.16 * size, ink)
      }
    g.oval(x, Y(0.94), z, 0.89 * size, (bear || yak ? 0.63 : 0.45) * size, 0.44 * size, body, 8)
    g.bar([X(-0.72), Y(1.11), z], [X(-0.94), Y(dog ? 1.56 : 0.38), z], 0.15 * size, ink)
    if (type === 'caravan') g.oval(x, Y(1.32), z, 0.46, 0.54, 0.42, body)
    if (yak || type === 'llamas' || type === 'caravan') {
      g.box(x, Y(1.18), z, 0.8, 0.42, 1.04, g.a)
      g.box(x, Y(1.29), z, 0.2, 0.3, 1.11, g.b)
    }
    g.motion(0, 0.08, 0, 1.7, nod)
    g.bar([X(0.49), Y(1.1), z], [X(0.9), Y(h), z], 0.39 * size, body)
    g.oval(X(0.92), Y(h), z, 0.35 * size, 0.32 * size, 0.31 * size, wool ? ink : body)
    g.oval(X(1.18), Y(h - 0.12), z, 0.24 * size, 0.16 * size, 0.21 * size, dog ? cream : ink)
    for (const a of both) {
      const Z = (n: number) => z + n * a * size
      g.oval(X(1.07), Y(h + 0.05), Z(0.27), 0.052, 0.05, 0.05, ink, 4)
      g.oval(X(0.78), Y(h + 0.27), Z(0.2), 0.102, 0.14, 0.1, body, 4)
      if (yak || type === 'goats' || type === 'reindeer') {
        g.bar([X(0.9), Y(h + 0.16), Z(0.21)], [X(0.86), Y(h + 0.34), Z(0.77)], 0.09, cream)
        g.bar([X(0.86), Y(h + 0.34), Z(0.77)], [X(0.8), Y(h + 0.67), Z(0.78)], 0.065, cream)
        if (type === 'reindeer') g.bar([X(0.88), Y(h + 0.26), Z(0.54)], [X(0.96), Y(h + 0.75), Z(0.54)], 0.072, cream)
      }
    }
    g.motion()
    if (k === 'sled' || k === 'transhumance' || k === 'dairy') {
      g.box(X(0.59), Y(1.11), z, 0.16 * size, 0.48 * size, 0.78 * size, g.a)
      g.oval(X(0.65), Y(0.79), z, 0.09, 0.13, 0.09, gold)
    }
  }
  if (k === 'sled') {
    const y = g.land(-6.7, 7.6, 1.4)
    if (y !== null) {
      for (const s of both) {
        g.box(-6.7, y + 0.14, 7.6 + s * 0.44, 2.4, 0.15, 0.13, wood)
        g.bar([-5.56, y + 0.14, 7.6 + s * 0.44], [-5.21, y + 0.61, 7.6 + s * 0.44], 0.12, wood)
        g.bar([-5.21, y + 0.61, 7.6 + s * 0.44], [4.3, y + 0.49, 7.6 + s * 0.42], 0.03, ink)
      }
      g.box(-6.5, y + 0.51, 7.6, 1.59, 0.66, 0.91, g.a)
      person(g, -7.48, y + 0.14, 7.6, red)
    }
  }
  if (k === 'shearing' || k === 'sheepdogs' || k === 'dairy' || k === 'transhumance') {
    const y = g.land(-2.2, 6)
    if (y !== null) {
      person(g, -2.2, y, 6, g.a, 1, false, true)
      g.bar([-2.81, y - 0.11, 5.86], [-2.65, y + 2.13, 5.86], 0.059, wood)
      if (k === 'shearing') for (let j = 0; j < 4; j++) g.oval(-1 + j * 0.41, y + 0.25, 6, 0.47, 0.35, 0.4, cream)
    }
  }
  if (k === 'bear') {
    const y = g.land(-0.2, 6)
    if (y !== null) {
      g.oval(-0.2, y + 0.13, 6, 1.64, 0.18, 0.87, '#409fa9')
      g.motion(0.15, 0, 0, 0.68, 0, 1, 1.15)
      g.oval(-0.22, y + 0.18, 6, 0.29, 0.12, 0.1, '#eca690')
      g.motion()
    }
  }
}

export function village(g: Stage) {
  const k = g.site.kind
  const tea = k === 'tea' || k === 'cafe' || k === 'boules'
  const field = ['rice', 'orchard', 'hay', 'lavender', 'marigolds', 'bees'].includes(k)
  const play = k === 'play' || k === 'volley'
  for (const j of g.big ? [-1, 0, 1] : [-1, 1]) {
    const x = j * (g.big ? 5.3 : 3.3),
      z = 7.8
    const y = g.land(x, z, 1.74)
    if (y === null) continue
    g.footprint(x, z, play ? 0.67 : 2.14)
    if (k === 'camp' || (!play && !field)) g.footprint(x, z - 1.42, 1, true)
    const fabric = j > 0 ? g.b : g.a
    if (field) {
      for (let m = -3; m <= 3; m++) {
        const c = k === 'lavender' ? '#b57de5' : k === 'marigolds' ? '#ff8b16' : k === 'rice' ? '#a0c043' : '#edb34d'
        g.motion(0.066, 0.03, 0, 1.7, m * 0.6)
        g.oval(x + 0.56 * m, y + 0.2, z, 0.36, 0.53, 1.38, c)
      }
      g.motion()
      if (k === 'orchard') {
        g.box(x, y + 1.55, z, 0.38, 3.8, 0.4, wood)
        g.oval(x, y + 3.46, z, 2.1, 1.8, 1.77, '#568543', 9)
        for (let l = 0; l < 12; l++)
          g.oval(x + 1.72 * Math.sin(l), y + 3 + Math.sin(l * 8), z + 1.6 * Math.cos(l), 0.17, 0.17, 0.17, red)
      }
    } else if (k === 'camp') {
      // Canvas A-frames, a lit entrance and wind-blown sparks.
      for (const s of both) {
        g.tri([x, y + 2.64, z + 1.55 * s], [x - 1.87, y - 0.42, z + 1.55 * s], [x + 1.87, y - 0.42, z + 1.55 * s], fabric)
        g.bar([x, y + 2.64, z], [x + s * 1.87, y - 0.42, z], 3.54, cream, 0.08)
      }
      g.glow = 1.38
      g.tri([x, y + 2.16, z - 1.56], [x - 0.72, y - 0.18, z - 1.56], [x + 0.72, y - 0.18, z - 1.56], gold)
      for (let i = 0; i < 14; i++) {
        g.motion(0.67, 1.68, 0.37, 0.45, i * 0.28, 1)
        g.oval(x + 0.36 * Math.sin(i), y + 0.08, z - 2.27, 0.048, 0.12, 0.043, gold, 4)
      }
      g.glow = 0
      g.motion()
      continue
    } else if (tea) {
      g.box(x, y + 1.36, z, 0.11, 3.64, 0.11, wood)
      for (let i = 0; i < 10; i++) {
        const corner = (a: number): [number, number, number] => [
          x + Math.cos((a * turn) / 10) * 2,
          y + 2.35,
          z + Math.sin((a * turn) / 10) * 2,
        ]
        g.tri([x, y + 3.26, z], corner(i), corner(i + 1), i % 2 ? cream : fabric)
      }
      g.box(x, y + 0.44, z, 0.28, 0.96, 0.28, wood)
      g.rings(
        x,
        y + 0.9,
        z,
        [
          [0, 1.05],
          [0.16, 1.05],
          [0.16, 0],
        ],
        cream,
      )
      for (const side of both) g.box(x + 0.54 * side, y + 1.18, z, 0.13, 0.21, 0.14, red)
    } else if (!play) {
      for (const d of both) g.box(x + 1.53 * d, y + 1.21, z, 0.12, 3.4, 0.14, wood)
      for (let m = -3; m <= 3; m++) {
        const c = m % 2 ? fabric : cream
        for (const d of both) g.bar([x + m * 0.5, y + 3.4, z], [x + m * 0.5, y + 2.62, z + 1.52 * d], 0.1, c, 0.5)
        g.box(x + m * 0.5, y + 2.49, z - 1.48, 0.5, 0.34, 0.1, c)
      }
      g.box(x, y + 0.35, z - 0.59, 3.4, 1.16, 1.18, wood)
      g.box(x, y + 0.89, z - 0.59, 3.58, 0.15, 1.27, cream)
      for (let m = 0; m < 9; m++) {
        const c = k === 'fish' ? '#54bdd2' : k === 'wine' ? '#632853' : k === 'cheese' ? gold : [red, '#7eb546', gold][m % 3]
        g.oval(x + m * 0.33 - 1.32, y + 1.16, z - 0.75, 0.21, k === 'wine' ? 0.37 : 0.22, 0.31, c)
      }
    }
    if (k === 'wine' || k === 'cider') {
      const cx = x + 1.25
      g.rings(
        cx,
        y,
        z - 1.96,
        [
          [-0.11, 0.41],
          [0.58, 0.54],
          [1.21, 0.43],
          [1.22, 0],
        ],
        wood,
        10,
      )
      for (const h of [0.21, 0.92])
        g.rings(
          cx,
          y + h,
          z - 1.96,
          [
            [0, 0.506],
            [0.09, 0.51],
          ],
          ink,
          10,
        )
      if (k === 'cider') {
        for (let l = 0; l < 6; l++)
          g.oval(cx + 0.24 * Math.cos(l), y + 1.33, z - 1.96 + 0.24 * Math.sin(l), 0.135, 0.13, 0.14, l % 2 ? red : '#9ebe34')
      }
    }
    if (k === 'surf')
      for (let l = 0; l < 3; l++) {
        g.oval(x - 1.21 + l * 0.65, y + 1.25, z - 1.41, 0.32, 1.51, 0.13, l === 1 ? cream : fabric, 8)
        g.box(x - 1.21 + l * 0.65, y + 1.28, z - 1.54, 0.08, 1.82, 0.047, l === 1 ? ink : gold)
      }
    person(
      g,
      x + (tea ? 1.35 : 0),
      y,
      z + (field ? -1.26 : play ? 0 : 0.36),
      j < 0 ? g.a : g.b,
      play && k !== 'volley' ? 0.72 : 1,
      play,
      k === 'rice' || k === 'floating',
    )
  }
  if (play) {
    const y = g.land(0, 7.8)
    if (y !== null) {
      if (k === 'volley') {
        for (const s of both) g.box(0, y + 1.21, 7.8 + s * 1.77, 0.09, 3, 0.1, ink)
        for (let n = 0; n < 6; n++) g.box(0, y + 1.5 + n * 0.18, 7.8, 0.042, 0.033, 3.59, cream)
      }
      g.motion(2.67, k === 'volley' ? 2.63 : 1.17, 0, 1.7, 0, 5)
      g.oval(0, y + (k === 'volley' ? 1.67 : 0.21), 7.8, 0.23, 0.23, 0.23, cream, 8)
      g.motion()
    }
  }
}
