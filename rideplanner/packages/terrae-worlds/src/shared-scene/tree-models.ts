import { paintCrown, weatherSpruce } from './canopy-light'
import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three'
import { expandRideModel } from '@terrae/engine/scene-kit'
import source from './tree-models.json'

type Tree = keyof typeof source
const PLANTS = ['wild-bank', 'dry-bank', 'flower-bush'] as const
type Plant = (typeof PLANTS)[number]
type Species = Exclude<Tree, `${string}-far` | Plant>

// Leaves scatter light, so a crown is lit as one soft mass instead of a set of
// facets. Each normal leans from its own surface toward the shape of the crown.
export function treeModel(name: Tree) {
  const { p, f, c } = source[name]
  const position = new Float32BufferAttribute(p, 3)
  // The buried ring on the Blender trunks is a metre below the origin.
  // Splay the roots along the trunk's own axes before computing normals.
  // Broadleaf trunks taper again at ankle height. Firs and distant trees
  // have one long first segment, so keep their flare shallower.
  if (isTreeModel(name) || name.endsWith('-far')) {
    const short = !name.endsWith('-far') && !/fir|spruce|larch/.test(name)
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) !== -1) continue
      const x = position.getX(i), z = position.getZ(i)
      const ridge = Math.cos(2 * Math.atan2(z, x) + .7)
      const flare = short ? 1.65 + .35 * ridge : 1.19 + .11 * ridge
      position.setXYZ(i, x * flare, -1, z * flare)
    }
  }
  const inks = c.map((hex) => new Color('#' + hex))
  const colour = new Float32Array(p.length)
  const crown = new Float32Array(p.length / 3)
  const normal = new Float32Array(p.length)
  const index: number[] = []
  const [a, b, d, u, v] = Array.from({ length: 5 }, () => new Vector3())
  let low = Infinity
  let high = -Infinity
  for (let i = 0; i < f.length; i += 4) {
    const ink = inks[f[i + 3]]
    const leaf = c[f[i + 3]] === 'ffffff'
    a.fromBufferAttribute(position, f[i])
    b.fromBufferAttribute(position, f[i + 1])
    d.fromBufferAttribute(position, f[i + 2])
    const n = u.subVectors(b, a).cross(v.subVectors(d, a))
    for (let j = 0; j < 3; j++) {
      const k = f[i + j]
      index.push(k)
      ink.toArray(colour, k * 3)
      crown[k] = leaf ? 1 : 0
      normal[k * 3] += n.x
      normal[k * 3 + 1] += n.y
      normal[k * 3 + 2] += n.z
      if (leaf) {
        low = Math.min(low, p[k * 3 + 1])
        high = Math.max(high, p[k * 3 + 1])
      }
    }
  }
  const conifer = /fir|spruce|larch/.test(name)
  const middle = low + (high - low) * 0.42
  for (let k = 0; k < crown.length; k++) {
    a.fromArray(normal, k * 3).normalize()
    if (crown[k]) {
      b.fromBufferAttribute(position, k)
      if (conifer) b.y = Math.hypot(b.x, b.z) * 0.55
      else b.y = (b.y - middle) * 0.9
      // Leaning further than this lights faces that are turned away from
      // the sun, and they then shadow themselves in stripes.
      a.addScaledVector(b.normalize(), 0.3)
      a.y += 0.12
      a.normalize()
    } else {
      // The lower stem sits in the shade of its own crown. Let a
      // cooler, mossy wash collect on the sheltered side. Use the same
      // height and direction in both tree models across a fade.
      const shade = Math.min(1, Math.max(0, 1 - position.getY(k) / 2.4))
      const shelter = shade * (.5 + .4 * a.x - .3 * a.z)
      colour[k * 3] *= 1 - .27 * shade - .34 * shelter
      colour[k * 3 + 1] *= 1 - .23 * shade + .26 * shelter
      colour[k * 3 + 2] *= 1 - .14 * shade - .18 * shelter
    }
    a.toArray(normal, k * 3)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', position)
  geo.setAttribute('normal', new BufferAttribute(normal, 3))
  geo.setAttribute('color', new BufferAttribute(colour, 3))
  geo.setAttribute('aCrown', new BufferAttribute(crown, 1))
  geo.setIndex(index)
  return geo
}

export const isTreeModel = (name: string): name is Species => Object.hasOwn(source, name) && !name.endsWith('-far') && !PLANTS.some((plant) => plant === name)
/** Bake the light gradient into each Blender study once. Local flowers
 * and seed heads use pure white as a mask for the instance pigment. */
export function plantModel(name: Plant) {
  const geo = name === 'flower-bush' ? floweringBush() : expandRideModel(name, source[name])
  const petals = geo.getAttribute('aLeaf')
  const position = geo.getAttribute('position')
  const colour = geo.getAttribute('color')
  const height = name === 'flower-bush' ? 1.94 : name === 'dry-bank' ? .52 : .32
  for (let i = 0; i < colour.count; i++) {
    const r = colour.getX(i)
    if (r === 1 || petals?.getX(i)) continue // Also preserve the golden hearts of the flowers.
    // Cool the sheltered stems where the leaves overlap. The folded
    // faces retain their distinct pigments up to the sunlit tips.
    const t = Math.min(1, Math.max(0, position.getY(i) / height))
    const light = t * t * (3 - 2 * t)
    colour.setXYZ(i,
      r * (.29 + .79 * light),
      colour.getY(i) * (.44 + .55 * light),
      colour.getZ(i) * (.64 + .23 * light),
    )
  }
  return geo
}

// In the Blender study each flower is a fan of white triangles. Keep
// its rim and centre, then fold a notch into each rim edge. Only the
// petals take the local flower colour. The centres stay gold.
function floweringBush() {
  const { p, f, c } = source['flower-bush']
  const petal = c.indexOf('ffffff')
  const points = p.slice(), colours: number[] = [], triangles: number[] = []
  const dyes = c.map(hex => new Color('#' + hex))
  const mask = new Array<number>(p.length / 3).fill(0)
  const heart = new Color('#ffbf43')
  const tip = new Color(1.37, 1.16, 1.24), fold = new Color(.65, .56, .81)
  for (let i = 0; i < f.length; i += 4) {
    const a = f[i], b = f[i + 1], centre = f[i + 2], dye = f[i + 3]
    if (dye !== petal) {
      triangles.push(a, b, centre)
      for (const v of [a, b, centre]) dyes[dye].toArray(colours, v * 3)
      continue
    }
    const notch = points.length / 3
    for (let j = 0; j < 3; j++) {
      const mid = (p[3 * a + j] + p[3 * b + j]) * .5
      points.push(mid * .64 + p[3 * centre + j] * .36)
    }
    triangles.push(a, notch, centre, notch, b, centre)
    mask[a] = mask[b] = mask[notch] = 1
    tip.toArray(colours, a * 3)
    fold.toArray(colours, notch * 3)
    heart.toArray(colours, centre * 3)
  }
  const brush = new Float32Array(points.length)
  for (let v = 0; v < points.length; v += 3) {
    brush[v] = mask[v / 3]
    brush[v + 1] = points[v] * .75 + points[v + 2] * .48
    brush[v + 2] = points[v + 1] * .73 - points[v + 2] * .36
  }
  const g = new BufferGeometry()
  g.setIndex(triangles)
  g.setAttribute('position', new Float32BufferAttribute(points, 3))
  g.setAttribute('color', new Float32BufferAttribute(colours, 3))
  g.setAttribute('aCrown', new Float32BufferAttribute(mask, 1))
  g.setAttribute('aLeaf', new BufferAttribute(brush, 3))
  g.computeVertexNormals()
  return g
}

export const farTree = (name: Species) => treeModel(`${name}-far`)

// Keep each site’s inks for sky-facing and sheltered leaves. The same
// tree geometry supplies local colour variation and brush coordinates.
const STAGE_TREES: Record<string, { tree: Species; k: number; top: string; under: string }> = {
  fig: { tree: 'orchard-elm', k: 0.88, top: '72a644', under: '4c8238' },
  judas: { tree: 'orchard-elm', k: 0.88, top: 'f28eae', under: 'd0648f' },
  cedar: { tree: 'jura-spruce', k: 0.89, top: '386747', under: '274c48' },
  'spruce-snow': { tree: 'jura-spruce', k: 0.89, top: 'e5eef5', under: '3b6064' },
}
type Baked = { p: number[]; f: number[]; c: string[]; tint: Float32Array; stroke: Float32Array; leaf: number }
const baked = new Map<string, Baked>()

export function stageTree(name: string): Baked | undefined {
  const plan = STAGE_TREES[name]
  if (!plan) return
  let tree = baked.get(name)
  if (!tree) {
    const { p, f, c } = source[plan.tree]
    // A roadside performance has a single animated mesh. Give its trees
    // the same branching and shelter as the adjacent stands before baking
    // the site palette. The tree model owns a copy of the Blender points.
    const g = treeModel(plan.tree)
    if (plan.tree === 'jura-spruce') weatherSpruce(g)
    paintCrown(g, false)
    const points = Array.from(g.attributes.position.array, v => v * plan.k)
    const stroke = new Float32Array(g.attributes.aLeaf.array)
    const tint = new Float32Array(g.attributes.color.array)
    for (let i = 0; i < g.attributes.aCrown.count; i++) {
      if (!g.attributes.aCrown.getX(i)) tint.fill(1, i * 3, i * 3 + 3)
    }
    g.dispose()
    // Classify the original faces, before bending the boughs, so both
    // sides keep the Blender seams and the same vertex indices.
    const leaf = c.indexOf('ffffff')
    const inks = c.map((ink, i) => (i === leaf ? plan.top : ink))
    const faces = f.slice()
    for (let i = 0; i < f.length; i += 4) {
      if (f[i + 3] !== leaf) continue
      const [a, b, d] = [f[i] * 3, f[i + 1] * 3, f[i + 2] * 3]
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2]
      const vx = p[d] - p[a], vy = p[d + 1] - p[a + 1], vz = p[d + 2] - p[a + 2]
      const up = uz * vx - ux * vz
      if (up < 0.12 * Math.hypot(uy * vz - uz * vy, up, ux * vy - uy * vx)) faces[i + 3] = inks.length
    }
    tree = { p: points, f: faces, c: [...inks, plan.under], tint, stroke, leaf: plan.tree === 'jura-spruce' ? -1 : -2 }
    baked.set(name, tree)
  }
  return tree
}
