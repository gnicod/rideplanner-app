import { BufferGeometry, Float32BufferAttribute, Color, Vector3 } from 'three'
import { models } from './world-model'

// Keep the artist's connectivity and per-face inks. The same corner can
// participate in several triangles, but never borrow a neighbouring colour.
// Each closed clump shares light across its faces, like the regional elms.
export function groveModel(name: keyof typeof models) {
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
  geo.computeVertexNormals()
  const n = geo.attributes.normal,
    v = new Vector3()
  const evergreen = /fir|spruce|larch|pine|arolla/.test(name)
  for (let i = 0; i < crown.length; i++) {
    v.fromBufferAttribute(n, i)
    if (crown[i]) v.y = evergreen ? 0.58 * v.y + 0.54 : v.y + 0.15
    if (v.lengthSq() < 1e-10) v.set(0, 1, 0)
    v.normalize()
    n.setXYZ(i, v.x, v.y, v.z)
  }
  return geo
}
