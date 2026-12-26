import { plantModel, treeModel } from './tree-models'
import { model, type Point } from './frontier-models'
import { seeded } from '@terrae/engine/scene-kit'

// Small instanced studies. White takes the pigment of the local flowers,
// stone or foliage. Keep the lower facets cool even in full sunlight.
function study(seed: number) {
  const mesh = model()
  const rand = seeded(seed)
  function crown(
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    ink: string,
    shade: string,
    n = 5,
  ) {
    const turn = rand() * 6
    const rim: Point[] = []
    for (let i = 0; i < n; i++) {
      const a = turn + (i * Math.PI * 2) / n
      rim.push([x + rx * Math.cos(a), y + ry * (rand() - 0.5) * 0.54, z + rz * Math.sin(a)])
    }
    const tip: Point = [x + rx * (rand() - 0.5) * 0.66, y + ry, z]
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      mesh.tri(rim[i], tip, rim[j], ink)
      mesh.tri(rim[j], [x, y - ry * 1.15, z], rim[i], shade)
    }
  }
  function trunk(x: number, y: number, z: number, h: number, r: number, dx = 0, dz = 0) {
    const ring = (a: number, b: number, c: number, k: number): Point[] =>
      Array.from({ length: 5 }, (_, i) => [a + k * Math.cos(i * 1.2566), b, c + k * Math.sin(i * 1.2566)])
    mesh.shell(ring(x, y, z, r), ring(x + dx, y + h, z + dz, r * 0.52), '#744731')
  }
  return { ...mesh, crown, trunk, rand }
}

function outcrop(snow: boolean) {
  const { tri, shell, rand, finish } = study(snow ? 16 : 9)
  for (let j = 0; j < 5; j++) {
    const cx = (j - 2) * 0.68,
      cz = (rand() - 0.5) * 0.61
    const h = (0.46 + rand() * 0.72) * (snow ? 1 - 0.08 * Math.abs(j - 2) : 1)
    const n = snow ? 7 : 5
    const turn = 6 * rand()
    const ring = (y: number, k: number): Point[] =>
      Array.from({ length: n }, (_, i) => {
        const a = (i * Math.PI * 2) / n + turn
        const cut = Math.cos(a) * (snow ? 0.06 : 0.17)
        return [cx + k * Math.cos(a) + y * 0.21, y + cut * k + 0.14 * (rand() - 0.5), cz + k * Math.sin(a) * 0.87]
      })
    const top = ring(h * 0.83, snow ? 0.48 : 0.39)
    const skirt = ring(0.12, 0.84)
    shell(ring(-0.77, 0.77), skirt, snow ? '#9fb9dc' : '#705765')
    const lip = ring(h * 0.66, snow ? 0.67 : 0.52)
    shell(skirt, lip, snow ? '#c1d9fa' : '#ffffff')
    shell(lip, top, snow ? '#edf6ff' : '#ffffff')
    for (let i = 0; i < n; i++)
      tri(top[i], [cx + h * 0.21, h + 0.05, cz], top[(i + 1) % n], snow ? '#fafcff' : '#ffffff')
  }
  return finish()
}

// Angular drifts on the boughs, with daylight between the lower branches.
function spruce() {
  const { trunk, rand, finish, crown } = study(50)
  trunk(0, -1.5, 0, 10.4, 0.27)
  for (let i = 0; i < 6; i++) {
    const k = 1 - 0.126 * i
    for (let j = 0; j < 6; j++) {
      const a = (j * Math.PI) / 3 + i * 1.9
      const x = k * 1.45 * Math.cos(a),
        z = k * 1.45 * Math.sin(a)
      const y = 1.45 + i * 1.43 + rand() * 0.66
      crown(x, y, z, k * 1.49, 0.96 * k, k * 1.45, '#a7c7df', '#294567')
      crown(x * 0.88, y + 0.27, z * 0.88, k * 1.61, 1.2 + k * 0.65, k * 1.57, '#fffaff', '#a8c3e2')
    }
  }
  crown(0, 9.12, 0, 0.92, 3.19, 1.05, '#fffaff', '#98b4d7', 7)
  return finish()
}

function palm() {
  const { trunk, tri, rand, finish, crown } = study(370)
  trunk(-0.63, -1.64, 0, 6.7, 0.31, 0.87)
  trunk(0.24, 5, 0, 4, 0.205, -0.24)
  crown(0, 8.53, 0, 0.51, 0.77, 0.51, '#a88032', '#694124')
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4,
      c = Math.cos(a),
      s = Math.sin(a)
    const l = 3.37 + rand() * 1.38
    const fall = 0.29 + i * 0.235
    const p = (t: number, side = 0): Point => [
      l * t * c - side * s,
      9 + t * (4.8 - fall - t * 3.9) - Math.abs(side) * 0.84,
      l * t * s + side * c,
    ]
    for (let j = 0; j < 7; j++) {
      const t = j / 8,
        w = 0.14 + 0.41 * Math.sin(Math.PI * t)
      for (const side of [-1, 1]) {
        const root = p(t),
          tip = p(t + 0.2, side * w),
          end = p(t + 0.18)
        const ink = i < 5 ? '#99b632' : (j + i) % 3 ? '#ffffff' : '#386d34'
        tri(root, side < 0 ? end : tip, side < 0 ? tip : end, ink)
        tri(root, side < 0 ? tip : end, side < 0 ? end : tip, '#456b29')
      }
    }
  }
  return finish()
}

// Random joints between courses, with small battered coping stones.
function stoneBank() {
  const { tri, shell, finish, rand } = study(821)
  for (let row = 0; row < 3; row++) {
    const n = [4, 5, 6][row]
    const bottom = row === 0 ? -0.67 : row * 0.31
    const top = 0.31 * (row + 1)
    let start = -2
    for (let j = 0; j < n; j++) {
      const end = j === n - 1 ? 2 : ((j + 1) * 4) / n - 2 + (rand() - 0.5) * 0.31
      const w = 0.41 + rand() * 0.085 - row * 0.032
      const rim = (y: number, d: number): Point[] => [
        [start + d, y, -w + d],
        [end - d, y, -w + d],
        [end - d, y, w - d],
        [start + d, y, w - d],
      ]
      const cap = rim(top + 0.037 * rand(), 0.055)
      const mid = rim(top - 0.059, 0.005)
      shell(rim(bottom - 0.038, 0.02), mid, j % 3 ? '#ffffff' : '#9a7f69')
      shell(mid, cap, '#ffffff')
      tri(cap[2], cap[1], cap[0], '#e1c49b')
      tri(cap[2], cap[0], cap[3], '#debc96')
      start = end
    }
  }
  return finish()
}

export const VERGE_MODELS = {
  'stone-bank': stoneBank,
  'wild-bank': () => plantModel('wild-bank'),
  'dry-bank': () => plantModel('dry-bank'),
  'split-rock': () => outcrop(false),
  'snow-drift': () => outcrop(true),
  'snow-spruce': spruce,
  'shade-tree': () => treeModel('shade-tree'),
  'flower-bush': () => plantModel('flower-bush'),
  'fan-palm': palm,
}
