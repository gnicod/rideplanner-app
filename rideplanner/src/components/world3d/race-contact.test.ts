import { scenicFinishRoad } from '../../../packages/terrae-worlds/src/shared-scene/scenic-landscape'
import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { makeToon } from '@terrae/engine/scene'
import { wheelContact } from '@terrae/engine/scene-kit'
import { makeRider } from '../../../packages/terrae-cycling/riders'
import { racerPose } from '../../lib/world3d/ghost-riders'
import { playerDossard } from './player-dossard'

afterEach(() => vi.unstubAllGlobals())

it('places both tyres on the selected lane and leaves gaps and other bridge levels alone', () => {
  const s = Float64Array.from({ length: 101 }, (_, i) => i)
  const track = {
    s, x: s, z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length),
    n: s.length, total: 100, routeTotal: 100, truncated: false, baseAlt: 0,
  }
  const bank = (x: number, z: number) => 0.07 + (x - 50) * 0.055 - z * 0.028
  for (const lane of [-2, 0, 2]) {
    const standard = racerPose(track, 50, lane)
    const at = racerPose(track, 50, lane, wheelContact.bind(null, bank))
    expect(at.x).toBe(standard.x)
    expect(at.z).toBe(standard.z)
    expect(at.y).toBeCloseTo(bank(at.x, at.z), 3)
    expect(at.pitch).toBeCloseTo(Math.atan(0.055), 6)
    for (const axle of [-0.41, 0.585]) {
      const roadY = bank(at.x + Math.cos(at.pitch) * axle, at.z)
      expect(at.y + Math.sin(at.pitch) * axle).toBeCloseTo(roadY, 3)
    }
    for (const slope of [-.12, .12]) {
      const turn = racerPose(track, 50, lane, wheelContact.bind(null, bank), undefined, slope)
      expect(turn.x).toBe(standard.x)
      expect(turn.z).toBe(standard.z)
      expect(turn.yaw).toBeCloseTo(-Math.atan(slope), 6)
      for (const axle of [-.41, .585]) {
        const reach = Math.cos(turn.pitch) * axle
        const road = bank(turn.x + Math.cos(turn.yaw) * reach, turn.z - Math.sin(turn.yaw) * reach)
        expect(turn.y + Math.sin(turn.pitch) * axle).toBeCloseTo(road, 3)
      }
    }
    const gap = (x: number) => x > 50.3 ? undefined : 0.1
    expect(racerPose(track, 50, lane, wheelContact.bind(null, gap))).toEqual(standard)
    expect(racerPose(track, 50, lane, wheelContact.bind(null, () => 6))).toEqual(standard)
  }
  expect(track.y.every(h => h === 0)).toBe(true)
})

it('bakes two tyre contacts, soft falloff and a transparent perimeter in the same footprint', () => {
  const rider = makeRider(makeToon())
  try {
    const contact = rider.group.children.find(o =>
      o instanceof THREE.Mesh && o.material.map instanceof THREE.DataTexture && o.material.transparent,
    ) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
    expect(contact.material.depthWrite).toBe(false)
    const { data, width, height } = (contact.material.map as THREE.DataTexture).image
    if (!(data instanceof Uint8Array)) throw Error('Missing tyre decal')
    expect(width * height).toBe(4096)
    const alpha = (x: number, row = height / 2) => {
      const col = Math.floor(((x - contact.position.x) / contact.geometry.parameters.width + 0.5) * width)
      return data[(col + width * row) * 4 + 3]
    }
    for (const x of [-0.41, 0.585]) {
      expect(alpha(x)).toBeGreaterThan(200)
      expect(alpha(x, 0)).toBe(0)
      expect(alpha(x)).toBeGreaterThan(alpha(0))
    }
    expect(alpha(0)).toBeGreaterThan(90)
  } finally {
    rider.dispose()
  }
})

it('keeps the number on the road torso through kit changes without recolouring the rider or adding draws', () => {
  const write = vi.fn()
  const ctx = new Proxy({ fillText: write }, { get: (o, k) => Reflect.get(o, k) ?? (() => {}) })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  const group = new THREE.Group()
  const base = new THREE.MeshLambertMaterial({ color: '#f6d32d' })
  const torso = new THREE.Mesh(new THREE.BoxGeometry(), base)
  torso.name = 'rider-torso'
  const other = new THREE.Mesh(torso.geometry, base)
  group.add(torso, other)
  const bib = playerDossard(group)!
  bib.update(false, false)
  expect(torso.material).toBe(base)
  bib.update(true, false)
  const printed = torso.material
  expect(printed.color).toEqual(base.color)
  expect(printed).not.toBe(base)
  expect(other.material).toBe(base)
  expect(group.children).toHaveLength(2)
  expect(torso.children).toHaveLength(0)
  const shader = {
    uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  } as THREE.WebGLProgramParametersWithUniforms
  printed.onBeforeCompile(shader, {} as THREE.WebGLRenderer)
  expect(shader.fragmentShader).toContain('texture2D(playerSheet')
  const first = shader.uniforms.playerSheet.value
  bib.update(true, false)
  expect(shader.uniforms.playerSheet.value).toBe(first)
  bib.update(true, true)
  expect(shader.uniforms.playerSheet.value).not.toBe(first)
  const giro = shader.uniforms.playerSheet.value
  const alternate = new THREE.MeshLambertMaterial({ map: new THREE.Texture() })
  torso.material = alternate
  bib.update(true, true)
  expect(torso.material.map).toBe(alternate.map)
  bib.update(false, false)
  expect(torso.material).toBe(alternate)
  const gone = vi.fn()
  for (const item of [first, giro, printed, base, alternate]) item.addEventListener('dispose', gone)
  bib.dispose()
  expect(gone).toHaveBeenCalledTimes(3)
  expect(write.mock.calls.map(([text]) => text)).toEqual(['RÉGIONS', 'TERRE'])
  base.dispose()
  alternate.map!.dispose()
  alternate.dispose()
  torso.geometry.dispose()
})

it('joins the rendered avenue at the same physical point after a resampled lap', () => {
  const s = Float64Array.from({ length: 101 }, (_, i) => i * 4)
  const ride = {
    s, x: s, z: new Float64Array(s.length), y: new Float64Array(s.length),
    n: s.length, total: 402, routeTotal: 402, truncated: false, baseAlt: 0,
  }
  const roadS = Float64Array.from({ length: 500 }, (_, i) => i * 4)
  const track = { ...ride, s: roadS, n: roadS.length, total: 1996, x: roadS.map(i => i - 754), z: roadS.map(() => 0), y: roadS.map(() => 0) }
  expect(scenicFinishRoad(ride, track).lineM).toBe(1360)
  const road = scenicFinishRoad(ride, track, 200)
  expect(racerPose(ride, 402.1, 0, undefined, road).x).toBeCloseTo(400.1)
})


it('follows the finish road around a bend and up the actual asphalt after the line', () => {
  const s = Float64Array.from({ length: 101 }, (_, i) => i)
  const track = {
    s, x: s, z: new Float64Array(s.length), y: new Float64Array(s.length), gradeY: new Float64Array(s.length),
    n: s.length, total: 100, routeTotal: 100, truncated: false, baseAlt: 0,
  }
  const beyond = { ...track, x: s.map(() => 100), z: s.map(i => i - 30), y: s.map(i => .1 * (i - 30)) }
  const finish = { track: beyond, lineM: 30 }
  const asphalt = wheelContact.bind(null, (_x: number, z: number) => z * .1 + .04)
  expect(racerPose(track, 100, 0, undefined, finish)).toEqual(racerPose(track, 100, 0))
  const at = racerPose(track, 106, 0, asphalt, finish)
  expect(at.x).toBe(100)
  expect(at.z).toBe(6)
  expect(at.y).toBeCloseTo(.64, 3)
  expect(at.yaw).toBeCloseTo(-Math.PI / 2)
  expect(at.pitch).toBeCloseTo(Math.atan(.1))
  expect(racerPose(track, 106, 0).x).toBe(100)
  expect(track.total).toBe(100)
})
