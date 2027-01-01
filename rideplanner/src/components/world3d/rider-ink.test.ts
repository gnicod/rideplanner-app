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

it('reuses the ink geometry for rigid colours and keeps mutable jersey and helmet panels independent', () => {
  const rider = makeRider(makeToon(), 2.5)
  const root = rider.group
  const parts: THREE.Mesh[] = []
  root.traverse(o => {
    if (o instanceof THREE.Mesh && o.material.userData.riderInkWidth) parts.push(o.parent as THREE.Mesh)
  })
  const batch = prepareRiderShadows(root, true)!
  const paint = root.getObjectByName('Rider paint') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>
  const ink = root.getObjectByName('Rider ink') as THREE.Mesh
  const { attributes, index } = paint.geometry
  const released = vi.fn()
  try {
    paint.geometry.addEventListener('dispose', released)
    paint.material.addEventListener('dispose', released)
    expect(paint.renderOrder).toBeLessThan(ink.renderOrder)
    for (const key of ['position', 'normal', 'riderSlot']) expect(attributes[key]).toBe(ink.geometry.attributes[key])
    let base = 0, cursor = 0, joined = 0
    for (const part of parts) {
      const g = part.geometry
      if (part.intersectsFrustum !== THREE.Mesh.prototype.intersectsFrustum) {
        expect(part.name).not.toMatch(/helmet|torso/)
        expect(part.intersectsFrustum(new THREE.Frustum())).toBe(false)
        expect(part.visible).toBe(true)
        for (let j = 0; j < g.index!.count; j++) {
          const k = g.index!.getX(j)
          if (index!.getX(cursor++) !== base + k) throw Error('Reordered surface')
          for (let c = 0; c < 3; c++) {
            if (attributes.color.getComponent(base + k, c) !== g.attributes.color.getComponent(k, c))
              throw Error('Changed paint')
          }
        }
        joined++
      }
      base += g.attributes.position.count
    }
    expect(cursor).toBe(index!.count)
    expect(joined).toBe(12)
  } finally {
    batch.dispose()
    expect(released).toHaveBeenCalledTimes(2)
    expect(paint.parent).toBeNull()
    for (const part of parts) expect(part.intersectsFrustum).toBe(THREE.Mesh.prototype.intersectsFrustum)
    rider.dispose()
  }
})

it('preserves camera-relative positions and normals through a kit change, cut and time trial', () => {
  const rider = makeRider(makeToon(), 2.5)
  const root = rider.group
  const parts: THREE.Mesh[] = []
  root.traverse(o => {
    if (o instanceof THREE.Mesh && o.material.userData.riderInkWidth) parts.push(o.parent as THREE.Mesh)
  })
  const batch = prepareRiderShadows(root, true)!
  const paint = root.getObjectByName('Rider paint') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>
  try {
    const shader = { ...THREE.ShaderLib.lambert, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms
    paint.material.onBeforeCompile(shader, null!)
    const u = shader.uniforms
    const camera = new THREE.PerspectiveCamera()
    root.position.set(42781.2, 91.25, -10822.33)
    root.scale.set(1.05, .97, .94)
    for (const [phase, tt] of [[0, false], [1, true], [2, false]] as const) {
      rider.setJersey(phase === 1 ? 'yellow' : null)
      rider.setTT(tt)
      rider.pose(phase, phase * 3)
      root.updateMatrixWorld()
      camera.position.copy(root.position).addScalar(3 + phase)
      camera.lookAt(root.position)
      camera.updateMatrixWorld()
      paint.onBeforeRender(null!, null!, camera, paint.geometry, paint.material, null!)
      const visible = new Set<THREE.Object3D>()
      root.traverseVisible(o => visible.add(o))
      let size = 0, count = 0
      parts.forEach((part, i) => {
        if (!visible.has(part) || part.intersectsFrustum === THREE.Mesh.prototype.intersectsFrustum) return
        const mv = new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, part.matrixWorld)
        const normal = new THREE.Matrix3().getNormalMatrix(mv)
        expect(u.riderView.value.slice(i * 16, i * 16 + 16)).toEqual(new Float32Array(mv.elements))
        expect(u.riderWorld.value.slice(i * 16, i * 16 + 16)).toEqual(new Float32Array(part.matrixWorld.elements))
        expect(u.riderNormal.value.slice(i * 9, i * 9 + 9)).toEqual(new Float32Array(normal.elements))
        size += part.geometry.index!.count
        count++
      })
      expect(count).toBe(tt ? 7 : 12)
      expect(paint.geometry.drawRange.count).toBe(size)
      expect(paint.geometry.drawRange.start).toBe(paint.geometry.index!.count - size)
    }
    camera.layers.set(1)
    paint.onBeforeRender(null!, null!, camera, paint.geometry, paint.material, null!)
    expect(paint.geometry.drawRange.count).toBe(0)
  } finally {
    batch.dispose()
    rider.dispose()
  }
})
