import { BufferGeometry, Color, Float32BufferAttribute } from 'three'
import { seeded } from '@terrae/engine/scene-kit'

export type Point = [number, number, number]

/** Unit meshes for the instanced batches. The white parts take the
 * instance colour, the other faces keep the pigment in the mesh. */
export function model() {
  const pos: number[] = []
  const col: number[] = []
  const colour = new Color()
  function tri(a: Point, b: Point, c: Point, ink: string) {
    pos.push(...a, ...b, ...c)
    const { r, g, b: blue } = colour.set(ink)
    col.push(r, g, blue, r, g, blue, r, g, blue)
  }
  function shell(lower: Point[], upper: Point[], ink: string) {
    for (let i = 0; i < lower.length; i++) {
      const j = (i + 1) % lower.length
      tri(lower[i], upper[i], upper[j], ink)
      tri(lower[i], upper[j], lower[j], ink)
    }
  }
  function finish() {
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new Float32BufferAttribute(col, 3))
    geo.computeVertexNormals()
    return geo
  }
  return { tri, shell, finish }
}

// Grouped blades and a scattering of flower spikes. Most of the colour
// sits on the upward planes so a turn never reveals a black back face.
function verge() {
  const { tri, finish } = model()
  const rand = seeded(153)
  for (let i = 0; i < 21; i++) {
    const x = rand() * 3.2 - 1.6
    const z = rand() * 1.34 - .67
    const h = .24 + rand() * .34
    const a = i * 2.4
    const dx = .075 * Math.cos(a)
    const dz = .075 * Math.sin(a)
    const tip: Point = [x - dz, h, z + dx]
    tri([x - dx, -.2, z - dz], tip, [x + dx, -.2, z + dz], i % 2 ? '#829340' : '#687e30')
    if (i % 3 === 0) {
      const crown: Point = [tip[0] - dz, h + .14, tip[2] + dx]
      const root: Point[] = [[tip[0] - .071, h + .034, tip[2] - .06], [tip[0] + .072, h + .024, tip[2] - .06],
        [tip[0], h, tip[2] + .075]]
      for (let j = 0; j < 3; j++) {
        tri(root[j], crown, root[(j + 1) % 3], '#ffffff')
        tri(root[j], root[(j + 1) % 3], [tip[0], h - .055, tip[2]], '#ffffff')
      }
    }
  }
  const geo = finish()
  const n = geo.getAttribute('normal')
  for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * .46, .88, n.getZ(i) * .46)
  return geo
}

// Three overlapping, broken tiers on a shared trunk. Only used beyond
// the detailed roadside trees. The lowest tier extends into the hillside.
function forestFir() {
  const { tri, finish } = model()
  for (let k = 0; k < 3; k++) {
    const r = 3.15 - .61 * k
    const ring: Point[] = Array.from({ length: 6 }, (_, j) => {
      const a = j * Math.PI / 3 + k
      return [r * Math.cos(a), -1.6 + k * 5 + .55 * (j % 2), r * Math.sin(a)]
    })
    for (let j = 0; j < 6; j++) {
      tri(ring[j], [.34 * k, 8.6 + k * 4.4, .18], ring[(j + 1) % 6], k ? '#ffffff' : '#214e40')
    }
  }
  return finish()
}

// A broad, stepped cap, recessed pale sandstone band and sweeping talus.
// Reuse each plan-view fracture through all the beds of one cliff.
function butte() {
  const { tri, shell, finish } = model()
  const rand = seeded(718)
  const rim = Array.from({ length: 24 }, (_, i) => {
    const a = i * Math.PI / 12
    const r = .86 + .17 * rand() - (i % 5 === 2 ? .26 : 0)
    return { x: r * Math.cos(a), z: r * Math.sin(a), lip: .035 * rand() }
  })
  let last: Point[] = []
  for (const [y, radius, colour] of [
    [-.64, 1, ''], [.1, .95, '#ce7753'], [.29, .64, '#dc8350'], [.36, .58, '#ac4732'],
    [.38, .56, '#e78f59'], [.49, .49, '#c85e3e'], [.52, .47, '#efac77'], [.65, .43, '#f3bd83'],
    [.68, .47, '#9d422f'], [.86, .45, '#ffffff'], [.89, .41, '#b14b32'], [1, .4, '#df7549'],
  ] as const) {
    const row: Point[] = rim.map(p => [p.x * radius + y * .065, y + p.lip + p.z * .04, p.z * radius])
    if (last.length) shell(last, row, colour)
    last = row
  }
  for (let i = 0; i < last.length; i++) tri(last[i], [.06, 1.04, 0], last[(i + 1) % last.length], '#ea965b')
  return finish()
}

function basaltColumn() {
  const { tri, shell, finish } = model()
  const ring = (y: number, r: number): Point[] => Array.from({ length: 6 }, (_, i) => {
    const a = i * Math.PI / 3
    return [r * Math.cos(a) + .13 * y, y + .02 * Math.sin(a), r * Math.sin(a)]
  })
  const lip = ring(.96, .92)
  const cap = ring(1, .81)
  shell(ring(-.6, 1.1), lip, '#ffffff')
  shell(lip, cap, '#636072')
  for (let i = 0; i < 6; i++) tri(cap[i], [.13, 1.017, 0], cap[(i + 1) % 6], '#8f953e')
  return finish()
}

// A stepped mineral shelf with a level water surface. The buried skirt
// lets the uphill side disappear into the moss without floating the lip.
function springPool() {
  const { tri, shell, finish } = model()
  const rim = [1, .9, .98, 1, .86, 1, .92, .85, 1, .93]
  function ring(y: number, radius: number): Point[] {
    return rim.map((r, i) => {
      const a = i * Math.PI / 5
      return [r * radius * Math.cos(a), y, r * radius * Math.sin(a)]
    })
  }
  const shelf = ring(.22, .89)
  const edge = ring(.95, .76)
  const water = ring(.91, .69)
  shell(ring(-2, 1.15), shelf, '#c37d49')
  shell(shelf, edge, '#f4cc91')
  shell(edge, water, '#fff3d4')
  for (let i = 0; i < rim.length; i++) tri(water[i], [0, .91, 0], water[(i + 1) % rim.length], '#39cdd2')
  return finish()
}

export const FRONTIER_MODELS = {
  'spring-pool': springPool,
  'basalt-column': basaltColumn,
  'forest-fir': forestFir,
  'flower-drift': verge,
  butte,
}
