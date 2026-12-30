import { BufferAttribute, MathUtils, Mesh, PlaneGeometry, type Material } from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { Place } from './tour-roadside'

// The D130E7 descends from Baume Auriol. The D713 climbs to Blandas across
// the Vis. Stations are metres relative to the compressed bridge. Preserve
// the left hairpin at GPX km 60.97, the balcony at km 61.3–61.8 and the two
// opposing bends at km 63.05 and 63.21. Rounded tips keep the inner radius
// above the width of the terrain ribbon. The climb has a separate reversal.
const keys = [
  [-640, 0],
  [-552, 0.66],
  [-488, 1.39],
  [-432, -1.39],
  [-398, -0.35],
  [-365, 0.08],
  [-324, 0.12],
  [-285, 0.08],
  [-237, -0.98],
  [-214, -1.37],
  [-154, 1.25],
  [-129, 1.19],
  [-70, -1.37],
  [-31, -0.42],
  [3, 0.03],
  [55, 0.26],
  [140, -0.36],
  [192, -1.32],
  [256, 1.32],
  [313, 1.25],
  [374, -1.15],
  [446, -0.43],
  [555, 0.18],
  [630, 0],
]
export function navacellesAngle(u: number) {
  const i = keys.findIndex(([x]) => u <= x)
  if (i < 1) return 0
  const [x, a] = keys[i - 1],
    [y, b] = keys[i]
  return a + (b - a) * MathUtils.smoothstep(u, x, y)
}

export function gorge(track: Track, station: number, place: Place) {
  const o = trackAt(track, station)
  const { sin, cos, hypot, max, min, abs } = Math
  const smooth = MathUtils.smoothstep
  const intensity = (s: number) => 1 - smooth(abs(s - station), 488, 628)
  // La Coquille is the rocky spur within an abandoned meander. The pale
  // grass band is dry. Only the Vis running past the houses carries water.
  function warp(z: number) {
    const t = (z - 178) / 65
    return { w: 67 - 9 * Math.max(-1, Math.min(1, t)) + 4 * cos(4 * t), cx: -96 + 6 * t + 5 * sin(3 * t) }
  }
  function radius(x: number, z: number) {
    const { w, cx } = warp(z)
    return hypot((x - cx) / w, (z - 178) / 65)
  }
  const edge = (z: number, k: number) => warp(z).cx + warp(z).w * k
  function floor(x: number, z: number) {
    const r = radius(x, z)
    const hill = (1 - smooth(r, 0.12, 1)) * (27 + 3 * sin(x * 0.14) + 2 * cos(z * 0.14))
    const walls = smooth(r, 1.65, 4.21) * (139 + 15 * cos(x * 0.021) + 10 * sin(z * 0.039))
    return o.y - 56 + hill + walls + Math.sin(0.19 * x) * Math.cos(0.17 * z) * min(3, abs(r - 1.22) * 2.1)
  }
  // A single channel bends around the east side of the spur. Measure its
  // lateral position in route stations, sharing the same transform as the
  // terrain strips so the banks join the water on every shortened course.
  function stream(d: number) {
    const t = smooth(d, 4, 125)
    const centre = t * (57 + 12 * sin(d * 0.048)) - 74 * smooth(d, 191, 255)
    const half = 7 + 2 * cos(d * 0.117)
    const level = o.y - 2.86 - 52.6 * smooth(d, 16, 101)
    return { centre, half, level }
  }
  function river(material: Material) {
    const steps = 148,
      width = 6
    const mesh = new PlaneGeometry(1, 1, width, steps)
    const pos = mesh.getAttribute('position')
    const depth = new Float32Array(pos.count),
      flow = new Float32Array(pos.count * 3)
    for (let j = 0; j <= steps; j++) {
      const d = -36 + j * 2
      const { centre, half, level } = stream(d)
      for (let i = 0; i <= width; i++) {
        const t = (i / width) * 2 - 1,
          k = j * (width + 1) + i
        const s = station + centre + half * t
        const p = trackAt(track, s),
          [tx, tz] = tangentAt(track, s),
          l = MathUtils.clamp(d, -10, 10)
        pos.setXYZ(k, p.x - tz * l, level, p.z + tx * l + d - l)
        depth[k] = 2 * (1 - t * t)
        flow[3 * k + 2] = 0.34
      }
    }
    mesh.computeVertexNormals()
    for (const name of ['wSea', 'wClass']) mesh.setAttribute(name, new BufferAttribute(new Float32Array(pos.count), 1))
    mesh.setAttribute('wDepth', new BufferAttribute(depth, 1))
    mesh.setAttribute(
      'wShore',
      new BufferAttribute(
        depth.map((d) => 3 * d),
        1,
      ),
    )
    mesh.setAttribute('wFlow', new BufferAttribute(flow, 3))
    const water = new Mesh(mesh, material)
    water.name = 'La Vis'
    return water
  }
  function ground(s: number, d: number, x: number, z: number, y: number, base: number) {
    const k = intensity(s)
    if (!k || abs(d) < 4.7) return base
    const u = s - station,
      w = abs(d)
    const f = floor(x - o.x, z - o.z)
    const cut = y + min(125, (w - 5) * (0.92 + 0.26 * cos(0.066 * u))) + max(0, w - 33) * 0.15
    const valley = MathUtils.lerp(y - 0.12, min(f, y - 6 + max(0, w - 100)), smooth(w, 4.7, 15))
    const { centre, half, level } = stream(d)
    const width = abs(u - centre)
    const bed = 1 - smooth(width, half * 0.74, half + 8)
    const ends = smooth(d, -42, -23) * (1 - smooth(d, 239, 264))
    const target = MathUtils.lerp(d < 0 ? cut : valley, level - 2.6, bed * ends)
    return MathUtils.lerp(base, target, k * (1 - smooth(w, 420, 820)))
  }
  // Recover the terrain ribbon at a planting point across the gorge. On the
  // outer slopes the cut made for the road can be well below the natural rock.
  function plantingHeight(x: number, z: number) {
    let lo = station - 405,
      hi = station + 405
    for (let j = 0; j < 15; j++) {
      const s = (lo + hi) * 0.5
      if (trackAt(track, s).x - 10 * tangentAt(track, s)[1] < o.x + x) lo = s
      else hi = s
    }
    const p = trackAt(track, hi),
      [tx, tz] = tangentAt(track, hi)
    const d = o.z + z - p.z + 10 * (1 - tx)
    if (abs(p.x - tz * 10 - o.x - x) > 0.1 || d < 60 || d > 420) return
    return ground(hi, d, o.x + x, o.z + z, p.y, p.y)
  }
  function render(start: number, end: number) {
    if (start <= station && station < end) {
      const paint = (x: number, z: number, w: number, h: number, l: number, c: string, y: number, yaw = 0) =>
        place('box', o.x + x, y, o.z + z, w, h, l, c, yaw)
      // Bands of holm oak and exposed strata across the limestone scarps.
      for (let j = 0; j < 1750; j++) {
        const a = j * 2.39996 + sin(j * 3.47) * 0.44,
          r = 1.52 + (1 + sin(j * 8.7236)) * 1.26
        const z = 178 + r * 65 * sin(a),
          x = edge(z, r * cos(a))
        if (z < 88 || x < -430 || x > 340) continue
        const h = plantingHeight(x, z),
          k = 2.1 + 1.92 * (1 + sin(j * 37))
        if (h == null) continue
        if (h > o.y + 7 && sin(h * 0.31 + x * 0.023) > 0.21)
          place('rock', o.x + x, h - 2.74, o.z + z, 2.52 * k, k * 1.07, 1.61 * k, '#beb6a5', a)
        else if (j % 5 === 0) place('rock', o.x + x, h - 1.6, o.z + z, 2 * k, k * 0.62, k, '#d7cdb5', a)
        else place('shrub', o.x + x, h - 1.6, o.z + z, 1.75 * k, k, 1.4 * k, 1, a)
      }
      // Field edges, orchard trees and scattered limestone on the central knoll.
      for (let i = 0; i < 680; i++) {
        const a = i * 2.39996 + 0.24 * sin(i * 7.72),
          r = 0.94 * Math.sqrt(i / 680) + 0.05 * sin(i * 31.12),
          z = 178 + 65 * r * sin(a),
          x = edge(z, r * cos(a))
        const h = floor(x, z),
          k = 0.75 + 1.43 * (1 + sin(i * 11))
        const patch = cos(0.13 * x) + sin(0.08 * z) + sin(0.24 * (x - z))
        if (patch < -0.24) place('shrub', o.x + x, h - 0.77, o.z + z, k * 1.37, k * 0.89, k, 1, a)
        else place('rock', o.x + x, h - 0.6, o.z + z, k * 1.76, k * 0.8, k, i % 5 ? '#d3c8b3' : '#a9a397', a * 0.05)
      }
      for (const r of [1.01, 1.4]) {
        for (let j = 0; j < 122; j++) {
          const a = (j * 2 * Math.PI) / 122 + sin(j * 1.67) * 0.024,
            z = 178 + r * 65 * sin(a),
            x = edge(z, r * cos(a))
          const k = 0.69 + 0.35 * sin(j * 87 + r * 15)
          place(j % 4 ? 'holm-oak' : 'poplar', o.x + x, floor(x, z) - 0.8, o.z + z, k, k, k, 1, a)
        }
      }
      // Low stone boundaries divide the hayfields inside the abandoned channel.
      for (const a of [-2.27, -1.37, -0.67, -0.23, 0.54, 1.97, 2.4, 2.7]) {
        for (let i = 0; i < 15; i++) {
          const r = 1.01 + 0.026 * i,
            z = 178 + r * 65 * sin(a),
            x = edge(z, r * cos(a))
          place('shrub', o.x + x, floor(x, z) - 0.3, o.z + z, 1.35, 1.35 + 0.3 * sin(i), 1.2, 1, a)
        }
      }
      // Houses in staggered groups along both bends of the Vis. Pitch
      // both roof planes across the ridge and rotate the shutters with it.
      for (let j = 0; j < 37; j++) {
        const upper = j >= 23
        const n = upper ? j - 23 : j
        const col = n % (upper ? 5 : 8),
          row = Math.floor(n / (upper ? 5 : 8))
        const x = (upper ? -155 : -78) + col * 10.8 + 3 * sin(j * 3.71) + (row % 2) * 4
        const z = (upper ? 269 : 264) + row * 11.6 + 7 * cos(x * 0.044) + 1.4 * cos(j * 5.25)
        const h = 5.8 + 1.6 * cos(j * 1.3) + row * 0.7,
          y = floor(x, z) + 1
        const w = 7.6 + cos(j * 22),
          a = 0.13 + 0.33 * sin(j * 2.7)
        const local = (
          u: number,
          v: number,
          up: number,
          width: number,
          height: number,
          depth: number,
          ink: string,
          lean = 0,
        ) =>
          place(
            'box',
            o.x + x + u * cos(a) + v * sin(a),
            y + up,
            o.z + z + v * cos(a) - u * sin(a),
            width,
            height,
            depth,
            ink,
            a,
            lean,
          )
        local(0, 0, h / 2 - 5, w, h + 10, 7, ['#e7d4b0', '#dcc39d', '#f1e4c4'][j % 3])
        for (const dir of [-1, 1]) {
          local(
            dir * w * 0.254,
            0,
            h + 0.76,
            w * 0.6,
            0.5,
            7.85,
            ['#af6250', '#ce9060', '#c27c4f', '#b17460'][j % 4],
            -dir * 0.38,
          )
          for (const dx of [-2, 0, 2]) local(dx, dir * 3.52, h - 1.6, 0.81, 1.49, 0.18, '#333635')
        }
        local(-1.7, -0.85, h + 1.7, 0.85, 1.82, 0.8, '#ddb895')
      }
      const h = floor(-85, 268)
      paint(-85, 268, 5, 16, 5, '#edd5ab', h + 6)
      paint(-85, 268, 5.6, 1.6, 5.6, '#a85c3e', h + 14)
      paint(-85, 265.4, 1.3, 2.9, 0.18, '#463934', h + 10.3)
      paint(-87.6, 268, 0.18, 2.9, 1.3, '#463934', h + 10.3)
      // Scrub gathers in the gullies and outlines the ancient field boundaries.
      for (let j = 0; j < 620; j++) {
        const z = 91 + Math.abs(sin(j * 11.06)) * 248
        const x = -311 + ((j * 137.642) % 543)
        if (radius(x, z) < 1.53 || sin(0.06 * x) + cos(0.075 * z) < -0.72) continue
        const h = plantingHeight(x, z)
        if (h == null) continue
        const size = 0.6 + 0.66 * Math.abs(cos(j * 33))
        place('holm-oak', o.x + x, h - 1.9, o.z + z, size, size * 1.12, size, 1, j)
      }
      for (let i = -183; i < 34; i += 3) {
        const z = 248 - 5 * cos(i * 0.031)
        paint(i, z, 4.8, 0.58, 8.5, '#38888b', o.y - 55.4)
        if (i % 6 === 0)
          place(i % 18 ? 'holm-oak' : 'poplar', o.x + i, o.y - 56, o.z + z - 5, 0.56, 0.64 + 0.31 * sin(i), 0.56, 1, i)
      }
    }
    for (let u = -504; u < 505; u += 3) {
      const s = station + u
      if (s < start || s >= end) continue
      const p = trackAt(track, s),
        [tx, tz] = tangentAt(track, s),
        yaw = -Math.atan2(tz, tx)
      const lean = Math.atan2(trackAt(track, s + 1.5).y - trackAt(track, s - 1.5).y, 3)
      function box(d: number, y: number, w: number, h: number, l: number, c: string) {
        place('box', p.x - d * tz, p.y + y, p.z + d * tx, w, h, l, c, yaw, lean)
      }
      if (abs(u) < 18) {
        for (const dir of [-1, 1]) {
          box(4.3 * dir, -0.9, 3.33, 3.42, 0.51, '#988367')
          box(4.3 * dir, 0.89, 3.33, 0.18, 0.63, '#e1cfab')
          if (abs(u) === 15) {
            for (let k = 0; k < 4; k++) {
              const d = dir * (9 + k * 2.4)
              place('shrub', p.x - tz * d, p.y - 1.42, p.z + tx * d, 2.4, 2.14, 2.1, 1, k + u)
            }
          }
        }
        continue
      }
      // French red and white bend delineators follow the outside of each apex.
      if (u % 9 === 0 && [-460, -184, -99, 224, 344].some((a) => abs(a - u) < 18)) {
        const d = (u > -205 && u < -142) || (u > 180 && u < 260) ? -3.84 : 3.84
        box(d, 0.53, 0.18, 1.19, 0.18, '#fff9e8')
        box(d, 0.91, 0.2, 0.24, 0.2, '#cd3035')
      }
      if (abs(u) < 495) {
        box(4.41, -0.09, 3.33, 1.17, 0.54, '#8e7965')
        for (let row = 0; row < 2; row++) {
          for (let j = 0; j < 4; j++) {
            const shift = 0.75 * j - 1.31 + row * 0.36
            const tone = ['#a1927e', '#99836e', '#c3ab8b', '#b09e8a'][abs(u + 3 * j + row) % 4]
            place(
              'box',
              p.x - 4.14 * tz + shift * tx,
              p.y + 0.112 + row * 0.243 + shift * sin(lean),
              p.z + 4.14 * tx + shift * tz,
              0.72,
              0.216,
              0.055,
              tone,
              yaw,
              lean,
            )
          }
        }
        box(4.41, 0.57, 3.35, 0.17, 0.62, '#d7c8b3')
        for (let r = 0; r < 3; r++) {
          const d = 9.85 + r * 4 + sin(u * 0.082 + r)
          const size = 2 + 0.76 * cos(u * 0.331 + r)
          place(
            'rock',
            p.x + d * tz,
            p.y + 1.54 + r * 2.67 + sin(u * 0.064) * 1.25,
            p.z - d * tx,
            3.44,
            size,
            3.17,
            ['#b2a288', '#d0bfa1', '#ad9a81'][r],
            yaw + 0.58 * sin(u),
          )
        }
        if (u % 6 === 0 && cos(0.12 * u) > 0.21)
          place('shrub', p.x + tz * 6, p.y + 0.13, p.z - tx * 6, 1.44, 1.94, 1.58, 1, u)
        if (u % 9 === 0 && sin(0.1 * u) < 0.1)
          place('holm-oak', p.x + tz * 13, p.y + 5, p.z - tx * 13, 0.97, 1.35, 1.24, 1, u)
        for (let j = 0; j < 4; j++) {
          if (cos(0.16 * u + j * 1.4) < -0.3) continue
          const d = 9.9 + j * 5.2 + sin(u * 0.52 + j)
          place(
            'shrub',
            p.x + tz * d,
            p.y + (d - 5) * (0.92 + 0.26 * cos(0.066 * u)) - 0.86,
            p.z - tx * d,
            3.3,
            3.12,
            2.95,
            1,
            u + j,
          )
        }
        if (u % 18 === 0 && (u < -398 || u > -63))
          place('shrub', p.x - tz * 6.2, p.y - 0.46, p.z + tx * 6.2, 1.7, 1.52, 1.7, 1, u)
        if (u % 45 === 0 && (u <= -435 || u >= 90))
          place('holm-oak', p.x - tz * 9, p.y - 1.92, p.z + tx * 9, 0.74, 0.85, 0.77, 1, u)
      }
    }
  }
  return { river, ground, render, intensity, radius, origin: o, station }
}
