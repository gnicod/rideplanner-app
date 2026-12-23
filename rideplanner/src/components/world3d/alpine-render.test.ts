import { blossomDrift } from '../../../packages/terrae-worlds/src/shared-scene/blossom-drift'
import { ferryGeometry, ferryPose } from '../../../packages/terrae-worlds/src/shared-scene/fjord-ferry'
import { compiledWorld } from '../../../packages/terrae-worlds'
import { networkGround } from '../../../packages/terrae-worlds/src/shared-scene/open-world-roads'
import { describe, expect, it, vi } from 'vitest'
import { BufferGeometry, Group, InstancedMesh, MeshLambertMaterial, Scene } from 'three'
import { buildTrack, localProjection } from '@terrae/engine/routes'
import { makeToon } from '@terrae/engine/scene'
import { coastalTerrainLod } from '../../../packages/terrae-worlds/src/shared-scene/coastal-detail'
import { roadsideFans, routeStops } from '../../../packages/terrae-worlds/src/shared-scene/roadside-fans'
import { harvestVines } from '../../../packages/terrae-worlds/src/shared-scene/revermont-models'
import { alpineFan } from '../../../packages/terrae-worlds/src/shared-scene/alpine-fans'
import { buildRacers } from './ghost-scene'

describe('alpine broadcast', () => {
  it('changes the stripe by the pole from blue to green on Gardena', () => {
    for (const country of ['italy', 'france'] as const) {
      const { geometry } = alpineFan('flag', country)
      const colours = geometry.attributes.color
      const pole = colours.count - 18 * 12 // 18 double-sided cloth panels
      expect(colours.getY(pole) > colours.getZ(pole)).toBe(country === 'italy')
      geometry.dispose()
    }
  })
  it.each(['flag', 'wave', 'clap'] as const)('grounds the %s pose and keeps all triangles coloured', pose => {
    const { geometry: fan, update } = alpineFan(pose)
    fan.computeBoundingBox()
    const { min, max } = fan.boundingBox!
    expect(Math.abs(min.y)).toBeLessThan(.03)
    expect(max.y).toBeGreaterThan(pose === 'flag' ? 2.5 : 1.65)
    expect(max.y).toBeLessThan(pose === 'flag' ? 2.8 : 2.1)
    expect(fan.attributes.position.count).toBe(fan.attributes.color.count)
    expect(fan.attributes.position.array.every(Number.isFinite)).toBe(true)
    const positions = fan.attributes.position.array
    const rest = positions.slice()
    update(.33)
    expect(positions).not.toEqual(rest)
    for (let i = 0; i < positions.length; i += 3) {
      if (rest[i+1] < .8) expect(positions.slice(i, i+3)).toEqual(rest.slice(i, i+3))
    }
    update(0)
    expect(positions).toEqual(rest)
    fan.dispose()
  })

  it('keeps rider poses independent and hides the close batches when the group leaves', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
    try {
      const scene = new Scene()
      const track = buildTrack([
        { lat: 46, lng: 6, elevation: 800, distance: 0 },
        { lat: 46, lng: 6.01, elevation: 835, distance: 773 },
      ], localProjection(6, 46))!
      const racers = buildRacers(scene, track, makeToon(), 60, false, 3)
      const group = [1, 2, 3].map(id => ({
        id, speedMs: 5, lane: 1.2, distanceM: 100 + 3 * id, colour: '#44ff55', standing: id === 1,
      }))
      const active = () => scene.children.filter((m): m is InstancedMesh => m instanceof InstancedMesh && m.count > 0)
      for (let i = 0; i < 30; i++) racers.update(group, 100, 1 / 30, false)
      expect(racers.count()).toBe(3)
      expect(active().length).toBeGreaterThan(3)
      const pose = () => active().map(m => Array.from(m.instanceMatrix.array))
      const first = pose()
      expect(first.flat().every(Number.isFinite)).toBe(true)
      racers.update(group, 100, 1 / 30, false)
      expect(pose()).not.toEqual(first)
      racers.update(group, 100, 0, true)
      const paused = pose()
      racers.update(group, 100, .1, true)
      expect(pose()).toEqual(paused)
      racers.update(null, 100, .1, false)
      expect(active()).toHaveLength(0)
      racers.dispose()
      expect(scene.children).toHaveLength(0)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('Maresme terrain', () => {
  it('joins the near strip to the horizon without gaps on jumps in either direction', () => {
    const terrain = new BufferGeometry()
    const rows = 1003 // Includes an incomplete final group of eight.
    const faces = []
    for (let row = 0; row < rows; row++) {
      const a = 2 * row
      faces.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    terrain.setIndex(faces)
    const update = coastalTerrainLod(terrain, 2)
    for (const centre of [0, 504, rows, 48]) {
      update(centre)
      const indices = terrain.getIndex()!.array
      const count = terrain.drawRange.count
      expect(count).toBeLessThan(faces.length)
      let row = 0
      for (let i = 0; i < count; i += 6) {
        const a = 2 * row
        const b = indices[i + 2]
        expect(Array.from(indices.subarray(i, i + 6))).toEqual([a, a + 1, b, a + 1, b + 1, b])
        if (Math.abs(row - centre) < 190) expect(b).toBe(a + 2)
        row = b / 2
      }
      expect(row).toBe(rows)
    }
    terrain.dispose()
  })
})

describe('Jura wine country', () => {
  it('places the speaker on the vineyard road and maps it back to rider coordinates', () => {
    const road = buildTrack([
      { lat: 46, lng: 6, elevation: 350, distance: 0 },
      { lat: 46, lng: 6.04, elevation: 350, distance: 3090 },
    ], localProjection(6, 46))!
    const origin = { x: 138, z: 50 }
    const ride = { ...road, x: road.x.map(x => x - origin.x), z: road.z.map(z => z - origin.z) }
    const root = new Group()
    const material = new MeshLambertMaterial()
    const fans = roadsideFans(root, road, ride, origin, () => road.baseAlt, material, 'jura')
    expect(fans.callerAt(1545)?.index).toBe(4)
    expect(fans.callerAt(1545)?.z).toBeCloseTo(4.67 - origin.z)
    expect(fans.callerAt(1680)?.index).toBe(6)
    expect(fans.callerAt(1615)).toBeUndefined()
    expect(fans.roadsideCrowd(1615)).toBe(0)
    fans.update(0, .1)
    expect(root.children.every(g => !g.visible)).toBe(true)
    fans.dispose()
    material.dispose()
  })

  it('keeps the near vineyard mesh finite with complete colours', () => {
    const vine = harvestVines()
    expect(vine.attributes.color.count).toBe(vine.attributes.position.count)
    expect(vine.attributes.normal.array.every(Number.isFinite)).toBe(true)
    vine.dispose()
  })
})

describe('Norwegian fjord', () => {
  it('keeps the hull and the tips of the wake clear of the shore through a full circuit', () => {
    const norway = compiledWorld('norway')
    const { coarseHeight } = networkGround(norway, 12.5)
    const shore = norway.roads.get('south')!.track
    let clearance = Infinity
    let highest = -Infinity
    for (let time = 0; time <= 186; time += .5) {
      const { x, z, yaw } = ferryPose(time)
      // Include the existing sailboat moorings from frontier-landmarks.
      for (let i = 65; i < shore.n; i += 54) {
        const d = Math.hypot(x - shore.x[i], z - (shore.z[i] + 113 + 57 * Math.cos(i)))
        clearance = Math.min(clearance, d)
      }
      for (const u of [-42, -14, 0, 16]) {
        for (const v of [-11, 0, 11]) {
          highest = Math.max(highest, coarseHeight(x + u * Math.cos(yaw) + v * Math.sin(yaw),
            z - u * Math.sin(yaw) + v * Math.cos(yaw)))
        }
      }
    }
    expect(highest).toBeLessThan(-2)
    expect(clearance).toBeGreaterThan(32)
    const hull = ferryGeometry()
    expect(hull.attributes.position.count).toBe(hull.attributes.color.count)
    expect(hull.attributes.normal.array.every(Number.isFinite)).toBe(true)
    hull.dispose()
  })

  it('uses the Norwegian cross with a blue centre and white border', () => {
    const {geometry} = alpineFan('flag', 'norway')
    const ink = geometry.attributes.color
    const stripe = (column: number, row: number) => {
      const i = ink.count - (110 - row * 22 - column) * 12
      return [ink.getX(i), ink.getY(i), ink.getZ(i)]
    }
    const red = stripe(0, 0), blue = stripe(7, 0), white = stripe(6, 0)
    expect(red[0]).toBeGreaterThan(red[2])
    expect(blue[2]).toBeGreaterThan(blue[0])
    expect(Math.min(...white)).toBeGreaterThan(.9)
    expect(stripe(16, 2)).toEqual(blue)
    expect(stripe(16, 1)).toEqual(white)
    geometry.dispose()
  })
})

describe('broadcast routes', () => {
  it('switches verges, rejects unsafe terrain and locates voices relative to the rider', () => {
    const ride = buildTrack([
      { lat: 46, lng: 6, elevation: 350, distance: 0 },
      { lat: 46, lng: 6.04, elevation: 350, distance: 3090 },
    ], localProjection(6, 46))!
    const origin = { x: 1200, z: -100 }
    expect(routeStops(ride, origin, () => false)).toEqual([])
    const stops = routeStops(ride, origin, (x, z, y) => x > 1300 && z > -96 && y > 349)
    expect(stops.length).toBeGreaterThan(1)
    expect(stops.every(stop => stop[1] === 1)).toBe(true)
    const root = new Group()
    const material = new MeshLambertMaterial()
    const fans = roadsideFans(root, ride, ride, origin, () => 350, material, 'tuscany', stops)
    const call = fans.callerAt(184)!
    expect(call.x).toBeCloseTo(184, 0)
    expect(call.z).toBeCloseTo(4.67, 1)
    expect(call.y).toBeLessThan(2)
    expect(fans.roadsideCrowd(184)).toBe(1)
    fans.dispose()
    expect(root.children).toHaveLength(0)
    material.dispose()
  })

  it('keeps drifting petals local and stationary while the clock is paused', () => {
    const road = compiledWorld('japan').roads.get('south')!.track
    const root = new Group()
    const material = new MeshLambertMaterial()
    const petals = blossomDrift(root, road, material)
    const mesh = root.children[0] as InstancedMesh
    const update = (t: number) => petals.update(road.x[660], road.z[660], t)
    update(0)
    expect(mesh.count).toBeGreaterThan(0)
    const initial = mesh.instanceMatrix.array.slice()
    update(0)
    expect(mesh.instanceMatrix.array).toEqual(initial)
    update(1)
    expect(mesh.instanceMatrix.array).not.toEqual(initial)
    petals.update(1e5, 1e5, 1)
    expect(mesh.visible).toBe(false)
    petals.dispose()
    material.dispose()
  })
})
