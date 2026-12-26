import { iceBlock } from './ice-models'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { both, cream, gold, ink, wood, type Stage, type Vec } from './living-stage'
import { crossing } from './living-passages'
import { person } from './living-village'

// All sites are fitted to the same compiled station in free ride, on the
// signature ride and in reverse. The local frame may face either verge.
function corridor(g: Stage) {
  const { road, s } = g.site
  const { track, def } = g.w.roads.get(road)!
  const margin = (def.half ?? 3.2) + 2.35
  const at = (d: number) => {
    const centre = trackAt(track, s + d)
    const [dx, dz] = tangentAt(track, s + d)
    return (v: number, h: number): Vec => {
      const { u, v: z } = g.local(centre.x - dz * v, centre.z + dx * v)
      return [u, centre.y - g.site.y + h, z]
    }
  }
  return { at, margin }
}

function face(g: Stage, a: Vec, b: Vec, c: Vec, d: Vec, colour: string) {
  g.tri(a, b, c, colour)
  g.tri(c, d, a, colour)
}

function battlements(g: Stage) {
  const { at, margin } = corridor(g)
  const stone = '#9a8172'
  for (let i = -19; i < 19; i++) {
    const a = at(i * 6),
      b = at(i * 6 + 6)
    for (const side of both) {
      const v = side * margin
      // Vertical outer face, stone paving, parapet and crenellated rim.
      face(g, a(v, -24), b(v, -24), b(v, 0.15), a(v, 0.15), i % 2 ? stone : '#806e64')
      face(g, a(v, -0.1), a(side * (margin - 1.82), -0.1), b(side * (margin - 1.82), -0.1), b(v, -0.1), '#c5af98')
      g.bar(a(v, 0.52), b(v, 0.52), 1.03, i % 3 ? stone : '#ab9480', 1.42)
      g.bar(a(v, 1.22), b(v, 1.22), 1.15, '#dec1a0', 0.18)
      for (let j = 0; j < 2; j++) {
        const c = at(i * 6 + j * 3)
        g.bar(c(v, 1.69), at(i * 6 + j * 3 + 1.52)(v, 1.69), 1.03, '#ae8b74', 0.89)
      }
      if (i % 6 === 0) {
        g.bar(a(v, 1.32), a(v, 5.2), 0.12, wood)
        g.motion(0.19, 0.16, 0.13, 1.66, i)
        g.tri(a(v, 5.15), a(v, 3.8), a(v + side * 2, 4.21), '#dc301f')
        g.motion()
        g.glow = 0.94
        g.oval(...a(v, 3.12), 0.54, 0.72, 0.54, '#ff5426')
        g.glow = 0
      }
    }
    if (i === -13 || i === 11) {
      const c = at(6 * i)
      for (const side of both) {
        const v = side * (margin + 1.23)
        g.bar(c(v, -17), c(v, 9.3), 6.2, '#766763', 4.4)
        g.bar(c(v, 5.51), c(side * 2.7, 8.52), 5.87, stone, 1.9)
      }
      g.bar(c(-margin - 3.6, 9), c(margin + 3.6, 9), 6.9, '#a89174', 2.2)
      const [x, y, z] = c(0, 11.43)
      const [ax, , az] = a(1, 0)
      g.model('gatehouse', x, y, z, 1.13, Math.atan2(ax - x, az - z))
    }
  }
}

// The road runs behind a rock shelf. Only the gullies spill over it.
// Leave the intervening bays open to daylight and keep the splash below
// the verge. The shallow stream follows the grade between the boulders.
function fallsRim(g: Stage, at: ReturnType<typeof corridor>['at'], i: number, rim: number) {
  const a = at(i * 6)
  const b = at(i * 6 + 6)
  const mid = at(i * 6 + 3)
  const ledge = (j: number) => rim - 0.6 - 0.48 * Math.sin(j * 2.21)
  const lip = (j: number) => 8.6 + 0.56 * Math.cos(j * 1.81)
  const edge = (j: number) => at(j * 6)(ledge(j), lip(j))
  const bank = (j: number) => rim - 4.5 - 1.3 * Math.sin(j * 0.72)
  const stone = i % 2 ? '#53636a' : '#677276'
  face(g, a(rim, 9.4), b(rim, 9.4), edge(i + 1), edge(i), stone)
  face(g, edge(i), edge(i + 1), b(rim - 1.4, 13), a(rim - 1.4, 13), '#596765')
  g.oval(...mid(rim + 0.7, 10.1), 3.9, 2.2, 2.3, stone)
  g.oval(...mid(rim, 12.5), 4.1, 1.67, 2.95, '#48634a')
  // Pin the channel just above the actual ground on both banks. A fixed
  // negative height here buries the water in the flat road shoulder.
  function bed(d: number, v: number): Vec {
    const [x, , z] = at(d)(v, 0)
    return [x, g.ground(x, z) + 0.085, z]
  }
  g.motion(0, 0, 0, 0, 0, 18, 1)
  face(g, bed(i * 6, rim + 2.65), bed((i + 1) * 6, rim + 2.65),
    bed((i + 1) * 6, bank(i + 1)), bed(i * 6, bank(i)), '#338697')
  g.motion()
  const q = Math.sin(i * 5.13 + g.site.seed % 61)
  g.oval(...bed(i * 6, bank(i)), 2.7 + q, 1.4 + q * 0.63, 2.3, stone)
  g.oval(...bed(i * 6 + 3, rim + 2.63), 2.8, 0.46 + 0.19 * q, 0.96, '#586462')

  const chute = i === -5 || i === -1 || i === 0 || i === 4
  if (!chute) {
    if (i % 3 === 0) g.oval(...mid(rim - 1.6, 3.9), 3.4, 7.6, 3.2, stone)
    else g.oval(...mid(rim - 0.46, 9), 2.51, 1.84 + q * 0.57, 1.96, '#425451')
    return
  }

  const width = i === 4 ? 2.1 : i === -5 ? 3.3 : 4.9
  const centre = 6 * i + 3 + q * 0.34
  const v = (ledge(i) + ledge(i + 1)) / 2
  // Fan out from the lip as the water drops. Short, irregular facets catch
  // the sky, while the animated streaks stay inside the falling streams.
  for (let k = 0; k < 7; k++) {
    const u = (k / 6 - 0.5) * width
    const start = centre + u
    const spread = 0.13 + 0.08 * Math.cos(k * 3.71 + i)
    const high = (lip(i) + lip(i + 1)) / 2 + 0.48
    const bottom = bed(start, v - 1.24)[1]
    const y = at(start)(0, 0)[1]
    const impact = bottom - y
    const strip = (side: number, t: number) =>
      at(centre + (u + side * width * spread) * (0.74 + t * 0.43))(
        v + 0.22 - t * 1.46, high + (impact - high) * t * t,
      )
    const tint = ['#52a9bb', '#8dd8dc', '#c4e9e9', '#69bbca'][(k * 3 + i + 8) % 4]
    g.glow = 0.13
    for (const [t0, t1] of [[0, 0.36], [0.36, 0.69], [0.69, 1]]) {
      face(g, strip(-1, t0), strip(1, t0), strip(1, t1), strip(-1, t1), tint)
    }
    const p = at(start)
    const head = strip(0, 0), foot = strip(0, 1)
    const drop = head[1] - foot[1]
    g.motion(foot[0] - head[0], -drop, foot[2] - head[2], 0.78 + 0.05 * Math.sin(k), k * 0.37 + i * 0.81, 1, drop / 4)
    const z = head[2] + (p(1, 0)[2] - p(0, 0)[2]) * 0.06
    g.tri([head[0], head[1], z], [head[0], head[1] - 1.05, z], [head[0] + 0.13, head[1], z], '#ddf7f5')
    g.motion(0.08, 0.1, 0.045, 2, k)
    g.oval(...p(v - 1.1, impact + 0.1), 0.57, 0.4 + spread, 0.84, '#d4eeec', 5)
    g.motion()
    g.glow = 0
  }
}

// The rock soffit follows the bend. Its skylights and the cave entrance
// leave an uninterrupted lane wide enough for a group.
function grotto(g: Stage, falls: boolean) {
  const { at, margin } = corridor(g)
  const stone = falls ? '#495569' : '#3e504d'
  const n = falls ? 8 : 13
  for (let i = -n; i < n; i++) {
    const a = at(6 * i),
      b = at(6 * i + 6)
    const aperture = falls ? 0.02 : Math.max(0.05, 1 - Math.abs(i + 0.5) / 4) * 5.6
    const h = 12 + 1.8 * Math.sin(i * 1.78)
    const next = 12 + 1.8 * Math.sin((i + 1) * 1.78)
    for (const side of both) {
      const v = (margin + 2.6) * side
      const rim = falls ? v : v * 1.63
      const lip = side * aperture
      face(g, a(lip, h), b(lip, next), b(rim, 9.4), a(rim, 9.4), stone)
      face(g, a(lip, h), a(lip, h + 5), b(lip, next + 5), b(lip, next), stone)
      if (Math.abs(i + 0.5) === n - 0.5) {
        const p = i < 0 ? a : b
        for (let l = 0; l < 6; l++) {
          const sideRock = p(v * (1.57 + l * 0.42), l * 1.3 + 2)
          g.oval(...sideRock, 5.4 + l * 1.65, 13 + Math.sin(l * 2.41) * 3, 5.1, '#525e61', 7)
          g.oval(...p(v * (1.61 + l * 0.42), 15 + l * 0.84), 4.7 + l * 1.2, 3.8, 5.6, falls ? '#476348' : '#697f48', 6)
        }
        g.oval(...p(v * 1.31, 7.36), 4.51, 13, 4.44, stone, 7)
        g.oval(...p(v * 0.61, 14.4), 6.27, 5.15, 6.45, '#485749', 7)
      }
      if (!falls || side === 1) {
        const tooth = at(i * 6 + 2.7)
        if (i % 2) g.oval(...tooth(rim * 0.94, 4.5), 4.6, 7.1, 2.7, i % 3 ? '#3b5f63' : '#47757b', 4)
        else g.oval(...tooth(rim * 0.62, 10.64), 5.6, 2.64, 3.06, '#526462', 4)
        face(g, a(rim, -8), a(rim, 9.4), b(rim, 9.4), b(rim, -8), i % 2 ? stone : '#526463')
        g.rings(
          ...a(rim, 9),
          [
            [-3 - Math.cos(i * 2), 0],
            [0, 1.24],
            [3, 2.1],
          ],
          '#7d8970',
          5,
        )
      }
      if (!falls) {
        g.glow = 0.45
        g.motion(0, 0, 0, 0, 0, 18, 1)
        face(g, a(v * 0.52, -1.13), b(v * 0.52, -1.13), b(rim, -1.2), a(rim, -1.2), i % 2 ? '#13afb9' : '#1697af')
        g.motion()
        g.glow = 0
        g.bar(a(v * 0.62, 0.84), b(v * 0.62, 0.84), 0.12, wood)
        g.bar(a(v * 0.62, -1.4), a(v * 0.62, 0.91), 0.22, wood)
        for (let l = 0; l < 2; l++) {
          const p = at(i * 6 + l * 3)
          const line = 10 + Math.cos(i * l) * 1.43
          g.bar(p(rim * 0.83, line), p(rim * 0.83, line - 2.3 - ((i * l) % 5) * 0.51), 0.18, '#518052')
        }
      }
      if (falls && side < 0) fallsRim(g, at, i, rim)
      if (!falls && i % 8 === 0) {
        const plane = rim * 0.81
        g.glow = 0.26
        face(g, a(plane, -2), b(plane, -2), b(plane, 12), a(plane, 12), '#40a7c3')
        for (let k = 0; k < 8; k++) {
          const start = at(i * 6 + 0.76 * k),
            end = at(i * 6 + 0.76 * k + 0.43)
          g.motion(0.08, -12.7, 0.1, 0.76, k * 0.27 + i * 0.81, 1)
          g.tri(
            start(plane * 0.95, 11.5),
            end(plane * 0.95, 11.36),
            end(plane * 0.95, 15.8),
            k % 2 ? '#d4fbff' : '#8cddf2',
          )
          g.motion(0.25, 0.34, -0.16, 2, k)
          if (k % 2 === 0) g.oval(...start(plane * 0.96, -0.24), 1.1, 0.77, 1.11, '#ccf6ff', 4)
        }
        g.motion()
        g.glow = 0
      }
      if (!falls && i % 2 === 0) {
        g.glow = 1.48
        g.motion(0, 0, 0, 0, 0.11 + (0.4 * Math.abs(i)) / n, 16)
        g.oval(...a(side * margin, 4.75), 0.19, 0.41, 0.19, '#7df7fa')
        g.motion()
        g.glow = 0
      }
    }
  }
}

// The visible water sits in the matching hollow in networkGround. Ride
// station is authoritative. A ferry cannot advance the trainer or the clock.
function crossingWater(g: Stage, ice: boolean) {
  const { at, margin } = corridor(g)
  const water = -2.4
  for (let i = 0; ice && i < 48; i++) {
    const ring = (j: number, k: number): Vec => [
      130 * Math.cos((j * Math.PI) / 24) * k,
      water,
      110 * Math.sin((j * Math.PI) / 24) * k,
    ]
    g.motion(0, 0, 0, 0, 0, 18, 2)
    g.tri([0, water, 0], ring(i, 1), ring(i + 1, 1), '#91cdea')
    g.motion()
    const a = ring(i, 0.53),
      b = ring(i, 0.92)
    g.glow = 0.26
    g.tri([a[0], water + 0.05, a[2]], [a[0] + 0.43, water + 0.05, a[2]], [b[0] + 5, water + 0.05, b[2]], '#d3ffff')
    g.glow = 0
  }
  for (const s of both) {
    for (let i = -16; i <= 16; i++) {
      const a = at(i * 6)
      const z = margin * s
      if (ice) {
        const q = at(i * 6 + 6)
        g.motion(0, 0, 0, 0, 0, 18, 2)
        face(g, a(z - s * 1.82, -0.075), q(z - s * 1.82, -0.075), q(z + s * 7, -2.62), a(z + s * 7, -2.62), '#93d1ec')
        g.motion()
        const x = i * 6
        const base = 37 + 16 * Math.sin(i * 2.61)
        g.rings(
          x,
          water,
          base * s,
          [
            [-3, 2.4],
            [0.74, 2.12],
            [1.6 + Math.sin(i), 0],
          ],
          i % 2 ? '#9adefa' : '#d6f5ff',
          5,
        )
        g.bar(a(z, -1.2), a(z, 1.59), 0.095, '#d3392b')
        g.glow = 1.9
        g.oval(...a(z, 1.64), 0.14, 0.2, 0.14, '#b3ffef', 5)
        g.glow = 0
      } else {
        const q = at(i * 6 + 6)
        face(g, a(z, -0.09), q(z, -0.09), q(z - 1.82 * s, -0.09), a(z - 1.82 * s, -0.09), '#997658')
        if (Math.abs(i) > 11) g.bar(a(z, -3), a(z, 1.35), 0.45, '#6d5845')
      }
    }
    if (ice) continue
    g.motion(0, 0, 0, 0, 0, 14)
    if (s > 0) g.model('fjord-ferry', 0, 0.1, 10.48)
    else {
      g.box(0, -1.25, -8.6, 24, 2.5, 6.82, '#294c67')
      g.box(0, 0.01, -8.6, 24, 0.24, 6.82, cream)
      g.box(0, 1.27, -11.8, 24, 0.16, 0.16, ink)
      for (let k = -6; k <= 6; k++) g.box(2 * k, 0.66, -11.8, 0.14, 1.32, 0.14, ink)
    }
    g.box(0, -0.8, s * 6.67, 22, 1.43, 4, wood)
    g.box(0, -2.82, s * 9.84, 21.8, 1.18, 5.2, '#1d465e')
    g.motion()
  }
}

function volcano(g: Stage) {
  const u = 3,
    v = 87,
    h = g.ground(u, v)
  const rim = Math.max(32, h + 42)
  const rocks = ['#41333e', '#553643', '#7b4244', '#98382b']
  for (let i = 0; i < 34; i++) {
    const ring = (j: number, t: number): Vec => {
      const a = (j * Math.PI) / 17
      const r = 11 + 50 * t + 3.2 * Math.cos(a * 7) + t * 7 * Math.sin(a * 11) + (1 - t) * 2 * Math.sin(a * 3)
      return [
        u + r * Math.cos(a) + 10 * (1 - t),
        rim - (rim + 20) * t + 3 * Math.sin(a * 9) + t * 5 * Math.sin(5 * a),
        v + r * Math.sin(a),
      ]
    }
    const a = ring(i, 0),
      b = ring(i + 1, 0),
      c = ring(i + 1, 1),
      d = ring(i, 1)
    const mid = ring(i, 0.46),
      mid2 = ring(i + 1, 0.46)
    face(g, a, b, mid2, mid, rocks[(i + 1) % 3])
    face(g, mid, mid2, c, d, rocks[i % 3])
    if (i % 3 === 0) g.oval(...mid, 7, 5.7, 6.6, '#553e46', 5)
    g.glow = 1.84
    g.tri(a, b, [u + 10, rim - 1, v], '#ff5222')
    if (i % 7 === 0 || i === 19) {
      // Split the rivulets along the facets instead of striping the cone.
      const centre = ring(i, 0.22)
      g.bar(a, centre, 1.4, '#ff4014')
      g.bar(centre, mid2, 1.26, '#ff6517')
      g.bar(mid2, ring(i + 1, 0.67), 0.79, '#f4490b')
      if (i % 2) g.bar(centre, mid, 0.58, '#ff8718')
    }
    const q = i * 2.4
    g.motion(17 * Math.cos(q), 8 + (i % 7) * 3, 17 * Math.sin(q), 0.24 + (i % 4) * 0.06, i * 0.371, 17)
    g.oval(u + 10, rim, v, 0.68, 1.24, 0.68, i % 3 ? '#ffd041' : '#ff2a0a', 4)
    g.motion()
    g.glow = 0
    if (i % 2 === 0) {
      g.motion(43, 74, 6, 0.089, i * 0.185, 1)
      g.oval(u + 10 + 7 * Math.cos(q), rim + 2, v + 7 * Math.sin(q), 9, 11, 8, i % 4 ? '#685663' : '#88737c', 6)
      g.motion()
    }
  }
  for (let i = 0; i < 80; i++) {
    const x = 75 * Math.cos(i * 1.88),
      z = 18 + 14 * Math.sin(i * 0.65)
    // Verge rocks are stationary. Only embers inherit a particle clock.
    g.motion()
    g.glow = 0
    const y = g.ground(x, z)
    const pos = g.point(x, z)
    if (i % 3 === 0 && z > 13 && g.w.roadNear(pos.x, pos.z).d > 8.5) g.oval(x, y - 0.6, z, 3.1, 2.7, 3.4, '#583f45', 5)
    g.motion(4, 16, 2, 0.14, i * 1.618, 1)
    g.glow = i % 3 ? 0.62 : 0
    const base = Math.max(9, y + 8)
    g.tri([x, base, z], [x + 0.22, base + 0.37, z], [x - 0.2, base + 0.4, z + 0.18], i % 3 ? '#ff8b38' : '#4a4850')
  }
  g.glow = 0
  g.motion()
  // The flow runs down a channel beside the bend, clear of the wheels.
  const { at, margin } = corridor(g)
  for (let k = -13; k <= 12; k++) {
    const p = at(6 * k),
      q = at(6 * k + 6)
    const v = margin + 3
    g.oval(...p(v, -0.44), 3.7, 1.57, 2.1, rocks[(k + 14) % 4], 6)
    g.glow = 1.41
    g.motion(0.14, 0.08, 0.04, 1.96, k)
    face(g, p(v - 1.6, 0.6), p(v + 1, 0.84), q(v + 1, 0.87), q(v - 1.56, 0.63), '#fb4c08')
    g.motion()
    g.glow = 0
  }
}

// Battered bases reach down to the actual bank. The checked radius
// includes the largest roof overhang, even when the facade is turned.
function heritage(g: Stage) {
  const { region, monument, seed } = g.site
  const model =
    monument === 'fort'
      ? 'keep'
      : monument === 'harbour'
        ? 'beacon'
        : monument === 'pagoda'
          ? region === 'nepal'
            ? 'meru-spire'
            : 'pagoda-spire'
          : monument === 'citadel'
            ? region === 'peru'
              ? 'pyramid'
              : 'keep'
            : region === 'greece'
              ? 'marble'
              : region === 'bali'
                ? 'meru-spire'
                : region === 'jordan'
                  ? 'treasury'
                  : 'pyramid'
  const radius = model === 'pyramid' ? 20 : model === 'marble' || model === 'treasury' ? 12 : model === 'beacon' ? 5 : 9
  for (const z of [1, -1]) {
    for (const x of [0, 16, -16, 33, -33]) {
      const v = z * (radius + 12)
      const location = g.point(x, v)
      if (g.w.roadNear(location.x, location.z).d < radius + 6) continue
      const y = g.ground(x, v)
      if (y < -18 || y > 21) continue
      const base = Math.max(1.3, y + 1)
      const scale = region === 'peru' ? 0.84 : 1
      g.rings(
        x,
        base,
        v,
        [
          [-39, radius + 4],
          [-1.45, radius + 0.8],
          [0, radius],
        ],
        monument === 'harbour' ? '#676675' : '#a48e6e',
        10,
      )
      g.model(model, x, base, v, scale, (z < 0 ? Math.PI : 0) + 0.26)
      g.footprint(x, v, radius)
      if (model === 'beacon') {
        g.glow = 1.7
        g.motion(0.28, 0, 0.08, 1.81, 0)
        g.oval(x, base + 25, v, 2.4, 1.3, 2.4, '#ff9b27', 8)
        g.glow = 0
        g.motion()
      }
      if (region === 'jordan') {
        for (const side of both)
          g.rings(
            x + side * 13,
            y,
            v + z * 2,
            [
              [-21, 7],
              [20, 5],
              [29, 3],
              [30, 0],
            ],
            '#ad543c',
            7,
          )
      }
      for (let j = -4; j <= 4; j++) {
        const u = x + j * 4.9,
          d = 7.6 * z
        const ground = g.land(u, d, 1.38)
        if (ground === null) continue
        if (j % 3 === 0) {
          person(g, u, ground, d, j ? g.a : g.b, 1.16, false, true)
        } else if (monument === 'pagoda' && j % 2)
          g.model(region === 'japan' ? 'judas' : 'cedar', u, ground, d, 0.67, seed + j)
        else {
          g.box(u, ground + 1.24, d, 0.26, 3, 0.26, wood)
          g.motion(0.1, 0.05, 0, 1.94, j)
          g.glow = 1.25
          g.oval(u, ground + 2.7, d, 0.41, 0.62, 0.41, j % 2 ? gold : g.a, 6)
          g.glow = 0
          g.motion()
          g.footprint(u, d, 1.64, true)
        }
      }
      return
    }
  }
  outcrops(g)
}

function outcrops(g: Stage) {
  const { region, monument } = g.site
  const ice = monument === 'glacier',
    terraces = monument === 'terraces'
  const mineral = region === 'dolomites' || region === 'alps'
  const palette = mineral ? ['#736270', '#bd9889', '#f6e1d3'] : ['#8d3f32', '#c36539', '#f2a764']
  const { at, margin } = corridor(g)
  for (const side of both) {
    for (let i = -9; i <= 9; i++) {
      const n = Math.sin(i * 12.32 + side * 17)
      const d = (margin + 9 + 4 * n) * side
      const p = at(i * 9)
      const [x, y, z] = p(d, 0)
      const wp = g.point(x, z)
      if (g.w.roadNear(wp.x, wp.z).d < 10) continue
      const floor = g.ground(x, z)
      const h = 14 + 15 * (1 + Math.cos(i * 0.79 + side)) + 4 * n
      if (terraces) {
        for (let l = 0; l < 5; l++) {
          const [a, b, c] = p(side * (margin + 7 + l * 6), l * 2.25)
          const [e, f, k] = at(i * 9 + 9)(side * (margin + 7 + l * 6), l * 2.25)
          g.bar([a, b - 5, c], [e, f - 5, k], 6.1, '#806945', 10)
          g.bar([a, b, c], [e, f, k], 6.05, region === 'provence' ? '#a580c1' : l % 2 ? '#b8c85b' : '#849842', 0.42)
          if (region === 'vietnam') {
            const q = at(i * 9 + 9)
            const mid = margin + 7 + l * 6
            face(
              g,
              p(side * (mid - 2.4), l * 2.25 + 0.27),
              q(side * (mid - 2.4), l * 2.25 + 0.27),
              q(side * (mid + 2.4), l * 2.25 + 0.27),
              p(side * (mid + 2.4), l * 2.25 + 0.27),
              '#8ebab1',
            )
          }
        }
        if (i % 4 === 0) {
          g.box(x, y + 3, z, 0.43, 4, 0.43, wood)
          g.rings(
            x,
            y + 4,
            z,
            [
              [0, 0.54],
              [1, 1.38],
              [region === 'tuscany' ? 7 : 3.7, 0],
            ],
            '#374e32',
            8,
          )
        }
        continue
      }
      const foot = Math.min(floor, y) - 6
      const base = Math.max(y, floor)
      const r = 4.8 + n * 0.56
      if (ice) {
        const seed = 700 + i * 2 + (side > 0 ? 1 : 0)
        iceBlock(g, seed, x, base, z, r * 1.28, h * 1.08, base - foot)
        const [u, , v] = p(d - side * 6.4, 0)
        const wq = g.point(u, v)
        const low = g.ground(u, v)
        if (i % 2 && g.w.roadNear(wq.x, wq.z).d > 9) iceBlock(g, seed + 90, u, low, v, 2.6, 5 + 2 * n, 3)
        continue
      }
      g.rings(
        x,
        base,
        z,
        [
          [foot - base, r],
          [h * 0.47, r * 0.76],
          [h * 0.75, r * 0.91],
          [h, r * 0.49],
          [h + 0.25, 0],
        ],
        palette[0],
        6,
      )
      for (let k = 0; k < 4; k++) {
        const y0 = h * (0.41 + 0.155 * k)
        g.rings(
          x,
          base + y0,
          z,
          [
            [0, r * 0.86],
            [0.8, r * 1.03],
            [1.44, 0.88 * r],
            [1.49, 0],
          ],
          palette[(k % 2) + 1],
          6,
        )
      }
      g.oval(x, base + h, z, r, 2.26, r * 0.96, palette[1], 6)
    }
  }
  if (terraces) g.model(region === 'vietnam' ? 'tea-room' : 'trattoria', 0, 10.4, 34, 1.04)
}

// Small birds start at verge height instead of orbiting an arbitrary
// point in the sky. Each wing lifts on the rider's approach.
export function startledBirds(g: Stage) {
  const v = 7.7
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.89
    const base = g.land(x, v, 0.36)
    if (base === null) continue
    const y = base + 0.23
    const z = v + 0.14 * Math.cos(i)
    g.motion(i * 2.55, 5.6 + Math.cos(i) * 2, 4.4 + i * 0.5, 7 + i * 0.37, 0.03 * (i + 3), 15)
    g.oval(x, y, z, 0.22, 0.115, 0.118, i % 2 ? ink : cream, 4)
    for (const s of both)
      g.tri([x - 0.17, y, z], [x + 0.12, y, z], [x - 0.15, y + 0.18, z + s * 0.47], i % 2 ? ink : cream)
    g.motion()
  }
}

export function monumentScene(g: Stage) {
  switch (g.site.monument) {
    case 'ferry':
      crossingWater(g, false)
      break
    case 'lake':
      crossingWater(g, true)
      break
    case 'cenote':
      grotto(g, false)
      break
    case 'falls':
      grotto(g, true)
      break
    case 'wall':
      battlements(g)
      break
    case 'eruption':
      volcano(g)
      break
    case 'needle':
    case 'glacier':
    case 'terraces':
      outcrops(g)
      break
    case 'viaduct':
      crossing(g)
      break
    default:
      heritage(g)
  }
}
