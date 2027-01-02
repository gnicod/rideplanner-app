import * as THREE from 'three'
import { hillsideMarks, withCloudShadow } from '@terrae/engine/scene-kit'
import { makeToon, tintWhiteOnly } from '@terrae/engine/scene-kit'

// Use the same brush scale on loose stone and dry-stacked walls. The
// distant cliffs and painted buildings keep their own scale and fog.
const roadside = new Set([
  'rock', 'boulder', 'split-rock', 'rock-shelf', 'gneiss', 'basalt', 'ironstone', 'scree',
  'stone-bank', 'fell-wall', 'stonewall',
])
export function roadsideStone(name: string) {
  return roadside.has(name)
}

// Break the regular pentagons of the stage scatter into a leaning slab.
// Preserve the buried base, origin and triangle count. Duplicate corners
// get the same offset so the faces stay closed under hard lighting.
export function chippedStone() {
  const block = new THREE.DodecahedronGeometry(1)
  const p = block.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const cut = Math.max(0, .74 * x + .42 * z + .59 * y - .39)
    const ledge = .72 - .21 * x + .09 * z
    p.setXYZ(i, x - .26 * cut, Math.min(ledge, y - .28 * cut), z - .12 * cut)
  }
  block.computeVertexNormals()
  // White facets take the biome's per-instance pigment in tintWhiteOnly.
  block.setAttribute('color', new THREE.Uint8BufferAttribute(new Uint8Array(3 * p.count).fill(255), 3, true))
  return block
}

/** The hero landforms' material: painted, half the fog, a gouache brush texture in world metres */
export function heroMaterial(
  toon: ReturnType<typeof makeToon>,
  facade = false,
  marks?: THREE.Texture,
  verge = false,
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
    // A cliff fills kilometres. A shoulder stone needs centimetre marks,
    // a darker foot and a local crown. Both reuse the same filtered atlas.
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
        ${verge ? `
        vScarp = .68 * smoothstep(.08, .74, position.y)
               + .32 * smoothstep(-.4, .9, normalize(mat3(modelMatrix)*rockN).y);
        vStone = vec4(dot(p,vec3(.11,.009,.071)),dot(p,vec3(-.052,.122,.079)),
                      dot(p,vec3(-.19,.08,.23)),dot(p,vec3(.064,.31,-.043)));
        ` : `
        vScarp = smoothstep(.27,.76,1.-abs(normalize(mat3(modelMatrix)*rockN).y));
        vStone = vec4(dot(p,vec3(.008,.00047,.005)),dot(p,vec3(-.0008,.003,.0014)),
                      dot(p,vec3(-.006,.001,.01)), dot(p,vec3(.0011,.010,-.0009)));
        #ifndef FLAT_SHADED
          // The two slopes of a sculpted ridge fold back on themselves
          // in world space. Project the beds across the crest instead,
          // without mirroring the brush on every spur. Retain the world
          // projection on small stones and at the base of the cliff.
          vec3 q = position;
          vec4 ridge = vec4(.017*q.x+.0031*q.y, .005*q.y-.0013*q.x+.001*q.z,
                            .026*q.x-.0035*q.y, .017*q.y+.0027*q.x-.0015*q.z);
          vStone = mix(vStone, ridge, smoothstep(48., 180., q.y));
        #endif
        `}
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
        ${verge ? `
        float patina = smoothstep(.49,.73,.45*fault.g+.35*vein.a+.20*fault.b);
        vec3 foot = mix(vec3(.39,.46,.54), vec3(.65,.68,.39), patina);
        vec3 face = mix(foot, vec3(1.02,.99,.96), smoothstep(.14,.79,vScarp+.19*(vein.r-.5)));
        // Broken warm lips over cooler fissures. The small directional
        // marks fade into the same mipmaps as the hillside paint.
        float chip = smoothstep(.62,.85,vein.a+.19*(fault.b-.5)) * vScarp;
        vec3 rim = mix(vec3(1.), vec3(1.34,1.25,1.12), chip);
        diffuseColor.rgb *= face * strata * rim * (.75+.38*vein.b);
        ` : `
        // Long beds of stone separated by narrow, cool seams. The two
        // samples follow the landform in world space even on switchbacks.
        float flute = smoothstep(.33,.68,.57*fault.g+.27*vein.r+.16*vein.b);
        vec3 cleft = mix(vec3(.39,.46,.59),vec3(1.48,1.35,1.14),flute);
        float cracks = (1.-smoothstep(.31,.52,.71*fault.r+.29*vein.g));
        vec3 ribs = cleft*strata*(1.1-.57*cracks);
        vec3 turf = vec3(.72+.38*fault.g+.16*vein.r);
        diffuseColor.rgb *= mix(turf, ribs, .22+.78*vScarp);
        `}
      }`,
      )
  }
  hero.customProgramCacheKey = () => heroKey + (facade ? '|facade' : verge ? '|verge-stone' : '|hero')
  return hero
}
