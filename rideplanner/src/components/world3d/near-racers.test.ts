import { makeRider } from '../../../packages/terrae-cycling/riders'
import { afterEach, expect, it, vi } from 'vitest'
import { Color, InstancedMesh, type Mesh, Scene } from 'three'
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
    expect(thighs.map(m => m.count)).toEqual([6])
    expect(thighs[0].instanceColor).toBeNull()
    expect(active('road-wheel').map(m => m.count)).toEqual([6])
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

it('preserves the selected colour across the whole rim', () => {
  const bike = makeRider(makeToon(), 1, {
    body: '#119988', band: '#fbbc11', equipment: { rims: { tone: 'ocean', variant: 2 } },
  })
  try {
    const rim = bike.group.getObjectByName('road-wheel') as Mesh
    const { position, color } = rim.geometry.attributes
    const colours = new Set<string>()
    const tint = new Color()
    for (let i = 0; i < position.count; i++) {
      const radius = Math.hypot(position.getX(i), position.getY(i))
      // Sample the inside of the deep rim, clear of the tyre and hub.
      if (radius > .15 && radius < .30) colours.add(tint.fromBufferAttribute(color, i).getHexString())
    }
    expect(colours).toEqual(new Set(['2573ee']))
  } finally {
    bike.dispose()
  }
})

it.each([.7, 1])('keeps the tread dark and the two rim markings opposite at scale %s', scale => {
  const bike = makeRider(makeToon(), scale)
  try {
    const wheel = bike.group.getObjectByName('road-wheel') as Mesh
    const { position, color } = wheel.geometry.attributes
    const tint = new Color()
    let tread = 0
    const wall = new Set<number>(), marks = new Set<number>()
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      const radius = Math.hypot(x, y)
      tint.fromBufferAttribute(color, i)
      if (radius > .341) {
        expect(tint.getHexString()).toBe('1d1f24')
        tread++
      } else if (radius >= .324 && Math.abs(z) > .014) {
        expect(tint.r).toBeGreaterThan(tint.g)
        expect(tint.g).toBeGreaterThan(tint.b)
        wall.add(Math.sign(z))
      }
      if (tint.r > .25 && tint.b > tint.r && radius > .15 && radius < .321) marks.add(Math.sign(x))
    }
    expect(tread).toBeGreaterThan(0)
    expect(wall).toEqual(new Set([-1, 1]))
    expect(marks).toEqual(new Set([-1, 1]))
  } finally {
    bike.dispose()
  }
})

it('prepares a hidden champion at the grid and reuses the same parts on the road', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const s = Float64Array.from({ length: 201 }, (_, i) => i)
  const track = { s, x: s, n: s.length, total: 200, routeTotal: 200, truncated: false, baseAlt: 0,
    z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length) }
  const scene = new Scene()
  const rig = buildRacers(scene, track, makeToon(), 60, false, 1)
  const front = { id: 2, colour: '#faba44', distanceM: 51, lane: 0 }
  const champion = { id: 3, colour: '#ffffff', distanceM: 54, lane: 1, worldKit: 'rainbow' as const }
  const shirts = () => scene.children.filter(m => m.name === 'rider-torso') as InstancedMesh[]
  try {
    rig.update([front, champion], 50, 0, true)
    expect(shirts()).toHaveLength(1)
    rig.update([{ ...front, onGrid: true }, champion], 50, 0, true)
    expect(shirts()).toHaveLength(2)
    expect(rig.count()).toBe(2)
    const ready = shirts().find(m => !m.visible)!
    expect(ready.count).toBe(0)
    rig.update([front, champion], 54, 1 / 30, false)
    expect(shirts()).toHaveLength(2)
    expect(ready.visible).toBe(true)
    expect(ready.count).toBe(1)
    expect(rig.count()).toBe(2)
  } finally {
    rig.dispose()
  }
  expect(shirts()).toHaveLength(0)
})

it('reuses unchanged kit colours but follows changes in slot, pose and jersey', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const s = Float64Array.from({ length: 201 }, (_, i) => i)
  const track = { s, x: s, n: s.length, total: 200, routeTotal: 200, truncated: false, baseAlt: 0,
    z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length) }
  const scene = new Scene()
  const rig = buildRacers(scene, track, makeToon(), 60, false, 0)
  const a = { id: 1, distanceM: 51, speedMs: 8, lane: 0, colour: '#faba44' }
  const b = { ...a, id: 2, distanceM: 52, colour: '#265444' }
  const active = () => scene.children.filter((m): m is InstancedMesh =>
    m instanceof InstancedMesh && m.visible && !!m.count && !!m.instanceColor)
  const paint = (m: InstancedMesh, i: number) => {
    const c = new Color()
    m.getColorAt(i, c)
    return '#' + c.getHexString()
  }
  try {
    rig.update([a, b], 50, .016, false)
    const seated = active()
    expect(seated.length).toBeGreaterThan(0)
    expect(new Set(seated.map(m => m.instanceColor)).size).toBe(1)
    const kit = seated[0].instanceColor!
    const version = kit.version
    const pose = seated[0].instanceMatrix.version
    rig.update([a, b], 50, .016, false)
    expect(kit.version).toBe(version)
    expect(seated[0].instanceMatrix.version).toBeGreaterThan(pose)
    rig.update([b, a], 50, .016, false)
    expect(kit.version).toBeGreaterThan(version)
    for (const m of seated) expect([paint(m, 0), paint(m, 1)]).toEqual([b.colour, a.colour])
    rig.update([{ ...b, standing: true }, { ...a, colour: '#ff00dd' }], 50, .016, false)
    for (const m of seated) expect(paint(m, 0)).toBe('#ff00dd')
    const standing = active().find(m => !seated.includes(m))!
    expect(paint(standing, 0)).toBe(b.colour)
    rig.setTT(true)
    rig.update([a], 50, .016, false)
    expect(active()).toHaveLength(1)
    expect(paint(active()[0], 0)).toBe(a.colour)
    rig.setTT(false)
    rig.update([b, a], 50, .016, false)
    for (const m of seated) expect(paint(m, 0)).toBe(b.colour)
  } finally {
    rig.dispose()
  }
})

it('shares matching wheels, legs and ink across champions without sharing their jerseys', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const s = Float64Array.from({ length: 201 }, (_, i) => i)
  const track = {
    s, x: s, n: s.length, total: 200, routeTotal: 200, truncated: false, baseAlt: 0,
    z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length),
  }
  const scene = new Scene()
  const rig = buildRacers(scene, track, makeToon(), 60, true, 3)
  const leader = { id: 1, distanceM: 51, speedMs: 8, lane: 0, colour: '#faba44', worldKit: 'rainbow' as const }
  const other = { ...leader, id: 2, lane: 1, distanceM: 52, colour: '#239bbb', worldKit: 'cuffs' as const }
  const active = (name: string) => scene.children.filter((m): m is InstancedMesh =>
    m instanceof InstancedMesh && m.visible && !!m.count && m.name === name)
  const released = vi.fn()
  try {
    // The second kit is prepared after the first has already published its pose.
    rig.update([leader], 50, 0, true)
    rig.update([{ ...leader, onGrid: true }, { ...other, distanceM: 78 }], 50, 0, true)
    const shirts = scene.children.filter(m => m.name === 'rider-torso')
    expect(shirts).toHaveLength(2)
    expect(shirts.filter(m => !m.visible)).toHaveLength(1)
    const wheel = active('road-wheel')[0]
    expect(wheel.count).toBe(2)
    wheel.addEventListener('dispose', released)
    rig.update([leader, other], 50, .033, false)
    expect(active('road-wheel')).toEqual([wheel])
    expect(wheel.count).toBe(4)
    expect(wheel.instanceMatrix.count).toBe(6)
    const sleeves = active('rider-sleeve')
    expect(sleeves.map(m => m.count)).toEqual([2, 2])
    for (const shirt of sleeves) {
      expect(shirt.instanceMatrix.count).toBe(6)
      const pose = shirt.instanceMatrix.array
      expect(pose.slice(0, 16)).not.toEqual(pose.slice(16, 32))
      const outlines = active('').filter(m => m.instanceMatrix === shirt.instanceMatrix)
      expect(outlines.map(m => m.count)).toEqual([2])
    }
    expect(active('rider-torso').map(m => m.count)).toEqual([1, 1])
    const leg = active('left-thigh')[0]
    expect(leg.count).toBe(4)
    const ink = active('').find(m => m.instanceMatrix === leg.instanceMatrix)
    expect(ink?.count).toBe(4)
    const poses = leg.instanceMatrix.array.slice(0, 64)
    expect(poses.slice(0, 32)).not.toEqual(poses.slice(32, 64))
    // The owning rig can disappear from the pack while a borrower keeps riding.
    rig.update([other], 50, .033, false)
    expect(leg.count).toBe(2)
    expect(ink?.count).toBe(2)
    expect(wheel.count).toBe(2)
    rig.setTT(true)
    rig.update([other, leader], 50, .033, false)
    expect(active('road-wheel')).toHaveLength(0)
    expect(leg.count).toBe(4)
    rig.setTT(false)
    rig.update([other, leader], 50, .033, false)
    expect(wheel.count).toBe(4)
    expect(released).not.toHaveBeenCalled()
  } finally {
    rig.dispose()
  }
  expect(released).toHaveBeenCalledOnce()
  expect(scene.children).toHaveLength(0)
})

it('keeps individual career finishes while sharing unchanged equipment', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const s = Float64Array.from({ length: 201 }, (_, i) => i)
  const track = {
    s, x: s, n: s.length, total: 200, routeTotal: 200, truncated: false, baseAlt: 0,
    z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length),
  }
  const kit = { body: '#119988', band: '#fbbc11', frame: '#ed6311', helmet: '#fe9111' }
  const scene = new Scene()
  const rig = buildRacers(scene, track, makeToon(), 60, true, 3, kit)
  const active = (name: string) => scene.children.filter((m): m is InstancedMesh =>
    m instanceof InstancedMesh && m.visible && !!m.count && m.name === name)
  try {
    rig.update([
      { id: 1, distanceM: 51, speedMs: 8, lane: 0, colour: '#faba44', worldKit: 'rainbow' },
      { id: 2, distanceM: 53, speedMs: 8, lane: 1, colour: kit.body, teammate: true },
    ], 50, .033, false)
    expect(active('road-wheel').map(m => m.count)).toEqual([4])
    expect(active('left-thigh').map(m => m.count)).toEqual([4])
    for (const [part, expected] of [['bike-frame', kit.frame], ['road-helmet', kit.helmet]]) {
      const meshes = active(part)
      expect(meshes).toHaveLength(2)
      const ink = new Color()
      const pigment = meshes.map(mesh => {
        const c = mesh.geometry.attributes.color
        return Array.from({ length: c.count }, (_, i) => ink.fromBufferAttribute(c, i).getHexString()).includes(expected.slice(1))
      })
      expect(pigment).toEqual([false, true])
    }
  } finally {
    rig.dispose()
  }
})

it.each([false, true])('keeps white finishes independent when sharing neutral equipment, opponent first %s', opponentFirst => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const s = Float64Array.from({ length: 201 }, (_, i) => i)
  const track = {
    s, x: s, n: s.length, total: 200, routeTotal: 200, truncated: false, baseAlt: 0,
    z: s.map(() => 0), y: s.map(() => 0), gradeY: s.map(() => 0),
  }
  const scene = new Scene()
  const kit = { body: '#195b82', band: '#ecd053', frame: '#ffffff', helmet: '#ffffff' }
  const rig = buildRacers(scene, track, makeToon(), 60, true, 3, kit)
  const active = (name: string) => scene.children.filter((m): m is InstancedMesh =>
    m instanceof InstancedMesh && m.visible && !!m.count && m.name === name)
  const a = { id: 1, distanceM: 51, speedMs: 8, lane: 0, colour: '#faba44', secondary: '#0099cc' }
  const b = { ...a, id: 2, lane: 1, colour: kit.body, teammate: true }
  try {
    rig.update(opponentFirst ? [a, b] : [b, a], 50, .033, false)
    const wheel = active('road-wheel')[0]
    expect(active('road-wheel')).toEqual([wheel])
    expect(wheel.count).toBe(4)
    expect(wheel.instanceColor).toBeNull()
    for (const name of ['bike-frame', 'road-helmet']) {
      const meshes = active(name)
      expect(meshes).toHaveLength(2)
      expect(meshes.filter(m => !m.instanceColor)).toHaveLength(1)
      const paint = new Color()
      meshes.find(m => m.instanceColor)!.getColorAt(0, paint)
      expect(paint.getHexString()).toBe('0099cc')
    }
    rig.update([opponentFirst ? b : a], 50, .033, false)
    expect(active('road-wheel')).toEqual([wheel])
    expect(wheel.count).toBe(2)
    rig.update([], 50, .033, false)
    expect(active('road-wheel')).toHaveLength(0)
  } finally {
    rig.dispose()
  }
})

it('keeps both sleeve poses and paints their common fabric through kit changes', () => {
  const bike = makeRider(makeToon(), 1)
  const sleeves: Mesh[] = []
  bike.group.traverse(o => {
    if (o.name === 'rider-sleeve') sleeves.push(o as Mesh)
  })
  const released = vi.fn()
  try {
    expect(sleeves).toHaveLength(2)
    const [left, right] = sleeves
    expect(left).not.toBe(right)
    expect(left.geometry).toBe(right.geometry)
    left.geometry.addEventListener('dispose', released)
    const color = left.geometry.attributes.color
    const base = color.array.slice()
    for (const jersey of ['yellow', 'green', 'polka', 'white'] as const) {
      bike.setJersey(jersey)
      expect(left.material).toBe(right.material)
      expect(color.array).not.toEqual(base)
    }
    const visible = () => {
      let count = 0
      bike.group.traverseVisible(o => { if (o.name === 'rider-sleeve') count++ })
      return count
    }
    bike.setTT(true)
    expect(visible()).toBe(0)
    bike.setJersey(null)
    bike.setTT(false)
    expect(visible()).toBe(2)
    expect(left.material).toBe(right.material)
    expect(color.array).toEqual(base)
  } finally {
    bike.dispose()
  }
  expect(released).toHaveBeenCalledOnce()
})
