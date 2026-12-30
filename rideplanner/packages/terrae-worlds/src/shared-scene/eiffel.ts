import * as THREE from 'three'

// In metres, with Y at the pavement. The four corner pylons narrow to a
// common shaft above the second floor. Columns are elevation, outer chord
// and inner chord, measured horizontally from the central axis.
// https://www.toureiffel.paris/fr/le-monument/chiffres-cle
// https://fr.wikipedia.org/wiki/Données_techniques_de_la_tour_Eiffel
const sections = [
  [4.6, 59, 37.6],
  [16, 51.8, 32.8],
  [28, 45.4, 28.1],
  [41, 38.8, 23.8],
  [52, 33.9, 20.4],
  [63, 29.8, 17.5],
  [75, 26.1, 14.4],
  [86, 22.9, 11.7],
  [97, 20, 9.1],
  [106, 18.1, 7.3],
  [116, 16.4, 5.9],
  [127, 14.9, 4.65],
  [138, 13.45, 3.5],
  [149, 12.3, 2.45],
  [160, 11.3, 1.45],
  [171, 10.4, 0.65],
  [181, 9.7, 0],
  [191, 9.05, 0],
  [200, 8.55, 0],
  [209, 8.1, 0],
  [217, 7.65, 0],
  [225, 7.25, 0],
  [233, 6.9, 0],
  [240, 6.55, 0],
  [247, 6.25, 0],
  [254, 5.99, 0],
  [260, 5.8, 0],
  [266, 5.65, 0],
  [272, 5.5, 0],
]

const { Vector3 } = THREE
type Point = THREE.Vector3
const brown = 0x684338
const iron = 0x482f2c
const shadow = 0x35272a
const bronze = 0xab7250
const edge = 0xd29762
const gold = 0xf2bc73
const glass = 0x2d3e48

// A local coordinate frame for each of the four elevations. The first
// elevation faces the rider at -Z. Positive d is always out of the tower.
function face(index: number, x: number, y: number, d: number) {
  switch (index) {
    case 0:
      return new Vector3(x, y, -d)
    case 1:
      return new Vector3(d, y, x)
    case 2:
      return new Vector3(-x, y, d)
    default:
      return new Vector3(-d, y, -x)
  }
}

function ironwork() {
  const positions: number[] = []
  const colours: number[] = []
  const indices: number[] = []
  const colour = new THREE.Color()

  function panel(a: Point, b: Point, c: Point, d: Point, paint: number, light = 1) {
    const start = positions.length / 3
    colour.setHex(paint).multiplyScalar(light)
    for (const p of [a, b, c, d]) {
      positions.push(p.x, p.y, p.z)
      colours.push(colour.r, colour.g, colour.b)
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }

  // Open ends are buried in the chord joints. A rectangular section keeps
  // a narrow highlight along the web even under overcast ride lighting.
  function beam(a: Point, b: Point, width: number, ink: number, depth = width) {
    const axis = new Vector3().subVectors(b, a).normalize()
    const cross = Math.abs(axis.y) > 0.95 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0)
    const u = new Vector3().crossVectors(axis, cross).setLength(width / 2)
    const v = new Vector3().crossVectors(axis, u).setLength(depth / 2)
    const ring = (p: Point) => [
      p.clone().sub(u).sub(v),
      p.clone().add(u).sub(v),
      p.clone().add(u).add(v),
      p.clone().sub(u).add(v),
    ]
    const start = ring(a),
      end = ring(b)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      panel(start[i], start[j], end[j], end[i], ink, [1.32, 0.85, 0.62, 1][i])
    }
  }

  function block(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    ink: number,
    taper = 1,
  ) {
    const corners = (h: number, r: number) => [
      new Vector3(x - (r * width) / 2, h, z - (r * depth) / 2),
      new Vector3(x - (r * width) / 2, h, z + (r * depth) / 2),
      new Vector3(x + (r * width) / 2, h, z + (r * depth) / 2),
      new Vector3(x + (r * width) / 2, h, z - (r * depth) / 2),
    ]
    const bottom = corners(y, 1),
      top = corners(y + height, taper)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      panel(bottom[i], bottom[j], top[j], top[i], ink, i % 2 ? 1 : 0.82)
    }
    panel(top[0], top[1], top[2], top[3], ink, 1.15)
    panel(bottom[3], bottom[2], bottom[1], bottom[0], ink, 0.5)
  }

  function finish() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
  }
  return { beam, block, finish }
}

type Ironwork = ReturnType<typeof ironwork>

function feet({ block }: Ironwork) {
  for (const x of [-49.8, 49.8])
    for (const z of [-49.8, 49.8]) {
      block(x, 0, z, 25.3, 0.7, 25.3, 0x887568)
      block(x, 0.7, z, 24.7, 3.4, 24.7, 0xb9a68e, 0.93)
      block(x, 4.1, z, 24, 0.65, 24, 0xe7d1ad)
      block(x, 4.75, z, 23.7, 0.75, 23.7, brown)
      for (const s of [-1, 1]) {
        block(x, 0.8, z + s * 12.1, 7.4, 2.95, 0.65, shadow)
        block(x + s * 12.1, 0.8, z, 0.65, 2.95, 7.4, shadow)
      }
    }
}

function pylons({ beam }: Ironwork, side: number) {
  for (let i = 1; i < sections.length; i++) {
    const [y, r, inner] = sections[i - 1]
    const [top, next, inset] = sections[i]
    const chord = y < 53 ? 1.94 : y < 116 ? 1.56 : y < 180 ? 1.15 : 0.86
    const point = (x: number, h: number, d: number) => face(side, x, h, d)

    // Each side owns the four chords of its right-hand leg. The opposite
    // pair of panels also meets these chords when rotated by a quarter turn.
    for (const d of inner > 0 ? [0, 1] : [0]) {
      const near = d ? inner : r,
        far = d ? inset : next
      beam(point(r, y, near), point(next, top, far), chord, d ? brown : bronze)
      beam(point(inner, y, near), point(inset, top, far), chord * 0.83, d ? iron : brown)
      for (const s of [-1, 1]) {
        const a = point(s * inner, y, near),
          b = point(s * r, y, near)
        const c = point(s * inset, top, far),
          e = point(s * next, top, far)
        const thickness = chord * (d ? 0.34 : 0.51)
        beam(a, b, chord * 0.62, d ? shadow : brown)
        beam(a, e, thickness, d ? shadow : bronze)
        beam(b, c, thickness, d ? brown : iron)
        // The small diamonds inside the broad lower bays stop at the
        // narrow upper shaft, leaving sky between the principal crosses.
        if (!d && y < 116) {
          const left = a.clone().lerp(c, 0.5),
            right = b.clone().lerp(e, 0.5)
          const base = a.clone().lerp(b, 0.5),
            cap = c.clone().lerp(e, 0.5)
          beam(left, base, 0.38, brown)
          beam(base, right, 0.38, edge)
          beam(right, cap, 0.38, brown)
          beam(cap, left, 0.38, edge)
        }
      }
    }
    // Guide rails for the inclined elevators run through the four legs.
    if (y < 116) {
      const a = (inner + r) / 2,
        b = (inset + next) / 2
      beam(point(a, y, a), point(b, top, b), 2.25, shadow)
      beam(point(a, y, a + 1.2), point(b, top, b + 1.2), 0.6, edge)
    } else if (inner > 1) {
      // Narrow central bays between the second gallery and the point
      // where the four independent legs meet the upper spine.
      beam(point(-inner, y, r), point(inner, y, r), 0.73, iron)
      beam(point(-inner, y, r), point(inset, top, next), 0.64, brown)
      beam(point(inner, y, r), point(-inset, top, next), 0.64, edge)
    }
  }
}

function arch({ beam }: Ironwork, side: number) {
  // The prominent arch is a pair of curved, laced girders attached to
  // the inclined face of the legs, not a brace across the central void.
  const at = (x: number, y: number, lift = 0) => {
    const i = sections.findIndex(([h]) => h >= y)
    const [lo, r] = sections[i - 1],
      [hi, next] = sections[i]
    return face(side, x, y, r + ((next - r) * (y - lo)) / (hi - lo) + lift)
  }
  const arc = (i: number, radius: number, lift = 0) => {
    const t = (i / 16 - 1) * 1.045
    return at(Math.sin(t) * radius, Math.cos(t) * radius - 1, lift)
  }
  for (let i = 0; i < 32; i++) {
    const a = arc(i, 39.5),
      b = arc(i + 1, 39.5)
    const c = arc(i, 42.4),
      d = arc(i + 1, 42.4)
    beam(a, b, 1.35, iron)
    beam(c, d, 1.1, bronze)
    beam(arc(i, 39.7, 0.76), arc(i + 1, 39.7, 0.76), 0.42, edge)
    beam(a, d, 0.48, bronze)
    beam(b, c, 0.42, brown)
    if (i >= 7 && i <= 25) {
      const x = Math.sin((i / 16 - 1) * 1.045) * 42.4
      beam(c, at(x * 0.92, 43), 0.72, brown)
    }
  }
  for (const [low, high, width, bays] of [
    [43, 51.8, 23.6, 10],
    [98, 102, 19.2, 10],
    [102, 109, 8.1, 3],
  ]) {
    beam(at(-width, low), at(width, low), 1.04, iron)
    beam(at(-width, high), at(width, high), 0.95, bronze)
    for (let k = 0; k < bays; k++) {
      const x = width * ((2 * k) / bays - 1),
        next = x + (2 * width) / bays
      beam(at(x, low), at(next, high), 0.71, bronze)
      beam(at(next, low), at(x, high), 0.68, brown)
      beam(at(x, low), at(x, high), 0.48, iron)
    }
  }
}

// A walk around the edge of each platform. The open centre allows the
// rider below to see straight through to the upper arches and elevator.
function gallery({ beam, block }: Ironwork, floor: number, radius: number, bays: number, canopy: number) {
  const lower = floor < 100
  const depth = lower ? 10 : 6
  const step = (2 * radius) / bays
  for (let side = 0; side < 4; side++) {
    const p = (x: number, y: number, d = radius) => face(side, x, floor + y, d)
    function trim(x: number, y: number, d: number, w: number, h: number, t: number, c: number) {
      const centre = p(x, y, d)
      block(centre.x, centre.y, centre.z, side % 2 ? t : w, h, side % 2 ? w : t, c)
    }
    const span = 2 * radius
    trim(0, -5.7, radius - depth / 2, span - (side % 2 ? depth * 2 : 0), 5.7, depth, iron)
    trim(0, -5.8, radius - 0.35, span, 0.52, 0.9, bronze)
    trim(0, -0.55, radius - 0.35, span + 0.6, 0.69, 1.5, edge)
    trim(0, 0.1, radius - 0.15, span + 0.2, 0.4, 0.76, iron)
    trim(0, 1.62, radius, span, 0.22, 0.25, gold)
    for (let j = 0; j < bays; j++) {
      const x = step * (j + 0.5) - radius
      trim(x, -5.06, radius + 0.14, step * 0.69, 2.96, 0.37, brown)
      trim(x, -1.75, radius + 0.14, step * 0.64, 0.35, 0.29, edge)
      trim(x - step / 2, -5.9, radius + 0.18, 0.44, 5.56, 0.65, bronze)
      trim(x - step / 2, 0.38, radius, 0.19, 1.34, 0.27, bronze)
      // Ties projecting down under the fascia and the gallery balusters.
      beam(p(x, -5.7, radius - 4.1), p(x, -1.1, radius + 0.1), 0.57, bronze)
      beam(p(x, 0.42), p(x, 1.67), 0.15, iron)
      if (j % 2 === 0) trim(x - step / 2, 0.1, radius - 0.52, 0.44, canopy, 0.6, bronze)
      // Group the panes into pavilions separated by open viewing terraces.
      if ((j >= bays / 4 && j < bays * 0.75) || !lower) {
        const recess = radius - (lower ? 4 : 2.7)
        trim(x, 0.08, recess, step, canopy - 0.12, 1.2, glass)
        trim(x, 1, recess + 0.64, step - 0.48, 0.93, 0.12, j % 3 === 0 ? 0xb98051 : 0x516878)
        trim(x - step / 2, 0.18, recess + 0.67, 0.27, canopy, 0.32, bronze)
      }
    }
    trim(0, canopy, radius - 2, span - (side % 2 ? 9 : 0), 0.54, 4.5, brown)
    trim(0, canopy + 0.28, radius + 0.18, span, 0.26, 0.33, edge)
  }
}

function crown({ beam, block }: Ironwork) {
  // Twin summit lifts sit inside the lattice, behind its open centre bays.
  for (const x of [-1.22, 1.22]) {
    for (const z of [-1.14, 1.14]) block(x, 116, z, 0.47, 155, 0.47, brown)
    block(x, x < 0 ? 183 : 236, 0, 2.1, 5.2, 2.4, 0xb45835)
  }
  for (let y = 124; y < 270; y += 8) block(0, y, 0, 3.2, 0.44, 2.8, iron)
  // The summit gallery flares out beneath the observatory and radio mast.
  block(0, 270, 0, 11.6, 5.4, 11.6, iron, 1.55)
  block(0, 275.4, 0, 18.65, 1.1, 18.65, edge)
  block(0, 276.5, 0, 17.3, 5.4, 17.3, glass)
  block(0, 281.9, 0, 18.8, 0.83, 18.8, bronze)
  block(0, 282.73, 0, 14.6, 4.4, 14.6, brown, 0.83)
  block(0, 287, 0, 15, 0.95, 15, edge)
  for (let side = 0; side < 4; side++) {
    const p = (x: number, y: number, d: number) => face(side, x, y, d)
    for (let j = -4; j <= 4; j++) {
      beam(p(j * 1.35, 270, 5.8), p(j * 2.25, 275.4, 9.15), 0.42, bronze)
      beam(p(j * 2.15, 276.5, 8.86), p(j * 2.15, 282, 8.86), 0.33, edge)
      if (j % 2 === 0) beam(p(j * 1.76, 287.6, 7.12), p(j * 1.76, 290.5, 7.12), 0.24, iron)
    }
    beam(p(-7.3, 289.3, 7.12), p(7.3, 289.3, 7.12), 0.36, bronze)
    for (let i = 0; i < 5; i++) {
      const y = 287 + 4 * i,
        r = 3.8 - 0.45 * i,
        r2 = r - 0.45
      beam(p(-r, y, r), p(r2, y + 4, r2), 0.45, brown)
      beam(p(r, y, r), p(-r2, y + 4, r2), 0.42, bronze)
      beam(p(r, y, r), p(r2, y + 4, r2), 0.56, iron)
    }
  }
  block(0, 287.9, 0, 4.1, 18, 4.1, 0x806956, 0.62)
  block(0, 305.9, 0, 4.8, 1.75, 4.8, brown)
  block(0, 307.65, 0, 1.88, 16.35, 1.88, 0xdec9ac, 0.8)
  for (const y of [309, 315, 322]) block(0, y, 0, 2.35, 0.8, 2.35, iron)
  block(0, 324, 0, 1.16, 5.1, 1.16, brown)
  block(0, 329.1, 0, 1.25, 0.9, 1.25, 0xe36537)
}

/** One draw call. Origin is the centre of the four pier bases, front toward -Z. */
export function createEiffel(height: number): THREE.Group {
  const kit = ironwork()
  feet(kit)
  for (let side = 0; side < 4; side++) {
    pylons(kit, side)
    arch(kit, side)
  }
  gallery(kit, 57.63, 35.345, 18, 6.1)
  gallery(kit, 115.73, 20.48, 12, 4.9)
  crown(kit)

  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const mesh = new THREE.Mesh(kit.finish(), material)
  mesh.name = 'Tour Eiffel · ironwork'
  mesh.scale.setScalar(height / 330)
  const group = new THREE.Group()
  group.name = 'Tour Eiffel'
  group.add(mesh)
  return group
}
