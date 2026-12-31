import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { RaceNumbers } from './race-numbers'

afterEach(() => vi.unstubAllGlobals())

it('prints one sheet per field and changes numbers only when the riders exchange slots', () => {
  const ctx = { fillRect: vi.fn(), fillText: vi.fn(), strokeText: vi.fn() }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  const field = new RaceNumbers()
  const base = new THREE.MeshLambertMaterial()
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(), base, 12)
  const hip = new THREE.Vector3()
  const shoulder = new THREE.Vector3(0.6, 0.3, 0)
  const mark = field.attach(body, hip, shoulder)!
  const index = body.geometry.getAttribute('aDossard') as THREE.InstancedBufferAttribute
  mark(0, 12)
  mark(1, 59)
  const version = index.version
  mark(0, 12)
  mark(1, 59)
  expect(index.version).toBe(version)
  mark(0, 59)
  mark(1, 12)
  expect([index.getX(0), index.getX(1)]).toEqual([59, 12])
  const lifted = new THREE.InstancedMesh(new THREE.BoxGeometry(), base, 12)
  field.attach(lifted, hip, shoulder)
  expect(ctx.fillText).toHaveBeenCalledTimes(64)
  expect(ctx.strokeText.mock.calls).toEqual(ctx.fillText.mock.calls)
  expect(ctx.fillText.mock.calls[59][0]).toBe('60')
  expect(lifted.geometry.getAttribute('aDossard')).not.toBe(index)
  const drop = vi.fn()
  base.addEventListener('dispose', drop)
  body.material.addEventListener('dispose', drop)
  lifted.material.addEventListener('dispose', drop)
  field.dispose()
  expect(drop).toHaveBeenCalledTimes(2)
})

it('preserves the original kit if the browser has no canvas context', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const field = new RaceNumbers()
  const base = new THREE.MeshLambertMaterial()
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(), base, 60)
  expect(field.attach(body, new THREE.Vector3(), new THREE.Vector3(1, 0, 0))).toBeUndefined()
  expect(body.material).toBe(base)
  expect(body.geometry.hasAttribute('aDossard')).toBe(false)
  field.dispose()
})

it('shares one sheet across poses and reprints the event strip only on a tour change', () => {
  const ctx = { fillRect: vi.fn(), fillText: vi.fn(), strokeText: vi.fn() }
  const createElement = vi.fn(() => ({ getContext: () => ctx }))
  vi.stubGlobal('document', { createElement })
  const field = new RaceNumbers()
  const kit = new THREE.MeshLambertMaterial()
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(), kit, 2)
  const hip = new THREE.Vector3()
  const shoulder = new THREE.Vector3(0.6, 0.3, 0)
  field.setPalette('tour')
  expect(createElement).not.toHaveBeenCalled()
  field.attach(body, hip, shoulder)
  const standing = new THREE.InstancedMesh(body.geometry.clone(), kit, 2)
  field.attach(standing, hip, shoulder)
  field.setPalette('tour')
  expect(ctx.fillText.mock.calls[0][0]).toBe('RÉGIONS')
  expect(ctx.strokeText).toHaveBeenCalledTimes(64)
  field.setPalette('giro')
  expect(ctx.fillText.mock.calls.at(-2)?.[0]).toBe('TERRE')
  expect(ctx.fillText.mock.calls.at(-1)?.[0]).toBe('64')
  field.setPalette('giro')
  expect(ctx.strokeText).toHaveBeenCalledTimes(128)
  expect(createElement).toHaveBeenCalledTimes(1)
  field.dispose()
  standing.geometry.dispose()
  body.geometry.dispose()
  kit.dispose()
})
