import * as THREE from 'three'
import { expect, it } from 'vitest'
import { pavementSection } from './tour-roadside'
import { crowdSurface, supporter } from './spectator'

it('intersects only the rendered pavement top in either direction of travel', () => {
  for (const yaw of [-2.4, 0, 1.33])
    for (const pitch of [-0.23, 0, 0.19]) {
      const box = { x: -51, y: 410, z: 234, yaw, pitch, height: 0.28, length: 6.06, width: 5.75 }
      const height = pavementSection(box)
      const matrix = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(0, yaw, pitch))
        .setPosition(box.x, box.y, box.z)
      for (const along of [-3.04, -3.029, 0, 3.029, 3.04])
        for (const across of [-2.88, -2.87, 0, 2.87, 2.88]) {
          const p = new THREE.Vector3(along, box.height / 2, across).applyMatrix4(matrix)
          if (Math.abs(along) > box.length / 2 || Math.abs(across) > box.width / 2)
            expect(height(p.x, p.z)).toBeUndefined()
          else expect(height(p.x, p.z)).toBeCloseTo(p.y, 8)
        }
    }
})

it.each([true, false])('lights the cheeks and tapered limbs with unit normals, clapping %s', (clap) => {
  const source = supporter(clap)
  for (const row of [source, source.userData.frontRow, source.userData.backRow] as THREE.BufferGeometry[]) {
    const { position, normal, aPart } = row.attributes
    const n = new THREE.Vector3()
    let maxError = 0,
      cheeks = 0
    for (let i = 0; i < normal.count; i++) {
      n.fromBufferAttribute(normal, i)
      maxError = Math.max(maxError, Math.abs(n.length() - 1))
      if (
        aPart.getX(i) === 2 &&
        position.getY(i) > 1.5 && position.getY(i) < 1.65 &&
        Math.abs(n.y) > 0.05 &&
        Math.abs(n.y) < 0.98
      )
        cheeks++
    }
    expect(maxError).toBeLessThan(1e-5)
    expect(cheeks).toBeGreaterThan(0)
  }
  source.dispose()
})

it('keeps unrecognized shader bodies intact', () => {
  const sample = 'vec4 txT0 = texture2D(uTexTerrain, vFxW.xz * 0.036);'
  for (const shader of ['void main(){}', sample, sample + '} else {float fxTexWarm = txT0.b;'])
    expect(crowdSurface(shader)).toBe(shader)
})
