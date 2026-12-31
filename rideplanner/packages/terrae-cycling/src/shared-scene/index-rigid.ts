import { BufferAttribute, type BufferGeometry, StaticDrawUsage } from 'three'

// The bike builders emit triangle soup. Let the post-transform cache reuse
// identical corners, including for the ink pass. Keep every source attribute,
// triangle and its order. Never apply this to kit panels repainted per face.
export function indexRigidPart(g: BufferGeometry) {
  const count = g.attributes.position.count
  if (g.index || count < 48 || Object.keys(g.morphAttributes).length) return
  const attrs = Object.values(g.attributes)
  const fields: Uint32Array[] = []
  for (const attr of attrs) {
    if (
      'isInterleavedBufferAttribute' in attr ||
      'isInstancedBufferAttribute' in attr ||
      attr.usage !== StaticDrawUsage ||
      attr.count !== count ||
      attr.itemSize !== 3 ||
      !(attr.array instanceof Float32Array)
    )
      return
    const a = attr.array
    fields.push(new Uint32Array(a.buffer, a.byteOffset, a.length))
  }
  // Hash all the float bits, then verify every match. No position tolerance
  // or rounding at normal seams or paint boundaries.
  const table = new Uint32Array(2 ** Math.ceil(Math.log2(count * 2)))
  const mask = table.length - 1
  const indices = new Array<number>(count)
  let reused = 0
  corners: for (let i = 0; i < count; ++i) {
    const p = i * 3
    let h = 0
    for (const a of fields) {
      h = Math.imul(h ^ a[p], 16777619)
      h = Math.imul(h ^ a[p + 1], 16777619)
      h = Math.imul(h ^ a[p + 2], 16777619)
    }
    let slot = (h ^ (h >>> 16)) & mask
    probe: while (table[slot]) {
      const match = table[slot] - 1
      const q = match * 3
      for (const a of fields) {
        if (a[p] !== a[q] || a[p + 1] !== a[q + 1] || a[p + 2] !== a[q + 2]) {
          slot = (slot + 1) & mask
          continue probe
        }
      }
      indices[i] = indices[match]
      reused++
      continue corners
    }
    indices[i] = i - reused
    table[slot] = i + 1
  }
  if (reused <= count / 10) return

  // Every new corner got the next consecutive index. Gather those first
  // occurrences, leaving the triangle sequence and draw ranges untouched.
  // Copy as words, including signed zero and the special equipment colours.
  const unique = count - reused
  for (const [k, key] of Object.keys(g.attributes).entries()) {
    const src = fields[k]
    const packed = new Uint32Array(3 * unique)
    let dest = 0
    for (let i = 0; i < count; i++) {
      if (indices[i] !== dest) continue
      packed[3 * dest] = src[3 * i]
      packed[3 * dest + 1] = src[3 * i + 1]
      packed[3 * dest + 2] = src[3 * i + 2]
      dest++
    }
    const original = attrs[k] as BufferAttribute
    const attr = new BufferAttribute(new Float32Array(packed.buffer), 3, original.normalized)
    attr.name = original.name
    attr.gpuType = original.gpuType
    g.setAttribute(key, attr)
  }
  g.setIndex(indices)
}
