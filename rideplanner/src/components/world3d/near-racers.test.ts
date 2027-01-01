import { afterEach, expect, it, vi } from 'vitest'
import { Color, InstancedMesh, Scene } from 'three'
import { makeToon } from '@terrae/engine/scene'
import { createRace } from '../../lib/race/race'
import { syntheticProfile } from '../../lib/race/profiles'
import { racerPositions } from '../../lib/race/race-view'
import { buildRacers } from './ghost-scene'

afterEach(() => vi.unstubAllGlobals())

it('shares the player equipment across teammates and keeps opponents and distant riders separate', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const race = createRace({ size: 20, teammates: 2, difficulty: 'amateur', user: { ftpW: 180, weightKg: 70 } },
    syntheticProfile('flat', 3, 8), 3)
  const riders = racerPositions(race, 0)
  const mates = riders.filter(r => r.teammate)
  expect(mates).toHaveLength(2)
  const other = riders.find(r => !r.teammate)!
  const s = Float64Array.from({ length: 201 }, (_, i) => i)
  const track = { s, x: s, n: s.length, total: 200, routeTotal: 200, truncated: false, baseAlt: 0,
    z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length) }
  const scene = new Scene()
  const kit = { body: '#119988', band: '#fbbc11', frame: '#ed6311', helmet: '#fe9111' }
  const rig = buildRacers(scene, track, makeToon(), 60, false, undefined, kit)
  const active = (name: string) => scene.children.filter(m => m.name === name && (m as InstancedMesh).count) as InstancedMesh[]
  try {
    const pack = [...mates, other].map((r, i) => ({ ...r, distanceM: 50 + i * 2 }))
    rig.update(pack, 50, 0.016, false)
    expect(rig.count()).toBe(3)
    expect(active('rider-torso').every(m => m.castShadow && m.receiveShadow)).toBe(true)
    for (const [part, paint] of [['road-helmet', kit.helmet], ['bike-frame', kit.frame], ['rider-torso', kit.body]]) {
      const meshes = active(part)
      const team = meshes.find(m => m.count === 2)!
      const colours = team.geometry.getAttribute('color')
      const colour = new Color()
      expect(Array.from({ length: colours.count }, (_, i) => colour.fromBufferAttribute(colours, i).getHexString())).toContain(paint.slice(1))
      const rival = meshes.find(m => m.count === 1)!
      rival.getColorAt(0, colour)
      expect(colour.getHexString()).toBe((part === 'rider-torso' ? other.colour : other.secondary!).slice(1))
    }
    // Both legs of each near rider survive instancing. Each ink draw
    // uses its own parent's exact transform, including after a pack split.
    const thighs = active('left-thigh')
    expect(thighs.map(m => m.count).sort()).toEqual([2, 4])
    for (const thigh of thighs) {
      expect(thigh.instanceMatrix.count).toBeGreaterThanOrEqual(thigh.count)
      expect(scene.children.filter(m => (m as InstancedMesh).instanceMatrix === thigh.instanceMatrix)).toHaveLength(2)
      expect(thigh.instanceMatrix.array.slice(0,16)).not.toEqual(thigh.instanceMatrix.array.slice(16,32))
    }
    const rivalFrame = active('bike-frame').find(m => m.count === 1)!
    const version = rivalFrame.instanceColor!.version
    rig.update(pack, 50, 0.016, false)
    expect(rivalFrame.instanceColor!.version).toBe(version)
    rig.update(pack.map(r => r.teammate ? r : {...r, secondary:'#ee3388'}), 50, 0.016, false)
    expect(rivalFrame.instanceColor!.version).toBeGreaterThan(version)
    const teamJersey = { primary: '#a331c9', secondary: '#ffcb35' }
    race.data.config.playerTeam = { name: 'Test Club', kit: teamJersey }
    const selected = racerPositions(race, 50).filter(r => r.teammate)
    rig.update(selected, 50, 0.016, false)
    const fabric = active('rider-torso').find(m => m.count === 2)!.geometry.getAttribute('color')
    const colours = new Set(Array.from({ length: fabric.count }, (_, i) => new Color().fromBufferAttribute(fabric, i).getHexString()))
    expect(colours.has(teamJersey.primary.slice(1))).toBe(true)
    expect(colours.has(teamJersey.secondary.slice(1))).toBe(true)
    rig.setTT(true)
    rig.update(pack, 50, 0.016, false)
    expect(active('road-helmet')).toHaveLength(0)
    expect(active('tt-helmet').map(m => m.count)).toEqual([2, 1])
    expect(active('bike-frame').map(m => m.count)).toEqual([2, 1])
    rig.update(pack, 100, 0.016, false)
    expect(active('bike-frame')).toHaveLength(0)
    expect(rig.count()).toBe(3)
    rig.update(null, 100, 0.016, false)
    expect(rig.count()).toBe(0)
    expect(scene.children.every(mesh => !mesh.visible)).toBe(true)
    rig.update(pack, 50, 0.016, false)
    expect(active('tt-helmet').every(mesh => mesh.visible)).toBe(true)
    expect(scene.children.some(mesh => mesh.visible)).toBe(true)
  } finally {
    rig.dispose()
  }
  expect(scene.children).toHaveLength(0)
})

it('prepares and releases depth materials for racers added after the initial scene', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const s = Float64Array.from({ length: 201 }, (_, i) => i)
  const track = {
    s, x: s, n: s.length, total: 200, routeTotal: 200, truncated: false, baseAlt: 0,
    z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length),
  }
  const scene = new Scene()
  const rig = buildRacers(scene, track, makeToon(), 60, false, 4)
  const released = vi.fn()
  try {
    const group = [{ id: 1, distanceM: 51, speedMs: 8, lane: 0, colour: '#faba44' }]
    rig.update(group, 50, .016, false)
    const bikes = scene.children.filter((m): m is InstancedMesh =>
      m instanceof InstancedMesh && m.visible && m.castShadow && !!m.instanceColor)
    expect(bikes.length).toBeGreaterThan(1)
    const depth = bikes[0].customDepthMaterial!
    expect(depth.type).toBe('MeshDepthMaterial')
    depth.addEventListener('dispose', released)
    rig.update([{ ...group[0], colour: '#265444' }], 51, .016, false)
    for (const bike of bikes) expect(bike.customDepthMaterial).toBe(depth)
  } finally {
    rig.dispose()
  }
  expect(released).toHaveBeenCalledOnce()
})
