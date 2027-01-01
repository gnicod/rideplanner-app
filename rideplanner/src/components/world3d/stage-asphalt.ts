import * as THREE from 'three'
import type { roadGround } from '../../../packages/terrae-worlds/scenery'
import { withCloudShadow } from '@terrae/engine/scene'

// One tile for the full stage. Each channel has a different grain size.
// Wrap each lattice before interpolation, so even the wide patterns tile
// without joins. Keep it linear; these are material parameters, not colour.
const size = 256
export function aggregateTile() {
  const data = new Uint8Array(size * size * 4)
  let seed = 0x37a6c132
  const lattice = new Uint8Array(size * size)
  for (let i = 0; i < lattice.length; i++) {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    lattice[i] = seed >>> 24
  }
  function layer(channel: number, sx: number, sy: number) {
    const cols = size / sx, rows = size / sy
    const origin = channel * 8191
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y / sy)
      const a = origin + row * cols, b = origin + ((row + 1) % rows) * cols
      const fy = (y % sy) / sy
      for (let x = 0; x < size; x++) {
        const col = Math.floor(x / sx), next = (col + 1) % cols
        const fx = (x % sx) / sx
        const u = lattice[a + col] * (1 - fx) + lattice[a + next] * fx
        const v = lattice[b + col] * (1 - fx) + lattice[b + next] * fx
        data[(y * size + x) * 4 + channel] = Math.round(u * (1 - fy) + v * fy)
      }
    }
  }
  layer(0, 1, 1)   // flecks
  layer(1, 4, 2)   // chips
  layer(2, 16, 8)  // binder
  layer(3, 8, 32)  // longitudinal wear
  const texture = new THREE.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

// Road coordinates are lateral and longitudinal metres. Using them for both
// the rubber and the aggregate takes the texture around bends with the road.
// The larger second footprint breaks up repeats and varies the tyre paths.
// The tile's long alpha strokes pick out strips of compressed aggregate
// within each wheel path. Leave the space between tracks more exposed.
const aggregate = `
    vec4 chip = texture2D(stageGrit, uv * vec2(.25, .1)) - .5;
    vec4 wear = texture2D(stageGrit, uv * vec2(.067, .019)) - .5;
    float brush = .65 * wear.a + .35 * chip.a;
    float grain = chip.r * .72 + chip.g * .49 + chip.b * .23 + wear.r * .21;
    float wander = .24 * wear.b;
    float lane = halfW * .5 * smoothstep(2.0, 2.7, halfW);
    float trackDist = abs(abs(abs(uv.x + wander) - lane) - min(.77, halfW * .43));
    float polish = (1. - smoothstep(.045,.41,trackDist + brush * .13))
      * rsFade(uv,vec2(.55,8.)) * (.84 + .32 * wear.g);
    `

const relief = `
    float burnish = smoothstep(-.26, .29, chip.a + wear.a * .52 + wear.b * .36);
    float rubber = polish * (.12 + .34 * burnish);
    float grit = (.079 + .18 * grain) * polish;
    float verge = smoothstep(halfW - .49, halfW, abs(uv.x) + .16 * brush + .084 * grain);
    rsH = .5 + (chip.g * .62 + chip.r * .38) * (1. - .67 * rubber);
    rsBumpK = .28 * (1. - smoothstep(10., 42., length(vViewPosition)));
    vec3 binder = vec3(.98,.955,.835) + vec3(.08,.035,-.09) * (wear.g - rubber);
    vec3 base = asph * binder * (1.03 - rubber + .16 * brush + grain * (.52 - .33 * rubber));
    `

// The original tone hashes the 14 cm cells and four corners of a 28 m
// lattice for each fragment. Read both footprints from the existing tile.
// Alpha's cells span 8 x 32 texels, so correct the aspect in world metres.
// These coordinates stay continuous across the crown, shoulder and bends.
const filteredTone = `float roadTone(vec2 w) {
  float flecks = texture2D(stageGrit, w * (7. / 256.)).r;
  float tone = texture2D(stageGrit, w / vec2(896., 224.)).a;
  return (.965 + flecks * .07) * (.965 + tone * .07);
}`

// Patches and repaired cracks use disjoint intervals of the same hash.
// Let an entire unpatched road panel skip both. Derivatives must stay
// above the branch. Keep the engine's distances for both panel lengths.
function panelRepair(source: string) {
  const seam = source.indexOf('float seam = max(')
  const width = source.indexOf('float edgeWidth = clamp(fwidth(')
  const seal = source.indexOf('float seal = ')
  const bead = source.indexOf('float bead = ')
  const split = source.indexOf('float splitY = ')
  const crack = source.indexOf('float crack = ')
  const panel = ' * step(0.77, key);'
  const rim = ' * step(.77, key);'
  const gap = ' * step(.54, key) * (1. - step(.74, key))'
  if (seam < 0 || width <= seam || seal <= width || bead <= seal || split <= bead || crack <= split ||
      !source.slice(seal, bead).includes(panel) || !source.slice(bead, split).includes(rim) ||
      !source.slice(crack).includes(gap) || /fwidth|dFdx|dFdy|texture/.test(source.slice(seam, width) + source.slice(seal)))
    return source

  const patch = source.slice(seam, width) + source.slice(seal, split)
    .replace('float seal =', 'seal =').replace('float bead =', 'bead =')
    .replace(panel, ';').replace(rim, ';')
  const line = source.slice(split).replace('float crack =', 'crack =').replace(gap, '')
  return source.slice(0, seam) + source.slice(width, seal) + `
    float crack = 0., seal = 0., bead = 0.;
    if (key >= .77) {
      ${patch}
    } else if (key >= .54 && key < .74) {
      ${line}
    }
    `
}

type Ground = ReturnType<typeof roadGround>

// Work in linear light. The bank multiplies the mesh's shoulder colour,
// so the warm stone supplied by some courses stays visible. Its pebbles
// use reflected colour directly. Both are uniform for the whole ride.
function shoulderColours(ground?: Ground) {
  const inner = new THREE.Color(.74, .71, .66)
  const outer = new THREE.Color()
  const chip = new THREE.Color(.38, .32, .25)
  if (ground === 'city') {
    outer.setRGB(.63, .63, .67)
  } else if (ground) {
    const [shade, sun, dark, light] = ground
    const mineral = new THREE.Color(dark).lerp(new THREE.Color(light), .62)
    const cover = new THREE.Color(shade).lerp(new THREE.Color(sun), .51)
    outer.copy(cover).lerp(mineral, .13).multiplyScalar(1.81)
    inner.lerp(mineral, .69)
    // Tint loose chips with the local stone. They sit in the soil and
    // receive less light than the exposed rock on either side of the road.
    chip.copy(mineral).multiplyScalar(.81)
  }
  return { stageShoulder: { value: inner }, stageVerge: { value: outer }, stageChips: { value: chip } }
}

// Keep the gutter and transverse joints. Use the same stone size in
// every landscape while retaining the local shoulder colour and any
// authored paving. The coarser layer breaks up the gravel line in patches.
function weatherMargin(source: string, ground: Ground) {
  const dust = source.indexOf('float dust = rpHash(floor(vRoadW.xz * 12.))')
  const gutter = source.indexOf('float gutter = ', dust)
  const bed = source.indexOf('vec3 bank = mix(', gutter)
  const bank = source.indexOf('diffuseColor.rgb *= bank * (', bed)
  const end = source.indexOf(';', bank)
  // Both supported engine revisions have this gutter and bank but
  // different verge widths. Skip the entire change on another layout.
  if (dust < 0 || gutter <= dust || bed <= gutter || bank <= bed || end <= bank ||
    !source.slice(dust, gutter).includes('float verge = smoothstep(') ||
    !source.slice(bank, end).endsWith('- .18 * joint)')) return source

  const bankColour = ground ? 'vec3 bank = mix(stageShoulder, stageVerge, verge);' : source.slice(bed, bank)
  const dressing = ground === 'city' ? `
    // A sawn kerb catches light along its top arris. Dirt darkens
    // the foot of the kerb, and the original slab cuts cross it.
    float arris = 1. - smoothstep(.008, .041 + spread, abs(side - .209));
    vec3 paving = diffuseColor.rgb * bank;
    diffuseColor.rgb = paving * (.84 + .16 * seam + .19 * pebbles + .22 * wash
      - .33 * gutter + .24 * arris - .29 * joint);` : `
    float gravel = smoothstep(.08, .37, pebbles + wash * .41);
    // Grit collects in the drainage strip. Let the ground cover break
    // through in irregular patches and bury the stones at the outer edge.
    float grass = smoothstep(.19, .54, side + .26 * silt.a + .18 * stone.b + .21 * pebbles);
    vec3 bed = mix(diffuseColor.rgb * bank, stageChips, gravel * (.88 - .42 * grass));
    diffuseColor.rgb = bed * max(.18, .48 + .50 * seam + .67 * pebbles + .43 * wash + .15 * stone.r + .34 * gravel
      + .26 * stone.a * grass - .24 * gutter - .14 * joint);`

  return source.slice(0, dust) + `
  vec4 stone = texture2D(stageGrit, vRoadW.xz * .133) - .5;
  vec4 silt = texture2D(stageGrit, vRoadW.xz * .022) - .5;
  float pebbles = stone.r * .8 + stone.g * .49 + silt.r * .28;
  float wash = silt.g * .72 + stone.b * .5;
  float seam = smoothstep(.0, .18, side + .085 * pebbles);
  float verge = smoothstep(.18, .79, side + pebbles * .47 + wash * .82);
  ` + source.slice(gutter, bed) + bankColour + dressing + source.slice(end + 1)
}

// Keep the engine's cuts, repairs, wet reflections, winter verges and
// non-asphalt surfaces. Ignore unrecognised or unpainted shader variants.
export function stagePaving(source: string, ground?: Ground) {
  const start = source.indexOf('vec3 roadSurface(float id, vec2 uv, float halfW, vec3 asph, vec2 w) {')
  const brush = source.indexOf('float brush = ', start)
  const cuts = source.indexOf('float station = uv.y / ', brush)
  const grit = source.indexOf('float grit = ', cuts)
  const finish = source.indexOf('return base * (1. - .16 * seal - .19 * bead + grit - .39 * crack)', grit)
  const end = source.indexOf('if (id < 1.5)', start)
  if (start < 0 || brush <= start || cuts <= brush || grit <= cuts || finish <= grit || end <= finish)
    return source
  const prefix = source.slice(0, brush).replace(
    `float roadTone(vec2 w) { float gr = fract(sin(dot(floor(w * 7.0), vec2(12.9898, 78.233))) * 43758.5453);
  return (0.965 + gr * 0.07) * (0.965 + 0.07 * rpNoise(w / 28.0)); }`,
    filteredTone,
  )
  return 'uniform sampler2D stageGrit;\nuniform vec3 stageShoulder, stageVerge, stageChips;\n' + prefix + aggregate
    + panelRepair(source.slice(cuts, grit)) + relief + weatherMargin(source.slice(finish), ground)
}

// The marking strips already have paint colour and broad fading per
// vertex. Vary pigment coverage over a few centimetres, with clusters of
// small chips. Mipmaps resolve into continuous paint in the distance.
// Reuse the cloud shadow's world coordinates even on zebra crossings,
// which are built separately and may have no road UVs.
function roadPaint(lines: THREE.Material, texture: THREE.DataTexture) {
  withCloudShadow(lines)
  const before = lines.onBeforeCompile
  const key = lines.customProgramCacheKey()
  lines.customProgramCacheKey = () => key + '/road-paint'
  lines.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer)
    const source = shader.fragmentShader
    if (!source.includes('varying vec2 vCsW;') || !source.includes('#include <color_fragment>')) return
    shader.uniforms.stageGrit = { value: texture }
    shader.fragmentShader = 'uniform sampler2D stageGrit;\n' + source.replace(
      '#include <color_fragment>', `#include <color_fragment>
      {
        vec4 grit = texture2D(stageGrit, vCsW * .195) - .5;
        vec4 wear = texture2D(stageGrit, vCsW * .041) - .5;
        float chips = smoothstep(.13, .39, .66 * grit.g + .54 * grit.r + .54 * wear.g);
        float coverage = max(.13, .96 + .24 * grit.r + .23 * wear.b - .80 * chips);
        diffuseColor.rgb *= coverage;
      }`,
    )
  }
}

export function stageAsphalt(material: THREE.Material, lines?: THREE.Material, ground?: Ground) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  const texture = aggregateTile()
  if (lines) roadPaint(lines, texture)
  const palette = shoulderColours(ground)
  const suffix = ground === 'city' ? '-kerb' : ground ? '-local' : ''
  material.customProgramCacheKey = () => key + '/stage-asphalt' + suffix
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer)
    shader.fragmentShader = stagePaving(shader.fragmentShader, ground)
    Object.assign(shader.uniforms, palette)
    shader.uniforms.stageGrit = { value: texture }
  }
  return texture
}
