import { Stage, both, cream, gold, ink, turn, wood, type Vec } from './living-stage'

export function flight(g: Stage, low = false) {
  const { kind, seed } = g.site
  const glider = kind === 'gliders' || (g.site.passage && g.site.region === 'rio'),
    chute = kind === 'paragliders',
    kite = kind === 'kites' || kind === 'carp'
  const butterfly = kind === 'monarchs' || kind === 'bees'
  // Poupet's open face is south of the road, whichever side the stage faces.
  const offset = chute && g.site.road === 'poupet' ? 42 * Math.sign(Math.cos(g.angle)) : 0
  const r = butterfly
    ? 0.25
    : glider
      ? 6
      : chute
        ? 5
        : kite
          ? 2.45
          : kind === 'condors'
            ? 2
            : kind === 'songbirds'
              ? 0.5
              : 1.28
  const count = butterfly ? 44 : glider || chute || kite ? 5 : low ? 6 : 11
  for (let i = 0; i < count; i++) {
    const a = turn * i * 0.381966 + (seed % 9)
    const x = 18 * Math.cos(a) + (i % 3) * 5
    const y = butterfly ? 7.8 + (i % 6) : low ? 9 + (i % 4) : 13 + r * 2 + Math.sin(a) * 5 + i * 1.16
    const z = butterfly ? 7 * Math.sin(a) : offset + Math.sin(a) * (r * 4 + 10)
    const color = i % 3 === 0 ? g.a : i % 3 === 1 ? g.b : cream
    const step = kite ? 0.14 : butterfly ? 1.9 : 0.24
    const sway = kite ? 2 : butterfly ? 1.6 : 13
    g.motion(sway, r * 0.44, 0, step, a, glider || chute || kite ? 2 : 4, sway)
    if (glider || chute) {
      g.oval(x, y - r * 0.54, z, 0.76, 0.26, 0.26, ink)
      for (const s of both) {
        const tip: Vec = [x - r * 0.4, y - (chute ? r * 0.28 : 0), z + s * r]
        const apex: Vec = [x + r * 0.48, y + 0.46, z]
        const mid: Vec = [x, y, z + s * r * 0.69]
        g.tri(apex, [x - r * 0.3, y, z], mid, color)
        g.tri(apex, mid, tip, i % 2 ? g.a : g.b)
        g.bar([x, y - r * 0.55, z], chute ? tip : mid, 0.061, ink)
      }
    } else if (kite) {
      for (const s of both) {
        g.tri([x, y + r, z], [x, y - r, z], [x + s * r, y, z + s * r * 0.41], s === 1 ? color : g.b)
        g.tri([x, y - r, z], [x + 1, y - r * 3, z + s * 0.81], [x + s * 0.4, y - r * 0.7, z], color)
      }
    } else {
      const feather = butterfly ? '#ff8b16' : ['falcons', 'condors'].includes(kind) ? ink : cream
      g.oval(x, y, z, r * 0.48, r * 0.132, r * 0.16, butterfly ? ink : feather, 4)
      for (const s of both) {
        g.tri([x + r * 0.26, y, z], [x - r * 0.34, y, z], [x, y + r * 0.24, z + r * 0.56 * s], feather)
        g.tri(
          [x, y + r * 0.24, z + r * 0.56 * s],
          [x - r * 0.34, y, z],
          [x - r * 0.24, y + 0.19 * r, z + s * r],
          butterfly ? gold : ink,
        )
      }
      if (kind === 'cranes') g.bar([x, y, z], [x + r, y + 0.12, z], 0.086, cream)
    }
  }
  g.motion()
}

export function lights(g: Stage) {
  const balloon = ['balloons', 'sunrise'].includes(g.site.kind)
  const n = balloon ? 7 : 32
  for (let i = 0; i < n; i++) {
    const a = i * 2.39
    const x = balloon ? Math.sin(a) * 65 : Math.sin(a) * 14
    const z = Math.cos(a) * (balloon ? 48 : 13)
    const y = balloon ? 24 + i * 7 : 8 + i * 0.55
    const r = balloon ? 4.7 + (i % 3) : 0.34 + (i % 3) * 0.1
    const c = i % 3 === 0 ? g.a : i % 3 === 1 ? g.b : cream
    g.motion(0, r * 0.5, 1.3, 0.34, a, balloon ? 2 : 8, balloon ? 1.9 : i % 12)
    g.glow = balloon ? 0.28 : 1.4
    g.rings(
      x,
      y,
      z,
      [
        [-r * 1.3, r * 0.26],
        [-r * 0.49, r * 0.95],
        [r * 0.3, r],
        [r * 0.83, r * 0.65],
        [r, 0],
      ],
      c,
      12,
    )
    g.rings(
      x,
      y,
      z,
      [
        [-r * 0.34, r],
        [-r * 0.07, r * 1.01],
      ],
      i % 2 ? gold : cream,
      12,
    )
    g.glow = 0
    if (balloon) {
      g.box(x, y - r * 1.76, z, 2.1, 1.55, 1.94, wood)
      for (const d of both) g.bar([x + 0.94 * d, y - r * 1.74, z], [x + r * 0.24 * d, y - r * 1.27, z], 0.1, ink)
      g.glow = 2
      g.oval(x, y - r * 1.43, z, 0.51, 0.89, 0.51, gold)
      g.glow = 0
    }
  }
  g.motion()
}

export function burst(g: Stage, petal = false) {
  const k = g.site.kind
  const dust = k === 'dust',
    ice = k === 'geyser'
  const volcanic = k === 'crater'
  const x = 0,
    z = ice || volcanic ? 11 : 7.8
  const y = g.land(x, z, 2)
  if (y === null && (ice || volcanic)) {
    flight(g)
    return
  }
  const floor = y ?? 0
  if (volcanic || ice) {
    const r = volcanic ? 5 : 4
    const h = volcanic ? 6 : 1
    g.rings(
      x,
      floor,
      z,
      [
        [-5, r],
        [h * 0.47, r * 0.72],
        [h, r * 0.49],
        [h - 0.66, 0],
      ],
      volcanic ? '#473c48' : '#8ba4a3',
      10,
    )
    g.glow = 0.9
    g.rings(
      x,
      floor + h,
      z,
      [
        [-0.09, r * 0.42],
        [0.02, 0],
      ],
      volcanic ? '#ff520d' : '#49e9ef',
    )
    g.glow = 0
    for (let i = 0; i < 14; i++) {
      g.motion(6, 18, 0, 0.108, i / 14, 1)
      g.oval(x + Math.sin(i), floor + h, z, 1.3, 1.45, 1.4, volcanic ? '#8a7774' : '#cde9ef')
    }
  }
  for (let i = 0; i < 84; i++) {
    const t = i * 2.39996,
      f = (i * 0.618) % 1
    const r = 0.055 + (i % 4) * 0.03
    if (dust) {
      g.motion(2 * f, 1, 0, 2, t, 2, f * 2.9)
      g.oval(
        Math.sin(t) * f * 3,
        2 + f * 15,
        8.5 + Math.cos(t) * f * 3,
        0.16 + f * 0.42,
        0.23,
        0.22,
        i % 2 ? '#e4ac73' : '#c47647',
        4,
      )
    } else if (petal) {
      g.motion(4, -9, 1.6, 0.15, f, 1)
      g.tri(
        [Math.sin(t) * 10, 10, Math.cos(t) * 8],
        [Math.sin(t) * 10 + 0.18, 10, Math.cos(t) * 8 + 0.17],
        [Math.sin(t) * 10, 10.22, Math.cos(t) * 8],
        i % 2 ? g.a : g.b,
      )
    } else if (ice || volcanic) {
      g.motion(3 * Math.sin(t), 0, 3 * Math.cos(t), 0.27, f, 1, 7 + f * 16)
      g.glow = volcanic ? 1.7 : 0
      g.oval(0, floor + (volcanic ? 6 : 1), z, r, r * 4, r, ice ? cream : gold, 4)
    } else {
      const col = i % 3 === 0 ? g.a : i % 3 === 1 ? gold : g.b
      g.glow = 2.2
      g.motion(11 * Math.cos(t), 11 * Math.sin(t), 8 * Math.sin(i), 0.25, (i % 3) / 3, 3, 7)
      g.bar(
        [0, 24 + (i % 3) * 5, ((i % 3) - 1) * 13],
        [Math.cos(t), 24 + (i % 3) * 5 + Math.sin(t), ((i % 3) - 1) * 13],
        0.15,
        col,
      )
    }
  }
  g.glow = 0
  g.motion()
}
