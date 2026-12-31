import * as THREE from 'three'
import type { Season } from '@terrae/engine/simulation'
import type { Landmark } from './landmark-models'

// Hand-drawn crest lines in model metres, from the left shoulder to the
// right. These are skyline studies, not elevation data. Keep separate
// profiles even where two stages share the same landscape preset.
interface Crest {
  line: number[]
  width: number
  rock: string
  shade: string
  snow: number
  seed: number
}
const summits: Partial<Record<Landmark, Crest>> = {
  // Carnia. Long grassy shoulders and broken pale ribs below the crest.
  'gt-zoncolan': {
    line: [
      24, 92, 138, 182, 154, 196, 242, 306, 288, 238, 269, 253, 311, 339, 428, 399, 420, 332, 328, 247, 216, 231, 141,
      100, 24,
    ],
    width: 686,
    rock: '#d3b9a2',
    shade: '#574f63',
    snow: 392,
    seed: 33,
  },
  // The deep notch between the pair of dark summits above the Ossau valley.
  'gt-laruns': {
    line: [
      18, 94, 105, 159, 171, 210, 202, 233, 324, 393, 401, 352, 331, 402, 484, 475, 498, 482, 429, 272, 228, 175, 160,
      103, 23,
    ],
    width: 573,
    rock: '#aea197',
    shade: '#373a54',
    snow: 448,
    seed: 6,
  },
  // Broken steps and steep buttresses in the limestone above the plateau.
  'gt-bobbio': {
    line: [
      36, 111, 135, 166, 224, 237, 325, 318, 336, 290, 282, 353, 307, 314, 418, 426, 385, 353, 364, 317, 239, 178, 155,
      89, 29,
    ],
    width: 566,
    rock: '#d7c1ae',
    shade: '#525263',
    snow: 417,
    seed: 18,
  },
  // Brenta. Separated spires, high saddles and a warm, flat-topped bastion.
  'gt-campiglio': {
    line: [
      29, 116, 188, 200, 254, 380, 396, 377, 295, 307, 472, 483, 480, 454, 353, 321, 428, 312, 358, 287, 323, 194, 163,
      91, 21,
    ],
    width: 488,
    rock: '#e5bfa2',
    shade: '#655473',
    snow: 420,
    seed: 11,
  },
  // Beaufortain. Serrated rock gives way to a high, pale snow dome.
  'gt-saisies': {
    line: [
      32, 94, 116, 223, 174, 291, 228, 253, 238, 292, 302, 372, 403, 432, 442, 413, 357, 362, 243, 302, 254, 193, 142,
      88, 26,
    ],
    width: 651,
    rock: '#c4b8af',
    shade: '#454960',
    snow: 304,
    seed: 98,
  },
  'gt-sallanches': {
    line: [
      32, 115, 152, 250, 231, 348, 432, 399, 473, 463, 481, 475, 440, 358, 379, 322, 268, 354, 253, 290, 192, 209, 127,
      83, 23,
    ],
    width: 712,
    rock: '#b5acb6',
    shade: '#41455c',
    snow: 235,
    seed: 46,
  },
  'gt-portet': {
    line: [
      29, 90, 137, 231, 211, 289, 273, 308, 361, 376, 323, 311, 370, 422, 477, 418, 376, 314, 257, 235, 291, 225, 164,
      92, 27,
    ],
    width: 688,
    rock: '#b7a593',
    shade: '#4c4a60',
    snow: 394,
    seed: 81,
  },
  'gt-aprica': {
    line: [
      26, 101, 186, 174, 232, 247, 314, 348, 313, 365, 442, 455, 397, 356, 383, 287, 314, 389, 357, 271, 241, 208, 156,
      95, 21,
    ],
    width: 723,
    rock: '#b5a99f',
    shade: '#424455',
    snow: 326,
    seed: 69,
  },
}

// Closed on both slopes so the same buttresses remain visible through
// switchbacks. Each column fans out from the crest, with a second break
// in slope at the foot of the cliff. No camera-facing geometry.
export function stageRange(key: Landmark, season: Season) {
  const shape = summits[key]
  if (!shape) return
  const { line, width, rock, shade, snow, seed } = shape
  const columns = (line.length - 1) * 3
  const levels = [0, 0.082, 0.22, 0.39, 0.51, 0.68, 1]
  const count = columns * (levels.length - 1) * 4
  const xyz = new Float32Array(count * 9)
  const rgb = new THREE.BufferAttribute(new Float32Array(xyz.length), 3)
  const tint = new Float32Array(count * 3)
  const drifts = new Float32Array(count)
  const stone = new THREE.Color(rock),
    dark = new THREE.Color(shade)
  const meadow = new THREE.Color('#a6a354'),
    wood = new THREE.Color('#2e5548')
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    pigment = new THREE.Color()
  let faces = 0
  function face(p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) {
    const n = a.subVectors(q, p).cross(b.subVectors(r, p)).normalize()
    const y = (p.y + q.y + r.y) / 3
    const x = (p.x + q.x + r.x) / 3
    const bank = Math.sin(0.042 * x + 0.018 * y + seed) * 0.5 + Math.cos(0.065 * x - 0.023 * y) * 0.5
    const ribs = THREE.MathUtils.clamp(0.53 + 0.32 * n.x + 0.23 * bank, 0, 1)
    const slope = THREE.MathUtils.smoothstep(n.y, 0.09, 0.64)
    const treeline = THREE.MathUtils.smoothstep(y + 47 * bank, 20, 198)
    pigment.copy(dark).lerp(stone, ribs)
    if (y < 201) {
      const pasture = (0.55 + 0.34 * bank + 0.11 * n.x) * slope
      pigment.lerp(wood, (1 - treeline) * 0.89).lerp(meadow, (1 - treeline) * pasture)
    }
    pigment.multiplyScalar(0.84 + 0.23 * slope + 0.08 * Math.sin(y * 0.14 + x * 0.019))
    pigment.toArray(tint, faces * 3)
    // Snow holds on ledges and runs down shaded gullies. Exposed
    // vertical rock remains visible even on a winter ride.
    drifts[faces] = y + 88 * slope + 36 * bank - 83 * ribs
    const j = faces++ * 9
    p.toArray(xyz, j)
    q.toArray(xyz, j + 3)
    r.toArray(xyz, j + 6)
  }

  for (const sign of [-1, 1]) {
    let last: THREE.Vector3[] = []
    for (let i = 0; i <= columns; i++) {
      const u = (2 * i) / columns - 1
      const k = Math.floor(i / 3)
      const top =
        i % 3 ? THREE.MathUtils.lerp(line[k], line[k + 1], (i % 3) / 3) + Math.sin(i * 1.65 + seed) * 15 : line[k]
      const spine = Math.sin(i * 0.27 + seed) * 33 + Math.cos(i * 0.77) * 12
      const spur = Math.sin(i * 1.62 + seed) * 0.52 + Math.sin(i * 0.48 + sign) * 0.48
      const row = levels.map((t, j) => {
        const edge = 1 - u * u
        const lip = j === 4 ? 0.14 : j === 1 ? 0.046 : 0
        const tilt = 39 * Math.sin(i * 0.184 + seed) + 42 * sign
        const bend = Math.sin(i * 3.1 + sign * j * 1.38)
        const x = width * u * (0.81 + 0.19 * t) + edge * t * (tilt + 6 * bend)
        const z = spine * (1 - t) + sign * edge * (242 * t + (lip * 148 + spur * 31 + 22 * bend) * Math.min(1, 4 * t))
        const foot = 107 + 31 * spur
        const h =
          t <= 0.68
            ? THREE.MathUtils.lerp(top, Math.min(top - 66, foot), t / 0.68)
            : THREE.MathUtils.lerp(Math.min(top - 66, foot), -246, (t - 0.68) / 0.32)
        return new THREE.Vector3(x, h + edge * 17 * bend * Math.min(t * 6, 1), z)
      })
      if (i) {
        for (let j = 1; j < levels.length; j++) {
          const left = sign < 0 ? last : row,
            right = sign < 0 ? row : last
          if ((i + j) % 2) {
            face(left[j - 1], right[j - 1], left[j])
            face(left[j], right[j - 1], right[j])
          } else {
            face(left[j - 1], right[j - 1], right[j])
            face(left[j - 1], right[j], left[j])
          }
        }
      }
      last = row
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(xyz, 3))
  geometry.setAttribute('color', rgb)
  geometry.computeVertexNormals()
  const ice = new THREE.Color('#eaf3ff')
  function repaint(next: Season) {
    const threshold = snow - (next === 'winter' ? 234 : next === 'spring' ? 84 : next === 'autumn' ? 28 : 0)
    for (let i = 0; i < faces; i++) {
      pigment.fromArray(tint, i * 3).lerp(ice, THREE.MathUtils.smoothstep(drifts[i], threshold - 24, threshold + 30))
      for (let j = 0; j < 3; j++) pigment.toArray(rgb.array, i * 9 + j * 3)
    }
    rgb.needsUpdate = true
  }
  repaint(season)
  return { geometry, repaint }
}
