import { idleLook } from '@terrae/engine/simulation'
import * as THREE from 'three'
import { expect, it, vi } from 'vitest'
import { buildTrack, localProjection } from '@terrae/engine/routes'
import { makeToon } from '@terrae/engine/scene'
import { buildRaceProps, reviewProps } from './race-props-scene'

it('warms the actual sprint and climb materials without mounting the structures or drawing samples', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  try {
    const track = buildTrack(
      [
        { lat: 46, lng: 6, elevation: 800, distance: 0 },
        { lat: 46, lng: 6.03, elevation: 800, distance: 2320 },
      ],
      localProjection(6, 46),
    )!
    const scene = new THREE.Scene()
    const upload = vi.fn<(texture: THREE.Texture) => void>()
    const props = buildRaceProps(scene, track, makeToon(), () => 0, 1, undefined, upload)
    const size = scene.children.length
    const samples = props.shaderSamples()
    expect(samples).toHaveLength(3)
    expect(scene.children).toHaveLength(size)
    expect(props.linesWhere()).toHaveLength(0)
    expect(upload).not.toHaveBeenCalled()
    const lines = { ...reviewProps(800, 2000, false, true), moto: null }
    props.update(lines, 0, new THREE.Vector3(), true)
    props.update(lines, 0.1, new THREE.Vector3(), true)
    const textures = samples.map((m) => (m.material as THREE.MeshLambertMaterial).map).filter(Boolean)
    expect(new Set(upload.mock.calls.map(([texture]) => texture))).toEqual(new Set(textures))
    expect(upload).toHaveBeenCalledTimes(2)
    expect(props.linesWhere()).toHaveLength(2)
    for (const sample of samples) {
      expect(sample.parent).toBeNull()
      expect(sample.geometry.morphAttributes).toEqual({})
      const draw = scene.children.find(
        (m): m is THREE.Mesh => m instanceof THREE.Mesh && m.material === sample.material,
      )
      expect(draw).toBeDefined()
      for (const key of ['position', 'color', 'normal', 'uv']) {
        expect(draw!.geometry.attributes[key]?.itemSize).toBe(sample.geometry.attributes[key]?.itemSize)
      }
    }
    props.dispose()
    expect(scene.children).toHaveLength(0)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('moves the convoy without resending the same team colours', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  try {
    const track = buildTrack([
      { lat: 46, lng: 6, elevation: 800, distance: 0 },
      { lat: 46, lng: 6.03, elevation: 800, distance: 2320 },
    ], localProjection(6, 46))!
    const scene = new THREE.Scene()
    const props = buildRaceProps(scene, track, makeToon(), () => 0, 1)
    const car = { id: 'car-peloton-1', role: 'peloton' as const, distanceM: 50, lane: 2, colour: '#d79126' }
    const group = { ...reviewProps(800, 2000), moto: null, cars: [car] }
    const camera = new THREE.Vector3()
    props.update(group, 0, camera, true)
    const convoy = scene.children.find((m): m is THREE.InstancedMesh =>
      m instanceof THREE.InstancedMesh && m.count === 1 && m.userData.kind === 'race-props' && !!m.instanceColor)!
    const version = convoy.instanceColor!.version
    const pose = convoy.instanceMatrix.version
    car.distanceM++
    props.update(group, .1, camera, false)
    expect(convoy.instanceColor!.version).toBe(version)
    expect(convoy.instanceMatrix.version).toBeGreaterThan(pose)
    car.colour = '#3b69cc'
    props.update(group, .1, camera, false)
    expect(convoy.instanceColor!.version).toBeGreaterThan(version)
    const c = new THREE.Color()
    convoy.getColorAt(0, c)
    expect('#' + c.getHexString()).toBe(car.colour)
    props.dispose()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('prepares the podium off camera, supports skips and discards a superseded result', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  try {
    const track = buildTrack([
      { lat: 46, lng: 6, elevation: 790, distance: 0 },
      { lat: 46, lng: 6.03, elevation: 910, distance: 2320 },
    ], localProjection(6, 46))!
    const scene = new THREE.Scene()
    const props = buildRaceProps(scene, track, makeToon(), () => 0)
    const camera = new THREE.Vector3()
    const result = { ...reviewProps(800, 2000, true), moto: null, shot: 'podium' as const }
    const road = { ...result, podium: null, shot: 'coast' as const }
    const preview = { ...road, coast: { seconds: 1.5, won: false, podium: result.podium } }
    props.update(road, 0, camera, true)
    const base = scene.children.length
    const reveal = (frames: number, change = false) => {
      for (let i = 0; i < frames; i++) {
        props.update(preview, .033, camera, true)
        expect(props.podiumFocus()).toBeNull()
        expect(props.hasPodium()).toBe(false)
        expect(scene.children).toHaveLength(base)
      }
      const podium = change ? [{ ...result.podium![0], colour: '#f42a19' }] : result.podium
      const final = { ...result, podium }
      props.prepareShot(final)
      expect(props.coast).toBeUndefined()
      expect(props.podiumFocus()).toBeTruthy()
      expect(props.camera(800, camera, camera, camera, idleLook(), 1.7, true)).toBeTruthy()
      props.updateRoad(final, .033, camera, true)
      expect(scene.children).toHaveLength(base + 2)
      expect(props.hasPodium()).toBe(true)
      expect(props.podiumFocus()).toBeTruthy()
      const solid = scene.children[base] as THREE.Mesh
      const position = solid.geometry.attributes.position
      if (!(position instanceof THREE.BufferAttribute)) throw new Error('Expected a separate position attribute')
      const version = position.version
      const count = solid.geometry.attributes.position.count
      if (change) expect(solid.geometry.attributes.color.array).toContain(Math.fround(new THREE.Color('#f42a19').r))
      const dispose = vi.spyOn(solid.geometry, 'dispose')
      props.update({ ...result, podium }, .033, camera, true)
      expect(position.version).toBe(version)
      props.update(road, .033, camera, true)
      expect(dispose).toHaveBeenCalledOnce()
      expect(scene.children).toHaveLength(base)
      return count
    }
    const full = reveal(0)
    expect(reveal(2)).toBe(full)
    expect(reveal(30)).toBe(full)
    expect(reveal(30, true)).toBeLessThan(full)
    for (let i = 0; i < 10; i++) props.update(preview, .033, camera, true)
    props.dispose()
    expect(scene.children).toHaveLength(0)
  } finally {
    vi.unstubAllGlobals()
  }
})
