import { expect, it } from 'vitest'
import * as THREE from 'three'
import { roadsideAudit } from '../grand-tour-review/roadside-audit.mjs'

it('counts each close pair and each occupied pole once, irrespective of batch order', () => {
  const root = new THREE.Group()
  const geometry = new THREE.BoxGeometry()
  const material = new THREE.MeshBasicMaterial()
  function put(name, x, y, width = 1, h = 1, lean = 0) {
    const mesh = new THREE.InstancedMesh(geometry, material, 1)
    mesh.name = name
    mesh.setMatrixAt(
      0,
      new THREE.Matrix4()
        .makeRotationZ(lean)
        .scale(new THREE.Vector3(width, h, width))
        .setPosition(x, y, 0),
    )
    root.add(mesh)
  }
  put('box', -0.13, 2, 0.056, 4.46)
  put('fan', -0.08, 0)
  put('walker', 0.08, 0)
  put('race-supporters', 0.08, 6)
  put('summit-fans', 2.94, 0)
  // The centre would miss the fan. The shaft leans towards them at chest height.
  put('box', 2.56, 2, 0.065, 4.46, 0.075)
  put('box', 0, 2, 0.065, 0.09)
  put('box', 0, 2, 0.32, 4)
  put('box', 9, 2, 0.056, 4)
  put('Scenery · fan', 0, 0)
  root.position.set(13, 2, 18)
  root.updateMatrixWorld()
  expect(roadsideAudit(root)).toEqual({ people: 4, poles: 3, closePairs: 1, closePoles: 2 })
  geometry.dispose()
  material.dispose()
  root.children.forEach((m) => m.dispose())
})
