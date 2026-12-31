import { Color, Mesh, MeshLambertMaterial } from 'three'
import { expect, it } from 'vitest'
import { RIDER_PAINT } from '../shared/rider-equipment'
import { makeRider } from './rider'

it.each([0, 1, 2])('keeps the indexed helmet and paint intact on road cut %i', (variant) => {
  const rider = makeRider((options) => new MeshLambertMaterial(options), 1, {
    body: '#d97b15',
    band: '#242635',
    equipment: { helmet: { variant, tone: 'ocean' } },
  })
  try {
    const head = rider.group.getObjectByName('road-helmet')
    if (!(head instanceof Mesh)) throw Error('Missing helmet')
    const geometry = head.geometry
    const index = geometry.getIndex()
    const { position, normal, color } = geometry.attributes
    expect(index).toBeTruthy()
    expect(new Set(index.array).size).toBeLessThan(index.count)
    expect(index.array.every((i: number) => i < position.count)).toBe(true)
    for (const attr of [position, normal, color]) {
      expect(attr.count).toBe(position.count)
      expect(attr.array.every(Number.isFinite)).toBe(true)
    }
    const paint = new Color(RIDER_PAINT.ocean)
    let painted = 0
    for (let i = 0; i < color.count; i++) {
      if (color.getX(i) === Math.fround(paint.r) && color.getY(i) === Math.fround(paint.g) && color.getZ(i) === Math.fround(paint.b)) painted++
    }
    expect(painted).toBeGreaterThan(0)
    const before = color.array.slice()
    rider.setJersey('green')
    rider.setTT(true)
    rider.setTT(false)
    expect(head.geometry.getIndex()).toBe(index)
    expect(head.geometry.getAttribute('color').array).toEqual(before)
  } finally {
    rider.dispose()
  }
})
