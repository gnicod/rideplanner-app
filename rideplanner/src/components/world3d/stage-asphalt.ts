import * as THREE from 'three'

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
  return 'uniform sampler2D stageGrit;\n' + source.slice(0, brush) + aggregate
    + source.slice(cuts, grit) + relief + source.slice(finish)
}

export function stageAsphalt(material: THREE.Material) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey()
  const texture = aggregateTile()
  material.customProgramCacheKey = () => key + '/stage-asphalt'
  material.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer)
    shader.fragmentShader = stagePaving(shader.fragmentShader)
    shader.uniforms.stageGrit = { value: texture }
  }
  return texture
}
