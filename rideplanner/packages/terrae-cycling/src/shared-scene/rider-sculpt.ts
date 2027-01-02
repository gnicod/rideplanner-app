import { rainbowPaint } from './rainbow'
import { BIB_RADIUS } from './rider-fit'
import * as T from 'three'
import { RIDER_PAINT, type RiderEquipment, type RiderSlot } from '../shared/rider-equipment'

type Point = [number, number, number]
type Ring = [height: number, depth: number, width: number, centreX?: number]
type Paint = T.Color | ((row: number, sector: number) => T.Color)
type Palette = Record<
  'bib' | 'skin' | 'jersey' | 'stripe' | 'helmet' | 'comp' | 'sole' | 'shoe' | 'sock' | 'lens',
  T.Color
>

const ink = new T.Color('#152032')
const piping = new T.Color('#e6f4f3')
const slate = new T.Color('#374155')
const rubber = new T.Color('#101624')
const up = new T.Vector3(0, 1, 0)

// Build once in the local coordinates of each animated bone. The flat-shaded
// surfaces use shared vertex normals for a clean, continuous ink silhouette.
class Form {
  private p: number[] = []
  private n: number[] = []
  private c: number[] = []

  add(g: T.BufferGeometry, paint?: Paint, sides = 1) {
    const { position, normal } = g.attributes
    const ix = g.index
    const count = ix?.count ?? position.count
    for (let i = 0; i < count; i++) {
      const v = ix ? ix.getX(i) : i
      const col = typeof paint === 'function' ? paint(Math.floor(i / (6 * sides)), Math.floor(i / 6) % sides) : paint
      this.p.push(position.getX(v), position.getY(v), position.getZ(v))
      this.n.push(normal.getX(v), normal.getY(v), normal.getZ(v))
      if (col) this.c.push(col.r, col.g, col.b)
      else this.c.push(g.attributes.color.getX(v), g.attributes.color.getY(v), g.attributes.color.getZ(v))
    }
    g.dispose()
  }

  surface(rows: number, sides: number, point: (i: number, j: number) => Point, paint: Paint, closed = true) {
    const pos: number[] = [],
      indices: number[] = []
    const stride = closed ? sides : sides + 1
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < stride; j++) {
        pos.push(...point(i, j))
        if (i === rows - 1 || j === sides) continue
        const a = i * stride + j,
          b = i * stride + ((j + 1) % stride)
        indices.push(a, a + stride, b, b, a + stride, b + stride)
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(indices)
    g.computeVertexNormals()
    this.add(g, paint, sides)
  }

  loft(rings: Ring[], paint: Paint, sides = 12) {
    this.surface(
      rings.length,
      sides,
      (i, j) => {
        const [y, rx, rz, x = 0] = rings[i],
          a = (2 * Math.PI * j) / sides
        return [x + rx * Math.cos(a), y, rz * Math.sin(a)]
      },
      paint,
    )
  }

  oval(p: Point, r: Point, color: T.Color, angle = 0, n = 8) {
    this.add(
      new T.SphereGeometry(1, n, Math.max(4, Math.round(n * 0.55)))
        .scale(...r)
        .rotateZ(angle)
        .translate(...p),
      color,
    )
  }

  bar(a: Point, b: Point, r: number, color: T.Color, tip = r, sides = 6) {
    const d = new T.Vector3(...b).sub(new T.Vector3(...a))
    const g = new T.CylinderGeometry(tip, r, d.length(), sides, 1, sides === 6)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, d.normalize()))
    this.add(g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color)
  }

  build() {
    const g = new T.BufferGeometry()
    for (const [key, value] of [
      ['position', this.p],
      ['normal', this.n],
      ['color', this.c],
    ] as const) {
      g.setAttribute(key, new T.Float32BufferAttribute(value, 3))
    }
    return g
  }
}

export function paintPiece(gear: RiderEquipment, slot: RiderSlot, fallback: T.Color) {
  if (gear[slot]?.national) return rainbowPaint(slot, true)
  if (gear[slot]?.rainbow) return rainbowPaint(slot)
  const tone = gear[slot]?.tone
  return tone ? new T.Color(RIDER_PAINT[tone]) : fallback
}

function torso(k: Palette, hip: T.Vector3, shoulder: T.Vector3) {
  const b = new Form()
  const back = shoulder.clone().sub(hip)
  const length = back.length()
  // The cut curves in at the waist, then up over the shoulder blades.
  b.loft(
    [
      [0.012, 0.106, 0.131],
      [0.09, 0.127, 0.148, -0.007],
      [0.16, 0.114, 0.146, -0.004],
      [0.24, 0.104, 0.139],
      [0.292, 0.11, 0.149],
      [0.346, 0.119, 0.161, -0.003],
      [0.455, 0.134, 0.178, -0.008],
      [0.546, 0.135, 0.188, -0.012],
      [0.606, 0.117, 0.198, -0.009],
      [0.651, 0.087, 0.178],
      [0.676, 0.063, 0.112],
      [0.682, 0.045, 0.047],
    ],
    (i, j) => (i === 4 || (i === 6 && (j === 3 || j === 12)) ? k.stripe : k.jersey),
    16,
  )
  b.loft(
    [
      [0.087, 0.13, 0.149, -0.007],
      [0.099, 0.129, 0.15, -0.007],
    ],
    k.stripe,
    16,
  )
  // Three shaped rear pockets, with bound lips and a rear reflector.
  for (const s of [-1, 0, 1]) {
    const f = new Form()
    f.loft(
      [
        [0.108, 0.008, 0.036, -0.129],
        [0.136, 0.022, 0.044, -0.123],
        [0.222, 0.022, 0.044, -0.106],
        [0.233, 0.023, 0.044, -0.105],
        [0.239, 0.014, 0.042, -0.104],
        [0.24, 0.002, 0.003, -0.104],
      ],
      (i) => (i === 2 ? k.stripe : i >= 3 ? ink : k.jersey),
      8,
    )
    b.add(
      f
        .build()
        .rotateY(s * 0.63)
        .translate(0, 0, s * 0.013),
    )
  }
  b.bar([-0.146, 0.135, -0.024], [-0.146, 0.135, 0.024], 0.005, piping)
  // Quarter zip, collar and shoulder caps
  b.bar([0.126, 0.429, 0], [0.122, 0.563, 0], 0.004, ink)
  b.bar([0.122, 0.563, 0], [0.078, 0.657, 0], 0.004, ink)
  b.loft(
    [
      [length - 0.012, 0.079, 0.084],
      [length + 0.025, 0.064, 0.071],
      [length + 0.031, 0.062, 0.07],
      [length + 0.032, 0.045, 0.05],
    ],
    (i) => (i === 1 ? k.stripe : k.jersey),
  )
  for (const s of [-1, 1]) {
    b.oval([0, 0.631, 0.172 * s], [0.073, 0.078, 0.073], k.jersey, 0, 10)
  }
  b.oval([0, 0, 0], [BIB_RADIUS, BIB_RADIUS, 0.158], k.bib, 0, 20)
  b.bar([0, length, 0], [0, length + 0.13, 0], 0.056, k.skin, 0.05, 10)
  return b
    .build()
    .applyQuaternion(new T.Quaternion().setFromUnitVectors(up, back.normalize()))
    .translate(hip.x, hip.y, 0)
}

function arms(k: Palette, gear: RiderEquipment) {
  const glove = paintPiece(gear, 'gloves', slate)
  const cut = gear.gloves?.variant ?? 0
  // The sleeve and elbow have identical local geometry on both sides.
  // Pose them separately, but let the peloton draw both in one batch.
  const a = new Form()
  a.loft(
    [
      [-0.56, 0.058, 0.06],
      [-0.45, 0.071, 0.069],
      [-0.3, 0.064, 0.061],
      [-0.14, 0.06, 0.055],
      [0.07, 0.052, 0.049],
      [0.146, 0.051, 0.048],
      [0.19, 0.049, 0.048],
      [0.21, 0.047, 0.046],
      [0.365, 0.04, 0.039],
      [0.49, 0.041, 0.039],
    ],
    (i) => (i === 4 ? k.stripe : i > 5 ? k.skin : k.jersey),
    10,
  )
  a.oval([0, 0.48, 0], [0.042, 0.135, 0.041], k.skin)
  const upper = a.build()
  return [-1, 1].map((side) => {
    // The thumb, fingers and glove seams are handed.
    const f = new Form()
    const cuff = cut === 2 ? 0.095 : cut === 1 ? 0.2 : 0.28
    f.loft(
      [
        [-0.51, 0.039, 0.037],
        [-0.387, 0.046, 0.043, -0.004],
        [-0.255, 0.047, 0.043, -0.005],
        [-0.054, 0.039, 0.035],
        [cuff, 0.029, 0.028],
        [cuff + 0.036, 0.032, 0.031],
        [0.395, 0.031, 0.031],
        [0.49, 0.038, 0.036],
      ],
      (i) => (i < 4 ? k.skin : i === 4 ? rubber : i === 5 && cut === 1 ? piping : glove),
      10,
    )
    f.oval([0, 0.5, 0], [0.038, 0.169, 0.039], glove)
    f.oval([0.02, 0.512, -side * 0.027], [0.022, 0.114, 0.018], rubber)
    for (let i = 0; i < 4; i++) {
      f.oval(
        [0.021, 0.598 - Math.abs(1.5 - i) * 0.024, side * (i - 1.5) * 0.014],
        [0.021, 0.075, 0.009],
        cut === 2 ? glove : k.skin,
        0,
        6,
      )
    }
    if (cut !== 0)
      for (const y of [0.37, 0.426]) f.bar([-0.013, y, 0.032 * side], [0.015, y - 0.02, 0.032 * side], 0.005, piping)
    return { side, upper, lower: f.build() }
  })
}

// The hip and knee are at y=-.5. The knee and ankle are at +.5.
// Only y is scaled by the joint distance in the existing IK solver.
function legs(k: Palette, gear: RiderEquipment) {
  const thigh = new Form(),
    calf = new Form()
  const sock = paintPiece(gear, 'socks', k.sock),
    variant = gear.socks?.variant ?? 0
  thigh.loft(
    [
      [-0.57, 0.071, 0.073],
      [-0.41, 0.091, 0.085],
      [-0.22, 0.089, 0.084],
      [-0.026, 0.082, 0.075],
      [0.128, 0.07, 0.066],
      [0.158, 0.069, 0.065],
      [0.2, 0.067, 0.064],
      [0.23, 0.065, 0.061],
      [0.342, 0.058, 0.054],
      [0.446, 0.049, 0.047],
      [0.5, 0.047, 0.046],
    ],
    (i, j) => (i === 5 ? k.stripe : i > 6 ? k.skin : (j === 3 || j === 8) && i < 4 ? slate : k.bib),
  )
  thigh.oval([0, 0.482, 0], [0.05, 0.11, 0.047], k.skin, 0, 10)
  const h = [0.16, 0.063, -0.012][variant]
  calf.loft(
    [
      [-0.51, 0.044, 0.042],
      [-0.408, 0.047, 0.044],
      [-0.28, 0.056, 0.05],
      [-0.168, 0.059, 0.054],
      [-0.073, 0.055, 0.05],
      [h, 0.05 - 0.05 * h, 0.049 - 0.05 * h],
      [h + 0.032, 0.05 - 0.05 * h, 0.049 - 0.05 * h],
      [h + 0.065, 0.048 - 0.05 * h, 0.047 - 0.05 * h],
      [h + 0.092, 0.045 - 0.047 * h, 0.045 - 0.047 * h],
      [0.369, 0.033, 0.031],
      [0.458, 0.038, 0.035],
      [0.536, 0.036, 0.034],
    ],
    (i, j) =>
      i < 5
        ? k.skin
        : i === 5 || (variant === 1 && i === 7)
          ? ink
          : variant === 2 && (j === 2 || j === 9) && i >= 7
            ? piping
            : sock,
  )
  return { thigh: thigh.build(), shin: calf.build() }
}

function helmet(h: Form, paint: T.Color, cut: number, detail: number) {
  // End the ribs at a cut-off tail. From the chase camera the back of the
  // helmet shows the dark exhaust ports between the shell and the ribs.
  const ribs = [5, 7, 3][cut]
  const tail = [0.147, 0.129, 0.173][cut]
  const outlet = [0.78, 0.86, 0.57][cut]
  const span = 3.48 / ribs
  const steps = Math.max(7, Math.round(detail * 10))
  function point(i: number, angle: number, rise: number): Point {
    const t = outlet + (Math.PI - 0.004 - outlet) * Math.max(0, i - 2) / (steps - 2)
    const radius = Math.sin(t)
    const x = -Math.cos(t)
    const aft = Math.min(1, Math.max(0, -x / Math.cos(outlet)))
    if (i < 2) {
      // The lower crosspiece joins the ribs across the width of the tail.
      // Keep the slots separate even where the shell turns under the rim.
      const z = 0.62 * Math.sin(angle) + 0.38 * angle / 1.79
      return [
        -0.008 - tail - rise + 0.024 * z * z + (i ? 0 : 0.008),
        (i ? 0.045 : 0.023) - 0.027 * z * z,
        radius * (i ? 0.125 : 0.116) * z,
      ]
    }
    return [
      -0.008 + (x < 0 ? -aft * tail : x * 0.129) + rise * (x - 0.32 * aft) + 0.022 * aft * Math.sin(angle) ** 2,
      0.032 - 0.011 * x + radius * (0.106 + rise) * Math.cos(angle),
      radius * (0.117 + rise) * Math.sin(angle),
    ]
  }
  h.surface(steps + 1, 12, (i, j) => point(i, 1.79 - (3.58 * j) / 12, 0),
    (i) => i === 0 ? slate : rubber, false)
  for (let rib = 0; rib < ribs; rib++) {
    const centre = 1.74 - span * (rib + 0.5)
    h.surface(
      steps + 1,
      4,
      (i, j) => {
        const gap = i < 2 ? 0 : (cut === 2 ? 0.1 : 0.22) * (1 - 0.86 * i / steps)
        const u = [0.5, 0.43, 0, -0.43, -0.5][j]
        const rise = i < 2 ? 0.008 : [-0.004, 0.008, 0.016, 0.008, -0.004][j]
        return point(i, centre + u * span * (1 - 2 * gap), rise)
      },
      (i, j) => {
        if (i === 0) return rib === (ribs - 1) / 2 ? slate : paint
        if (j === 0 || j === 3) return ink
        if (cut === 2 && rib !== 1 && i < steps * 0.33) return slate
        return paint
      },
      false,
    )
  }
  h.bar([-0.108, -0.023, 0], [-0.124, -0.023, 0], 0.021, ink, 0.018, 10)
  h.bar([-0.125, -0.023, 0], [-0.128, -0.023, 0], 0.01, paint)
  for (const s of [-1, 1]) {
    h.bar([-0.105, 0.026, 0.076 * s], [-0.046, -0.034, 0.092 * s], 0.006, ink)
    h.bar([0.035, 0.016, 0.099 * s], [0.004, -0.055, 0.084 * s], 0.006, ink)
    h.bar([-0.046, -0.034, 0.092 * s], [0.004, -0.055, 0.084 * s], 0.006, ink)
    h.bar([0.004, -0.055, 0.084 * s], [0.038, -0.086, 0.034 * s], 0.006, ink)
    h.bar([-0.113, -0.022, 0], [-0.084, -0.014, 0.078 * s], 0.011, slate)
  }
}

// Wrap both temples back to the ears. A separate bridge joins the two
// curved lenses on the split frame. The visor has a deeper, rimless cut.
function eyewear(h: Form, glass: T.Color, lens: number) {
  const split = lens === 1
  const base = glass.r < 0 ? slate : glass
  const shade = base.clone().multiplyScalar(0.52)
  const shine = base.clone().lerp(new T.Color('#c1eeff'), 0.48)
  const glint = base.clone().lerp(piping, 0.82)
  const frame = split ? piping : ink
  const height = [0.041, 0.051, 0.056][lens]
  for (const s of [-1, 1]) {
    h.bar([-0.039, -0.002, 0.097 * s], [0.061, 0.001, 0.1 * s], 0.005, frame)
    h.bar([0.025, 0.001, 0.104 * s], [0.05, 0.001, 0.104 * s], 0.003, glass)
  }
  if (split) h.bar([0.128, 0.002, -0.021], [0.128, 0.002, 0.021], 0.005, frame)
  const segments = split ? 10 : 16
  const levels = [0, 0.077, 0.32, 0.71, 0.83, 0.9, 1]
  for (let side = 0; side < (split ? 2 : 1); side++) {
    h.surface(
      levels.length,
      segments,
      (i, j) => {
        const t = j / segments
        const f = levels[i]
        const corner = Math.max(0, 1 - f * 4) * 0.085 + Math.max(0, f - 0.88) * 0.37
        const u = split
          ? (side ? 1 : -1) * (0.081 + (0.919 - 2 * corner) * (side ? t : 1 - t) + corner)
          : (2 * t - 1) * (1 - corner)
        const a = u * 1.14
        const nose = Math.max(0, 1 - Math.abs(u) * 4.5)
        const brow = 0.01 + 0.004 * Math.cos(a) - 0.003 * nose
        const y = brow - height * (1 - f) * (1 - 0.48 * Math.pow(Math.abs(u), 3) - (split ? 0.1 : 0.4) * nose)
        return [0.019 + 0.111 * Math.cos(a) + y * 0.2, y, 0.11 * Math.sin(a)]
      },
      (i, j) => {
        if (i === 5 || (split && (i === 0 || !j || j === segments - 1))) return frame
        if (i === 3 && j === (split ? 6 : 11)) return glint
        if (i === 4 || (i === 3 && (j === 2 || j === segments - 4))) return shine
        return i < 2 && glass.r >= 0 ? shade : glass
      },
      false,
    )
  }
}

function head(k: Palette, gear: RiderEquipment, detail: number) {
  const h = new Form()
  // Chin, cheekbones, temples and hair at the nape, all on the neck pivot.
  h.loft(
    [
      [-0.089, 0.007, 0.009, 0.073],
      [-0.083, 0.038, 0.04, 0.058],
      [-0.067, 0.071, 0.061, 0.035],
      [-0.043, 0.093, 0.081, 0.013],
      [-0.006, 0.102, 0.091],
      [0.051, 0.095, 0.089],
      [0.083, 0.072, 0.062],
    ],
    k.skin,
    14,
  )
  h.loft(
    [
      [-0.039, 0.005, 0.009, 0.108],
      [-0.034, 0.014, 0.014, 0.109],
      [-0.023, 0.015, 0.013, 0.11],
      [-0.006, 0.009, 0.008, 0.103],
    ],
    k.skin,
    8,
  )
  h.bar([0.108, -0.052, -0.014], [0.108, -0.052, 0.014], 0.0018, new T.Color('#a15c4e'))
  h.oval([-0.067, 0.005, 0], [0.045, 0.059, 0.084], new T.Color('#523739'), 0, 10)
  for (const s of [-1, 1]) h.oval([-0.019, -0.02, 0.088 * s], [0.016, 0.025, 0.013], k.skin)
  eyewear(h, k.lens, gear.glasses?.variant ?? 0)
  helmet(h, k.helmet, gear.helmet?.variant ?? 0, detail)
  return h.build().translate(0.032, 0.05, 0)
}

function shoe(k: Palette, gear: RiderEquipment) {
  const f = new Form()
  const cut = gear.shoes?.variant ?? 0,
    upper = paintPiece(gear, 'shoes', k.shoe)
  const accent = upper.r < 0 ? ink : upper.clone().lerp(ink, 0.52)
  // Keep the crank spindle at (.01,-.018,0) and the ankle at (-.059,.066,0).
  f.add(new T.BoxGeometry(0.078, 0.016, 0.068).translate(0.01, -0.018, 0), k.comp)
  f.add(new T.BoxGeometry(0.055, 0.014, 0.054).translate(0.01, -0.005, 0), k.sole)
  f.loft(
    [
      [-0.002, 0.005, 0.003, 0.018],
      [0, 0.124, 0.044, 0.019],
      [0.01, 0.131, 0.05, 0.021],
      [0.019, 0.132, 0.052, 0.022],
      [0.036, 0.126, 0.051, 0.017],
      [0.045, 0.112, 0.049, 0.008],
      [0.055, 0.08, 0.046, -0.02],
      [0.068, 0.057, 0.044, -0.046],
      [0.082, 0.041, 0.039, -0.062],
      [0.083, 0.03, 0.031, -0.062],
    ],
    (i, j) =>
      i < 2
        ? k.sole
        : i === 2 || i === 8
          ? accent
          : cut === 2 && i > 5
            ? rubber
            : Math.abs(j - 7.5) < 1 && i < 6
              ? accent
              : upper,
    16,
  )
  // Heel counter with reflective tab and a raised toe cap
  f.oval([-0.092, 0.042, 0], [0.021, 0.033, 0.039], accent, -0.14)
  f.bar([-0.112, 0.03, 0], [-0.11, 0.059, 0], 0.006, piping)
  f.oval([0.114, 0.029, 0], [0.04, 0.014, 0.036], upper, 0.08, 10)
  if (cut === 2) {
    f.loft(
      [
        [0.05, 0.098, 0.047, -0.002],
        [0.066, 0.071, 0.046, -0.03],
        [0.083, 0.052, 0.043, -0.055],
        [0.104, 0.041, 0.04, -0.06],
        [0.108, 0.039, 0.037, -0.06],
      ],
      (i) => (i === 3 ? ink : upper),
      12,
    )
  } else {
    // Raised forefoot straps or two rotary closures on each side.
    for (const s of [-1, 1]) {
      for (let i = 0; i < (cut === 0 ? 3 : 2); i++) {
        const x = -0.012 + i * (cut === 0 ? 0.033 : 0.048),
          y = 0.069 - 0.26 * x
        f.bar([x, y, 0], [x - 0.006, y - 0.023, s * 0.047], cut === 0 ? 0.009 : 0.004, cut === 0 ? accent : piping)
        if (cut === 1) {
          f.bar([x, y - 0.024, s * 0.038], [x, y - 0.024, s * 0.053], 0.014, rubber, 0.013, 10)
          f.bar([x, y - 0.024, s * 0.053], [x, y - 0.024, s * 0.055], 0.007, piping)
        }
      }
      f.bar([0.053, 0.019, s * 0.048], [0.083, 0.035, s * 0.041], 0.005, accent)
    }
  }
  return f.build()
}

export function sculptRider(k: Palette, gear: RiderEquipment, hip: T.Vector3, shoulder: T.Vector3, detail: number) {
  return {
    body: torso(k, hip, shoulder),
    headGeo: head(k, gear, Math.min(detail, 2)),
    arms: arms(k, gear),
    ...legs(k, gear),
    shoe: shoe(k, gear),
  }
}
