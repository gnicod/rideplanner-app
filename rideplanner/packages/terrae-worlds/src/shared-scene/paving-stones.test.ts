import { approachDistrict } from './stage-districts'
import * as THREE from 'three'
import { expect, it } from 'vitest'
import { groundContacts } from './ground-contacts'
import { pavingModel, pavingStones } from './paving-stones'
import { supporter, supporterStance } from './spectator'
import { pavementSection, pavingIndex } from './tour-roadside'

const slab = { x: -12, y: 1, z: 12, length: 6.1, height: .28, width: 5.75, yaw: .71, pitch: .12 }

it.each([true, false])('fits both shoes to a pitched panel across block boundaries, clap %s', (clap) => {
  const index = pavingIndex()
  index.add(slab)
  index.add({ ...slab, y: 5 })
  const mesh = new THREE.InstancedMesh(supporter(clap), new THREE.MeshBasicMaterial(), 1)
  const pose = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, .6, -.08))
    .scale(new THREE.Vector3(.94, .93, .93)).setPosition(-12, 1, 12)
  mesh.setMatrixAt(0, pose)
  index.settle(mesh)
  const top = pavementSection(slab)
  mesh.getMatrixAt(0, pose)
  const foot = supporterStance(clap)
  for (const s of [-1, 1]) {
    const p = new THREE.Vector3(s * foot.x, 0, s * foot.z - foot.toe).applyMatrix4(pose)
    expect(p.y).toBeCloseTo(top(p.x, p.z)!, 5)
  }
  expect(pose.elements[12]).toBe(-12)
  expect(pose.elements[14]).toBe(12)
})

it('steps back from the kerb only with two supported feet and the same raised hand', () => {
  const index = pavingIndex()
  index.add({ ...slab, yaw: 0, pitch: 0 })
  const mesh = new THREE.InstancedMesh(supporter(true), new THREE.MeshBasicMaterial(), 3)
  const pose = new THREE.Matrix4().setPosition(-12, 1, 14.86)
  mesh.setMatrixAt(0, pose)
  mesh.setMatrixAt(1, pose.clone().setPosition(-11, 1, 14.86))
  mesh.setMatrixAt(2, pose.clone().setPosition(-12, 4.1, 14.86))
  index.settle(mesh, (x, z) => x === -12 || z > 14.8 ? 1 : -1)
  mesh.getMatrixAt(0, pose)
  expect(pose.elements[14]).toBeLessThan(14.8)
  expect(pose.elements[13]).toBeCloseTo(1.14, 6)
  mesh.getMatrixAt(1, pose)
  expect(pose.elements[14]).toBeCloseTo(14.86, 5)
  mesh.getMatrixAt(2, pose)
  expect(pose.elements[13]).toBeCloseTo(4.1, 5)
  expect(pose.elements[14]).toBeCloseTo(14.86, 5)
})

it('keeps the kerb at local +Z, reuses ground shade and releases the shared tile', () => {
  const model = pavingModel()
  expect(model.groups).toHaveLength(0)
  const { uv, normal, position } = model.attributes
  for (let i = 0; i < uv.count; i++) {
    if (normal.getY(i) > 0) expect(uv.getY(i)).toBeCloseTo(.5 - position.getZ(i))
    if (normal.getY(i) === 0) expect(uv.getY(i)).toBeLessThan(.053)
  }
  const contacts = groundContacts(new THREE.MeshLambertMaterial(), { roadLighting: false })
  const m = pavingStones(new THREE.MeshLambertMaterial(), contacts.footprint)
  const sh = { uniforms: {} as Record<string, { value: THREE.Texture }>,
    vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' }
  m.onBeforeCompile(sh as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
  expect(sh.uniforms.walkShade.value).toBe(contacts.footprint.texture)
  expect(sh.uniforms.soleMask.value).toBe(contacts.footprint.soles.texture)
  expect(sh.fragmentShader).toContain('shoeShade(vWalk.zw)')
  expect(sh.vertexShader).toContain('instanceMatrix * slab')
  const tile = sh.uniforms.stoneTile.value
  expect(tile.generateMipmaps).toBe(true)
  expect(tile.format).toBe(THREE.RedFormat)
  const { width, height, data } = tile.image as { width: number; height: number; data: Uint8Array }
  expect(height).toBe(2 * width)
  const plain = width * width
  expect(data[47 * width + 140]).toBeLessThan(data[plain + 47 * width + 140])
  expect(data[7 * width + 140]).toBe(data[plain + 7 * width + 140])
  let released = 0
  tile.addEventListener('dispose', () => released++)
  m.dispose()
  expect(released).toBe(1)
  contacts.dispose()
})

it('preserves identical contact shade when skipping window light during daylight', () => {
  const day = groundContacts(new THREE.MeshLambertMaterial(), { roadLighting: false })
  const night = groundContacts(new THREE.MeshLambertMaterial())
  const home = new THREE.InstancedMesh(new THREE.BoxGeometry(7, 6, 9), new THREE.MeshBasicMaterial(), 1)
  home.name = 'house'
  for (const field of [day, night]) {
    field.register(home, false)
    field.update(0, 0)
  }
  expect(day.footprint.texture.image.data).toEqual(night.footprint.texture.image.data)
  expect(day.roadLight.texture.version).toBe(0)
  expect(night.roadLight.texture.version).toBeGreaterThan(0)
  day.update(0, 0, -6)
  expect(day.roadLight.texture.version).toBeGreaterThan(0)
  expect(day.roadLight.texture.image.data).toEqual(night.roadLight.texture.image.data)
  day.dispose()
  night.dispose()
})

it('lifts the front row from a low verge without sinking a higher path into a lower one', () => {
  const index = pavingIndex()
  index.add({ ...slab, yaw: 0, pitch: 0 })
  const mesh = new THREE.InstancedMesh(supporter(), new THREE.MeshBasicMaterial(), 2)
  const pose = new THREE.Matrix4().setPosition(-12, .55, 12)
  mesh.setMatrixAt(0, pose)
  mesh.setMatrixAt(1, pose.clone().setPosition(-12, 1.75, 12))
  index.settle(mesh)
  mesh.getMatrixAt(0, pose)
  expect(pose.elements[13]).toBeCloseTo(1.14, 5)
  mesh.getMatrixAt(1, pose)
  expect(pose.elements[13]).toBe(1.75)
})

it('grounds the roadside fence and skips texture uploads for distant tiles until a seek', () => {
  const land = new THREE.MeshLambertMaterial()
  const contacts = groundContacts(land)
  const texture = contacts.footprint.texture
  const pixels = texture.image.data as Uint8Array
  const beam = new THREE.BoxGeometry(8, 1, 0.2)
  const rail = new THREE.InstancedMesh(beam, land, 1)
  rail.name = 'rail'
  rail.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-480, 0, 0))
  contacts.update(0, 0)
  const before = texture.version
  contacts.register(rail, false)
  contacts.update(0, 0)
  expect(texture.version).toBe(before)
  contacts.update(-480, 0)
  expect(pixels.some(v => v > 0)).toBe(true)
  const lights = contacts.roadLight.texture.image.data as Uint8Array
  expect(lights.some(v => v > 0)).toBe(false)
  contacts.retire(rail)
  contacts.update(-480, 0)
  expect(pixels.some(v => v > 0)).toBe(false)
  contacts.dispose()
  beam.dispose()
  rail.dispose()
  land.dispose()
})

it.each([true, false])('faces both district kerbs toward the road and follows the hill, mirrored %s', mirror => {
  const s = Float64Array.from({ length: 501 }, (_, i) => i * 6)
  const track = { s, x: s, z: s.map(() => 0), y: s.map(m => m * .12), n: s.length,
    total: 3000, routeTotal: 3000, baseAlt: 0, truncated: false }
  const banks = new Set<number>()
  let crossings = 0
  const district = approachDistrict('gt-mende', track, 3000, 2700, mirror,
    (shape, x, y, z, length, height, width, ink, yaw = 0, pitch = 0) => {
      if (shape === 'box' && ink === '#737578') crossings++
      if (shape !== 'village-paving') return
      banks.add(Math.sign(z))
      expect(Math.cos(yaw) * z).toBeLessThan(0)
      const top = pavementSection({ x, y, z, length, height, width, yaw, pitch })
      expect(top(x + 2, z)! - top(x - 2, z)!).toBeCloseTo(.48)
    })
  district!.render(840, 1032)
  expect([...banks].sort()).toEqual([-1, 1])
  expect(crossings).toBeGreaterThan(0)
})

it('grounds parked cars without projecting window light from them at night', () => {
  const contacts = groundContacts(new THREE.MeshLambertMaterial())
  const car = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 1.4, 4), new THREE.MeshLambertMaterial(), 1)
  car.name = 'car'
  contacts.register(car, false)
  contacts.update(0, 0, -12)
  const shade = contacts.footprint.texture.image.data!
  expect(shade[128 * 256 + 128]).toBeGreaterThan(140)
  expect(contacts.roadLight.texture.image.data!.some(v => v > 0)).toBe(false)
  contacts.dispose()
  car.geometry.dispose()
  car.material.dispose()
  car.dispose()
})
