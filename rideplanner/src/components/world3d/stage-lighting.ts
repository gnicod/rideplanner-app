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

// The shadow transition ends at 0.12. Highlights start at 0.38, so at
// most one blend contributes. Keep texture derivatives and the shared
// sky bounce outside the branch. Some landscapes also tint the midtone
// by (1 - bandMid). Preserve that tint before computing the shaded mix.
function lightBands(fragment: string) {
  const shade = 'vec3 shTint = mix(vec3(0.73, 0.84, 1.16), vec3(0.78, 1.02, 1.10), greenDom);'
  const bounce = 'float bounce = smoothstep(0.35, 2.5, directionalLights[0].color.r);'
  const mid = 'vec3 celMid = mix(vec3(lum), col, 1.14) * 0.92;'
  const high = 'vec3 celHi = mix(col * vec3(1.075, 1.02, 0.92), celMid, 0.26);'
  const end = mid + '\n    ' + high + '\n    col = mix(celSh, celMid, bandMid);\n    col = mix(col, celHi, bandHi);'
  const start = fragment.indexOf(shade)
  const stop = fragment.indexOf(end, start)
  if (start < 0 || stop < start ||
    !fragment.includes('float bandHi = smoothstep(0.38, 0.52, fxNdL);') ||
    !fragment.includes('float bandMid = smoothstep(-0.04, 0.12, fxNdL);')
  ) return fragment
  const shadow = fragment.slice(start, stop)
  if (!shadow.includes(bounce) || /[{}]|texture|dFd/.test(shadow) ||
      !(shadow.trimEnd().endsWith('celSh += vec3(0.023, 0.033, 0.062) * bounce * matMask;') ||
        shadow.trimEnd().endsWith('col = mix(col, own, hued * 0.3 * (1.0 - bandMid));'))) return fragment
  return fragment.slice(0, start) + `${bounce}
    if (bandMid < 1.0) {
      ${shadow.replace(bounce, '')}${mid}
      col = mix(celSh, celMid, bandMid);
    } else {
      ${mid}
      ${high}
      col = mix(celMid, celHi, bandHi);
    }` + fragment.slice(stop + end.length)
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
    const currentMode = () => this.constants
    surface.customProgramCacheKey = () => {
      const mode = currentMode()
      return mode ? key + '|ride-light/' + mode.style + '/' + mode.facet : key
    }
    surface.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer)
      const mode = currentMode()
      if (!mode || shader.uniforms.uStyleMode !== FX.styleMode) return
      shader.fragmentShader = stageFog(sunlitShadows(shader.fragmentShader)).replace(
        'uniform float uStyleMode;',
        'const float uStyleMode = ' + mode.style + ';',
      )
      if (mode.style === '1.0') shader.fragmentShader = lightBands(shader.fragmentShader)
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
