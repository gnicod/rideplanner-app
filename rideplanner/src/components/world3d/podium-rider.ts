import { RIDER_PAINT, type RiderEquipment, type RiderPiece } from '../../../packages/terrae-cycling/riding'
import type { PodiumJoint } from './podium-motion'
import { Color, type Vector3 } from 'three'
import { NATIONAL_KITS, RAINBOW, jerseyColours, type Jersey, type JerseyPalette } from '../../../packages/terrae-cycling/jerseys'

export interface PodiumKit {
  body: string
  band: string
  equipment?: RiderEquipment
  helmet?: string
  dots?: boolean
  stripes?: readonly string[]
}

export function podiumKit(
  jersey: Jersey | null,
  palette?: JerseyPalette,
  earned?: PodiumKit,
  team?: { primary: string; secondary: string },
  national?: string,
  stripes?: readonly string[],
): PodiumKit {
  // The competition supplies the jersey. Personal finishes survive
  // a change of team, classification or champion's strip.
  const wear = { helmet: earned?.helmet, equipment: earned?.equipment }
  if (jersey) {
    const body = jerseyColours(palette)[jersey]
    if (jersey === 'polka' && palette !== 'giro') return { ...wear, body: '#f7f7f5', band: body, dots: true }
    return { ...wear, body, band: '#' + new Color(body).multiplyScalar(0.7).getHexString() }
  }
  if (national || stripes) return { ...wear, body: national ?? '#ffffff', band: national ?? '#ffffff', stripes }
  if (team) return { ...wear, body: team.primary, band: team.secondary }
  return earned ?? { body: '#ec372a', band: '#f2f1ec' }
}

type Point = [number, number, number]
type Ring = [number, number, number, number, number]
const ink = new Color('#192231'),
  white = new Color('#fbfaf6'),
  shadow = new Color('#0f141f')
const skin = new Color('#e0ae8c'),
  cheek = new Color('#b7795e'),
  mouth = new Color('#602921')
const lensBase = new Color('#1b2634'),
  glint = new Color('#55bfd3')
const roses = ['#e72e4a', '#f7bf36', '#fff0d6', '#e74184'].map((c) => new Color(c))
const stem = new Color('#295b44')

// Append directly to the podium mesh in metres (front, height, left).
// Each pair of sections shares a seam, including the jersey's coloured panels.
export function podiumRider(
  mesh: { p: number[]; c: number[] },
  origin: Vector3,
  fx: number,
  fz: number,
  place: number,
  kit: PodiumKit,
  joints?: PodiumJoint[],
  footing?: Color,
) {
  const shirt = new Color(kit.body),
    band = new Color(kit.band)
  const { p, c } = mesh
  // The accessories are part of the same mesh as the rider. Apply
  // champion bands in local coordinates before rotating the podium.
  const gear = kit.equipment
  const finishPaint = (piece: RiderPiece | undefined, plain: Color) => {
    if (!piece) return plain
    if (piece.national) return NATIONAL_KITS[piece.national].slice(1).map(hex => new Color(hex))
    if (piece.rainbow) return RAINBOW.map(hex => new Color(hex))
    return piece.tone ? new Color(RIDER_PAINT[piece.tone]) : plain
  }
  const cap = finishPaint(gear?.helmet, kit.helmet ? new Color(kit.helmet) : shirt)
  const lens = finishPaint(gear?.glasses, lensBase)
  const sock = finishPaint(gear?.socks, white)
  const shoe = finishPaint(gear?.shoes, white)
  const stripe = (paint: Color[], t: number) =>
    paint[Math.min(paint.length - 1, Math.max(0, Math.floor(t * paint.length)))]

  function vertex([x, y, z]: Point, colour: Color | Color[]) {
    if (Array.isArray(colour)) {
      // Lens bands run across the visor, socks up the shin and the
      // shoe and cap bands over the toe and the brim respectively.
      const u = colour === lens ? .5 + (z - lean) / .2 : colour === sock ? (.25 - y) / .16
        : colour === shoe ? (.185 - x) / .28 : (.22 - x) / .33
      colour = stripe(colour, u)
    }
    p.push(origin.x + fx * x - fz * z, origin.y + y, origin.z + fz * x + fx * z)
    c.push(colour.r, colour.g, colour.b)
  }
  function connect(a: Point[], b: Point[], colour: Color | Color[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      vertex(a[i], colour)
      vertex(a[j], colour)
      vertex(b[i], colour)
      vertex(a[j], colour)
      vertex(b[j], colour)
      vertex(b[i], colour)
    }
  }
  function seal(ring: Point[], reverse: boolean, colour: Color | Color[]) {
    for (let i = 1; i < ring.length - 1; i++) {
      vertex(ring[0], colour)
      vertex(ring[reverse ? i + 1 : i], colour)
      vertex(ring[reverse ? i : i + 1], colour)
    }
  }
  function loft(rows: Ring[], paints: (Color | Color[])[], count = 10) {
    let last: Point[] | undefined
    for (let i = 0; i < rows.length; i++) {
      const [x, y, z, depth, width] = rows[i]
      const ring: Point[] = []
      for (let j = 0; j < count; j++) {
        const a = (j * Math.PI * 2) / count
        ring.push([x + depth * Math.cos(a), y, z - width * Math.sin(a)])
      }
      const col = paints[Math.min(paints.length - 1, Math.max(i - 1, 0))]
      if (last) connect(last, ring, col)
      else seal(ring, true, col)
      if (i === rows.length - 1) seal(ring, false, col)
      last = ring
    }
  }
  function oval([x, y, z]: Point, rx: number, ry: number, rz: number, colour: Color | Color[], count = 7) {
    loft(
      [
        [x, y - ry, z, rx * 0.36, rz * 0.36],
        [x, y, z, rx, rz],
        [x, y + ry, z, rx * 0.36, rz * 0.36],
      ],
      [colour],
      count,
    )
  }
  function link(a: Point, b: Point, r: number, end: number, col: Color | Color[]) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2]
    const len = Math.hypot(dx, dy, dz),
      d = Math.hypot(dy, dz)
    const uy = d ? dz / d : 1,
      uz = d ? -dy / d : 0
    const vx = (dy * uz - dz * uy) / len,
      vy = (-dx * uz) / len,
      vz = (dx * uy) / len
    const bottom: Point[] = [],
      top: Point[] = []
    for (let i = 0; i < 7; i++) {
      const cs = Math.cos((i * Math.PI * 2) / 7),
        sn = Math.sin((i * Math.PI * 2) / 7)
      const x = sn * vx,
        y = cs * uy + sn * vy,
        z = cs * uz + sn * vz
      bottom.push([a[0] + x * r, a[1] + y * r, a[2] + z * r])
      top.push([b[0] + x * end, b[1] + y * end, b[2] + z * end])
    }
    seal(bottom, true, col)
    connect(bottom, top, col)
    seal(top, false, col)
  }
  function joint(part: PodiumJoint['part'], first: number, [x, y, z]: Point, side = 0) {
    if (!joints) return
    const pivot = origin.clone().set(origin.x + fx * x - fz * z, origin.y + y, origin.z + fz * x + fx * z)
    joints.push({ part, first, end: p.length, pivot, rank: place, side })
  }
  // Fade from the sole to the exact colour of the platform. No decal
  // material, sorting, or alpha overdraw on the wide camera.
  function contact(x: number, z: number, floor: Color) {
    const shade = floor.clone().multiplyScalar(.18)
    const edge = floor.clone().multiplyScalar(.42)
    const point = (angle: number, scale: number): Point =>
      [x + .235 * scale * Math.cos(angle), .0015, z - .112 * scale * Math.sin(angle)]
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, b = (i + 1) * Math.PI / 6
      const u = point(a, .55), w = point(b, .55)
      vertex([x, .0015, z], shade)
      vertex(u, edge)
      vertex(w, edge)
      vertex(u, edge)
      vertex(point(a, 1), floor)
      vertex(point(b, 1), floor)
      vertex(u, edge)
      vertex(point(b, 1), floor)
      vertex(w, edge)
    }
  }
  const up = place === 1
  const lean = up ? 0 : place === 2 ? 0.027 : -0.027
  for (const sign of [-1, 1]) {
    const foot = sign * (up ? 0.146 : 0.118),
      step = sign * (up ? 0.02 : lean * 1.5)
    if (footing) contact(step + .045, foot, footing)
    loft(
      [
        [step + 0.047, 0, foot, 0.139, 0.058],
        [step + 0.047, 0.023, foot, 0.14, 0.06],
        [step + 0.039, 0.064, foot, 0.121, 0.055],
        [step, 0.102, foot, 0.061, 0.05],
      ],
      [shadow, shoe],
      8,
    )
    loft(
      [
        [step, 0.065, foot, 0.04, 0.039],
        [step, 0.194, foot, 0.044, 0.043],
        [step, 0.218, foot, 0.045, 0.045],
        [step, 0.25, foot, 0.046, 0.045],
        [step - .014, .332, foot * .94, .067, .06],
        [step - .012, .391, foot * .91, .065, .061],
        [.012, .462, foot * .87, .058, .056],
        [.022, .503, foot * .84, .065, .061],
        [.012, .616, sign * .099, .087, .079],
        [.009, .65, sign * .096, .09, .081],
        [-.006, .763, sign * .086, .105, .086],
        [-.016, .86, sign * .081, .101, .083],
      ],
      [sock, band, sock, skin, skin, skin, skin, skin, shirt, ink, ink],
    )
  }
  // Both layers lean with the rider. Keep the top of the bib within
  // the jersey, including between the vertices of the elliptical rings.
  loft(
    [
      [-.008, .783, 0, .102, .16],
      [-.01, .86, 0, .13, .169],
      [-.008, .883, 0, .129, .168],
      [0, .951, lean * .5, .097, .134],
    ],
    [ink],
    12,
  )
  const rows: Ring[] = [
    [-.008, .878, 0, .14, .18],
    [-.007, .9, lean * .13, .135, .177],
    [.002, .958, lean * .55, .116, .156],
    [0, 1.023, lean, .107, .146],
    [.006, 1.145, lean, .118, .165],
  ]
  const paint = [shirt.clone().multiplyScalar(.61), shirt, shirt, shirt]
  const stripes = kit.stripes ?? (kit.dots ? [] : [kit.band])
  for (let i = stripes.length - 1; i >= 0; i--) {
    const t = (stripes.length - i) / stripes.length
    rows.push([0.006, 1.145 + t * (kit.stripes ? 0.175 : 0.063), lean, 0.118 + 0.011 * t, 0.165 + 0.021 * t])
    paint.push(new Color(stripes[i]))
  }
  rows.push([0.006, 1.333, lean, 0.129, 0.19], [0, 1.389, lean, 0.104, 0.179], [0, 1.426, lean, 0.076, 0.085])
  loft(rows, [...paint, shirt, shirt, shirt], 12)
  const seam = shirt.clone().lerp(ink, .58)
  link([.126, 1.145, lean], [.137, 1.333, lean], .0035, .0035, seam)
  link([.137, 1.333, lean], [.106, 1.389, lean], .0035, .004, seam)
  link([.106, 1.389, lean], [.085, 1.418, lean], .006, .006, ink)
  link([.11, 1.388, lean], [.103, 1.404, lean], .004, .005, white)
  if (kit.dots) {
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 8; j++) {
        const a = ((j + 0.5 * (i % 2)) * Math.PI) / 4
        oval(
          [0.005 + (0.108 + i * 0.004) * Math.cos(a), 0.966 + i * 0.084, lean + (0.145 + i * 0.009) * Math.sin(a)],
          0.023,
          0.024,
          0.023,
          band,
          5,
        )
      }
  }
  // Neck, jaw, cheekbones, ears, mirrored glasses and a team cycling cap.
  loft(
    [
      [0, 1.397, lean, 0.083, 0.083],
      [0, 1.442, lean, 0.076, 0.076],
      [0, 1.506, lean, 0.062, 0.063],
    ],
    [band, skin],
  )
  const head = p.length
  loft(
    [
      [.05, 1.465, lean, .053, .049],
      [.039, 1.505, lean, .085, .077],
      [.026, 1.553, lean, .1, .092],
      [0.023, 1.583, lean, 0.105, 0.096],
      [0.016, 1.669, lean, 0.103, 0.099],
      [0, 1.715, lean, 0.075, 0.078],
    ],
    [skin],
    12,
  )
  for (const side of [-1, 1]) {
    oval([0.012, 1.572, lean + side * 0.096], 0.021, 0.034, 0.014, skin)
    // The lip wraps over the jaw, outside the two cheek rings.
    const smile = up ? .014 : .009
    link([.128, 1.51, lean], [.114, 1.51 + smile, lean + side * .04], .009, .005, mouth)
    link([.135, 1.514, lean], [.12, 1.513 + smile * .75, lean + side * .033], .0035, .002, white)
    link([.14, 1.606, lean], [.092, 1.601, lean + side * .079], .027, .031, lens)
    link([.163, 1.618, lean], [.117, 1.615, lean + side * .085], .004, .0035, glint)
    link([0.085, 1.609, lean + side * 0.088], [-0.032, 1.607, lean + side * 0.093], 0.01, 0.012, ink)
  }
  oval([0.132, 1.566, lean], 0.023, 0.022, 0.016, cheek)
  loft(
    [
      [0.01, 1.642, lean, 0.118, 0.107],
      [0.008, 1.67, lean, 0.127, 0.113],
      [0.003, 1.72, lean, 0.104, 0.097],
      [0, 1.747, lean, 0.057, 0.063],
    ],
    [band, cap, cap],
    12,
  )
  oval([0.127, 1.655, lean], 0.091, 0.013, 0.105, cap, 10)

  joint('head', head, [0, 1.484, lean])
  for (const side of [-1, 1]) {
    const first = p.length
    const flowers = side === (place === 2 ? -1 : 1)
    const shoulder: Point = [0, 1.338, lean + side * 0.177]
    const elbow: Point = up ? [0.058, 1.581, side * 0.354] : [0.065, 1.075, lean + side * 0.245]
    const hand: Point = up
      ? [0.076, flowers ? 1.809 : 1.858, side * (flowers ? 0.454 : 0.425)]
      : flowers
        ? [0.276, 1.169, lean + side * 0.117]
        : place === 2
          ? [0.166, 1.274, lean - 0.061]
          : [0.022, 0.816, lean + side * 0.21]
    const cuff: Point = [elbow[0] * 0.68, shoulder[1] * 0.32 + elbow[1] * 0.68, shoulder[2] * 0.32 + elbow[2] * 0.68]
    oval(shoulder, 0.072, 0.077, 0.07, shirt)
    link(shoulder, cuff, 0.075, 0.057, shirt)
    oval(cuff, 0.059, 0.046, 0.06, band)
    link(cuff, elbow, 0.054, 0.047, skin)
    oval(elbow, 0.048, 0.048, 0.048, skin)
    const forearm: Point = [elbow[0] * .7 + hand[0] * .3, elbow[1] * .7 + hand[1] * .3, elbow[2] * .7 + hand[2] * .3]
    link(elbow, forearm, .047, .052, skin)
    link(forearm, hand, .052, .029, skin)
    oval(hand, 0.05, 0.058, 0.044, skin)
    oval([hand[0] + 0.03, hand[1] + 0.014, hand[2] - 0.019 * side], 0.022, 0.028, 0.027, skin)
    if (!flowers) {
      if (up) joint('arm', first, shoulder, side)
      continue
    }
    const [x, y, z] = hand
    const bloom: Point = [x + 0.037, y + 0.254, z + (up ? 0.047 : 0.113) * side]
    link([x - 0.017, y - 0.093, z - 0.037 * side], bloom, 0.017, 0.046, stem)
    for (const sign of [-1, 1]) {
      const leaf: Point = [bloom[0] + .02, bloom[1] + .02, bloom[2] + sign * .134]
      link([bloom[0] + .014, bloom[1] - .12, bloom[2]], leaf, .032, .005, stem)
    }
    link([x + 0.01, y + 0.106, z + 0.046 * side], bloom, 0.026, 0.094, white)
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 7,
        r = i === 7 ? 0 : 0.087
      oval(
        [bloom[0] + r * Math.sin(a), bloom[1] + (i === 7 ? 0.049 : 0.006), bloom[2] + r * Math.cos(a)],
        0.047,
        0.054,
        0.05,
        roses[i % 4],
        5,
      )
      oval([bloom[0] + r * Math.sin(a) + .022, bloom[1] + (i === 7 ? .084 : .043), bloom[2] + r * Math.cos(a)],
        .024, .023, .025, i % 2 ? white : roses[1], 5)
    }
    if (up) joint('arm', first, shoulder, side)
  }
}
