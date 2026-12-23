import { model, type Point } from './frontier-models'

// X follows the façade, +Z faces the street. Each building, including
// the recessed colours of the openings, goes into one instanced draw.
function masonry() {
  const { tri, shell, finish } = model()
  const lime = '#efdcb2',
    shadow = '#443d42',
    slate = '#4d5364'
  const ring = (x: number, y: number, z: number, width: number, depth: number): Point[] => [
    [x - width / 2, y, z - depth / 2],
    [x + width / 2, y, z - depth / 2],
    [x + width / 2, y, z + depth / 2],
    [x - width / 2, y, z + depth / 2],
  ]
  function cap(r: Point[], colour: string) {
    tri(r[0], r[3], r[2], colour)
    tri(r[0], r[2], r[1], colour)
  }
  function block(x: number, y: number, z: number, w: number, h: number, d: number, colour: string) {
    const top = ring(x, y + h, z, w, d)
    shell(ring(x, y, z, w, d), top, colour)
    cap(top, colour)
  }
  function roof(x: number, y: number, z: number, w: number, h: number, d: number, colour: string) {
    const [a, b, c, e] = ring(x, y, z, w, d)
    const length = Math.max(0, w / 2 - d * 0.32)
    const left: Point = [x - length, y + h, z],
      right: Point = [x + length, y + h, z]
    tri(a, left, b, colour)
    tri(b, left, right, colour)
    tri(b, right, c, colour)
    tri(c, right, e, colour)
    tri(e, right, left, colour)
    tri(e, left, a, colour)
  }
  function hall(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tile: string,
    bays: number,
    plaster = '#e1cca7',
  ) {
    block(x, y, z, w, h, d, plaster)
    block(x, y + h - 0.38, z, w + 0.45, 0.39, d + 0.45, shadow)
    roof(x, y + h, z, w + 0.85, d * 0.44, d + 0.84, tile)
    for (const dir of [-1, 1])
      for (let i = 0; i < bays; i++) {
        const px = x + w * ((i + 0.5) / bays - 0.5)
        const pz = z + dir * (d / 2 + 0.04)
        block(px, y + h - 3, pz, 1.08, 1.96, 0.14, shadow)
        block(px, y + h - 3.18, pz, 1.42, 0.19, 0.3, lime)
        if (h > 8) block(px, y + h - 6.95, pz, 1.08, 2.1, 0.14, shadow)
      }
  }
  return { tri, block, hall, roof, finish, lime, shadow, slate }
}

function wineHouse(town: boolean) {
  const { block, hall, finish, lime, slate, shadow, roof } = masonry()
  const h = town ? 10.7 : 7.3
  const shutters = town ? '#745041' : '#406564'
  hall(0, -2, 0, 10.8, h + 2, 8.2, town ? slate : '#974728', 3, '#ffffff')
  block(3, h + 0.5, -0.4, 1, 3, 1.1, '#c8af90')
  block(3, h + 3.36, -0.4, 1.28, 0.32, 1.32, '#80533d')
  block(0, -1.7, 0, 10.94, 2.18, 8.33, '#ae9983')
  for (const dir of [-1, 1]) {
    for (const z of [-2, 1.4]) {
      block(5.41 * dir, h - 3, z, 0.12, 1.94, 1.12, shadow)
      block(5.44 * dir, h - 3.18, z, 0.24, 0.21, 1.57, '#b79f83')
    }
    block(5.42 * dir, 1.2, 0, 0.14, 1.48, 1.03, shadow)
    if (town) {
      block(2.9 * dir, h, 3, 1.6, 1.37, 1.8, lime)
      block(2.9 * dir, h + 0.17, 3.91, 0.94, 1, 0.12, shadow)
      roof(2.9 * dir, h + 1.37, 3, 2, 0.81, 2, slate)
    }
  }
  for (const x of [-3.6, 0, 3.6]) {
    for (const side of [-1, 1]) block(x + 0.88 * side, h - 3.06, 4.2, 0.51, 2.02, 0.16, shutters)
    block(x, h - 2.15, 4.22, 1.09, 0.1, 0.09, '#c1ad8a')
    block(x, h - 3.03, 4.22, 0.08, 2, 0.09, '#c1ad8a')
  }
  if (town) {
    block(0, -1.4, 4.21, 1.92, 4.6, 0.33, '#564038')
    block(0, 3.2, 4.21, 2.5, 0.4, 0.7, '#b69c7e')
    for (const x of [-3.6, 3.6]) {
      block(x, 0.92, 4.17, 2, 1.92, 0.17, '#41494e')
      block(x, 0.67, 4.25, 2.4, 0.33, 0.6, '#a85b40')
      block(x, 1, 4.34, 2.32, 0.42, 0.49, '#617839')
    }
    return finish()
  }
  // Arched porte de cave and the stone lintel above it.
  block(0, -0.8, 4.22, 2.8, 3.1, 0.16, '#643c30')
  for (let i = -3; i <= 3; i++) {
    const arch = Math.sqrt(1.96 - (0.4 * i) ** 2)
    block(0.4 * i, 2.27, 4.22, 0.4, arch, 0.16, '#643c30')
    block(0.4 * i, 2.27 + arch, 4.22, 0.41, 0.26, 0.23, lime)
  }
  block(0, -0.8, 4.32, 0.11, 4.33, 0.12, '#462c25')
  for (const x of [-1.57, 1.57]) block(x, -0.81, 4.2, 0.33, 3.58, 0.35, '#c9b396')
  for (const x of [-0.79, 0.79]) for (const y of [0.7, 2.3]) block(x, y, 4.32, 0.98, 0.14, 0.12, shadow)
  return finish()
}

// The two forts share limestone scarp walls. Belin sits on a narrow
// rock spur, Saint-André spreads around a chapel and a pair of barracks.
function fort(belin: boolean) {
  const { tri, block, hall, roof, finish, lime, shadow, slate } = masonry()
  const wall = (x: number, z: number, width: number, depth: number, h: number) => {
    const outline = [
      [-0.5, -0.35],
      [-0.32, -0.5],
      [0.32, -0.5],
      [0.5, -0.35],
      [0.5, 0.32],
      [0.27, 0.5],
      [-0.27, 0.5],
      [-0.5, 0.32],
    ]
    const course = (i: number, y: number, flare: number): Point => {
      const [u, v] = outline[i % outline.length]
      return [x + u * (width + flare), y, z + v * (depth + flare)]
    }
    for (let i = 0; i < outline.length; i++) {
      const strip = (a: number, b: number, u: number, v: number, ink: string) => {
        tri(course(i, a, u), course(i, b, v), course(i + 1, b, v), ink)
        tri(course(i, a, u), course(i + 1, b, v), course(i + 1, a, u), ink)
      }
      strip(-24, 0, 8, 2, '#907c69')
      strip(0, h - 2, 2, 0, i % 3 ? '#c1ab8d' : '#ccb79c')
      strip(h - 2, h - 1.6, 0, 0.45, lime)
      strip(h - 1.6, h, 0.45, 0.45, '#b49d84')
      tri([x, h, z], course(i + 1, h, 0.45), course(i, h, 0.45), '#838247')
    }
    for (const side of [-1, 1])
      for (let i = -2; i <= 2; i++) {
        block(x + i * width * 0.09, h - 1.35, z + side * (depth / 2 + 0.23), 1.25, 1.04, 0.18, shadow)
        block(x + side * (width / 2 + 0.23), h - 1.35, z + i * depth * 0.11, 0.18, 1.04, 1.25, shadow)
      }
  }
  if (belin) {
    wall(0, -12, 43, 60, 14)
    wall(0, 21, 32, 28, 8)
    hall(0, 14, -9, 34, 10, 14, slate, 8)
    hall(0, 8, 21, 21, 5, 8, '#97664b', 5)
  } else {
    wall(0, -6, 72, 48, 11)
    for (const side of [-1, 1]) {
      wall(30 * side, 15, 20, 22, 12)
      hall(19 * side, 11, -8, 24, 9, 13, '#9b5337', 6)
    }
    block(0, 11, 11, 10, 13, 10, lime)
    for (const x of [-2, 2]) block(x, 18, 16, 1.55, 3.8, 0.24, shadow)
    roof(0, 24, 11, 11, 10, 11, slate)
    block(0, 10, 18.1, 5, 6, 0.5, shadow)
    block(0, 0, 18, 6, 9, 1, shadow)
  }
  const x = belin ? 16 : -30
  const y = belin ? 14 : 12
  const z = belin ? 5 : 17
  block(x, y, z, 0.32, 17, 0.32, slate)
  for (const [i, c] of ['#264d93', '#fffaea', '#d74232'].entries())
    block(x + 1.1 + 2.2 * i, y + 12.8, z, 2.2, 4, 0.21, c)
  return finish()
}

function donjon() {
  const { block, finish, shadow } = masonry()
  // Two surviving walls with a broken crown and a high window.
  block(0, -5, 3.7, 10, 15, 2.6, '#b7a080')
  block(4, -5, 0, 2, 18, 8, '#ad9879')
  block(-3, -5, -0.9, 2, 10, 8, '#957d63')
  block(-3.1, 10, 3.7, 3.8, 4.7, 2.6, '#b7a080')
  block(2.7, 10, 3.7, 4.6, 5.6, 2.6, '#b7a080')
  block(0, 12.6, 3.7, 3, 1.9, 2.62, '#c5b194')
  for (let i = 0; i < 24; i++) {
    const x = ((i * 3.7) % 9) - 4.5
    block(x, 1 + ((i * 3.1) % 8), 5, 0.86, 0.46, 0.14, i % 3 ? '#d3bda1' : '#8c7c6c')
  }
  for (const y of [2, 8]) {
    block(-5, y, 3.65, 0.14, 2, 0.76, shadow)
    block(5, y, 1, 0.14, 2, 0.76, shadow)
  }
  for (let i = 0; i < 8; i++) {
    block(-4.6, 1.6 * i, 4.6, 1.26, 0.71, 1.18, '#d7c6a9')
    block(4.5, 1.6 * i, 4.6, 1.5, 0.75, 1.24, '#d7c6a9')
  }
  return finish()
}

function saline() {
  const { block, hall, finish } = masonry()
  hall(0, -1.2, 0, 40, 9, 14, '#954732', 11)
  block(12, 7, -2, 2.6, 16, 2.6, '#a5654c')
  block(12, 22, -2, 3.1, 1.1, 3.1, '#744837')
  block(-3, 12, 0, 23, 1.8, 2.1, '#614436')
  block(-3, 13.8, 0, 24, 0.4, 2.7, '#ba6b42')
  return finish()
}

function poupetCross() {
  const { block, finish, lime, slate } = masonry()
  block(0, -1, 0, 3.7, 1.5, 3.7, '#a39583')
  block(0, 0.5, 0, 2.6, 0.48, 2.6, lime)
  block(0, 0.98, 0, 1.35, 1.22, 1.35, '#c7b394')
  block(0, 2.2, 0, 0.34, 7, 0.35, slate)
  block(0, 7, 0, 4, 0.38, 0.38, slate)
  return finish()
}

// Six metres of trellis. Only the leaves take the seasonal tint. At
// distance keep the line of the row and omit the stakes and stocks.
export function harvestVines() { return savagnin('fruit', true) }

function savagnin(stage: 'distant' | 'fruit' | 'leaf' | 'bare', harvest = false) {
  const { tri, block, finish } = masonry()
  const leaves = '#ffffff'
  if (stage === 'distant') {
    for (const side of [-1, 1]) {
      const x = 3 * side, z = 0.53 * side
      const a: Point = [x, 0.54, 0], b: Point = [x, 1.21, z]
      const c: Point = [x, 1.65, 0], d: Point = [x, 1.21, -z]
      tri(a, d, b, leaves)
      tri(b, d, c, leaves)
      tri(a, b, [-x, 1.21, z], leaves)
      tri(a, [-x, 1.21, z], [-x, 0.54, 0], leaves)
      tri(b, c, [-x, 1.65, 0], leaves)
      tri(b, [-x, 1.65, 0], [-x, 1.21, z], leaves)
    }
  } else {
    block(-2.95, -0.52, 0, 0.13, 2.38, 0.13, '#95603a')
    block(0, 0.73, 0, 6, 0.035, 0.035, '#625349')
    if (stage === 'bare') block(0, 1.37, 0, 6, 0.025, 0.025, '#625349')
    for (let i = 0; i < 4; i++) {
      const x = i * 1.5 - 2.25
      const side = i % 2 ? 1 : -1
      const tip: Point = [x + 0.17 * side, [1.71, 1.59, 1.75, 1.66][i], 0.11 * side]
      block(x, -0.5, 0, 0.09, 1.42, 0.1, '#533920')
      if (stage === 'bare') continue
      const ring: Point[] = [], skirt: Point[] = []
      for (let j = 0; j < 6; j++) {
        const a = (2 * j * Math.PI) / 6 + i * 2.3
        ring.push([x + 0.89 * Math.cos(a), tip[1] - 0.34 + 0.15 * Math.sin(4 * a), 0.61 * Math.sin(a)])
        skirt.push([x + 0.71 * Math.cos(a + 0.22), 0.73 + 0.24 * Math.cos(5 * a), 0.38 * Math.sin(a + 0.22)])
      }
      for (let j = 0; j < ring.length; j++) {
        const k = (j + 1) % ring.length
        tri(ring[j], tip, ring[k], leaves)
        tri(skirt[j], ring[j], ring[k], leaves)
        tri(skirt[j], ring[k], skirt[k], leaves)
      }
      if (harvest) {
        // Pale new shoots along the sunlit edge, with darker leaves below the wire.
        for (const sign of [-1, 1]) {
          const a: Point = [x - .32, 1.24, sign * .47]
          const b: Point = [x + .29, 1.29, sign * .49]
          const c: Point = [x + .17, .87, sign * .69]
          tri(sign > 0 ? b : a, sign > 0 ? a : b, c, '#476125')
          const shoot: Point = [x - .18, tip[1] + .1, sign * .34]
          tri(sign > 0 ? a : b, sign > 0 ? b : a, shoot, i % 2 ? '#829c39' : '#94aa42')
        }
      }
      if (stage === 'fruit') {
        const bunch: Point = [x, 0.44, 0.42 * side]
        const a: Point = [x - 0.13, 0.93, 0.29 * side]
        const b: Point = [x + 0.14, 0.93, 0.29 * side]
        const c: Point = [x, 0.77, 0.54 * side]
        tri(bunch, side > 0 ? b : a, c, '#bec048')
        tri(bunch, c, side > 0 ? a : b, '#e2c34d')
        tri(c, side > 0 ? b : a, side > 0 ? a : b, '#bdc657')
      }
    }
  }
  // Diffuse sky light on the leaf clusters, with a darker skirt below.
  const geo = finish()
  const n = geo.getAttribute('normal'), colours = geo.getAttribute('color')
  for (let i = 0; i < n.count; i++) {
    if (colours.getX(i) === 1) n.setXYZ(i, 0.39 * n.getX(i), 0.71 + 0.47 * n.getY(i), 0.39 * n.getZ(i))
  }
  geo.normalizeNormals()
  return geo
}

export const VINE_MODELS = {
  savagnin: () => savagnin('fruit'),
  'savagnin-leaf': () => savagnin('leaf'),
  'savagnin-bare': () => savagnin('bare'),
  'savagnin-far': () => savagnin('distant'),
}

function vineyardHut() {
  const { block, roof, finish, lime, shadow } = masonry()
  block(0, -1.6, 0, 5, 4.65, 4.4, '#ceb28d')
  roof(0, 3.05, 0, 5.75, 1.95, 5.18, '#984a2b')
  block(0, 2.94, 0, 5.52, 0.11, 4.99, shadow)
  block(-0.65, -0.5, 2.21, 1.38, 2.77, 0.12, '#5e4034')
  block(-0.65, 2.27, 2.24, 1.84, 0.25, 0.3, lime)
  block(1.25, 1.42, 2.21, 0.7, 0.85, 0.1, shadow)
  block(1.25, 1.28, 2.26, 0.99, 0.16, 0.26, lime)
  for (const x of [-2.49, 2.49]) {
    block(x, 1.45, 0, 0.09, 0.55, 0.75, shadow)
    for (let i = 0; i < 5; i++) block(x * 0.93, i * 0.6, 2.05, 0.5, 0.27, 0.44, lime)
  }
  return finish()
}

export const REVERMONT_MODELS = {
  'cabane-vigneronne': vineyardHut,
  'fort-belin': () => fort(true),
  'fort-saint-andre': () => fort(false),
  'maison-vigneronne': () => wineHouse(false),
  'maison-comtoise': () => wineHouse(true),
  'donjon-chalon': donjon,
  'grande-saline': saline,
  'croix-du-poupet': poupetCross,
}
