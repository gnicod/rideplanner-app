import * as THREE from 'three'
import { supporter, supporterStance } from './spectator'
import { expect, it } from 'vitest'
import { groundContacts, type GroundFoot } from './ground-contacts'

const field = () => groundContacts(new THREE.MeshLambertMaterial(), { roadLighting: false })

function grove(): GroundFoot[] {
  return Array.from({ length: 1701 }, (_, i) => ({
    x: (i * 41) % 387 - 183.5,
    z: (i * 109) % 401 - 206.75,
    a: i % 6 + .92, b: i % 5 + .8,
    cos: Math.cos(i), sin: Math.sin(i),
    strength: 118 + i % 60, square: i % 3 === 0, lantern: i % 21 === 0,
  }))
}

it('matches a full repaint across row edges, direction changes, teleports, dusk and moving scenery', () => {
  const feet = grove()
  const map = field()
  map.registerFeet(new THREE.Mesh(), feet)
  const extra = new THREE.Mesh()
  const house = { ...feet[3], x: 59, z: 15, strength: 255, a: 12, b: 12 }
  let added = false
  function check(x: number, z: number, sun = 40) {
    const full = field()
    full.registerFeet(new THREE.Mesh(), added ? [...feet, house] : feet)
    full.update(x, z, sun)
    map.update(x, z, sun)
    expect(map.footprint.centre.equals(full.footprint.centre)).toBe(true)
    const same = (a: THREE.DataTexture, b: THREE.DataTexture) => {
      const expected = b.image.data
      const actual = a.image.data
      return !!actual && !!expected && actual.length === expected.length &&
        actual.every((byte, i) => byte === expected[i])
    }
    expect(same(map.footprint.texture, full.footprint.texture)).toBe(true)
    if (sun < 0) expect(same(map.roadLight.texture, full.roadLight.texture)).toBe(true)
    full.dispose()
  }
  check(0, 0)
  check(24, 0)
  check(48, 0)
  map.registerFeet(extra, [house])
  added = true
  check(48, 24)
  check(48, 48)
  check(24, 48)
  check(24, 24)
  map.retire(extra)
  added = false
  check(0, 24)
  check(-24, 0)
  check(-48, 0, -8)
  check(-72, 0, -8)
  check(-72, -24)
  check(-72, -48)
  check(96, -48)
  check(96, -24)
  map.dispose()
})

it.each([false, true])('pins two rotating shoe prints to the terrain grid, clap %s', clap => {
  const shape = supporter(clap)
  const stand = new THREE.InstancedMesh(shape, new THREE.MeshLambertMaterial(), 1)
  const { x, toe, z } = supporterStance(clap)
  // Place the midpoint on an exact sample rather than rounding it to a shoe.
  const pose = new THREE.Matrix4().makeRotationY(.85).scale(new THREE.Vector3(1.13, 1, .95))
    .setPosition(14.0625 + Math.sin(.85) * .95 * toe, .4, -7.0625 + Math.cos(.85) * .95 * toe)
  stand.setMatrixAt(0, pose)
  const map = field()
  map.register(stand, false)
  const { centre, soles } = map.footprint
  const { texture, offset } = soles
  const read = (p: THREE.Vector3) => {
    const u = Math.floor(((p.x - centre.x) / 32 + offset.x) * 256)
    const v = Math.floor(((p.z - centre.y) / 32 + offset.y) * 256)
    return texture.image.data![v * 256 + u]
  }
  const footprints = [-1, 1].map(side => new THREE.Vector3(x * side, 0, z * side - toe).applyMatrix4(pose))
  map.update(11, -7)
  const first = footprints.map(read)
  expect(first.every(v => v > 150)).toBe(true)
  expect(read(new THREE.Vector3(0, 0, -toe).applyMatrix4(pose))).toBeLessThan(110)
  const version = texture.version
  map.update(11.9, -6.5)
  expect(texture.version).toBe(version)
  // The broad grid snaps first, then the fine grid. Neither moves a shoe.
  for (const x of [12.1, 15.1, 10.1]) {
    map.update(x, -7)
    expect(footprints.map(read)).toEqual(first)
  }
  map.update(500, 300)
  expect(offset.z).toBeGreaterThan(5)
  map.update(12.1, -7)
  expect(footprints.map(read)).toEqual(first)
  map.retire(stand)
  map.update(12.1, -7)
  expect(offset.z).toBeGreaterThan(5)
  expect(texture.image.data!.some(v => v > 0)).toBe(false)
  map.dispose()
  stand.dispose()
  shape.dispose()
})
