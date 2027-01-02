import { shoeLighting, type soleShade } from './sole-shade'
import * as THREE from 'three'

// Two 144 KiB tiles share one texture. The first 30 cm
// face the street. Instance colour supplies the local stone and its patina.
export function pavingTile() {
  const size = 384
  const pixels = new Uint8Array(size * size * 2)
  let seed = 2077
  function noise() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let y = 0; y < size; y++) {
    // Large kerbstones, a narrow course of setts then broken-bond flags.
    const kerb = y < 20, setts = y >= 20 && y < 32
    const width = kerb ? 64 : setts ? 16 : 48
    const row = Math.floor((y - 32) / 32)
    const v = kerb ? y : setts ? y - 20 : (y - 32) % 32
    const height = kerb ? 20 : setts ? 12 : 32
    for (let x = 0; x < size; x++) {
      const along = x + (!kerb && !setts && (row & 1) ? width / 2 : 0)
      const u = along % width
      const block = Math.floor(along / width) % (size / width)
      const hash = Math.imul(131 * row + block, 0x7f4a7c15) >>> 24
      const edge = Math.min(u, width - u - 1, v, height - v - 1)
      const stone = (kerb ? 213 : setts ? 138 : 192) + hash * .16
      const grain = (noise() + noise() - 1) * 39
      let level = stone + grain
      if (edge === 0) level *= .46 + .25 * noise()
      else if (edge === 1) level += u === 1 || v === 1 ? 25 : -21
      // Keep plain stone in the second row of the atlas. The shorter
      // four-metre slabs would otherwise repeat a drain at every joint.
      pixels[size * size + y * size + x] = Math.min(255, level)
      // The iron cover sits behind the kerb, clear of the vertical face.
      if (x >= 128 && x < 166 && y >= 36 && y < 60) {
        const rim = Math.min(x - 128, 165 - x, y - 36, 59 - y)
        level = grain * .45 + (rim === 0 ? 44 : rim === 1 ? 149 :
          rim < 4 || y === 47 || y === 48 || x % 4 < 2 ? 87 : 23)
      }
      pixels[y * size + x] = Math.min(255, level)
    }
  }
  const tile = new THREE.DataTexture(pixels, size, size * 2, THREE.RedFormat)
  tile.wrapS = THREE.RepeatWrapping
  tile.generateMipmaps = true
  tile.magFilter = THREE.LinearFilter
  tile.minFilter = THREE.LinearMipmapLinearFilter
  tile.anisotropy = 4
  tile.needsUpdate = true
  return tile
}

export function pavingModel() {
  const model = new THREE.BoxGeometry()
  model.clearGroups()
  const { uv, normal } = model.attributes
  for (let i = 0; i < uv.count; i++) {
    // Wrap only the lip over the edge rather than squashing an entire
    // pavement into the 28 cm riser. Top UVs already put +Z at V = 0.
    if (!normal.getY(i)) uv.setY(i, (1 - uv.getY(i)) * 20 / 384)
  }
  return model
}

export function pavingStones(
  material: THREE.MeshLambertMaterial,
  contact: { texture: THREE.Texture; centre: THREE.Vector2; span: number; soles: ReturnType<typeof soleShade> },
) {
  const tile = pavingTile()
  const prev = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  material.customProgramCacheKey = () => key + '|village-paving'
  material.onBeforeCompile = (sh, r) => {
    prev.call(material, sh, r)
    shoeLighting(sh, contact.soles, contact.span)
    sh.uniforms.stoneTile = { value: tile }
    sh.uniforms.walkShade = { value: contact.texture }
    sh.uniforms.walkCentre = { value: contact.centre }
    sh.vertexShader = 'uniform vec2 walkCentre; varying vec4 vWalk;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 slab = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        slab = instanceMatrix * slab;
      #endif
      vec2 stoneUV = uv;
      #ifdef USE_INSTANCING
        // A 12.65 m city slab spans two ordinary village panels.
        bool wide = length(instanceMatrix[0].xyz) > 10.;
        float variant = fract(dot(instanceMatrix[3].xz, vec2(.7293,.4138)));
        if (variant < .15 || variant > .67) stoneUV.x = 1. - stoneUV.x;
        if (wide) stoneUV.x *= 2.;
        stoneUV.y = (clamp(stoneUV.y, .00131, .99869) + ((wide || variant > .29) ? 1. : 0.)) * .5;
      #endif
      vWalk = vec4(stoneUV, (slab.xz - walkCentre) / ${contact.span.toFixed(1)});`)
    sh.fragmentShader = 'uniform sampler2D stoneTile, walkShade; varying vec4 vWalk;\n' +
      sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      float occlusion = texture2D(walkShade, vWalk.zw + .5).r *
        (1. - smoothstep(.13, .24, dot(vWalk.zw, vWalk.zw)));
      occlusion = max(occlusion, shoeShade(vWalk.zw));
      diffuseColor.rgb *= texture2D(stoneTile, vWalk.xy).r *
        (1. - occlusion * vec3(.91,.83,.69));`)
  }
  material.addEventListener('dispose', () => tile.dispose())
  return material
}
