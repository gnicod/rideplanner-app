import type { MeshLambertMaterial } from 'three'

// Lycra picks up a broad grazing highlight. Keep that reflection tinted
// by the cloth, even with a bright sky behind black shorts and tyres.
// The silhouette is already traced by the separate ink material.
export function raceFabric(m: MeshLambertMaterial) {
  const compile = m.onBeforeCompile
  const key = m.customProgramCacheKey()
  m.customProgramCacheKey = () => key + '|race-fabric'
  m.onBeforeCompile = (sh, renderer) => {
    compile.call(m, sh, renderer)
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <fog_fragment>',
      `
      {
        vec3 eye = normalize(vViewPosition);
        float edge = 1.0 - min(1.0, abs(dot(normal, eye)));
        vec3 fibre = 0.035 + 0.17 * sqrt(max(diffuseColor.rgb, vec3(0.0)));
        vec3 lightOnCloth = vec3(0.0);
        #if NUM_HEMI_LIGHTS > 0
          lightOnCloth += 0.28 * hemisphereLights[0].skyColor;
        #endif
        #if NUM_DIR_LIGHTS > 0
          vec3 sun = directionalLights[0].direction;
          float toward = max(dot(normal, sun), 0.0);
          float backLit = max(-dot(eye, sun), 0.0);
          lightOnCloth += directionalLights[0].color * (0.25 * toward + 0.14 * backLit * backLit);
        #endif
        gl_FragColor.rgb += lightOnCloth * fibre * edge * edge;
      }
      #include <fog_fragment>`,
    )
  }
  return m
}
