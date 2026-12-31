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
  expect(roadsideAudit(root)).toEqual({ people: 4, poles: 3, closePairs: 1, closePoles: 2, buriedSummitFans: 0 })
  geometry.dispose()
  material.dispose()
  root.children.forEach((m) => m.dispose())
})

it('checks transformed rock faces, vertical clearance and overlapping rocks in hidden sectors', () => {
  const root = new THREE.Group()
  root.visible = false
  root.position.set(-5.3, 10, 4)
  const box = new THREE.BoxGeometry(2, 2, 2)
  const material = new THREE.MeshBasicMaterial()
  const rock = new THREE.InstancedMesh(box, material, 2)
  rock.name = 'boulder'
  const pose = new THREE.Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 0.9, 0)
  rock.setMatrixAt(0, pose)
  rock.setMatrixAt(1, pose)
  const fans = new THREE.InstancedMesh(box, material, 4)
  fans.name = 'summit-fans'
  fans.setMatrixAt(0, pose.makeTranslation(0, 0, 0))
  // Inside the rotated bounding box, outside its diamond footprint.
  fans.setMatrixAt(1, pose.makeTranslation(1, 0, 1))
  fans.setMatrixAt(2, pose.makeTranslation(0, -4, 0))
  fans.setMatrixAt(3, pose.makeTranslation(0, 2, 0))
  root.add(rock, fans)
  root.updateMatrixWorld()
  expect(roadsideAudit(root).buriedSummitFans).toBe(1)
  rock.geometry = box.toNonIndexed()
  fans.setMatrixAt(1, pose.makeTranslation(-1, 0, 0))
  expect(roadsideAudit(root).buriedSummitFans).toBe(2)
  rock.geometry.dispose()
  box.dispose()
  material.dispose()
  fans.dispose()
  rock.dispose()
})
