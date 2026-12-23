import { both, cream, gold, ink, type Stage, type Vec } from './living-stage'

type Plane = (across: number, height: number, depth?: number) => Vec
type Section = (offset: number, height: number) => Vec
type Clear = (offset: number, radius: number) => boolean

// The next bay may be around a bend. Orient each arch in its own local
// road frame, with depth along the tangent and a vertical gravity axis.
function frame(point: Section): Plane {
  const centre = point(0, 0),
    normal = point(1, 0)
  const dx = normal[2] - centre[2]
  const dz = centre[0] - normal[0]
  return (v, h, depth = 0) => {
    const p = point(v, h)
    p[0] += depth * dx
    p[2] += depth * dz
    return p
  }
}

// Continuous underside, two faces and a cap. A pointed arch has two
// circular shoulders, each one rising all the way to the centre.
function vault(
  g: Stage,
  at: Plane,
  half: number,
  rise: number,
  bottom: number,
  depth: number,
  inks: string[],
  pointed = false,
  rough = 0,
) {
  const steps = 16
  const joint = (i: number) => {
    const a = (i * Math.PI) / steps
    const u = -Math.cos(a)
    const q = Math.abs(u)
    const h = pointed ? Math.sqrt(1 - ((q + 1) / 2) ** 2) / 0.8660254 : Math.sin(a)
    const k = rough * Math.sin(i * 1.76 + (g.site.seed % 7))
    const y = bottom + h * rise + k
    const span = half * u
    const thickness = 0.9 + rough * (2 + Math.sin(i * 1.4))
    const v = span + thickness * u
    const top = y + thickness * (0.36 + 0.7 * h)
    const d = depth + 0.4 * k
    return [at(span, y, -d), at(span, y, d), at(v, top, d), at(v, top, -d)]
  }
  let a = joint(0)
  for (let i = 1; i <= steps; i++) {
    const b = joint(i)
    for (let k = 0; k < 4; k++) {
      const l = (k + 1) % 4
      const color = inks[(i + (k === 0 ? 1 : 0)) % inks.length]
      g.tri(a[k], b[k], b[l], color)
      g.tri(a[k], b[l], a[l], color)
    }
    a = b
  }
}

function paperFlags(g: Stage, at: Plane, width: number, row: number) {
  const colours = ['#e93280', '#ffb222', '#07b2a1', '#ef4b28', '#9952d7', cream]
  const top = (u: number) => 7.57 + 1.15 * (u / width) ** 2
  for (let i = 0; i < 12; i++) {
    const a = (i / 6 - 1) * width,
      b = ((i + 1) / 6 - 1) * width
    const m = (a + b) / 2,
      h = top(m)
    const col = colours[(i + 2 * row + 12) % colours.length]
    g.bar(at(a, top(a)), at(b, top(b)), 0.04, ink)
    g.glow = 0.42
    g.motion(0.06, 0.08, 0.28, 2.1, i * 0.61 + row)
    // Cut-out diamond in every panel, with a notched trailing edge.
    const tip = (u: number, y: number) => at(m + u, h - y, 0.15 * y)
    const r = (b - a) * 0.44
    const outer = [
      tip(0, 0),
      tip(r, 0),
      tip(r, 0.49),
      tip(r, 0.98),
      tip(0, 0.84),
      tip(-r, 0.98),
      tip(-r, 0.49),
      tip(-r, 0),
    ]
    const inner = [tip(0, 0.16), tip(0.19, 0.42), tip(0, 0.68), tip(-0.19, 0.42)]
    for (let k = 0; k < 4; k++) {
      const l = (k + 1) % 4
      g.tri(outer[2 * k], outer[2 * k + 1], inner[k], col)
      g.tri(inner[k], outer[2 * k + 1], inner[l], col)
      g.tri(inner[l], outer[2 * k + 1], outer[2 * l], col)
    }
    g.motion()
    g.glow = 0
  }
}

function sunGate(g: Stage, at: Plane, width: number, j: number) {
  for (const sign of both) {
    const edge = width * sign
    const [u, h, v] = at(edge, 0)
    const base = Math.min(g.ground(u, v), h)
    g.bar([u, base - 1, v], at(edge, 9.25), 1.42, '#e46f36')
    for (const level of [1.32, 6.65, 8.7]) {
      g.bar(at(edge, level), at(edge, level + 0.34), 1.82, level === 6.65 ? '#168f91' : '#ffce69')
    }
    g.footprint(u, v, 1.3, true)
    g.glow = 1.1
    g.oval(...at(edge * 0.82, 5.55), 0.28, 0.47, 0.28, gold)
    g.glow = 0
  }
  g.bar(at(-width - 0.92, 8.86), at(width + 0.92, 8.86), 1.57, '#ad343a', 0.81)
  g.bar(at(-width - 0.86, 9.33), at(width + 0.86, 9.33), 1.73, gold, 0.19)
  for (const side of both) {
    const centre = at(0, 9.45, side * 0.96)
    for (let i = 0; i < 16; i++) {
      const ray = (angle: number, r: number) => at(Math.cos(angle) * r, 9.45 + Math.sin(angle) * r, 0.96 * side)
      const a = (i * Math.PI) / 8,
        b = ((i + 1) * Math.PI) / 8
      g.tri(centre, ray(a, 1.1), ray(b, 1.1), '#ffa517')
      g.tri(ray(a, 1.07), ray(b, 1.07), ray((a + b) / 2, i % 2 ? 1.54 : 1.88), i % 2 ? '#ff6431' : gold)
    }
  }
  paperFlags(g, at, width, j)
}

function arcades(g: Stage, at: Plane, width: number, j: number, variation: number) {
  const gothic = g.site.region === 'dales'
  const brick = g.site.region === 'tuscany'
  const stone = gothic
    ? ['#928b79', '#b5a68e', '#867b71']
    : brick
      ? ['#af593b', '#d37b4c', '#b96c52']
      : ['#d7ad74', '#f6d79e', '#e7c48e']
  const tall = gothic ? 10.74 : brick ? 8.44 : 9.64
  const open = j % 2 === 0
  for (const sign of both) {
    const edge = sign * width
    const [x, y, z] = at(edge, 0)
    const base = Math.min(y, g.ground(x, z))
    const top = open ? 5.34 : 2.8 + variation
    g.bar([x, base - 1, z], at(edge, top), 1.58, stone[0], 1.7)
    g.bar(at(edge, top - 0.24), at(edge, top + 0.18), 1.95, stone[1])
    g.bar([x, base - 0.5, z], at(edge, 0.78), 1.94, stone[2])
    g.footprint(x, z, 1.7)
    if (!open) {
      // The broken piers frame a view of the countryside between spans.
      if (gothic || brick) {
        for (let l = 0; l < 4; l++) {
          g.oval(...at(edge + 0.56 * sign, top - l * 0.61, 0.67), 0.65, 0.85, 0.82, l % 2 ? '#627432' : '#859339', 5)
        }
      }
      continue
    }
    if (gothic) {
      const height = tall + 0.76 + variation
      g.bar(at(edge, 5.25), at(edge, height), 1.44, stone[0])
      g.rings(
        x,
        y + height,
        z,
        [
          [0, 1.06],
          [0.35, 0.86],
          [2.25, 0],
        ],
        stone[1],
        4,
      )
      g.bar(at(edge, 1.38), at(edge * 0.93, 5.22), 0.55, stone[1], 2.08)
    } else {
      g.bar(at(edge, 5.36), at(edge, tall + 0.3), 1.46, stone[0])
      if (brick) {
        g.glow = 1.36
        g.oval(...at(edge * 0.81, 4.76), 0.24, 0.44, 0.28, '#ffb22e')
        g.glow = 0
        g.footprint(x, z, 1.5, true)
      }
    }
  }
  if (!open) return
  vault(g, at, width - 0.59, tall - 5.31, 5.31, 0.86, stone, gothic)
  if (!gothic) {
    const roof = brick ? '#8e3d2c' : '#f8d19b'
    g.bar(at(-width - 1.11, tall + 1.17), at(width + 1.11, tall + 1.17), 2.29, roof, 0.55)
    g.bar(at(-width - 0.91, tall + 0.57), at(width + 0.91, tall + 0.57), 1.59, stone[1], 0.81)
    for (const side of both) {
      for (let k = 1; k <= 4; k++) {
        const edge = (width * side * k) / 5
        g.bar(at(edge, tall + 0.8), at(edge, tall + 1.32), 1.13, stone[0])
      }
    }
    if (!brick)
      for (let i = -3; i <= 3; i++) {
        const edge = 2.1 * i
        g.bar(at(edge, tall + 1.21), at(edge, tall + 3.46), 0.71, stone[0])
        g.bar(at(edge - 1.06, tall + 3.46), at(edge + 1.06, tall + 3.46), 1.03, stone[1], 0.52)
      }
  }
}

function canyon(g: Stage, at: Plane, clear: Clear, width: number, j: number) {
  const { region, seed } = g.site
  const sandstone = region === 'utah',
    spires = region === 'cappadocia',
    desert = region === 'jordan'
  const layers = spires
    ? ['#c9936a', '#f7d197', '#e8b57c', '#ffe1b6']
    : desert
      ? ['#ae5f49', '#c87960', '#e5936c', '#eeb389']
      : sandstone
        ? ['#a5422c', '#c05b34', '#db6933', '#ff9e59']
        : ['#8d332b', '#b34c37', '#c85a38', '#dc803f']
  const over = sandstone ? Math.abs(j) === 4 : desert ? j === 0 : !spires && j === -1
  let supports = 0
  for (const sign of both) {
    const phase = j * 4.572 + sign * 2.311 + (seed % 53)
    const t = Math.sin(phase)
    if (!over && t < (spires ? -0.47 : -0.66)) continue
    const drift = Math.cos(phase * 1.632)
    const offset = sign * (width + (over ? 2.94 : 4.52 + drift * 2.6))
    const r = over ? 3.64 : spires ? 2.38 + 0.48 * drift : 3.1 + 0.71 * drift
    if (!clear(offset, r + 0.75)) continue
    supports++
    const [x, y, z] = at(offset, 0)
    const ground = Math.min(y, g.ground(x, z))
    const high = over ? 13.2 + t : spires ? 12.75 + t * 6.28 : 8.19 + t * 7.24
    const levels = spires
      ? [1, 0.81, 0.56, 0.34, 0.22]
      : [1, 0.96, 0.78 + 0.19 * t, 0.88 + 0.09 * drift, 0.67 + 0.22 * t]
    const lean = over ? 0 : 0.69 * drift
    const stride = over ? 0 : t * 1.49
    // Irregular bedding and a wind-cut profile, anchored at the base.
    // Reuse every ring so adjoining layers cannot open a crack.
    const ring = (layer: number) =>
      Array.from({ length: 8 }, (_, k) => {
        const angle = ((k - 0.5) * Math.PI) / 4
        const radius = r * levels[layer] * (1 + 0.095 * Math.sin(phase + k * 2.1 + layer))
        const face = offset - sign * radius * Math.cos(angle) + (lean * layer) / 4
        const depth = radius * Math.sin(angle) + stride
        const height = layer === 0 ? ground - y - 3 : (high * layer) / 4 + 0.51 * Math.sin(phase + angle + layer * 0.47)
        return at(face, height, depth)
      })
    let lower = ring(0)
    for (let i = 1; i <= 4; i++) {
      const upper = ring(i)
      for (let k = 0; k < 8; k++) {
        const l = (k + 1) % 8
        const face = [lower[k], lower[l], upper[l], upper[k]]
        if (spires && i === 2 && k === 0 && t > -0.32) {
          // Cut into the rock face. The sun catches the reveals from
          // opposite directions on either side of the road.
          const inset = face.map((p, n): Vec => {
            const q = face[(n + 2) % 4]
            return [0.74 * p[0] + 0.26 * q[0], 0.74 * p[1] + 0.26 * q[1], 0.74 * p[2] + 0.26 * q[2]]
          })
          const normal = at(0.46 * sign, 0)
          const centre = at(0, 0)
          const back = inset.map(([u, h, v]): Vec => [u + normal[0] - centre[0], h, v + normal[2] - centre[2]])
          for (let m = 0; m < 4; m++) {
            const n = (m + 1) % 4
            g.tri(face[m], face[n], inset[n], layers[1])
            g.tri(face[m], inset[n], inset[m], layers[1])
            g.tri(inset[m], inset[n], back[n], layers[0])
            g.tri(inset[m], back[n], back[m], layers[0])
          }
          g.tri(back[0], back[1], back[2], '#432b37')
          g.tri(back[0], back[2], back[3], '#432b37')
        } else {
          g.tri(face[0], face[1], face[2], layers[i - 1])
          g.tri(face[0], face[2], face[3], layers[i - 1])
        }
      }
      lower = upper
    }
    const crown = at(offset + lean, high + 0.32, stride)
    for (let i = 0; i < 8; i++) g.tri(lower[i], lower[(i + 1) % 8], crown, layers[3])
    if (spires) {
      g.rings(
        crown[0],
        crown[1] - 0.92,
        crown[2],
        [
          [0, 0.78],
          [0.57, 1.42],
          [1.97, 0.24],
          [2.12, 0],
        ],
        '#965a45',
        7,
      )
    } else if (!over) {
      // Smaller fragments at the foot break the line of cliff faces.
      const toe = at(offset - sign * r * 0.56, 0, stride + 1.93)
      const floor = g.ground(toe[0], toe[2])
      if (Math.abs(floor - y) < 4) g.oval(toe[0], floor + 0.39, toe[2], 1.27, 1.21, 0.86, layers[1], 6)
    }
    if (desert && over) {
      for (let i = -1; i <= 1; i++) {
        const [u, h, v] = at(width * sign, 0, i * 1.63)
        const floor = Math.min(h, g.ground(u, v))
        g.rings(
          u,
          h,
          v,
          [
            [floor - h - 1, 0.84],
            [1, 0.84],
            [1.2, 0.62],
            [10.61, 0.54],
            [10.87, 0.81],
            [11.3, 0.81],
          ],
          layers[3],
        )
      }
    }
    g.footprint(x, z, r)
  }
  if (over && supports === 2) {
    vault(g, at, width + 1.9, 5.9, 5.9, 1.68, layers, false, desert ? 0.06 : 0.55)
    if (desert) {
      g.bar(at(-width - 2, 11.43), at(width + 2, 11.43), 4.83, layers[2], 0.9)
      g.bar(at(-width - 2.3, 12.12), at(width + 2.3, 12.12), 5.24, layers[3], 0.46)
      for (const sign of both) {
        g.bar(at(sign * (width + 2), 12.43), at(0, 15.3), 4.39, layers[1], 0.81)
        g.tri(at(sign * (width + 2), 12.17), at(0, 12.17), at(0, 15.29), layers[2])
      }
    }
  }
}

export function regionalArch(g: Stage, point: Section, safe: Clear, half: number, j: number, variation: number) {
  const at = frame(point)
  if (!safe(half, 1.66) || !safe(-half, 1.66)) return false
  switch (g.site.region) {
    case 'mexico':
      if (j % 4 === 0) sunGate(g, at, half, j)
      else if (j % 2 === 0) {
        for (const sign of both) g.bar(at(sign * half, -2), at(sign * half, 8.91), 0.22, ink)
        paperFlags(g, at, half, j)
      }
      break
    case 'dales':
    case 'tuscany':
    case 'provence':
      arcades(g, at, half, j, variation)
      break
    default:
      canyon(g, at, safe, half, j)
  }
  return true
}
