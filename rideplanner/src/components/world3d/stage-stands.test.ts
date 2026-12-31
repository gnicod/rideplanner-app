import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { buildTrack, localProjection, trackAt } from '@terrae/engine/routes'
import { makeToon } from '@terrae/engine/scene'
import { finishArt, finishNames } from '../../../packages/terrae-worlds/src/shared-scene/finish-art'
import { banks, type Stage } from '../../../packages/terrae-worlds/src/shared-scene/tour-banks'
import { stageAudience } from '../../../packages/terrae-worlds/src/shared-scene/stage-audience'
import { stageStands, type Guest } from '../../../packages/terrae-worlds/src/shared-scene/stage-stands'
import { scenicBackdrop } from '../../../packages/terrae-worlds/src/shared-scene/scenic-landscape'
import { supporter } from '../../../packages/terrae-worlds/src/shared-scene/spectator'
import { buildRaceProps, drawBannerAtlas, finishGeometry, reviewProps, lineGeometry, posedMotoGeometry } from './race-props-scene'

function example() {
  const track = buildTrack(
    [
      { lat: 46, lng: 6, elevation: 800, distance: 0 },
      { lat: 46, lng: 6.03, elevation: 800, distance: 2320 },
    ],
    localProjection(6, 46),
  )!
  const extended = scenicBackdrop(track)
  const model = supporter()
  const material = new THREE.MeshLambertMaterial()
  const figure = { model, material }
  const audience = stageAudience(track.total, { pass: false, giro: false })
  const stands = stageStands(
    extended,
    960,
    (s, d) => {
      const p = trackAt(extended, s)
      return { x: p.x, y: p.y, z: p.z + d }
    },
    figure,
    figure,
    new THREE.Frustum(),
    undefined,
    audience.mount,
  )
  return { track, stands, model, material, audience }
}

it('keeps the finish counts, faces the approaching riders, and continues the rails past the actual last sample', () => {
  const { track, stands, model, material } = example()
  const guests: Guest[] = []
  const line = finishGeometry(track, track.total, track.total - 1000, () => 0, guests, stands, true, true)
  const legacy = finishGeometry(track, track.total, track.total - 1000, () => 0)
  const mounted = stands.create(guests)
  let count = 0
  const pose = new THREE.Matrix4()
  const end = trackAt(track, track.total)
  let beyond = 0
  const face = new THREE.Vector3()
  for (const child of mounted.children) {
    const row = child as THREE.InstancedMesh
    count += row.count
    for (let i = 0; i < row.count; i++) {
      row.getMatrixAt(i, pose)
      if (pose.elements[12] > end.x + 18) beyond++
      face.set(0, 0, -1).transformDirection(pose)
      if (pose.elements[12] < end.x - 20) {
        expect(face.x).toBeLessThan(0)
        expect(face.z * (pose.elements[14] - end.z)).toBeLessThan(0)
      }
    }
  }
  expect(count).toBe(guests.length)
  expect(count).toBeGreaterThan(310)
  expect(beyond).toBeGreaterThan(20)
  expect(line.solid.attributes.position.count).toBeLessThan(legacy.solid.attributes.position.count)
  const uv = line.textured.attributes.uv
  expect(uv.array.every((v) => v >= 0 && v <= 1)).toBe(true)
  expect(uv.count).toBe(legacy.textured.attributes.uv.count + 210 * 6)
  line.solid.dispose()
  line.textured.dispose()
  legacy.solid.dispose()
  legacy.textured.dispose()
  mounted.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) o.dispose()
  })
  material.dispose()
  model.dispose()
})

it('shares the stage models between sprints, climbs and the finish, then releases only the instance buffers', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  try {
    const { track, stands, model, material, audience } = example()
    const scene = new THREE.Scene()
    const mount = vi.fn((group: THREE.Group) => {
      scene.add(group)
    })
    const props = buildRaceProps(scene, track, makeToon(), () => 0, 1, undefined, undefined, stands, mount)
    const race = { ...reviewProps(800, 2000, false, true), moto: null }
    props.update(race, 0, new THREE.Vector3(), true)
    props.update(race, 0.02, new THREE.Vector3(), true)
    expect(mount).toHaveBeenCalledTimes(3)
    expect(audience.at(1936).cue?.clip).toBe('allez')
    expect(audience.at(1936).nearby).toBeGreaterThan(0)
    const dispose = vi.fn()
    let instances = 0
    for (const [group] of mount.mock.calls) {
      expect(group.children.length).toBeGreaterThan(0)
      group.traverse((o) => {
        if (!(o instanceof THREE.InstancedMesh)) return
        expect(o.geometry).toBe(model)
        instances++
        o.addEventListener('dispose', dispose)
      })
    }
    const borrowed = vi.spyOn(model, 'dispose')
    props.update(null, 0, new THREE.Vector3(), true)
    expect(dispose).toHaveBeenCalledTimes(instances)
    expect(audience.at(1936).nearby).toBe(0)
    expect(audience.at(1936).cue).toBeUndefined()
    props.dispose()
    expect(borrowed).not.toHaveBeenCalled()
    expect(scene.children).toHaveLength(0)
    material.dispose()
    model.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('folds all three regional stripes into one continuous sheet along the sprint rail', () => {
  const { track, model, material } = example()
  const dyes = ['#032141', '#169723', '#bf275f']
  const line = lineGeometry(track, { id: 'rail', kind: 'sprint', atM: 850 }, () => 0, false, dyes, [])
  const { position, color } = line.solid.attributes
  const stripes = dyes.map(() => new Set<string>())
  const rgb = new THREE.Color()
  const p = new THREE.Vector3()
  for (let i = 0; i < color.count; i++) {
    const stripe = dyes.indexOf('#' + rgb.fromBufferAttribute(color, i).getHexString())
    if (stripe < 0) continue
    p.fromBufferAttribute(position, i)
    expect(Math.abs(p.z)).toBeGreaterThan(3.25)
    stripes[stripe].add(p.toArray().join(','))
  }
  expect(stripes[0].size).toBeGreaterThan(0)
  expect(stripes[1].size).toBe(stripes[0].size)
  expect(stripes[2].size).toBe(stripes[0].size)
  for (const i of [0, 1]) {
    const seam = [...stripes[i]].filter(p => stripes[i + 1].has(p))
    expect(seam.length).toBe(stripes[i].size / 4)
  }
  line.solid.dispose()
  line.textured.dispose()
  material.dispose()
  model.dispose()
})

it('reserves wheel animation data for the rotating motorbike parts only', () => {
  const bike = posedMotoGeometry()
  const wheel = bike.attributes.aWheel
  expect(wheel.count).toBe(bike.attributes.position.count)
  const turns = Array.from({ length: wheel.count }, (_, i) => wheel.getW(i))
  expect(new Set(turns)).toEqual(new Set([0, 1]))
  const { track, model, material } = example()
  const sprint = lineGeometry(track, { id: 'test', kind: 'sprint', atM: 850 }, () => 0)
  expect(sprint.solid.hasAttribute('aWheel')).toBe(false)
  expect(sprint.solid.attributes.color.count).toBe(sprint.solid.attributes.normal.count)
  sprint.solid.dispose()
  sprint.textured.dispose()
  bike.dispose()
  model.dispose()
  material.dispose()
})

it('keeps pass bells in place and releases overlapping race crowds independently', () => {
  const map = stageAudience(420, { pass: true, giro: true })
  map.add(48, -1)
  const bell = { at: 48.8, side: -1, row: 0 }
  map.bindBells([bell])
  const original = map.at(52)
  const leave = map.mount([{ at: 52, side: 1 }, { at: 104, side: -1 }, { at: 156, side: 1 }])
  const finish = map.mount([{ at: 110, side: 1 }, { at: 428, side: 1 }])
  expect(map.at(52).cue).toEqual({ at: bell.at, side: -1, clip: 'clang' })
  expect(map.at(104).cue).toMatchObject({ side: -1, clip: 'forza' })
  expect(map.at(156).cue).toBeUndefined()
  leave()
  leave()
  expect(map.at(52)).toEqual(original)
  expect(map.at(104).cue).toMatchObject({ side: 1, clip: 'forza' })
  finish()
  expect(map.at(104).nearby).toBe(0)
  expect(map.at(104).cue).toBeUndefined()
})

it('prints the local finish and two clipped flags on the existing atlas for each stage', () => {
  const stages = Object.keys(banks) as Stage[]
  expect(stages).toHaveLength(42)
  expect(new Set(Object.values(finishNames)).size).toBe(42)
  expect(stages.filter((key) => finishArt(key).giro)).toHaveLength(21)
  expect(stages.filter(key => finishArt(key).altitude)).toHaveLength(11)
  const clip = vi.fn()
  const fillText = vi.fn()
  const ctx = new Proxy({ clip, fillText }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  }) as unknown as CanvasRenderingContext2D
  vi.stubGlobal('Path2D', class {})
  try {
    for (const stage of stages) {
      const art = finishArt(stage)
      clip.mockClear()
      fillText.mockClear()
      drawBannerAtlas(ctx, art.giro, art)
      expect(clip).toHaveBeenCalledTimes(2)
      const words = fillText.mock.calls.map(([text]) => text)
      expect(words).toContain('1 km')
      if (art.altitude) {
        expect(words).toContain(art.altitude + ' m')
        expect(words).toContain(art.giro ? 'INTERTEMPO' : 'POINTAGE')
      }
      expect(words).toContain(art.giro ? 'ARRIVO' : 'ARRIVÉE')
      expect(words.filter((text) => text === finishNames[stage].toUpperCase())).toHaveLength(2)
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps the kilometre sign and its shadow off earlier laps without recreating the finish', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const { track, stands, model, material } = example()
  const scene = new THREE.Scene()
  const lap = 900
  stands.art = finishArt('gt-sacre-coeur', true)
  stands.circuit = { lap, line: track.total - 2 * lap, merge: track.total - 2 * lap - 60 }
  const race = { ...reviewProps(0, track.total), moto: null }
  const props = buildRaceProps(scene, track, makeToon(), () => 0, 1, undefined, undefined, stands)
  try {
    const camera = new THREE.OrthographicCamera(-5000, 5000, 5000, -5000, 1, 12000)
    camera.position.z = 5000
    camera.updateMatrixWorld()
    const existing = new Set(scene.children)
    const before = race.flammeRougeM - lap - 35
    const update = (s: number) => props.update(race, 0, new THREE.Vector3(), true, s)
    update(before)
    const meshes = scene.children.filter((m) => !existing.has(m) && m.userData.kind === 'race-props') as THREE.Mesh[]
    const solid = meshes.find((m) => m.userData.caster)!
    const print = meshes.find((m) => m.geometry.hasAttribute('uv'))!
    const sample = () => {
      const g = solid.geometry
      solid.onBeforeRender(null!, scene, camera, g, null!, null!)
      const count = g.drawRange.count
      solid.onBeforeShadow(null!, scene, camera, camera, g, null!, null!)
      expect(g.drawRange.count).toBe(count)
      return [count, Math.min(print.geometry.drawRange.count, print.geometry.attributes.position.count)]
    }
    const earlier = sample()
    expect(earlier[0]).toBeGreaterThan(0)
    expect(earlier[1]).toBeGreaterThan(0)
    update(race.flammeRougeM - 35)
    expect(scene.children).toContain(solid)
    expect(scene.children).toContain(print)
    const last = sample()
    expect(last[0]).toBeGreaterThan(earlier[0])
    expect(last[1]).toBe(earlier[1] + 5 * 6)
    update(before)
    expect(sample()).toEqual(earlier)
  } finally {
    props.dispose()
    model.dispose()
    material.dispose()
    vi.unstubAllGlobals()
  }
})
