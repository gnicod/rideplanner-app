import { expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { groundContacts } from './ground-contacts'
import { chippedStone, heroMaterial, roadsideStone } from './hero-material'
import { makeToon } from '@terrae/engine/scene-kit'

it('chips the stone without adding faces, opening cracks or losing the local tint', () => {
  const block = chippedStone()
  const original = new THREE.DodecahedronGeometry(1)
  const { position: p, color, normal } = block.attributes
  const source = original.attributes.position
  expect(p.count).toBe(source.count)
  const corners = new Map<string, number[]>()
  for (let i = 0; i < p.count; i++) {
    const key = [source.getX(i), source.getY(i), source.getZ(i)].join(',')
    const v = [p.getX(i), p.getY(i), p.getZ(i)]
    if (corners.has(key)) expect(v).toEqual(corners.get(key))
    corners.set(key, v)
    expect([color.getX(i), color.getY(i), color.getZ(i)]).toEqual([1, 1, 1])
    expect(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))).toBeCloseTo(1)
  }
  block.computeBoundingBox()
  original.computeBoundingBox()
  expect(block.boundingBox!.min.y).toBe(original.boundingBox!.min.y)
  expect(block.boundingBox!.max.y).toBeLessThan(original.boundingBox!.max.y)
  block.dispose()
  original.dispose()
})

it('shares the hillside texture without taking ownership from the terrain', () => {
  for (const name of ['rock', 'boulder', 'gneiss', 'split-rock', 'fell-wall']) expect(roadsideStone(name)).toBe(true)
  for (const name of ['chalet', 'rockcut', 'snow-drift', 'stone-abbey']) expect(roadsideStone(name)).toBe(false)
  const marks = new THREE.Texture()
  const dispose = vi.spyOn(marks, 'dispose')
  const toon = makeToon()
  const ranges = heroMaterial(toon, false, marks)
  const stone = heroMaterial(toon, false, marks, true)
  expect(stone.customProgramCacheKey()).not.toEqual(ranges.customProgramCacheKey())
  for (const material of [stone, ranges]) {
    const sh = { ...THREE.ShaderLib.lambert, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(sh, {} as THREE.WebGLRenderer)
    expect(sh.uniforms.faceMarks.value).toBe(marks)
    material.dispose()
  }
  expect(dispose).not.toHaveBeenCalled()
  marks.dispose()
})

it('removes contact shadows as the last roadside stones stream out', () => {
  const land = new THREE.MeshLambertMaterial()
  const field = groundContacts(land)
  const rocks = new THREE.InstancedMesh(chippedStone(), land, 1)
  rocks.name = 'rock'
  rocks.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3, 0, 7))
  const pixels = field.footprint.texture.image.data as Uint8Array
  field.register(rocks, false)
  field.update(0, 0)
  expect(pixels.some(v => v > 0)).toBe(true)
  field.retire(rocks)
  field.update(0, 0)
  expect(pixels.some(v => v > 0)).toBe(false)
  field.dispose()
  rocks.geometry.dispose()
  rocks.dispose()
  land.dispose()
})

it('keeps cliff paint anchored across the crest with the existing two samples', () => {
  const marks = new THREE.Texture()
  const ridge = heroMaterial(makeToon(), false, marks)
  ridge.flatShading = false
  const sh = { ...THREE.ShaderLib.lambert, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms
  ridge.onBeforeCompile(sh, {} as THREE.WebGLRenderer)
  expect(sh.vertexShader).toContain('mix(vStone, ridge')
  expect(sh.fragmentShader.match(/texture2D\(faceMarks,/g)).toHaveLength(2)
  expect(sh.uniforms.faceMarks.value).toBe(marks)
  ridge.dispose()
  marks.dispose()
})
