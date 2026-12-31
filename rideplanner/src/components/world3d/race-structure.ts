import { Box3, Frustum, Matrix4, Vector3, type Mesh, type Camera } from 'three'

// One static race structure can include both the finish and the flamme
// rouge, a kilometre apart. Tighten the draw to the first and last visible
// groups of triangles. Keep one buffer and draw, in authored order.
export function windowRaceStructure(mesh: Mesh, limit?: () => number) {
  const g = mesh.geometry
  const p = g.attributes.position
  const stride = 3 * 128
  if (g.index || (!limit && p.count < stride * 8)) return
  const boxes: Box3[] = []
  const vertex = new Vector3()
  for (let i = 0; i < p.count; i += stride) {
    const box = new Box3()
    for (let j = i; j < Math.min(p.count, i + stride); j++) box.expandByPoint(vertex.fromBufferAttribute(p, j))
    boxes.push(box.expandByScalar(0.1))
  }
  const view = new Frustum()
  const clip = new Matrix4()
  const select = (camera: Camera) => {
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld)
    view.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth)
    let first = 0,
      end = boxes.length
    while (first < end && !view.intersectsBox(boxes[first])) first++
    while (end > first && !view.intersectsBox(boxes[end - 1])) end--
    g.setDrawRange(first * stride, Math.max(0, Math.min(end * stride, p.count, limit?.() ?? Infinity) - first * stride))
  }
  // Three builds the camera list before visiting the shadow casters.
  // Choose each range at submission so light and camera never share it.
  mesh.onBeforeShadow = (_renderer, _mesh, _camera, light) => select(light)
  mesh.onBeforeRender = (_renderer, _scene, camera) => select(camera)
}
