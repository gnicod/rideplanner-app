import * as THREE from 'three'
import { hillsideMarks, withCloudShadow } from '@terrae/engine/scene-kit'
import { makeToon, tintWhiteOnly } from '@terrae/engine/scene-kit'

/** The hero landforms' material: painted, half the fog, a gouache brush texture in world metres */
export function heroMaterial(
  toon: ReturnType<typeof makeToon>,
  facade = false,
  marks?: THREE.Texture,
): THREE.MeshLambertMaterial {
  const hero = withCloudShadow(tintWhiteOnly(toon({ vertexColors: true }, true)))
  // Share the terrain's filtered paint. Landscapes with no regional
  // ground atlas own a fallback only if a rock is actually rendered.
  let atlas = marks
  if (!marks) hero.addEventListener('dispose', () => atlas?.dispose())
  const heroPrev = hero.onBeforeCompile
  const heroKey = hero.customProgramCacheKey()
  hero.onBeforeCompile = (sh, r) => {
    heroPrev.call(hero, sh, r)
    // Keep some painted colour on faces turned away from the sun.
    // Three's fog chunk can include spaces between the argument and ')'.
    const haze = THREE.ShaderChunk.fog_fragment.replace(/fogColor,\s*fogFactor\s*\)/, 'fogColor, fogFactor * 0.5)')
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <fog_fragment>',
      'gl_FragColor.rgb = mix(gl_FragColor.rgb, diffuseColor.rgb * vec3(.88,.92,1.04), .4);\n' + haze,
    )

    // Keep windows and painted masonry free of geological detail.
    if (facade) return
    sh.uniforms.faceMarks = { value: (atlas ??= hillsideMarks()) }
    // Continuous tilted strata across adjacent rock faces. Both projections
    // are linear in world position, so interpolate them from vertices.
    const varyings = 'varying vec4 vStone; varying float vScarp;\n'
    sh.vertexShader =
      varyings +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
      {
        vec4 rockSite = vec4(transformed, 1.);
        vec3 rockN = objectNormal;
        #ifdef USE_INSTANCING
          rockSite = instanceMatrix * rockSite;
          mat3 axes = mat3(instanceMatrix);
          rockN = axes * (rockN / max(vec3(1.e-10), vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]))));
        #endif
        vec3 p = (modelMatrix * rockSite).xyz;
        vScarp = smoothstep(.27,.76,1.-abs(normalize(mat3(modelMatrix)*rockN).y));
        vStone = vec4(dot(p,vec3(.008,.00047,.005)),dot(p,vec3(-.0008,.003,.0014)),
                      dot(p,vec3(-.006,.001,.01)), dot(p,vec3(.0011,.010,-.0009)));
      }`,
      )
    sh.fragmentShader =
      varyings +
      'uniform sampler2D faceMarks;\n' +
      sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      {
        vec4 fault = texture2D(faceMarks, vStone.xy);
        vec4 vein = texture2D(faceMarks, vStone.zw);
        float beds = vStone.w * 5.4 + .32*fault.r + .11*vein.r;
        float seam = abs(fract(beds)-.5);
        float aa = fwidth(beds);
        float shelf = (1.-smoothstep(.012,.065+aa,seam))*(1.-smoothstep(.08,.38,aa));
        float split = smoothstep(.32,.68,.57*vein.g+.28*fault.g+.15*vein.b);
        vec3 strata = mix(vec3(.67,.75,.88),vec3(1.12,1.055,.95),split);
        strata *= .87+.21*fault.r+.13*(vein.b-.5)-.20*shelf;
        vec3 turf = vec3(.8+.26*fault.g+.11*vein.r);
        diffuseColor.rgb *= mix(turf, strata, vScarp);
      }`,
      )
  }
  hero.customProgramCacheKey = () => heroKey + (facade ? '|facade' : '|hero')
  return hero
}
