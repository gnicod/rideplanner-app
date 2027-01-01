import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'

// Road cuts. The long axis follows the road, the upper shelves recede into
// the bank. Alternate exposed beds and undercut seams on a single mesh.
export function roadCut(limestone: boolean) {
  const pos: number[] = [],
    rgb: number[] = []
  const stone = new Color(limestone ? '#bcbcaf' : '#b19578')
  const seam = new Color(limestone ? '#918d81' : '#86755b')
  const grass = new Color(limestone ? '#567352' : '#9f9e57')
  const sun = new Color(limestone ? '#cfcab8' : '#c7b18b')
  const layers = limestone
    ? [-0.64, 0.04, 0.22, 0.29, 0.34, 0.55, 0.61, 0.66, 0.85, 1]
    : [-0.62, 0.04, 0.17, 0.22, 0.29, 0.34, 0.54, 0.67, 0.84, 1]
  const inset = limestone
    ? [0.93, 0.88, 0.72, 0.74, 0.85, 0.66, 0.69, 0.78, 0.68, 0.45]
    : [0.98, 0.84, 0.79, 0.63, 0.65, 0.59, 0.52, 0.43, 0.32, 0.18]
  const shades = limestone
    ? [seam, stone, seam, sun, stone, seam, sun, stone, grass]
    : [stone, grass, seam, sun, stone, sun, stone, grass, grass]
  const face = (a: Vector3, b: Vector3, c: Vector3, ink: Color, light: number) => {
    for (const p of [a, b, c]) {
      pos.push(p.x, p.y, p.z)
      rgb.push(ink.r * light, ink.g * light, ink.b * light)
    }
  }
  let previous: Vector3[] = []
  const sides = 9
  for (let i = 0; i <= sides; i++) {
    const angle = ((i % sides) * Math.PI * 2) / sides
    const cut = Math.cos(angle * 3 + 0.4)
    const fault = 0.144 * Math.sin(angle * 2.9) + 0.066 * cut
    const col = layers.map((y, j) => {
      const r = inset[j] * (0.87 + 0.11 * cut + 0.09 * Math.cos(angle * 5 + j * 0.7))
      return new Vector3(
        Math.cos(angle) * r + 0.17 * y,
        y * (0.87 + 0.09 * Math.cos(angle + 0.8)) + fault,
        Math.sin(angle) * r + 0.49 * y,
      )
    })
    if (i) {
      for (let j = 0; j < layers.length - 1; j++) {
        const light = 0.88 + 0.16 * Math.cos(i * 1.6 + j * 0.4)
        const bed = (i + j) % 3 === 1 || i === 7 ? stone : shades[j]
        face(previous[j], previous[j + 1], col[j], bed, light)
        face(col[j], previous[j + 1], col[j + 1], (i + j) % 5 === 1 ? seam : bed, light + 0.05)
      }
      face(previous.at(-1)!, new Vector3(0, 0.92, 0.29), col.at(-1)!, grass, 0.95)
    }
    previous = col
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  geo.computeVertexNormals()
  return geo
}

// These race courses borrow the Hérisson terrain without its waterfall wall.
export function bankProfile(site?: string) {
  switch (site) {
    case 'gt-plumelec': return 'hedgerow'
    case 'gt-albi': return 'ochre'
    case 'gt-due-santi': return 'pass'
  }
}

export function bankFeature(style: NonNullable<ReturnType<typeof bankProfile>>, s: number, turn: number) {
  // Features come in runs, with gaps between the taller sections.
  const fold = .5 + .31 * Math.sin(s / 27) + .19 * Math.cos(s / 9)
  if (style === 'hedgerow') {
    return {
      shape: 'hedge' as const, width: 1.26 + turn * 1.21, height: .43 + fold * .64 + turn * .16,
      depth: 1.03, sink: .28, tint: turn < .71 ? 1 : 2,
    }
  }
  const pass = style === 'pass'
  return {
    shape: 'scree' as const, width: 3.1 + turn * 2.3, height: (pass ? 1.02 : .84) + fold * (pass ? 3.6 : 1.46),
    depth: pass ? 2.2 : 1.8, sink: .46, tint: pass ? '#ffffff' : '#ffc99f',
  }
}
