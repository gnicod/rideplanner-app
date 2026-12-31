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
      expect(words).toContain(art.giro ? 'ARRIVO' : 'ARRIVÉE')
      expect(words.filter((text) => text === finishNames[stage].toUpperCase())).toHaveLength(2)
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
