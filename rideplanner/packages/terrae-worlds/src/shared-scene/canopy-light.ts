import * as THREE from 'three'
import { LIFE_UNIFORMS, WIND_UNIFORMS } from '@terrae/engine/scene'
import { lodFade, withCloudShadow, type makeToon } from '@terrae/engine/scene-kit'

// The camera and the fade views share the original position attribute.
// Only nearby solid trees draw the fine tips. The tree owns their buffers.
const tips = new WeakMap<THREE.BufferGeometry['attributes'][string], THREE.BufferGeometry>()

export function crownTips(g: THREE.BufferGeometry) {
  return tips.get(g.attributes.position)
}

// Estimate how much of the sky the higher branches hide. The little
// height field belongs to the species, before placement or wind. Include
// the centres of the fans so a wide bough shades the fork below it.
function branchCover(g: THREE.BufferGeometry) {
  const { position: p, aCrown: crown } = g.attributes
  const idx = g.index
  if (!crown || !idx) return
  const { min, max } = g.boundingBox!
  const step = Math.max(max.x - min.x, max.z - min.z) / 12
  if (!(step > 0)) return
  const heights = new Float32Array(16 * 16).fill(-Infinity)
  const cell = (x: number, z: number) => 17 + Math.round((x - min.x) / step) + 16 * Math.round((z - min.z) / step)
  for (let i = 0; i < p.count; i++) {
    if (!crown.getX(i)) continue
    const at = cell(p.getX(i), p.getZ(i))
    heights[at] = Math.max(heights[at], p.getY(i))
  }
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2)
    if (!crown.getX(a) || !crown.getX(b) || !crown.getX(c)) continue
    const at = cell((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3)
    heights[at] = Math.max(heights[at], (p.getY(a) + p.getY(b) + p.getY(c)) / 3)
  }
  // Filter the height samples around the actual shoot. A box centred on
  // the nearest grid point used to shade two almost coincident leaves
  // differently on opposite sides of a cell boundary. A tent two cells
  // wide on each side keeps the coverage continuous and gives the bough
  // overhead more weight than the one off to the side.
  return (i: number) => {
    const x = (p.getX(i) - min.x) / step, z = (p.getZ(i) - min.z) / step
    const u = Math.floor(x), v = Math.floor(z)
    const fx = x - u, fz = z - v, y = p.getY(i)
    let cover = 0
    for (let j = 0; j < 4; j++) {
      const row = (v + j) * 16 + u
      const w = 2 - Math.abs(j - 1 - fz)
      for (let k = 0; k < 4; k++) {
        const rise = heights[row + k] - y
        if (rise > step * .5)
          cover += w * (2 - Math.abs(k - 1 - fx)) * THREE.MathUtils.smoothstep(rise, step * .5, step * 3)
      }
    }
    return cover / 16
  }
}

// A projection grazing a rounded crown turns flecks of paint into long
// streaks. Relax just the pinched triangles in the species mesh. The shared
// corners stay welded, so changing projection doesn't introduce UV seams.
function wrapCrown(leaf: Float32Array, p: THREE.BufferGeometry['attributes'][string], faces: THREE.BufferAttribute) {
  const idx = faces.array
  const minimum = new Float32Array(idx.length / 3)
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2]
    if (!leaf[3 * a] || !leaf[3 * b] || !leaf[3 * c]) continue
    const x = p.getX(b) - p.getX(a), y = p.getY(b) - p.getY(a), z = p.getZ(b) - p.getZ(a)
    const u = p.getX(c) - p.getX(a), v = p.getY(c) - p.getY(a), w = p.getZ(c) - p.getZ(a)
    // Both determinants measure twice the area. Aim for roughly half
    // the density of a face square to the original .61-scale projection.
    minimum[i / 3] = .18 * Math.sqrt((y * w - z * v) ** 2 + (z * u - x * w) ** 2 + (x * v - y * u) ** 2)
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < idx.length; i += 3) {
      const min = minimum[i / 3]
      if (!min) continue
      const a = 3 * idx[i], b = 3 * idx[i + 1], c = 3 * idx[i + 2]
      const bx = leaf[b + 1] - leaf[a + 1], by = leaf[b + 2] - leaf[a + 2]
      const cx = leaf[c + 1] - leaf[a + 1], cy = leaf[c + 2] - leaf[a + 2]
      const det = bx * cy - by * cx
      if (Math.abs(det) >= min) continue
      // Step along the signed area gradient. Its three contributions
      // sum to zero, keeping the centre of the painted patch in place.
      const vx = by - cy, vy = cx - bx
      const norm = vx * vx + vy * vy + bx * bx + by * by + cx * cx + cy * cy
      const step = ((det >= 0 ? min : -min) - det) / (norm + 1e-8)
      leaf[a + 1] += vx * step
      leaf[a + 2] += vy * step
      leaf[b + 1] += cy * step
      leaf[b + 2] -= cx * step
      leaf[c + 1] -= by * step
      leaf[c + 2] += bx * step
    }
    // A long face may share a very short edge. Limit the density there
    // to about 10% above the original scale to protect its neighbours.
    const limit = .67
    for (let i = 0; i < idx.length; i += 3) {
      if (!minimum[i / 3]) continue
      for (let j = 0; j < 3; j++) {
        const a = idx[i + j], b = idx[i + (j + 1) % 3]
        const len2 = (p.getX(b) - p.getX(a)) ** 2 + (p.getY(b) - p.getY(a)) ** 2 + (p.getZ(b) - p.getZ(a)) ** 2
        const u = leaf[3 * b + 1] - leaf[3 * a + 1], v = leaf[3 * b + 2] - leaf[3 * a + 2]
        const uv2 = u * u + v * v
        if (uv2 <= len2 * limit * limit) continue
        const shift = .5 * (1 - limit * Math.sqrt(len2 / uv2))
        leaf[3 * a + 1] += u * shift
        leaf[3 * a + 2] += v * shift
        leaf[3 * b + 1] -= u * shift
        leaf[3 * b + 2] -= v * shift
      }
    }
  }
}

// A stand shares the crown mesh across thousands of placements. Bake
// sheltered needles and sunlit tips once, before the per-stand fade wrappers.
// The seasonal palette stays on the instances and bark never takes leaf dye.
export function paintCrown(g: THREE.BufferGeometry, withTips = true) {
  const { position: p, normal: n, color: c } = g.attributes
  if (g.hasAttribute('aLeaf') || !c || !n) return
  // Keep the leaf mask and the two brush coordinates in one vertex
  // attribute. Bake the projections once per species, before wind.
  const leaf = new Float32Array(p.count * 3)
  const needles = g.attributes.aNeedles
  if (!g.boundingBox) g.computeBoundingBox()
  const top = Math.max(0.1, g.boundingBox!.max.y)
  const shade = branchCover(g)
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const k = i * 3
    if (Math.min(c.getX(i), c.getY(i), c.getZ(i)) < 0.98) {
      leaf[k + 1] = x * 1.63 + z * .92
      leaf[k + 2] = y * .095
      continue
    }
    leaf[k] = 1
    // Each whorl has a different angle. A single tilted projection can
    // graze an entire fan, stretching the texture into vertical stripes.
    leaf[k + 1] = needles ? needles.getX(i) : (x * .705 + z * .451) * .61
    leaf[k + 2] = needles ? needles.getY(i) : (y * .89 - z * .43) * .61
    const cap = THREE.MathUtils.smoothstep(n.getY(i), -0.26, 0.8)
    const tip = THREE.MathUtils.smoothstep(y / top, 0.21, 1)
    const broken = Math.sin(x * 3.4 + z * 2.3 + y * 4.12) * 0.1 + Math.cos(x * 1.8 - y * 3.1 + z * 4.4) * 0.09
    const light = 0.62 * cap + 0.38 * tip + broken
    // Warm outer shoots receive open sky. The deeper needles take
    // cooler, reflected light. Keep the instance's seasonal colour.
    const stem = needles?.itemSize === 3 ? needles.getZ(i) : 0
    const shelter = Math.max(shade?.(i) ?? 0, stem)
    c.setXYZ(i,
      (.58 + light * 1.36) * (1.14 - .54 * shelter) * (1 - .75 * stem),
      (.72 + light * .85) * (1.09 - .39 * shelter) * (1 - .48 * stem),
      (.90 + light * .13) * (.97 - .11 * shelter) * (1 - .18 * stem),
    )
  }
  if (!needles && g.index) wrapCrown(leaf, p, g.index)
  g.setAttribute('aLeaf', new THREE.BufferAttribute(leaf, 3))
  if (needles) {
    g.deleteAttribute('aNeedles')
    if (!withTips) return
    const detail = branchlets(g)
    if (detail) {
      tips.set(p, detail)
      g.addEventListener('dispose', () => {
        tips.delete(p)
        detail.dispose()
      })
    }
  }
}

// Paint once per species, before batching. The sheltered side of the
// lower trunk picks up cool, mossy light. Use the same wash on each LOD.
export function shadeBark(colour: THREE.TypedArray, i: number, height: number, nx: number, nz: number) {
  const shade = Math.min(1, Math.max(0, 1 - height / 2.4))
  const shelter = shade * (.5 + .4 * nx - .3 * nz)
  colour[i * 3] *= 1 - .27 * shade - .34 * shelter
  colour[i * 3 + 1] *= 1 - .23 * shade + .26 * shelter
  colour[i * 3 + 2] *= 1 - .14 * shade - .18 * shelter
}

export function canopyMaterial(toon: ReturnType<typeof makeToon>, fading: boolean, atlas?: THREE.Texture, avenue = false) {
  // The regional meshes have crown normals baked in model space. Use
  // those gradients for the leaf clusters. A second white rim on smooth
  // normals can wash out entire branches on the shady side of the road.
  const m = toon({ vertexColors: true, flatShading: !atlas }, !atlas)
  m.userData.isFoliage = true
  const before = m.onBeforeCompile,
    key = m.customProgramCacheKey()
  const packed = atlas?.userData.branchPaint === true
  const branches = packed || atlas?.format === THREE.RedFormat
  const wrap = branches && avenue
  const paint = packed ? '|branch-relief' : branches ? '|branch-paint' : atlas ? '|canopy-paint' : '|canopy'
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
        ? `vTwig = vec4(position * mix(vec3(1.7,.095,1.7), vec3(.46), aLeaf.x), aLeaf.x);
           vBlend = normal * normal;`
        : branches
          ? 'vBranch = aLeaf.yzx;'
          : 'vBranch = vec3(position.x*.705 + position.z*.451, position.y*.89 - position.z*.43, aLeaf.x);'
      const sample = wrap
        ? `texture2D(leafMarks, vTwig.zy) * vBlend.x
         + texture2D(leafMarks, vTwig.xz) * vBlend.y
         + texture2D(leafMarks, vTwig.xy) * vBlend.z`
        : 'texture2D(leafMarks, vBranch.xy)'
      const pigment = packed ? 'leafStroke.a' : branches ? 'leafStroke.r' : '.46*leafStroke.r + .25*leafStroke.g + .29*leafStroke.a'
      sh.vertexShader =
        decl + sh.vertexShader.replace('#include <project_vertex>', stroke + '\n#include <project_vertex>')
      sh.fragmentShader =
        decl +
        'uniform sampler2D leafMarks;\n' +
        sh.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        vec4 leafStroke = ${sample};
        {
          float pad = ${pigment};
          vec3 tips = mix(vec3(.32,.54,.79),vec3(2.07,1.68,1.14),smoothstep(.26,.77,pad));
          diffuseColor.rgb *= mix(${branches ? 'vec3(.55 + .96*pad)' : 'vec3(1.)'},tips,${wrap ? 'vTwig.w' : 'vBranch.z'});
        }`,
        )
      // The painterly style used to sample a second texture in world
      // space. Keep the relief on the swaying branch. Other styles
      // retain their own brushwork, as do materials without this tile.
      if (packed && sh.fragmentShader.includes('vec4 leafStroke = ')) {
        const style = sh.fragmentShader.indexOf('if (uStyleMode > 0.5 && uStyleMode < 1.5) {')
        const world = 'vec4 txF0 = texture2D(uTexFoliage, vFxW.xz * 0.22 + vec2(vFxW.y * 0.15, -vFxW.y * 0.09));'
        const at = sh.fragmentShader.indexOf(world)
        if (style >= 0 && at > style && !sh.fragmentShader.slice(style, at).includes('}'))
          sh.fragmentShader = sh.fragmentShader.replace(world, 'vec4 txF0 = leafStroke;')
      }
    }
    sh.uniforms.lifeTime = LIFE_UNIFORMS.lifeTime
    sh.uniforms.windDir = WIND_UNIFORMS.windDir
    sh.uniforms.windK = WIND_UNIFORMS.windK
    sh.vertexShader =
      `
      attribute vec4 aLeaf;
      uniform float lifeTime, windK;
      uniform vec2 windDir;
    ` +
      sh.vertexShader
        .replace(
          '#include <color_vertex>',
          THREE.ShaderChunk.color_vertex.replace(
            'vColor.rgb *= instanceColor.rgb;',
            'vColor.rgb *= mix(vec3(1.),instanceColor.rgb,aLeaf.x);',
          ),
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
      #ifdef USE_INSTANCING
        // The main mesh supplies three components (implicit w = 1).
        // Each spray folds into its own stem before the CPU skips it.
        if (aLeaf.w < 0.) {
          vec3 root = (modelMatrix * instanceMatrix[3]).xyz;
          float fold = smoothstep(25., 49., distance(cameraPosition.xz, root.xz));
          transformed = mix(position, vec3(0., -aLeaf.w, 0.), fold);
        }
        // The fold and wind amplitude use the original tree height.
        // Instance colour and normal have already been applied. Place
        // this vertex once, then bend it directly in landscape space.
        float h = clamp(transformed.y,0.,12.);
        transformed = (instanceMatrix * vec4(transformed,1.)).xyz;
        vec2 siteXZ = transformed.xz;
        float gust = sin(lifeTime*1.3 - dot(siteXZ,windDir)*.056)*.6+.4;
        float sway = sin(lifeTime*(1.4+.7*windK)+dot(siteXZ,vec2(.31,.23)))*.6+gust;
        transformed.xz += windDir * (sway*.0004*windK*h*h);
        // All remaining chunks (projection, shadow, fog, cloud and
        // snow) must now use this position without a second placement.
        #undef USE_INSTANCING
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
  const uv = new Float32Array(p.count * 3)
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
      // Broad, flatter lower whorls give way to a slim upright leader.
      // Keep the paired fans together and the tip at its exported height.
      const underside = index.getX(j + (lowerFirst ? 0 : 3))
      uv[hub * 3] = uv[underside * 3] = ring * .23
      uv[hub * 3 + 1] = uv[underside * 3 + 1] = ring * .37
      const base = p.getY(underside)
      const height = p.getY(hub)
      const lower = 1 - THREE.MathUtils.smoothstep(height / top, .6, .99)
      // The trunk shades both sides of each spray except at the
      // exposed leader. The third component only lasts until paintCrown.
      uv[hub * 3 + 2] = .45 + .55 * lower
      uv[underside * 3 + 2] = .72 + .28 * lower
      p.setY(hub, height - (height - base) * lower * (.285 + .12 * Math.sin(ring * 4.36)))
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
    const leader = THREE.MathUtils.smoothstep(by / top, .55, 1)
    const reach = tip ? (short ? .71 : .99) + .205 * gust : .83 + .12 * fork
    const turn = angle + .105 * fork + .045 * gust
    const dy = tip ? (short ? .455 : .18) + .165 * fork + .11 * gust + .06 * leader : .18 * gust + .08
    p.setXYZ(i, bx + r * reach * Math.cos(turn),
      THREE.MathUtils.clamp(y + (by - y) * dy, .12, top),
      bz + r * reach * Math.sin(turn))
    // Unfold the sprays around their own stem. Both sides meet at
    // the same rim coordinates and the leading shoots retain their scale.
    const span = .54 * Math.hypot(r * reach, (by - p.getY(i)) * .72)
    uv[i * 3] = uv[hub * 3] + span * Math.cos(angle)
    uv[i * 3 + 1] = uv[hub * 3 + 1] + span * Math.sin(angle)
    // The soft outer needles catch the light, with deeper shade toward
    // the fork. Retain the baked normal of the original upward shoot.
    const slope = tip ? .55 + .3 * gust + .12 * leader : -.105 + .18 * fork
    const inv = 1 / Math.hypot(1, slope)
    normal.setXYZ(i, Math.cos(turn) * inv, slope * inv, Math.sin(turn) * inv)
  }
  g.computeBoundingBox()
  if (ring) g.setAttribute('aNeedles', new THREE.BufferAttribute(uv, 3))
  g.computeBoundingSphere()
}

// On each drooping bough two slim side shoots break up the straight
// silhouette. Wind, bark, needle colour and snow use the crown material.
function branchlets(g: THREE.BufferGeometry) {
  const { position: p, normal: n, color: c, aLeaf: leaf } = g.attributes
  const idx = g.index!
  const points: number[] = [], normals: number[] = [], colors: number[] = []
  const paint: number[] = [], faces: number[] = []
  for (let j = 0; j + 5 < idx.count; j += 6) {
    const a = idx.getX(j), b = idx.getX(j + 3), i = idx.getX(j + 1), k = idx.getX(j + 2)
    if (!leaf.getX(a) || !leaf.getX(b) || i !== idx.getX(j + 5) || k !== idx.getX(j + 4)) continue
    const hub = p.getY(a) > p.getY(b) ? a : b
    const x = p.getX(hub), y = p.getY(hub), z = p.getZ(hub)
    const dx = p.getX(i) - x, dz = p.getZ(i) - z, dy = p.getY(i) - y
    const r = Math.hypot(dx, dz)
    // The outer edge between two spokes reads as a straight cut from
    // below. Grow a staggered fringe along that edge. Both roots lie on
    // the existing face, with its exact paint coordinates. The tip hangs
    // outward and down, picking up cooler reflected light underneath.
    const ex = p.getX(k) - p.getX(i), ez = p.getZ(k) - p.getZ(i)
    const span = Math.hypot(ex, ez)
    if (span > .37) {
      const count = Math.min(3, Math.ceil(span / .83))
      const uv = leaf.getY(hub), vv = leaf.getZ(hub)
      for (let h = 0; h < count; h++) {
        const first = points.length / 3
        const wave = Math.sin(i * 19.23 + h * 5.2 + k * 7.13)
        const drift = Math.cos(k * 13.7 + h * 2.4)
        const drop = Math.min(.95, span * .62) * (.61 + .22 * wave + .16 * drift)
        const reach = .14 + .12 * drift
        for (let v = 0; v < 3; v++) {
          const end = v === 2
          const t = (h + (end ? .52 + .38 * wave : v ? .99 : .025)) / count
          const u = 1 - t
          const f = end ? 1 + reach : 1
          points.push(x + (dx + t * ex) * f,
            Math.max(.12, u * p.getY(i) + t * p.getY(k) - (end ? drop : 0)),
            z + (dz + t * ez) * f)
          const nx = u * n.getX(i) + t * n.getX(k)
          const ny = u * n.getY(i) + t * n.getY(k) - (end ? .34 : 0)
          const nz = u * n.getZ(i) + t * n.getZ(k)
          const inv = 1 / (Math.hypot(nx, ny, nz) || 1)
          normals.push(nx * inv, ny * inv, nz * inv)
          const tone = end ? .82 + .28 * wave : .94
          colors.push(tone * (u * c.getX(i) + t * c.getX(k)), tone * (u * c.getY(i) + t * c.getY(k)),
            (end ? 1.06 : tone) * (u * c.getZ(i) + t * c.getZ(k)))
          paint.push(1, uv + (u * leaf.getY(i) + t * leaf.getY(k) - uv) * f,
            vv + (u * leaf.getZ(i) + t * leaf.getZ(k) - vv) * f, -y)
        }
        faces.push(first, first + 1, first + 2, first, first + 2, first + 1)
      }
    }
    if (r < .45 || p.getY(i) > p.getY(k)) continue
    const seed = Math.sin(i * 35.01 + j * 2.43)
    const scale = Math.min(1, r * .34)
    for (let side = -1; side <= 1; side += 2) {
      // Stagger the pair down the bough. Both inner corners sit on
      // the parent edge and inherit its exact needle projection, even
      // on a leaning larch. Turn the outer spray across the edge so
      // its strokes fan out and the two sides catch different light.
      const t = .75 + .10 * seed * side
      const w = (.76 + .21 * Math.cos(i * 3.74 + side)) * scale * side
      const first = points.length / 3
      const du = leaf.getY(i) - leaf.getY(hub), dv = leaf.getZ(i) - leaf.getZ(hub)
      const corner = (u: number, v: number, rise: number, light: number) => {
        points.push(x + u * dx - v * dz / r, Math.max(.12, y + u * dy + rise), z + u * dz + v * dx / r)
        const nx = n.getX(i) - .65 * v * dz / r, ny = n.getY(i), nz = n.getZ(i) + .65 * v * dx / r
        const norm = 1 / Math.hypot(nx, ny, nz)
        normals.push(nx * norm, ny * norm, nz * norm)
        colors.push(light * c.getX(i), light * c.getY(i), light * c.getZ(i))
        paint.push(1, leaf.getY(hub) + u * du - v * dv / r, leaf.getZ(hub) + u * dv + v * du / r, -y)
      }
      corner(t - .38, 0, 0, .48)
      corner(t + .14, 0, 0, .89)
      corner(t + .29, w, -(.45 + .22 * side * seed) * scale, 1.12)
      faces.push(first, first + 1, first + 2, first, first + 2, first + 1)
    }
  }
  if (!faces.length) return
  const detail = new THREE.BufferGeometry()
  detail.setIndex(faces)
  detail.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  detail.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  detail.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  detail.setAttribute('aCrown', new THREE.Float32BufferAttribute(new Float32Array(points.length / 3).fill(1), 1))
  detail.setAttribute('aLeaf', new THREE.Float32BufferAttribute(paint, 4))
  return detail
}
