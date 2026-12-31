import { expect, it } from 'vitest'
import {
  BoxGeometry,
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PerspectiveCamera,
} from 'three'
import { indexRigidPart } from '../../../packages/terrae-cycling/riders'
import { windowRaceStructure } from './race-structure'

it('reconstructs every rigid corner exactly, including face normals and one-bit paint differences', () => {
  const part = new BoxGeometry(1, 1, 1, 3, 3, 3).toNonIndexed()
  part.deleteAttribute('uv')
  const paint = new Float32BufferAttribute(new Float32Array(part.attributes.position.count * 3).fill(1), 3)
  paint.setX(0, 1 + 2 ** -23)
  part.setAttribute('color', paint)
  const original = part.clone()
  indexRigidPart(part)
  expect(part.index?.count).toBe(original.attributes.position.count)
  const unique = new Set(part.index!.array)
  expect(unique.size).toBeLessThan(part.index!.count)
  for (const attr of Object.values(part.attributes)) expect(attr.count).toBe(unique.size)
  expect(Math.max(...unique)).toBe(unique.size - 1)
  const restored = part.toNonIndexed()
  for (const [k, v] of Object.entries(original.attributes)) expect(restored.attributes[k].array).toEqual(v.array)
  const index = part.index
  indexRigidPart(part)
  expect(part.index).toBe(index)
})

it('selects separate triangle windows for the race camera, shadow map, and reverse view', () => {
  const positions: number[] = []
  for (let i = 0; i < 128 * 12; i++) {
    const x = i < 128 * 5 ? 0 : 1000
    positions.push(x, 0, -10, x, 1, -10, x + 1, 0, -10)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  const mesh = new Mesh(geo, new MeshBasicMaterial())
  mesh.position.x = -100
  mesh.updateMatrixWorld()
  windowRaceStructure(mesh)
  const camera = new PerspectiveCamera(65, 1, 0.5, 50)
  const light = new OrthographicCamera(-5, 5, 5, -5, 1, 50)
  const range = (x: number) => {
    camera.position.x = x
    camera.updateMatrixWorld()
    mesh.onBeforeRender(null!, null!, camera, geo, mesh.material, null!)
    return { ...geo.drawRange }
  }
  const stride = 128 * 3
  expect(range(-100)).toEqual({ start: 0, count: 5 * stride })
  light.position.x = 900
  light.updateMatrixWorld()
  mesh.onBeforeShadow(null!, null!, camera, light, geo, mesh.material, null!)
  expect(geo.drawRange).toEqual({ start: 5 * stride, count: 7 * stride })
  expect(range(-100)).toEqual({ start: 0, count: 5 * stride })
  expect(range(300).count).toBe(0)
  expect(range(900)).toEqual({ start: 5 * stride, count: 7 * stride })
})

it('compacts large static parts without merging signed zero or changing the draw range', () => {
  const part = new BufferGeometry()
  const corners = 65538
  const p = new Float32BufferAttribute(new Float32Array(corners * 3), 3)
  p.setX(corners - 1, -0)
  p.name = 'helmet'
  part.setAttribute('position', p)
  part.setDrawRange(3, corners - 3)
  indexRigidPart(part)
  expect(part.index?.array).toBeInstanceOf(Uint16Array)
  expect(part.index?.count).toBe(corners)
  const position = part.getAttribute('position')
  expect(position.count).toBe(2)
  expect(position.name).toBe('helmet')
  expect(position.getX(part.index!.getX(0))).toBe(0)
  expect(position.getX(part.index!.getX(corners - 1))).toBe(-0)
  expect(part.drawRange).toEqual({ start: 3, count: corners - 3 })
})

it('leaves per-instance and dynamic attributes with their original vertex references', () => {
  for (const attr of [
    new InstancedBufferAttribute(new Float32Array(180), 3),
    new Float32BufferAttribute(new Float32Array(180), 3).setUsage(DynamicDrawUsage),
  ]) {
    const part = new BufferGeometry()
    const position = new Float32BufferAttribute(new Float32Array(180), 3)
    part.setAttribute('position', position)
    part.setAttribute('color', attr)
    indexRigidPart(part)
    expect(part.index).toBeNull()
    expect(part.getAttribute('position')).toBe(position)
    expect(part.getAttribute('color')).toBe(attr)
  }
})
