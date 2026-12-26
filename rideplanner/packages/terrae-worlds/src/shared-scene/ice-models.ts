import { Color, type BufferGeometry } from 'three'
import { seeded } from '@terrae/engine/scene-kit'
import { model, type Point } from './frontier-models'

const CREVASSE = '#7fc0e0'
const BLUE = ['#b4dcee', '#c6e7f4', '#d8f0f9', '#e6f6fc']
const SNOW = '#f3faff'

// One leaning block of a broken ice front. The foot sits below the ground
// and is darkest there, where the light has travelled furthest through ice.
type Sink = { tri(a: Point, b: Point, c: Point, colour: string): void }

function block(m: Sink, rand: () => number, x: number, z: number, r: number, h: number, flat = 0) {
  const sides = 5 + Math.floor(rand() * 2)
  const turn = rand() * 6.28
  const leanX = (rand() - 0.5) * 0.34 * h
  const leanZ = (rand() - 0.5) * 0.24 * h
  const tilt = rand() * 6.28
  const wobble = Array.from({ length: sides }, () => 0.78 + rand() * 0.4)
  const ring = (y: number, k: number, t: number, slant = 0): Point[] =>
    wobble.map((q, i) => {
      const a = turn + (i * 6.2832) / sides
      return [x + Math.cos(a) * r * q * k + leanX * t, y + slant * Math.cos(a - tilt), z + Math.sin(a) * r * q * k * 0.86 + leanZ * t]
    })
  const slant = h * (0.13 - 0.08 * flat)
  const foot = ring(-0.45, 1.16, 0)
  const waist = ring(h * 0.3, 1, 0.3, slant * 0.4)
  const shoulder = ring(h * 0.84, 0.82 + 0.1 * flat, 0.84, slant)
  const crown = ring(h * 0.93, 0.6 + 0.2 * flat, 0.95, slant)
  const sheer = Math.floor(rand() * sides)
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides
    const face = i === sheer ? CREVASSE : BLUE[(i * 3 + sheer) % 3]
    m.tri(foot[i], waist[i], waist[j], face === CREVASSE ? '#5ba6cf' : '#93c9e3')
    m.tri(foot[i], waist[j], foot[j], face === CREVASSE ? '#5ba6cf' : '#93c9e3')
    // Split each wall along its diagonal into two tones.
    m.tri(waist[i], shoulder[i], shoulder[j], face === CREVASSE ? '#98cfe8' : BLUE[(i + sheer) % 2 + 2])
    m.tri(waist[i], shoulder[j], waist[j], face)
    m.tri(shoulder[i], crown[i], crown[j], SNOW)
    m.tri(shoulder[i], crown[j], shoulder[j], '#dff1fb')
  }
  const cx = crown.reduce((s, p) => s + p[0], 0) / sides
  const cy = crown.reduce((s, p) => s + p[1], 0) / sides + h * 0.035
  const cz = crown.reduce((s, p) => s + p[2], 0) / sides
  for (let i = 0; i < sides; i++) m.tri(crown[i], [cx, cy, cz], crown[(i + 1) % sides], SNOW)
}

// The same unit footprint as the crag: about one metre each way from the pivot.
function serac(seed: number) {
  const m = model()
  const rand = seeded(seed)
  block(m, rand, 0.06, -0.04, 0.46, 0.96)
  block(m, rand, -0.5, 0.1, 0.38, 0.66)
  block(m, rand, 0.56, 0.14, 0.36, 0.78)
  block(m, rand, 0.18, 0.44, 0.3, 0.44)
  block(m, rand, -0.24, -0.42, 0.33, 0.54)
  block(m, rand, 0.74, -0.36, 0.25, 0.32)
  return m.finish()
}

function floe() {
  const m = model()
  const rand = seeded(77)
  block(m, rand, 0, 0, 0.72, 0.62, 1)
  block(m, rand, 0.58, 0.24, 0.4, 0.94)
  block(m, rand, -0.62, -0.16, 0.38, 0.3, 1)
  return m.finish()
}

// The canyon walls stand over the rider, so their foot stays as pale as the face.
const FACE: Record<string, string> = { '#5ba6cf': '#8cc8e4', '#93c9e3': '#b0dbee' }

// A block built straight into a scene, in metres. `sink` is how far the foot
// reaches below `base`, so it stays buried on a slope.
export function iceBlock(g: Sink, seed: number, x: number, base: number, z: number, r: number, h: number, sink: number) {
  const put = ([a, b, c]: Point): Point => [x + a * h, base + (b < 0 ? (b / 0.45) * sink : b * h), z + c * h]
  block({ tri: (a, b, c, colour) => g.tri(put(a), put(b), put(c), FACE[colour] ?? colour) }, seeded(seed), 0, 0, r / h, 1)
}

// Ice scatters light through its own body. Lift the pigment of the vault
// toward that glow, so its shaded walls stay pale instead of cobalt.
export const thaw = (geo: BufferGeometry) => repaint(geo, '#d3edf8', 0.62)

// Sunlit Patagonian granite is a pale, warm grey rather than violet.
export const weather = (geo: BufferGeometry) => repaint(geo, '#b7a598', 0.7)

function repaint(geo: BufferGeometry, colour: string, amount: number) {
  const c = geo.getAttribute('color')
  const glow = new Color(colour)
  const ink = new Color()
  for (let i = 0; i < c.count; i++) {
    ink.fromBufferAttribute(c, i).lerp(glow, amount)
    c.setXYZ(i, ink.r, ink.g, ink.b)
  }
  return geo
}

export const ICE_MODELS = {
  serac: () => serac(191),
  'serac-block': () => serac(4021),
  floe,
}
