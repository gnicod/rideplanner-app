import { BufferAttribute, BufferGeometry, Color, Float32BufferAttribute, Vector3, type Material } from 'three'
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
/** Leaves and petals keep their crisp folds, unlike the crowns. */
export const plantModel = (name: Plant) => expandRideModel(name, source[name])
export const farTree = (name: Species) => treeModel(`${name}-far`)

// The roadside scenes bake their trees into one two-tone mesh: leaves that
// face the sky take the light ink, the others the shaded one.
const STAGE_TREES: Record<string, { tree: Species; k: number; top: string; under: string }> = {
  fig: { tree: 'orchard-elm', k: 0.88, top: '72a644', under: '4c8238' },
  judas: { tree: 'orchard-elm', k: 0.88, top: 'f28eae', under: 'd0648f' },
  cedar: { tree: 'jura-spruce', k: 0.89, top: '4d8a5a', under: '2f6150' },
  'spruce-snow': { tree: 'jura-spruce', k: 0.89, top: 'e5eef5', under: '3b6064' },
}
type Baked = { p: number[]; f: number[]; c: string[] }
const baked = new Map<string, Baked>()

export function stageTree(name: string): Baked | undefined {
  const plan = STAGE_TREES[name]
  if (!plan) return
  let tree = baked.get(name)
  if (!tree) {
    const { p, f, c } = source[plan.tree]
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
    tree = { p: p.map((v) => v * plan.k), f: faces, c: [...inks, plan.under] }
    baked.set(name, tree)
  }
  return tree
}

// Leaf dabs in the painted style: soft-edged clumps that follow the crown, and
// that fade out before they get small enough to shimmer.
export function leafDabs<M extends Material>(m: M): M {
  const prev = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r)
    sh.vertexShader = 'attribute float aCrown;\nvarying vec4 vLeaf;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvLeaf = vec4(position, abs(aCrown));')
    sh.fragmentShader = 'varying vec4 vLeaf;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {
        float near = vLeaf.w * (1. - smoothstep(24., 85., vViewPosition.z));
        vec3 q = vLeaf.xyz * vec3(3.1, 4.3, 3.1);
        q += 1.1 * sin(q.yzx * .73 + 1.7);
        float clump = sin(q.x) + sin(q.y) + sin(q.z);
        q = q.zxy * 2.3 + clump;
        float leaf = sin(q.x) + sin(q.y) * sin(q.z);
        float dab = smoothstep(-.35, .25, clump) * .6 + smoothstep(-.2, .3, leaf) * .4;
        diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.66, .74, .82), vec3(1.2, 1.15, .98), dab), near);
      }`)
  }
  m.customProgramCacheKey = () => key + '|leaf-dabs'
  return m
}
