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
