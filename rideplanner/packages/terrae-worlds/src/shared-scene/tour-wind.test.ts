import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { flagHeight, flagStaff, flyingCloth, plantFlag } from './tour-wind'
import { climbPaint, fanArt } from './tour-paint'

afterEach(() => vi.unstubAllGlobals())

describe('race flags', () => {
  it('pins the full edge to the planted pole through bends, lean and changes of side', () => {
    for (const dir of [-1, 1])
      for (const yaw of [-2.9, -0.6, 0, 1.7]) {
        const staff = flagStaff(124, 19, -88, yaw, 4.12, dir * 0.078)
        const fittings: THREE.Vector3[] = []
        const axis = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(0, yaw, staff.lean))
        plantFlag((_, x, y, z) => fittings.push(new THREE.Vector3(x, y, z)), staff, 1.22)
        const [pole, top, bottom] = fittings
        const cloth = flyingCloth(staff, 311, dir, 1.22)
        for (const v of [0, 0.25, 0.5, 0.75, 1]) {
          const vertex = cloth(0, v)
          expect(vertex[6]).toBe(0)
          const point = new THREE.Vector3().fromArray(vertex)
          expect(point.clone().sub(pole).cross(axis).length()).toBeLessThan(1e-10)
          if (v === 0 || v === 1) expect(point.distanceTo(v ? bottom : top)).toBeLessThan(0.04)
        }
      }
  })

  it('keeps low poles and the biggest camper flags above spectators at maximum wind deflection', () => {
    let minimum = Infinity
    for (const height of [3.94, 4.12, 4.8, 5.63])
      for (const size of [0.88, 1.1, 1.35, 1.44]) {
        const staff = flagStaff(0, 0, 0, 0.54, flagHeight(height, size, 0.078), 0.078)
        for (let station = 0; station < 300; station += 5) {
          const point = flyingCloth(staff, station, 1, size)
          for (let i = 0; i <= 14; i++) {
            const u = i / 14
            const vertex = point(u, 1)
            const swing = size * u * (0.122 + 0.053 * vertex[9] + 0.081 + 0.053 * u * u)
            minimum = Math.min(minimum, vertex[1] - swing)
          }
        }
      }
    expect(minimum).toBeGreaterThan(2.2)
  })

  it('sews pennant tips together and varies the resting folds independently of frame rate', () => {
    const staff = flagStaff(0, 0, 0, 0.34, 4.9, -0.06)
    const points = [31, 42, 59, 81].map((s) => {
      const cut = flyingCloth(staff, s, 1, 1, true)
      expect(cut(1, 0)).toEqual(cut(1, 1))
      expect(cut(1, 0)).toEqual(cut(1, 0.5))
      expect(cut(1, 0)).toEqual(flyingCloth(staff, s, 1, 1, true)(1, 0))
      return cut(1, 0)[1]
    })
    expect(Math.max(...points) - Math.min(...points)).toBeGreaterThan(0.2)
  })

  it('batches village, summit and Paris cloth with a shared shadow clock, then clears the sector', () => {
    const ctx = new Proxy({}, { get: () => () => {} })
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
    const s = Float64Array.of(0, 100)
    const track = { n: 2, total: 100, routeTotal: 100, truncated: false, baseAlt: 0, s, x: s, z: s, y: s }
    const art = fanArt('gt-laruns', track, () => 0, climbPaint('gt-laruns', 6700))
    const group = new THREE.Group()
    const staff = flagStaff(124, 19, -88, 0.43, 4.12, 0.078)
    art.flag(staff, 78, 1, 1.18, 0)
    art.pennant(staff, 40, -1, 1.05, '#ffff0a', '#feccaa')
    art.drape(4, 6, 3, 4, 3)
    art.flush(group)
    art.flush(group)
    expect(group.children).toHaveLength(1)
    const mesh = group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
    const { position, fly, cut, color } = mesh.geometry.attributes
    for (const attr of [fly, cut, color]) expect(attr.count).toBe(position.count)
    // The hoist and the fly edge keep their dye. Only tension near
    // the ties darkens, without an extra texture or camera mesh.
    for (let j = 0; j < 5; j++) {
      expect(color.getX(j * 15)).toBe(1)
      expect(color.getX(j * 15 + 14)).toBe(1)
      expect(color.getX(j * 15 + 3)).toBeLessThan(1)
    }
    // Paris hangs from the crossbar, leaving its lower hem free.
    for (let i = position.count - 70; i < position.count - 60; i++) {
      expect(fly.getX(i)).toBe(0)
      expect(position.getY(i)).toBe(6)
      expect(color.getX(i)).toBe(1)
    }
    const compile = (m: THREE.Material) => {
      const sh = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '#include <map_fragment>' }
      m.onBeforeCompile(sh as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
      return sh as typeof sh & { uniforms: { seconds: { value: number } } }
    }
    const view = compile(mesh.material),
      depth = compile(mesh.customDepthMaterial!)
    expect(view.vertexShader).toEqual(depth.vertexShader)
    expect(view.uniforms.seconds).toBe(depth.uniforms.seconds)
    art.update(0.15)
    expect(depth.uniforms.seconds.value).toBeCloseTo(0.15)
    mesh.geometry.dispose()
    art.dispose()
  })
})
