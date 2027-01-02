import { paintCrown, shadeBark } from './canopy-light'
import { BufferGeometry, Float32BufferAttribute, Color, Vector3 } from 'three'
import { models } from './world-model'

// Keep the artist's connectivity and per-face inks. The same corner can
// participate in several triangles, but never borrow a neighbouring colour.
// Each closed clump shares light across its faces, like the regional elms.
function indexedGrove(name: keyof typeof models) {
  const { p, f, c } = models[name]
  const ink = c.map((hex) => new Color('#' + hex))
  const ids = new Map<number, number>()
  const position: number[] = [],
    colour: number[] = [],
    crown: number[] = [],
    index: number[] = []
  for (let i = 0; i < f.length; i += 4) {
    const paint = f[i + 3]
    for (let j = 0; j < 3; j++) {
      const v = f[i + j],
        key = v * ink.length + paint
      let k = ids.get(key)
      if (k === undefined) {
        k = ids.size
        ids.set(key, k)
        position.push(p[3 * v], p[3 * v + 1], p[3 * v + 2])
        ink[paint].toArray(colour, 3 * k)
        crown.push(ink[paint].g === 1 ? 1 : 0)
      }
      index.push(k)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(position, 3))
  geo.setAttribute('color', new Float32BufferAttribute(colour, 3))
  geo.setAttribute('aCrown', new Float32BufferAttribute(crown, 1))
  geo.setIndex(index)
  return geo
}

export function groveModel(name: keyof typeof models, rooted = false) {
  const geo = indexedGrove(name)
  const { position, color, aCrown: crown } = geo.attributes
  if (rooted) {
    // Stretch just the buried rim. The long, single-segment conifer
    // stems need less spread than a broadleaf with a low first fork.
    const tall = /fir|spruce|larch|pine|arolla|far/.test(name)
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i)
      if (crown.getX(i) || y >= 0) continue
      const x = position.getX(i), z = position.getZ(i)
      const ridge = Math.cos(2 * Math.atan2(z, x) + .7)
      const flare = tall ? 1.19 + .11 * ridge : 1.48 + .28 * ridge
      position.setXYZ(i, x * flare, y, z * flare)
    }
  }
  geo.computeVertexNormals()
  const n = geo.attributes.normal,
    v = new Vector3()
  const evergreen = /fir|spruce|larch|pine|arolla/.test(name)
  for (let i = 0; i < crown.count; i++) {
    v.fromBufferAttribute(n, i)
    if (crown.getX(i)) v.y = evergreen ? 0.58 * v.y + 0.54 : v.y + 0.15
    if (v.lengthSq() < 1e-10) v.set(0, 1, 0)
    v.normalize()
    n.setXYZ(i, v.x, v.y, v.z)
    if (rooted && !crown.getX(i)) shadeBark(color.array, i, position.getY(i), v.x, v.z)
  }
  return geo
}

// These roadside species have closed, white leaf clusters and separate
// bark. Bake their shelter and brush coordinates
// once per species, before dividing them into camera and sunlight batches.
export function vergePlant(name: 'hedge' | 'shrub' | 'garrigue' | 'garrigue-far' | 'birch' | 'tropical') {
  const g = indexedGrove(name)
  // Each clump has horizontal rings. Break the straight
  // seams between them without moving the supporting wood, adding any
  // faces or stretching a root out past the edge of its original plot.
  const { position, aCrown } = g.attributes
  const size = name === 'tropical' ? 2 : name === 'birch' ? 1.4
    : name === 'hedge' ? 1 : name === 'shrub' ? .45 : .62
  // Keep the low detail silhouette in its original footprint.
  const rings = name === 'garrigue-far' ? 0 : position.count
  for (let i = 0; i < rings; i++) {
    if (!aCrown.getX(i)) continue
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
    const curl = Math.sin((x * 4.7 + z * 3.76 + y * 1.21) / size)
    const shoot = Math.cos((x * 3.4 - z * 6.7 - y * .92) / size)
    const scale = .94 + .06 * curl
    position.setXYZ(i, x * scale, y + size * (.14 * shoot + .09 * curl - .08), z * scale)
  }
  g.computeVertexNormals()
  paintCrown(g, false)
  // Shrubs are much smaller than the tree crowns that share the tile.
  // Keep the brush marks in scale with their leaves, even in a long hedge.
  if (name === 'birch' || name === 'tropical') return g
  const leaf = g.attributes.aLeaf
  for (let i = 0; i < leaf.count; i++) {
    if (!leaf.getX(i)) continue
    leaf.setY(i, leaf.getY(i) * 1.76 / size)
    leaf.setZ(i, leaf.getZ(i) * 1.23 / size)
  }
  return g
}
