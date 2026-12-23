import * as THREE from 'three'
import { withCloudShadow } from '@terrae/engine/scene-kit'
import { makeToon, tintWhiteOnly } from '@terrae/engine/scene-kit'

/** The hero landforms' material: painted, half the fog, a gouache brush texture in world metres */
export function heroMaterial(toon: ReturnType<typeof makeToon>, facade = false): THREE.MeshLambertMaterial {
  const hero = withCloudShadow(tintWhiteOnly(toon({ vertexColors: true }, true)))
  const heroPrev = hero.onBeforeCompile
  const heroKey = hero.customProgramCacheKey()
  hero.onBeforeCompile = (sh, r) => {
    heroPrev.call(hero, sh, r)
    // Keep some painted colour on faces turned away from the sun.
    // Three's fog chunk can include spaces between the argument and ')'.
    const haze = THREE.ShaderChunk.fog_fragment.replace(/fogColor,\s*fogFactor\s*\)/, 'fogColor, fogFactor * 0.5)')
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>',
      'gl_FragColor.rgb = mix(gl_FragColor.rgb, diffuseColor.rgb * vec3(.88,.92,1.04), .4);\n' + haze)

    // Lit street fronts keep the palette and haze. Skip the five rock
    // noise evaluations on every window pane and paper lantern.
    if (facade) return
    // Gouache texture in world metres: on the rock, vertical brush streaks, bedding lines and cool cracks; on the woods and
    // grass, soft blotches (the concept frames' painted cliffs, not flat facets)
    sh.vertexShader = 'varying vec3 vHW;\nvarying vec3 vHN;\n' + sh.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      mat4 hwm = modelMatrix;
      #ifdef USE_INSTANCING
      hwm = modelMatrix * instanceMatrix;
      #endif
      vHW = (hwm * vec4(transformed, 1.)).xyz;
      vHN = normalize(mat3(hwm) * objectNormal);`,
    )
    sh.fragmentShader = `varying vec3 vHW;
  varying vec3 vHN;
  float hHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float hNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hHash(i), hHash(i + vec2(1, 0)), f.x), mix(hHash(i + vec2(0, 1)), hHash(i + vec2(1, 1)), f.x), f.y);
  }
  ` + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      {
        vec3 hn = normalize(vHN);
        float steep = smoothstep(.45, .8, 1. - abs(hn.y));
        vec2 ax = normalize(vec2(hn.z, -hn.x) + vec2(1e-4));
        float u = dot(vHW.xz, ax);
        float streak = hNoise(vec2(u * .21, vHW.y * .016));
        float fine = hNoise(vec2(u * .85, vHW.y * .045));
        float bed = smoothstep(.8, .96, fract(vHW.y / 7.5 + hNoise(vec2(u * .03, 3.)) * .7));
        float blot = hNoise(vHW.xz * .055) * .6 + hNoise(vHW.xz * .21 + 7.) * .4;
        vec3 rock = vec3(.88 + .2 * streak + .08 * fine) * (1. - .12 * bed);
        rock = mix(rock, rock * vec3(.84, .85, 1.04), (1. - fine) * .45);
        vec3 soft = vec3(.84 + .3 * blot);
        diffuseColor.rgb *= mix(soft, rock, steep);
      }`,
    )
  }
  hero.customProgramCacheKey = () => heroKey + (facade ? '|facade' : '|hero')
  return hero
}
