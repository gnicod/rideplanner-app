import * as THREE from 'three'
import { expect, it, vi } from 'vitest'
import { makeToon } from '@terrae/engine/scene'
import { makeRider } from '../../../packages/terrae-cycling/riders'
import { prepareRiderShadows } from './ride-shadows'

it('retains the player mesh, widths and winding while sharing ink and depth across poses', () => {
  const rider = makeRider(makeToon(), 2.5)
  const root = rider.group
  const parts: THREE.Mesh[] = []
  root.traverse(o => {
    if (o instanceof THREE.Mesh && o.material.userData.riderInkWidth) parts.push(o)
  })
  const batch = prepareRiderShadows(root, true)!
  const joint = root.getObjectByName('Rider ink') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  const depth = joint.customDepthMaterial!
  try {
    expect(parts).toHaveLength(17)
    expect(joint.material.side).toBe(THREE.BackSide)
    expect(joint.material.shadowSide).toBe(THREE.DoubleSide)
    expect(joint.userData.caster).toBe(true)
    const { attributes, index } = joint.geometry
    let base = 0
    let cursor = 0
    parts.forEach((ink, i) => {
      expect(ink.visible).toBe(false)
      expect(ink.parent!.userData.caster).toBe(false)
      const g = ink.geometry
      const count = g.attributes.position.count
      const size = g.index?.count ?? count
      const width = Math.fround((ink.material as THREE.Material).userData.riderInkWidth)
      for (let j = 0; j < count; j++) {
        const k = base + j
        if (attributes.riderSlot.getX(k) !== i || attributes.riderSlot.getY(k) !== width) throw Error('Wrong ink')
        for (const key of ['position', 'normal']) {
          for (let c = 0; c < 3; c++) {
            if (attributes[key].getComponent(k, c) !== g.attributes[key].getComponent(j, c)) throw Error(key)
          }
        }
      }
      for (let j = 0; j < size; j++) {
        if (index!.getX(cursor++) !== base + (g.index ? g.index.getX(j) : j)) throw Error('Reordered triangle')
      }
      base += count
    })
    expect(cursor).toBe(index!.count)
    const camera = new THREE.PerspectiveCamera()
    const sun = new THREE.OrthographicCamera()
    root.position.set(17391.11, 72.65, -32804.98)
    camera.position.copy(root.position).addScalar(3)
    sun.position.copy(root.position).addScalar(51)
    for (const c of [camera, sun]) c.updateMatrixWorld()
    const shader = { ...THREE.ShaderLib.basic, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
    const shadow = { ...THREE.ShaderLib.depth, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
    joint.material.onBeforeCompile(shader, null!)
    depth.onBeforeCompile(shadow, null!)
    expect(shader.vertexShader).toContain('normal * riderSlot.y')
    expect(shadow.vertexShader).not.toContain('normal * riderSlot.y')
    for (const [phase, tt] of [[0, false], [1, true], [2, false]] as const) {
      rider.setTT(tt)
      rider.pose(phase, phase * 3)
      root.updateMatrixWorld()
      for (const c of [sun, camera]) {
        if (c === sun) joint.onBeforeShadow(null!, null!, camera, sun, joint.geometry, depth, null!)
        else joint.onBeforeRender(null!, null!, camera, joint.geometry, joint.material, null!)
        const view = (c === sun ? shadow : shader).uniforms.riderView.value
        const visible = new Set<THREE.Object3D>()
        root.traverseVisible(o => visible.add(o))
        let elements = 0
        parts.forEach((ink, i) => {
          if (!visible.has(ink.parent!)) return
          const mv = new THREE.Matrix4().multiplyMatrices(c.matrixWorldInverse, ink.parent!.matrixWorld)
          expect(view.slice(i * 16, i * 16 + 16)).toEqual(new Float32Array(mv.elements))
          elements += ink.geometry.index?.count ?? ink.geometry.attributes.position.count
        })
        expect(joint.geometry.drawRange.count).toBe(elements)
        expect(joint.geometry.drawRange.start).toBe(cursor - elements)
      }
    }
  } finally {
    const released = vi.fn()
    for (const resource of [joint.geometry, joint.material, depth]) resource.addEventListener('dispose', released)
    batch.dispose()
    expect(released).toHaveBeenCalledTimes(3)
    expect(joint.parent).toBeNull()
    rider.dispose()
  }
})
