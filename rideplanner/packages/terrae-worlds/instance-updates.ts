import type { InstancedBufferAttribute } from 'three'

// A page usually changes in a few adjacent sectors. Upload the span
// touched this frame, including any earlier change pending on the GPU.
export function dirtyInstances(a: InstancedBufferAttribute, offset: number, length: number) {
  const start = offset * a.itemSize
  const count = length * a.itemSize
  const range = a.updateRanges[0]
  if (!range) a.addUpdateRange(start, count)
  else {
    const end = Math.max(range.start + range.count, start + count)
    range.start = Math.min(range.start, start)
    range.count = end - range.start
  }
  a.needsUpdate = true
}
