import * as THREE from 'three'

type Point = [number, number, number]

// Street props face -Z. White takes the district's paint through tintWhiteOnly.
// Keep glass, trim, lamps and tyres in the same instanced draw as the body.
export function parkedVehicle(kind: 'car' | 'van') {
  const van = kind === 'van'
  const body = 0xffffff, trim = 0x202935, rubber = 0x191c22, rim = 0xbac1c5
  const positions: number[] = [], colours: number[] = [], indices: number[] = []
  const tint = new THREE.Color()
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), origin = new THREE.Vector3()

  function vertex(p: Point, paint: number) {
    // Add wheelbase between the axles, keeping the van tyres round.
    const extra = van ? .22 * THREE.MathUtils.clamp(p[2] / .9, -1, 1) : 0
    positions.push(p[0], p[1], p[2] + extra)
    tint.setHex(paint)
    colours.push(tint.r, tint.g, tint.b)
    return positions.length / 3 - 1
  }

  // Orient the same panel on either side. The optional upper tint bakes
  // a soft horizon into the glass without an environment texture.
  function panel(axis: number, paint: number, a: Point, b: Point, c: Point, d: Point, upper = paint) {
    origin.fromArray(a)
    ab.fromArray(b).sub(origin)
    ac.fromArray(c).sub(origin)
    const forward = ab.cross(ac).getComponent(Math.abs(axis) - 1) * axis > 0
    const i = vertex(a, paint)
    vertex(b, paint)
    vertex(c, upper)
    vertex(d, upper)
    if (forward) indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
    else indices.push(i, i + 2, i + 1, i, i + 3, i + 2)
  }

  // A continuous tread with shared normals and a separate, sharp sidewall.
  function wheel(side: number, z: number) {
    const n = 16, radius = .32
    function point(x: number, r: number, angle: number): Point {
      return [side * x, radius + Math.cos(angle) * r, z + Math.sin(angle) * r]
    }
    const start = positions.length / 3
    for (let i = 0; i < n; i++) {
      const t = i * 2 * Math.PI / n
      vertex(point(.65, radius, t), rubber)
      vertex(point(.876, radius, t), rubber)
      const j = start + i * 2, k = start + (i + 1) % n * 2
      if (side > 0) indices.push(j, k, j + 1, j + 1, k, k + 1)
      else indices.push(j, j + 1, k, j + 1, k + 1, k)
    }
    const wall = positions.length / 3
    for (let i = 0; i < n; i++) {
      const t = i * 2 * Math.PI / n
      vertex(point(.876, radius, t), rubber)
      vertex(point(.888, .205, t), 0x34383d)
      const j = wall + i * 2, k = wall + (i + 1) % n * 2
      if (side > 0) indices.push(j, k, j + 1, j + 1, k, k + 1)
      else indices.push(j, j + 1, k, j + 1, k + 1, k)
    }
    const hub = vertex(point(.888, 0, 0), 0x555d66)
    for (let i = 0; i < n; i++) {
      const t = i * 2 * Math.PI / n, u = (i + 1) * 2 * Math.PI / n
      const a = vertex(point(.888, .205, t), i % 2 ? trim : rim)
      const b = vertex(point(.888, .205, u), i % 2 ? trim : rim)
      if (side > 0) indices.push(hub, a, b)
      else indices.push(hub, b, a)
    }
  }

  const belt = van ? 1.05 : .925, roof = van ? 1.93 : 1.43
  const front = van ? -1.46 : -.97, back = van ? 1.84 : 1.75
  const topFront = van ? -.93 : -.28, topBack = van ? 1.82 : 1.34
  const halfRoof = van ? .76 : .67
  const axles = [-1.28, 1.28]

  // Cross sections follow the wheel wells. The inner black liner fills the
  // gap over the rubber. Keep the nose and tail narrower than the doors.
  const profile: Point[] = [[-2, .723, .22], [-1.84, .864, .19]]
  for (const z of axles) {
    profile.push([z - .375, .89, .19])
    for (let i = 0; i <= 8; i++) {
      const angle = i * Math.PI / 8
      profile.push([z - .365 * Math.cos(angle), .89, .32 + .365 * Math.sin(angle)])
    }
    profile.push([z + .375, .89, .19])
  }
  profile.push([1.84, .864, .19], [2, .723, .22])
  const deck = (z: number) => belt - .1 * Math.max(0, (front - z) / (front + 2))
  const shoulder = (z: number) => Math.min(.81, .81 - .11 * (Math.abs(z) - 1.84) / .16)
  const edge = (s: number, z: number): Point => [s * shoulder(z), deck(z), z]

  for (const side of [-1, 1]) {
    for (const z of axles) wheel(side, z)
    for (let i = 1; i < profile.length; i++) {
      const [a, wa, ya] = profile[i - 1], [b, wb, yb] = profile[i]
      const lowA: Point = [side * wa, ya, a], lowB: Point = [side * wb, yb, b]
      const highA: Point = [side * wa, deck(a) - .105, a], highB: Point = [side * wb, deck(b) - .105, b]
      panel(side, body, lowA, lowB, highB, highA)
      panel(side, body, highA, highB, edge(side, b), edge(side, a))
      if (ya > .2 || yb > .2)
        panel(side, rubber, [side * .64, .18, a], [side * .64, .18, b], lowB, lowA)
    }

    // Sill, door shut line and handles. The sliding door of the van has a rail.
    function stripe(z: number, end: number, y: number, h: number, ink: number) {
      const x = side * .893
      panel(side, ink, [x, y, z], [x, y, end], [x, y + h, end], [x, y + h, z])
    }
    stripe(-.9, .9, .19, .072, trim)
    stripe(.12, .134, .27, belt - .38, 0x394251)
    stripe(-.115, .052, belt - .205, .034, rim)
    stripe(.84, 1.01, belt - .205, .034, rim)
    if (van) stripe(.18, 1.8, .83, .048, trim)

    // The A, B and rear pillars rake independently, sharing the window edges.
    function sidePanel(a: number, b: number, c: number, d: number, paint: number, sky = paint) {
      panel(side, paint, edge(side, a), edge(side, b), [side * halfRoof, roof, d], [side * halfRoof, roof, c], sky)
    }
    sidePanel(front, front + .106, topFront, topFront + .086, body)
    sidePanel(front + .106, .09, topFront + .086, .12, 0x233141, 0x7794a7)
    sidePanel(.09, .18, .12, .21, trim)
    sidePanel(.18, back - .29, .21, topBack - .14, van ? body : 0x1d2c3b, van ? body : 0x637b8e)
    sidePanel(back - .29, back, topBack - .14, topBack, body)
    panel(side, body, [side * halfRoof, roof, topFront], [side * halfRoof, roof, topBack],
      [side * (halfRoof - .09), roof + .064, topBack], [side * (halfRoof - .09), roof + .064, topFront])

    // Mirrors project from the base of the windscreen, just above the belt.
    const z = front + .32, x = side * .985
    for (const face of [-1, 1]) {
      const dz = z + face * .04
      panel(face * 3, face < 0 ? trim : rim, [side * .774, belt, dz], [x, belt + .018, dz],
        [x, belt + .096, dz], [side * .78, belt + .08, dz])
    }
    panel(2, body, [side * .78, belt + .08, z - .04], [x, belt + .096, z - .04],
      [x, belt + .096, z + .04], [side * .78, belt + .08, z + .04])
  }

  panel(-2, trim, [-.65, .19, -1.84], [.65, .19, -1.84], [.65, .19, 1.84], [-.65, .19, 1.84])
  // Place the two parked wipers on the sloping pane. The commercial
  // vehicle has a taller, steeper screen and a longer wheelbase.
  function glass(x: number, t: number): Point {
    return [x, belt + (roof - belt) * t + .008, front + (topFront - front) * t - .008]
  }
  for (const x of [-.7, -.025])
    panel(-3, trim, glass(x, .05), glass(x + .64, .135), glass(x + .64, .16), glass(x, .075))
  panel(-3, trim, glass(-.089, .88), glass(.089, .88), glass(.068, .996), glass(-.068, .996))
  const cap = halfRoof - .09
  panel(2, body, [-cap, roof + .064, topFront], [cap, roof + .064, topFront],
    [cap, roof + .064, topBack], [-cap, roof + .064, topBack])

  for (const end of [-1, 1]) {
    const nose = end < 0
    const base = nose ? front : back, top = nose ? topFront : topBack
    const z = end * 2, h = deck(z)
    const middle = end * 1.84
    const ink = !nose && van ? body : 0x182637
    panel(end * 3, ink, edge(-1, base), edge(1, base),
      [halfRoof, roof, top], [-halfRoof, roof, top], !nose && van ? body : 0x7294ac)
    panel(end * 3, body, [-halfRoof, roof, top], [halfRoof, roof, top],
      [cap, roof + .064, top], [-cap, roof + .064, top])
    if (Math.abs(base) < 1.84) panel(2, body, edge(-1, base), edge(1, base), edge(1, middle), edge(-1, middle))
    const corner = end * Math.max(Math.abs(base), 1.84)
    panel(2, body, edge(-1, corner), edge(1, corner), edge(1, z), edge(-1, z))
    panel(end * 3, body, [-.723, .22, z], [.723, .22, z], [.723, h - .105, z], [-.723, h - .105, z])
    panel(end * 3, body, [-.723, h - .105, z], [.723, h - .105, z], edge(1, z), edge(-1, z))
    function inset(x: number, x2: number, y: number, y2: number, paint: number, depth = .007, taper = 0) {
      const dz = z + end * depth
      panel(end * 3, paint, [x, y, dz], [x2, y, dz], [x2 - taper, y2, dz], [x + taper, y2, dz])
    }
    inset(-.71, .71, .225, .302, trim)
    if (nose) {
      inset(-.56, .56, .29, .45, rubber, .01, .11)
      inset(-.43, .43, h - .226, h - .108, trim, .008, -.046)
      inset(-.4, .4, h - .165, h - .146, rim, .011)
    }
    for (const side of [-1, 1]) {
      const y = h - .223
      inset(side * .435, side * .713, y, y + .145, nose ? trim : 0xac1424, .011, -.026 * side)
      inset(side * .45, side * .704, y + .035, y + .11, nose ? 0xf9f6dc : 0xff5241, .014, -.016 * side)
      inset(side * .645, side * .7, y, y + .046, 0xf0a93b, .018)
      inset(side * .555, side * .682, .334, .383, nose ? trim : 0xc9221b)
    }
    const plate = nose ? .429 : .537
    inset(-.275, .275, plate - .018, plate + .127, trim, .017)
    inset(-.25, .25, plate, plate + .109, 0xe9e9dc, .02)
    inset(-end * .25, -end * .208, plate, plate + .109, 0x2451a6, .024)
  }

  const model = new THREE.BufferGeometry()
  model.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  model.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  model.setIndex(indices)
  model.computeVertexNormals()
  if (van) model.scale(1.055, 1, 1)
  return model
}
