import type { Color, InstancedBufferAttribute, InstancedMesh } from 'three'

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

// Compare the actual slot, not the occupant. A split or a change of pose
// can put another rider in the same slot. Three stores colours as float32.
export function paintInstance(mesh: InstancedMesh, slot: number, colour: Color) {
  const a = mesh.instanceColor?.array
  const i = slot * 3
  if (a && a[i] === Math.fround(colour.r) && a[i + 1] === Math.fround(colour.g) && a[i + 2] === Math.fround(colour.b)) return
  mesh.setColorAt(slot, colour)
  mesh.instanceColor!.needsUpdate = true
}
