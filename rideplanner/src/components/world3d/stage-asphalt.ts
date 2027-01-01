import * as THREE from 'three'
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
    float grit = (.085 + .17 * grain) * polish;
    float verge = smoothstep(halfW - .49, halfW, abs(uv.x) + .16 * brush + .084 * grain);
    rsH = .5 + chip.g * .62 + chip.r * .38;
    rsBumpK = .28 * (1. - smoothstep(10., 42., length(vViewPosition)));
    vec3 base = asph * vec3(.98, .955, .835) * (1.01 - .26 * polish + .14 * brush + grain * .46);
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

// Keep the gutter and transverse joints. Use the same stone size in
// every landscape while retaining the local shoulder colour and any
// authored paving. The coarser layer breaks up the gravel line in patches.
function weatherMargin(source: string) {
  const dust = source.indexOf('float dust = rpHash(floor(vRoadW.xz * 12.))')
  const gutter = source.indexOf('float gutter = ', dust)
  const bank = source.indexOf('diffuseColor.rgb *= bank * (', gutter)
  const end = source.indexOf(';', bank)
  // Both supported engine revisions have this gutter and bank but
  // different verge widths. Skip the entire change on another layout.
  if (dust < 0 || gutter <= dust || bank <= gutter || end <= bank ||
    !source.slice(dust, gutter).includes('float verge = smoothstep(') ||
    !source.slice(bank, end).endsWith('- .18 * joint)')) return source

  return source.slice(0, dust) + `
  vec4 stone = texture2D(stageGrit, vRoadW.xz * .133) - .5;
  vec4 silt = texture2D(stageGrit, vRoadW.xz * .022) - .5;
  float pebbles = stone.r * .8 + stone.g * .49 + silt.r * .28;
  float wash = silt.g * .72 + stone.b * .5;
  float seam = smoothstep(.0, .18, side + .085 * pebbles);
  float verge = smoothstep(.18, .79, side + pebbles * .47 + wash * .82);
  ` + source.slice(gutter, bank) + `float gravel = smoothstep(.08, .37, pebbles + wash * .41);
    vec3 chips = mix(diffuseColor.rgb, vec3(.38, .32, .25), .34);
    vec3 bed = mix(diffuseColor.rgb * bank, chips, gravel * .89);
    diffuseColor.rgb = bed * max(.18, .54 + .46 * seam + .59 * pebbles + .32 * wash - .21 * gutter - .18 * joint);` + source.slice(end + 1)
}

// Keep the engine's cuts, repairs, wet reflections, winter verges and
// non-asphalt surfaces. Ignore unrecognised or unpainted shader variants.
export function stagePaving(source: string) {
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
  return 'uniform sampler2D stageGrit;\n' + prefix + aggregate
    + source.slice(cuts, grit) + relief + weatherMargin(source.slice(finish))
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

export function stageAsphalt(material: THREE.Material, lines?: THREE.Material) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  const texture = aggregateTile()
  if (lines) roadPaint(lines, texture)
  material.customProgramCacheKey = () => key + '/stage-asphalt'
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer)
    shader.fragmentShader = stagePaving(shader.fragmentShader)
    shader.uniforms.stageGrit = { value: texture }
  }
  return texture
}
