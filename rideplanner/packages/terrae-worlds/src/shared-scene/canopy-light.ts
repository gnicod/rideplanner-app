import * as THREE from 'three'
import { LIFE_UNIFORMS, WIND_UNIFORMS } from '@terrae/engine/scene'
import { lodFade, withCloudShadow, type makeToon } from '@terrae/engine/scene-kit'

// A stand shares the crown mesh across thousands of placements. Bake
// sheltered needles and sunlit tips once, before the per-stand fade wrappers.
// The seasonal palette stays on the instances and bark never takes leaf dye.
export function paintCrown(g: THREE.BufferGeometry) {
  const { position: p, normal: n, color: c } = g.attributes
  if (g.hasAttribute('aLeaf') || !c || !n) return
  const leaf = new Uint8Array(p.count)
  if (!g.boundingBox) g.computeBoundingBox()
  const top = Math.max(0.1, g.boundingBox!.max.y)
  for (let i = 0; i < p.count; i++) {
    if (Math.min(c.getX(i), c.getY(i), c.getZ(i)) < 0.98) continue
    leaf[i] = 1
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const cap = THREE.MathUtils.smoothstep(n.getY(i), -0.26, 0.8)
    const tip = THREE.MathUtils.smoothstep(y / top, 0.21, 1)
    const broken = Math.sin(x * 3.4 + z * 2.3 + y * 4.12) * 0.1 + Math.cos(x * 1.8 - y * 3.1 + z * 4.4) * 0.09
    const light = 0.62 * cap + 0.38 * tip + broken
    c.setXYZ(i, 0.58 + light * 1.36, 0.72 + light * 0.85, 0.9 + light * 0.13)
  }
  g.setAttribute('aLeaf', new THREE.BufferAttribute(leaf, 1))
}

// Only for the landscape's orthogonal TRS placements. Their three columns
// are perpendicular even for unequal scales. Project wind onto each axis
// instead of inverting a general 3x3 matrix for every leaf every frame.
export function canopyMaterial(toon: ReturnType<typeof makeToon>, fading: boolean, atlas?: THREE.Texture, avenue = false) {
  // The regional meshes have crown normals baked in model space. Use
  // those gradients for the leaf clusters. A second white rim on smooth
  // normals can wash out entire branches on the shady side of the road.
  const m = toon({ vertexColors: true, flatShading: !atlas }, !atlas)
  m.userData.isFoliage = true
  const before = m.onBeforeCompile,
    key = m.customProgramCacheKey()
  const branches = atlas?.format === THREE.RedFormat
  const wrap = branches && avenue
  const paint = branches ? '|branch-paint' : atlas ? '|canopy-paint' : '|canopy'
  m.customProgramCacheKey = () => key + paint + (wrap ? '/avenue' : '')
  m.onBeforeCompile = (sh, renderer) => {
    before.call(m, sh, renderer)
    if (atlas) {
      // Light strokes bunch into vertical furrows down a trunk. Reuse
      // the same samples as the needles, with a gentler value range.
      // The rider passes directly under rounded crowns and street trees.
      // Blend three local projections there so the strokes wrap underneath.
      // Unit normals give weights summing to one before interpolation.
      sh.uniforms.leafMarks = { value: atlas }
      const decl = wrap ? 'varying vec4 vTwig;\nvarying vec3 vBlend;\n' : 'varying vec3 vBranch;\n'
      const stroke = wrap
        ? `vTwig = vec4(position * mix(vec3(1.7,.095,1.7), vec3(.46), aLeaf), aLeaf);
           vBlend = normal * normal;`
        : `vBranch = vec3(position.x*.705 + position.z*.451, position.y*.89 - position.z*.43, aLeaf);
           ${branches ? 'vBranch.xy = mix(vec2(position.x*1.63 + position.z*.92, position.y*.095), vBranch.xy*.61, aLeaf);' : ''}`
      const pigment = wrap
        ? `float pad = dot(vBlend, vec3(texture2D(leafMarks, vTwig.zy).r,
                  texture2D(leafMarks, vTwig.xz).r, texture2D(leafMarks, vTwig.xy).r));`
        : `vec4 brush = texture2D(leafMarks, vBranch.xy);
           float pad = ${branches ? 'brush.r' : '.46*brush.r + .25*brush.g + .29*brush.a'};`
      sh.vertexShader =
        decl + sh.vertexShader.replace('#include <project_vertex>', stroke + '\n#include <project_vertex>')
      sh.fragmentShader =
        decl +
        'uniform sampler2D leafMarks;\n' +
        sh.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        {
          ${pigment}
          vec3 tips = mix(vec3(.32,.54,.79),vec3(2.07,1.68,1.14),smoothstep(.26,.77,pad));
          diffuseColor.rgb *= mix(${branches ? 'vec3(.55 + .96*pad)' : 'vec3(1.)'},tips,${wrap ? 'vTwig.w' : 'vBranch.z'});
        }`,
        )
    }
    sh.uniforms.lifeTime = LIFE_UNIFORMS.lifeTime
    sh.uniforms.windDir = WIND_UNIFORMS.windDir
    sh.uniforms.windK = WIND_UNIFORMS.windK
    sh.vertexShader =
      `
      attribute float aLeaf;
      uniform float lifeTime, windK;
      uniform vec2 windDir;
    ` +
      sh.vertexShader
        .replace(
          '#include <color_vertex>',
          THREE.ShaderChunk.color_vertex.replace(
            'vColor.rgb *= instanceColor.rgb;',
            'vColor.rgb *= mix(vec3(1.),instanceColor.rgb,aLeaf);',
          ),
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
      #ifdef USE_INSTANCING
        mat3 axes = mat3(instanceMatrix);
        vec2 siteXZ = (instanceMatrix * vec4(position,1.)).xz;
        float gust = sin(lifeTime*1.3 - dot(siteXZ,windDir)*.056)*.6+.4;
        float sway = sin(lifeTime*(1.4+.7*windK)+dot(siteXZ,vec2(.31,.23)))*.6+gust;
        float h = clamp(position.y,0.,12.);
        vec3 breeze = vec3(windDir.x,0.,windDir.y) * (sway*.0004*windK*h*h);
        vec3 scale2 = vec3(dot(axes[0],axes[0]),dot(axes[1],axes[1]),dot(axes[2],axes[2]));
        transformed += (breeze * axes) / max(scale2,vec3(1.e-12));
      #endif`,
        )
  }
  return withCloudShadow(fading ? lodFade(m) : m)
}

// The solid partner uses the very same wind and pigment, but does not
// have to discard pixels. Both canopy levels spend most of a ride outside
// the small distance band in which they dissolve into one another.
export function canopyPair(toon: ReturnType<typeof makeToon>, atlas?: THREE.Texture, avenue = false) {
  const leaves = canopyMaterial(toon, true, atlas, avenue)
  const solidLeaves = canopyMaterial(toon, false, atlas, avenue)
  leaves.userData.fullCoverage = solidLeaves
  return { leaves, solidLeaves }
}

// Broad groups follow the terrain. A smaller variation between trees
// prevents rows of identical crowns without advancing the course RNG.
export function tintStand(c: THREE.Color, matrix: THREE.Matrix4, biome: string | undefined, season: string) {
  const x = matrix.elements[12],
    z = matrix.elements[14]
  const patch = Math.sin(0.042 * x + 0.018 * z) * 0.55 + Math.sin(0.094 * z - 0.025 * x) * 0.45
  const glint = 0.24 * Math.sin(2.94 * x + 5.37 * z)
  const warmth = patch + glint
  const cool = biome === 'alps' || biome === 'dolomites' || biome === 'pyrenees'
  const summer = season === 'summer' || season === 'spring'
  const tone = summer ? warmth : warmth * 0.42
  c.r *= (cool ? 1.18 : 1.04) + 0.36 * tone
  c.g *= 1.04 + 0.14 * tone
  c.b *= (cool ? 1.07 : 0.98) - 0.22 * tone
}

// The exported evergreens are stacked sprays of boughs. Each upper
// fan has a matching underside wound in reverse. Work from the axis of
// each fan so wind-bent larches keep their lean and their original tip.
export function weatherSpruce(g: THREE.BufferGeometry) {
  const { position: p, aCrown: crown, normal } = g.attributes
  const index = g.index
  if (!crown || !index) return
  g.computeBoundingBox()
  const top = g.boundingBox!.max.y
  let axis = -1, ring = 0, spoke = 0
  for (let j = 0; j + 5 < index.count; j += 6) {
    // The older course fir lists the lower fan first. Its seam also
    // starts in a fork instead of at a tip.
    const lowerFirst = p.getY(index.getX(j)) < p.getY(index.getX(j + 3))
    const hub = index.getX(j + (lowerFirst ? 3 : 0)), i = index.getX(j + 1)
    if (!crown.getX(hub) || index.getX(j + 5) !== i || index.getX(j + 4) !== index.getX(j + 2)) continue
    if (hub !== axis) {
      axis = hub
      spoke = 0
      ring++
    }
    const tip = spoke++ % 2 === (lowerFirst ? 1 : 0)
    const bx = p.getX(hub), by = p.getY(hub), bz = p.getZ(hub)
    const x = p.getX(i) - bx, y = p.getY(i), z = p.getZ(i) - bz
    const r = Math.hypot(x, z)
    const angle = Math.atan2(z, x)
    const gust = Math.cos(3 * angle + ring * 3.82) * .6 + Math.sin(7 * angle + ring * 1.94) * .4
    const fork = Math.sin(spoke * 17.39 + 5.57 * ring)
    // Expose the fork between successive sprays. A short lower bough
    // leaves a window into the shaded needles in the whorl behind it.
    const short = Math.sin(spoke * 4.31 + ring * 2.57) > .63
    const reach = tip ? (short ? .81 : .975) + .15 * gust : .8 + .155 * fork
    const turn = angle + .105 * fork + .045 * gust
    const dy = tip ? (short ? .33 : .19) + .126 * fork + .11 * gust : .13 * gust + .06
    p.setXYZ(i, bx + r * reach * Math.cos(turn),
      THREE.MathUtils.clamp(y + (by - y) * dy, .12, top),
      bz + r * reach * Math.sin(turn))
    // The soft outer needles catch the light, with deeper shade toward
    // the fork. Retain the baked normal of the original upward shoot.
    const slope = tip ? .63 + .28 * gust : -.045 + .17 * fork
    const inv = 1 / Math.hypot(1, slope)
    normal.setXYZ(i, Math.cos(turn) * inv, slope * inv, Math.sin(turn) * inv)
  }
  g.computeBoundingBox()
  g.computeBoundingSphere()
}
