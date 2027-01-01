import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { landscapeStyle } from '../../packages/terrae-worlds/src/shared-scene/landscape-style'
import { regionalModel } from '../../packages/terrae-worlds/src/shared-scene/regional-models'
import { timberFinish } from '../../packages/terrae-worlds/src/shared-scene/timber'

it('preserves the hardware, regional colours and board axes at all three distances', () => {
  for (const id of ['norway', 'japan', 'dales']) {
    const style = landscapeStyle(id)!
    expect(regionalModel('fell-wall', style)!.full.hasAttribute('aTimber')).toBe(false)
    for (const name of ['rail', 'field-gate'] as const) {
      const model = regionalModel(name, style)!
      const a = model.full.attributes.aTimber
      expect(a.count).toBe(model.full.attributes.position.count)
      expect(model.mid.attributes.aTimber).toBe(a)
      expect(model.far.attributes.aTimber).toBe(a)
      const axes = new Set<number>()
      for (let i = 0; i < a.count; i++) {
        axes.add(a.getW(i))
        if (a.getW(i)) expect(a.getZ(i)).toBe(model.full.attributes.position.getY(i))
      }
      expect(axes).toEqual(new Set([-1, 0, 1]))
      model.dispose()
      model.full.dispose()
    }
  }
})

it('tracks both slopes of the crossed braces on a cedar rail', () => {
  const { attributes } = regionalModel('rail', landscapeStyle('norway')!)!.full
  const p = attributes.position, uv = attributes.aTimber
  const slopes = new Set<number>()
  for (let i = 0; i < p.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = i + j, b = i + (j + 1) % 3
      const dx = p.getX(a) - p.getX(b), dy = p.getY(a) - p.getY(b)
      if (Math.abs(dx) < 3 || Math.abs(Math.abs(dy) - .5) > .001 || p.getZ(a) !== p.getZ(b)) continue
      expect(uv.getY(a)).toBeCloseTo(uv.getY(b), 4)
      slopes.add(Math.sign(dy / dx))
    }
  }
  expect(slopes).toEqual(new Set([-1, 1]))
})

it('borrows the ground texture and keeps the existing lighting hook', () => {
  const marks = new THREE.Texture()
  const dispose = vi.spyOn(marks, 'dispose')
  const material = new THREE.MeshLambertMaterial()
  const hook = vi.spyOn(material, 'onBeforeCompile')
  const key = material.customProgramCacheKey()
  timberFinish(material, marks)
  expect(material.customProgramCacheKey()).not.toBe(key)
  const sh = { ...THREE.ShaderLib.lambert, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(sh, {} as THREE.WebGLRenderer)
  expect(hook).toHaveBeenCalledOnce()
  expect(sh.uniforms.woodMarks.value).toBe(marks)
  material.dispose()
  expect(dispose).not.toHaveBeenCalled()
  marks.dispose()
})
