import { ShaderLib, UniformsUtils, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three'
import { describe, expect, it } from 'vitest'
import { makePigmentToon } from './pigment-shade'

describe('pigment shade', () => {
  // The patch rewrites two lines of the engine's shader. A new engine that
  // moves them must fail here instead of bringing navy shade back.
  it('still finds both lines in the engine shader', () => {
    const m = makePigmentToon()({}, true)
    const shader = {
      uniforms: UniformsUtils.clone(ShaderLib.lambert.uniforms),
      vertexShader: ShaderLib.lambert.vertexShader,
      fragmentShader: ShaderLib.lambert.fragmentShader,
    } as WebGLProgramParametersWithUniforms
    m.onBeforeCompile(shader, {} as WebGLRenderer)
    expect(shader.fragmentShader).toContain('vec3 lee = diffuseColor.rgb')
    expect(shader.fragmentShader).toContain('float rimC =')
  })
})
