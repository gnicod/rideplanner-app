import * as THREE from 'three'

// The broad terrain mask has one sample per 75 cm. A second 64 KiB
// patch at 12.5 cm resolves both shoes without increasing the cost of
// the whole valley. Sample only the inner 12 m. Even at the edge of a
// 6 m step the one-metre border keeps bilinear reads away from the seam.
const size = 256
const span = 32
const step = 6
const scale = size / span
const half = size / 2 - .5
type Stance = { x: number; z: number; toe: number }

export function shoePair(stance: Stance, m: ArrayLike<number>, i: number) {
  const x = m[i + 12] - stance.toe * m[i + 8], z = m[i + 14] - stance.toe * m[i + 10]
  const dx = stance.x * m[i] + stance.z * m[i + 8], dz = stance.x * m[i + 2] + stance.z * m[i + 10]
  return { x, z, dx, dz }
}

export type ShoePrint = {
  shoes?: ReturnType<typeof shoePair>
  cos: number
  sin: number
}

export function soleShade() {
  const pixels = new Uint8Array(size * size)
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  const offset = new THREE.Vector4(0, 0, 10, 10)
  let cx = Infinity, cz = Infinity, empty = true

  function stamp(x: number, z: number, cos: number, sin: number) {
    const u = (x - cx) * scale + half, v = (z - cz) * scale + half
    if (u < -3 || v < -3 || u > size + 2 || v > size + 2) return
    const right = Math.min(size - 1, u + 3), bottom = Math.min(size - 1, v + 3)
    const left = Math.max(0, Math.ceil(u - 3))
    for (let j = Math.max(0, Math.ceil(v - 3)); j <= bottom; j++) {
      for (let i = left; i <= right; i++) {
        const across = ((i - u) * cos + (j - v) * sin) / (scale * .235)
        const along = ((j - v) * cos - (i - u) * sin) / (scale * .34)
        const d = 1 - across * across - along * along
        if (d <= 0) continue
        const n = j * size + i
        pixels[n] = Math.max(pixels[n], 229 * d * d * (3 - 2 * d))
        empty = false
      }
    }
  }

  function paint({ shoes, cos, sin }: ShoePrint) {
    if (!shoes) return
    const { x, z, dx, dz } = shoes
    stamp(x - dx, z - dz, cos, sin)
    stamp(x + dx, z + dz, cos, sin)
  }

  function update(x: number, z: number, dirty: boolean, centre: THREE.Vector2,
    visit: (x: number, z: number, reach: number, paint: (f: ShoePrint) => void) => void) {
    const nx = Math.round(x / step) * step, nz = Math.round(z / step) * step
    if (dirty || nx !== cx || nz !== cz) {
      cx = nx
      cz = nz
      if (!empty) pixels.fill(0)
      empty = true
      visit(cx, cz, span / 2 + 2, paint)
      if (!empty) texture.needsUpdate = true
    }
    // Both ground and pavement already interpolate coordinates relative
    // to the broad contact map. A disabled patch must never read old ink.
    if (empty) offset.set(0, 0, 10, 10)
    else offset.set(.5 + (centre.x - cx) / span, .5 + (centre.y - cz) / span, (centre.x - x) / span, (centre.y - z) / span)
  }
  return { texture, offset, update }
}

export function shoeLighting(sh: THREE.WebGLProgramParametersWithUniforms,
  patch: ReturnType<typeof soleShade>, groundSpan: number) {
  sh.uniforms.soleMask = { value: patch.texture }
  sh.uniforms.soleOffset = { value: patch.offset }
  sh.fragmentShader = `uniform sampler2D soleMask;
    uniform vec4 soleOffset;
    float shoeShade(vec2 uv) {
      if (soleOffset.z > 5.) return 0.;
      vec2 p = uv * ${(groundSpan / span).toFixed(1)};
      vec2 delta = p + soleOffset.zw;
      float r2 = dot(delta, delta);
      if (r2 >= .140625) return 0.;
      return texture2D(soleMask, p + soleOffset.xy).r * (1. - smoothstep(.0625, .140625, r2));
    }
  ` + sh.fragmentShader
}
