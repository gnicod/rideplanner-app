import { masonry } from './highland-models'
import type { Point } from './frontier-models'

type Mason = ReturnType<typeof masonry>
const WOOD = '#6e3728'
const RED = '#b22b1d'
const GOLD = '#f1b347'
const TILE = '#344052'

// Circle courses from the bottom up, with matching facets between tiers.
function turned(m: Mason, x: number, z: number, rows: [number, number, string][], sides = 10) {
  let prev: Point[] = []
  for (const [y, r, ink] of rows) {
    const next: Point[] = Array.from({ length: sides }, (_, j) => {
      const a = j * Math.PI * 2 / sides
      return [x + r * Math.cos(a), y, z + r * Math.sin(a)]
    })
    if (prev.length) m.shell(prev, next, ink)
    prev = next
  }
  for (let j = 0; j < sides; j++) m.tri(prev[j], [x, prev[j][1], z], prev[(j + 1) % sides], rows.at(-1)![2])
}

function lantern(m: Mason, x: number, y: number, z: number) {
  turned(m, x, z, [[y - .98, .07, GOLD], [y - .59, .08, GOLD], [y - .46, .22, GOLD],
    [y - .26, .43, '#d42f17'], [y + .24, .45, '#ff4220'], [y + .48, .23, '#ed3017'], [y + .59, .2, GOLD]], 7)
}

function lamp() {
  const m = masonry()
  m.block(0, -1, 0, .21, 5.68, .21, RED)
  m.block(0, -.55, 0, .54, 1.16, .54, '#6d6561')
  m.block(0, 4.27, 0, 2.4, .22, .29, GOLD)
  for (const sign of [-1, 1]) lantern(m, sign * .85, 3.65, 0)
  return m.finish()
}

// Timber gables with a deep overhang. The region chooses its own pitch,
// trim and footing. The gables face down the road along local X.
function gable(m: Mason, x: number, y: number, z: number, w: number, d: number, h: number, roof: string, end: string) {
  const peak = (sign: number): Point => [x + sign * w, y + h, z]
  const eave = (sign: number, side: number): Point => [x + sign * w, y, z + side * d]
  for (const sign of [-1, 1]) {
    m.quad(eave(-sign, sign), eave(sign, sign), peak(sign), peak(-sign), roof)
    m.tri(eave(sign, sign), eave(sign, -sign), peak(sign), end)
    m.block(x, y - .12, z + sign*d, w*2, .22, .21, end)
  }
  m.block(x, y + h, z, 2*w + .3, .18, .24, roof)
}

function steeple(m: Mason, x: number, y: number, w: number, h: number, ink: string) {
  m.block(x, y, 0, w, h, w, ink, .04)
  m.block(x, y + h - .18, 0, .14, 1.53, .14, '#5e3823')
  m.block(x, y + h + .73, 0, .17, .15, .95, '#5e3823')
}

function redChapel() {
  const m = masonry()
  const roof = '#b52718'
  const trim = '#faf3d8'
  m.block(0, -4.5, 0, 8, 5, 5.94, '#5e5552')
  m.block(0, .44, 0, 7.98, 3.35, 5.8, trim)
  gable(m, 0, 3.72, 0, 4.34, 3.36, 2.75, roof, trim)
  for (const side of [-1, 1]) {
    for (const u of [-2, 0, 2]) {
      m.block(u, 1.56, side * 2.9, .73, 1.73, .21, '#304554')
      const colour = u === 0 ? '#94331e' : '#2c4050'
      m.block(4 * side, u === 0 ? .43 : 1.41, u, .21, u === 0 ? 2.55 : 1.5, 1.21, '#fff3d4')
      m.block(4.09 * side, u === 0 ? .43 : 1.53, u, .14, u === 0 ? 2.44 : 1.24, .98, colour)
    }
    m.block(4.36 * side, 4, 0, .11, 1.27, .99, '#6dabb6')
  }
  m.block(-2.87, 5.3, 0, 2.35, 5.75, 2.4, trim)
  for (const side of [-1, 1]) {
    m.block(-2.87 + side*1.18, 8.37, 0, .13, 1.72, 1.04, '#473137')
    m.block(-2.87, 8.37, side*1.21, 1.08, 1.72, .12, '#473137')
  }
  steeple(m, -2.87, 11, 3.4, 5.6, roof)
  return m.finish()
}

// A timber railway crossing on rock piers, with the bottom chord
// deliberately above the chase camera and the rider's head.
function trestle() {
  const m = masonry()
  for (const x of [-27, -17, -8, 8, 17, 27]) {
    m.block(x, -12, 0, 2.64, 21, 5.6, '#7b6e63', .67)
    m.block(x, 8.56, 0, 3.28, .76, 5.77, WOOD)
  }
  m.block(0, 9.16, 0, 68, 1, 5.2, '#4d3023')
  for (const z of [-2.4, 2.4]) {
    m.block(0, 13.2, z, 67, .47, .41, WOOD)
    for (let i = -10; i <= 10; i++) {
      const x = i * 3.21
      m.block(x, 10.1, z, .29, 3.3, .36, '#986039')
      const a = i % 2 ? 10 : 13
      const b = i % 2 ? 13 : 10
      const l: Point = [x, a, z], r: Point = [x+3.19, b, z]
      const u: Point = [x, a+.56, z], v: Point = [x+3.19, b+.56, z]
      m.quad(l, r, v, u, WOOD)
      m.quad(l, u, v, r, WOOD)
    }
  }
  return m.finish()
}

function observatory() {
  const m = masonry()
  turned(m, 0, 0, [[-7, 8, TILE], [1, 8, '#8a6451'], [9, 7.81, '#f3ded0'], [10, 8.22, '#645356'],
    [11, 8.21, '#a7b3b0'], [14, 7.36, '#e2e5df'], [16.4, 5.56, '#e6eceb'], [18.4, 2.5, '#fff5db'], [18.7, .41, '#b8c5c6']], 20)
  for (const sign of [-1, 1]) {
    m.block(0, 10.5, 5.93 * sign, 2.36, 6.6, 4.56, '#283d4c')
    m.block(0, 16.8, 2.64 * sign, 2.36, 1.64, 3.76, '#283d4c')
    m.block(0, -.2, sign*7.8, 2.25, 4.31, .48, '#863725')
    m.block(sign*7.76, 4.21, 0, .33, 2.07, 3.32, '#284455')
  }
  return m.finish()
}

// Asturian bridge with an ivy-covered parapet.
function stoneSpan() {
  const m = masonry()
  const stone = '#9d8b72'
  const coping = '#dbca9d'
  const w = 2.46
  const crown = 11.6
  const curve = (i: number, z: number, trim = 0): Point => {
    const a = i * Math.PI / 20
    return [(6 + trim) * Math.cos(a), 5 + (5 + trim) * Math.sin(a), z]
  }
  for (let i = 0; i < 20; i++) {
    m.quad(curve(i,-w), curve(i,w), curve(i+1,w), curve(i+1,-w), '#64514a')
    for (const sign of [-1, 1]) {
      const z = sign * w
      const j = sign < 0 ? i : i + 1
      const k = j - sign
      const a = curve(j,z,.89)
      const b = curve(k,z,.89)
      m.quad(curve(j,z), curve(k,z), b, a, i % 2 ? coping : '#bd9872')
      m.quad(a, b, [b[0], crown, z], [a[0], crown, z], stone)
    }
  }
  for (const sign of [-1, 1]) {
    const x = 10 * sign
    m.block(x, -10, 0, 8, 15, w * 2, stone)
    m.block(x, 4.65, 0, 8.53, .68, w * 2 + .75, coping)
    m.block(sign * 10.44, 5, 0, 7.16, crown - 5, 2 * w, stone)
    m.block(sign * 20.45, -12, 0, 13, 23.6, w * 1.87, stone)
  }
  m.block(0, crown, 0, 28.5, .76, w * 2 + .48, coping)
  for (const sign of [-1, 1]) {
    m.block(sign * 20.48, 11.6, 0, 13, .73, w * 2, coping)
    m.block(sign * 13.42, -8, 0, 2.67, 18.9, 6.05, '#827763', .69)
    m.block(sign * 13.42, 10.77, 0, 2.45, .57, 6.42, coping)
    m.block(0, 12.26, sign * 2.33, 54, .69, .52, stone)
    for (let i = -10; i <= 10; i++) {
      m.block(i * 2.6, 12.8, sign * 2.33, 2.51, .29, .69, coping)
      if (Math.abs(i) < 3 || Math.abs(i) === 5) continue
      m.block(i * 2.6, -7, sign * 2.38, 2.38, 16.3, .66, i % 2 ? '#7d8060' : '#69754a')
      m.block(i * 2.6, 9.3, sign * 2.4, 2.35, 1.5, .61, '#7d8c49', .35)
    }
  }
  return m.finish()
}

function banners() {
  const m = masonry()
  for (const sign of [-1, 1]) m.block(6.7 * sign, -3, 0, .17, 12.62, .17, '#865038')
  const colour = ['#e52460','#f39e17','#009696','#9432a9','#db351e','#f2ca29']
  for (let i = 0; i < 16; i++) {
    const a = (i - 8) * .84
    const b = a + .84
    const wire = (x: number) => 7.35 + .045 * x * x
    const y = wire(a), h = wire(b)
    m.block((a+b)/2, (y+h)/2 - .036, 0, .87, .073, .08, '#6d4a39')
    for (const side of [-1, 1]) {
      const left = side < 0 ? a : b
      const right = side < 0 ? b : a
      const ink = colour[i % 6]
      m.quad([left,wire(left),0], [right,wire(right),0], [right,wire(right)-.86,.13], [left,wire(left)-.86,.13], ink)
      for (let j = 0; j < 3; j++) {
        const x = left - side * .28 * j
        m.tri([x,wire(x)-.85,.13], [x-.28*side,wire(x-.28*side)-.85,.13], [x-.14*side,wire(x)-1.12,.18], ink)
      }
    }
  }
  return m.finish()
}

// Jalisco's concentric grass-capped terraces, with a stair on the front.
function roundTemple() {
  const m = masonry()
  for (let i = 0; i < 8; i++) {
    const r = 17 - i * 1.74
    const y = i * 1.45
    turned(m, 0, 0, [[i ? y : -10, r, WOOD], [y + 1.24, r - .34, '#ab724a'], [y + 1.45, r - .42, '#79813c']], 24)
  }
  for (let j = 0; j < 25; j++) m.block(0, -2, 17.1 - j * .58, 4.34, 2.45 + j * .46, .74, '#b38861')
  return m.finish()
}

function kiln() {
  const m = masonry()
  m.block(0, -6, 0, 14, 14, 9.5, '#d98933')
  gable(m, 0, 8, 0, 7.36, 5.34, 2.41, '#b64326', '#e4953b')
  for (const sign of [-1, 1]) {
    turned(m, 4 * sign, 2, [[7, 1.56, WOOD], [19, .87, '#a3472d'], [19.25, 1.13, '#713727'],
      [21, 1.12, '#a44329'], [21.37, 1.27, '#653427']])
    for (let i = -2; i < 3; i++) {
      m.block(i * 2.61, 2.56, sign*4.8, 1.67, 3.52, .35, '#f1c57b')
      m.block(i * 2.61, 2.72, sign*4.93, 1.25, 3.16, .21, '#453f40')
    }
    m.block(sign*7, 0, 0, .17, 5, 4.15, WOOD)
  }
  return m.finish()
}

function bale() {
  const m = masonry()
  turned(m, 0, 0, [[-.14, .92, WOOD], [.24, 1, '#bc7921'], [.98, .97, '#de9e36'], [1.12, .87, '#efd07a']], 11)
  return m.finish()
}

export const SIGHT_MODELS = {
  'stone-span': stoneSpan,
  banners,
  'round-temple': roundTemple,
  kiln,
  bale,
  'red-chapel': redChapel,
  trestle,
  observatory,
  'lantern-post': lamp,
}
