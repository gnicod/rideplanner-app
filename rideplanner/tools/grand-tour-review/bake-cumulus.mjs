// Bake four small cumulus volumes. RGB stores incident sunlight integrated
// from the left, right and front. Alpha stores the integrated optical depth.
// No browser-side volume marching. Regenerate with node tools/grand-tour-review/bake-cumulus.mjs.
import { crc32, deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'

const W = 256,
  H = 160,
  D = 128
const stride = W * D
const pixels = Buffer.alloc(H * W * 16)
let seed = 718
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}

const noise = Float32Array.from({ length: 32 ** 3 }, () => random() - 0.5)
function mix(a, b, t) {
  return a + t * (b - a)
}
function sample(x, y, z) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z)
  const u = x - i,
    v = y - j,
    w = z - k
  const p = i & 31,
    q = (i + 1) & 31
  const a = (j & 31) << 5,
    b = ((j + 1) & 31) << 5
  const c = (k & 31) << 10,
    d = ((k + 1) & 31) << 10
  return mix(
    mix(mix(noise[p + a + c], noise[q + a + c], u), mix(noise[p + b + c], noise[q + b + c], u), v),
    mix(mix(noise[p + a + d], noise[q + a + d], u), mix(noise[p + b + d], noise[q + b + d], u), v),
    w,
  )
}

function bake(tile) {
  const volume = new Float32Array(H * stride).fill(-60)
  function lobe(x, y, z, r, flat) {
    for (let j = Math.max(0, Math.floor(y - r * flat - 11)); j < Math.min(y + r * flat + 11, H); j++) {
      for (let k = Math.max(0, Math.floor(z - r - 11)); k < Math.min(z + r + 11, D); k++) {
        const yz = ((j - y) / flat) ** 2 + (k - z) ** 2
        for (let i = Math.max(0, Math.floor(x - r - 11)); i < Math.min(x + r + 11, W); i++) {
          const index = j * stride + k * W + i
          const d = r - Math.sqrt((i - x) ** 2 + yz)
          volume[index] = Math.max(volume[index], d)
        }
      }
    }
  }
  // An uneven common shelf, with towers of different ages and smaller
  // convection cells shearing off each sunlit shoulder.
  function tower(x, y, z, r, flat) {
    lobe(x, y, z, r, flat)
    for (let n = 0; n < 34; n++) {
      const a = random() * Math.PI * 2
      const h = random() * 1.65 - 0.65
      const length = Math.sqrt(1 - h * h) * r * 0.87
      const size = r * (0.13 + random() * 0.24)
      const u = x + length * Math.cos(a),
        v = y + h * r * flat,
        w = z + length * Math.sin(a)
      lobe(u, v, w, size, 0.94)
      for (let s = 0; s < 6; s++) {
        const angle = random() * Math.PI * 2
        lobe(
          u + Math.cos(angle) * size,
          v + Math.sin(angle) * size,
          w + (random() - 0.5) * size,
          size * (0.14 + random() * 0.29),
          1,
        )
      }
    }
  }
  for (let k = 0; k < 10; k++) tower(40 + k * 19, 30 + random() * 11, 48 + random() * 29, 19 + random() * 13, 0.57)
  const peaks = [
    [
      [-29, 68, 45],
      [26, 47, 37],
    ],
    [
      [25, 76, 41],
      [-29, 48, 35],
      [57, 46, 22],
    ],
    [
      [-7, 54, 38],
      [-63, 45, 21],
      [49, 47, 29],
    ],
    [
      [-47, 49, 32],
      [5, 68, 43],
      [49, 53, 36],
    ],
  ]
  for (const [x, y, r] of peaks[tile]) tower(W / 2 + x, y, 50 + random() * 24, r, 1)
  for (let j = 0; j < H; j++)
    for (let k = 0; k < D; k++)
      for (let i = 0; i < W; i++) {
        const index = j * stride + k * W + i
        const distance = volume[index]
        if (distance < -10) {
          volume[index] = 0
          continue
        }
        const turbulence =
          11 * sample(i * 0.061, j * 0.061, k * 0.061) +
          6 * sample(i * 0.137, j * 0.137, k * 0.137) +
          4 * sample(i * 0.29, j * 0.29, k * 0.29) +
          2 * sample(i * 0.65, j * 0.65, k * 0.65)
        const edge = Math.min(distance + turbulence, j - 22 + turbulence * 0.78, i - 6, W - i - 6, H - j - 6)
        volume[index] = Math.max(0, Math.min(1, (edge + 3) / 12)) * 0.122
      }

  // Propagate sunlight down through the volume, then integrate towards
  // the eye. A soft transmittance field keeps small lobes out of hard shadow.
  const light = new Float32Array(stride)
  for (let c = 0; c < 3; c++) {
    const offset = [-1, 1, W][c]
    light.fill(1)
    for (let j = H - 1; j >= 0; j--)
      for (let x = 0; x < W; x++) {
        const i = c === 0 ? W - 1 - x : x
        let sun = 0,
          opacity = 0
        for (let z = 0; z < D; z++) {
          const k = z * W + i
          const src = k + offset
          const incoming = (c === 0 && i === 0) || (c === 1 && i === W - 1) || src >= stride ? 1 : light[src]
          const density = volume[j * stride + k]
          light[k] = mix(incoming, light[k], 0.14) * (1 - density)
          sun = mix(sun, incoming, density)
          opacity = mix(opacity, 1, density)
        }
        const p = 4 * ((H - 1 - j + H * (tile >> 1)) * 2 * W + i + W * (tile & 1))
        pixels[p + c] = opacity ? Math.round(255 * Math.sqrt(sun / opacity)) : 255
        // Vary the thickness of the condensation shelf once per texel.
        // Generate the lower mips from the softened optical depth too.
        const u = Math.max(0, Math.min(1, ((j + 0.5) / H - 0.095) / 0.15))
        pixels[p + 3] = Math.round(255 * opacity * u * u * (3 - 2 * u))
      }
  }
}

for (let t = 0; t < 4; t++) bake(t)
function word(n) {
  const out = Buffer.alloc(4)
  out.writeUInt32BE(n)
  return out
}
function chunk(type, bytes = Buffer.alloc(0)) {
  const data = Buffer.concat([Buffer.from(type), bytes])
  return Buffer.concat([word(bytes.length), data, word(crc32(data))])
}
const rows = Buffer.alloc(2 * H * (8 * W + 1))
for (let j = 0; j < H * 2; j++) {
  const start = j * (8 * W + 1)
  rows[start] = 1
  for (let i = 0; i < 8 * W; i++) {
    const k = j * 8 * W + i
    rows[start + i + 1] = pixels[k] - (i < 4 ? 0 : pixels[k - 4])
  }
}
writeFileSync(
  new URL('../../src/components/world3d/cumulus.png', import.meta.url),
  Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([word(2 * W), word(2 * H), Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND'),
  ]),
)
