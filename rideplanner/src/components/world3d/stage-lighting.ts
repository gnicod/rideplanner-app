import * as THREE from 'three'
import { FX } from '@terrae/engine/scene'

const glslFloat = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value))

// Lambert multiplies the direct contribution by max(N·L, 0). Faces turned
// away from the sun still get sky, bounce and rim light, but sampling the
// sun map there has no effect. Keep the original accumulation and skip only
// the directional lookup. Custom light ramps can light the far side too.
function sunlitShadows(fragment: string) {
  const { lights_fragment_begin: lights, lights_lambert_pars_fragment: lambert } = THREE.ShaderChunk
  const lookup = 'receiveShadow ) ? getShadow( directionalShadowMap'
  if (
    !fragment.includes('#include <lights_lambert_pars_fragment>') ||
    !lambert.includes('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );') ||
    !lambert.includes('vec3 irradiance = dotNL * directLight.color;') ||
    !lights.includes(lookup)
  ) return fragment

  return fragment.replace(
    '#include <lights_fragment_begin>',
    lights.replace(lookup, 'receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) ? getShadow( directionalShadowMap'),
  )
}

// Height haze starts at 400 m and distance fog at the live near
// plane. Until the first of those thresholds both weights are zero.
// Keep facet lighting outside the branch and leave Three's global
// chunks untouched for other worlds, materials and fog models.
function stageFog(fragment: string) {
  const fog = THREE.ShaderChunk.fog_fragment
  const start = '#ifdef USE_FOG\nfloat fogFactor = smoothstep(fogNear, fogFar *'
  const finish = 'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);\n#endif'
  if (
    !fog.includes(start) ||
    !fog.includes(')), vFD);') ||
    !fog.includes('1.0 - exp(-max(vFD - 400.0, 0.0) / 2500.0)') ||
    !fog.endsWith(finish)
  ) return fragment

  return fragment.replace(
    '#include <fog_fragment>',
    fog.replace(start, '#ifdef USE_FOG\nif (vFD > min(fogNear, 400.0)) {\nfloat fogFactor = smoothstep(fogNear, fogFar *')
      .replace(finish, 'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);\n}\n#endif'),
  )
}

// The race uses one surface style for long stretches. Let the driver
// discard the other styles, including their texture lookups. Stay on
// live uniforms for other themes and for materials with private controls.
export class StageLighting {
  private readonly surfaces = new Set<THREE.MeshLambertMaterial>()
  private constants?: { style: string; facet: string }

  constructor(active: boolean) {
    this.setActive(active)
  }

  setActive(active: boolean) {
    if (active === !!this.constants) return
    this.constants = active ? { style: glslFloat(FX.styleMode.value), facet: glslFloat(FX.facet.value) } : undefined
    for (const material of this.surfaces) material.needsUpdate = true
  }

  prepare(surface: THREE.Material | THREE.Material[]) {
    if (!(surface instanceof THREE.MeshLambertMaterial) || !surface.colorWrite || this.surfaces.has(surface)) return
    this.surfaces.add(surface)
    const release = () => {
      this.surfaces.delete(surface)
      surface.removeEventListener('dispose', release)
    }
    surface.addEventListener('dispose', release)
    const compile = surface.onBeforeCompile
    const key = surface.customProgramCacheKey()
    const lighting = this
    surface.customProgramCacheKey = () => {
      const mode = lighting.constants
      return mode ? key + '|ride-light/' + mode.style + '/' + mode.facet : key
    }
    surface.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer)
      const mode = lighting.constants
      if (!mode || shader.uniforms.uStyleMode !== FX.styleMode) return
      shader.fragmentShader = stageFog(sunlitShadows(shader.fragmentShader)).replace(
        'uniform float uStyleMode;',
        'const float uStyleMode = ' + mode.style + ';',
      )
      if (shader.uniforms.uFacet === FX.facet) {
        shader.fragmentShader = shader.fragmentShader.replace(
          'uniform float uFacet;',
          'const float uFacet = ' + mode.facet + ';',
        )
      }
    }
    if (this.constants) surface.needsUpdate = true
    if (surface.userData.fullCoverage) this.prepare(surface.userData.fullCoverage)
  }
}
