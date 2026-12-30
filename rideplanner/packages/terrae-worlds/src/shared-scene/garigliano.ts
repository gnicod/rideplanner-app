import * as THREE from 'three'
import { trackAt, tangentAt, type Track } from '@terrae/engine/simulation'
import type { PassageKit } from './tour-passage'
import type { Place } from './tour-roadside'

// Local frame centred on the Appia bridge, looking towards the Campania bank.
// Plan measured from OpenStreetMap contributors, ways 60236520, 180268237,
// 301072718 and 388843079. Positive d is downstream (rider right).
const axis = 25.55,
  halfSpan = 40.2,
  deck = 0.86,
  level = -5.2
const { smoothstep: smooth, lerp } = THREE.MathUtils
// The water material's wClass attribute uses palette index 11 for river-green.
const riverGreen = 11
const iron = '#392f2a',
  bronze = '#594336',
  cream = '#e4d3b1',
  coping = '#f0e2c4'
const centre = (d: number) =>
  -3 + 0.0021 * Math.min(163, Math.max(0, d - 38)) ** 2 + 0.0033 * Math.min(159, Math.max(0, -d)) ** 2
const radius = (d: number) => 24 + 7 * smooth(Math.abs(d), 34, 156)
const margin = (x: number, d: number) => Math.abs(x - centre(d)) - radius(d)

// The deck is 80.4 by 5.5 m. The paired chains share saddles on four
// seven-metre masonry columns. Keep all components in one rigid frame.
export function garigliano({ box, prop }: PassageKit) {
  const beam = (x: number, y: number, v: number, h: number, d: number, r: number, c = iron) =>
    box((x + v) / 2, d, (y + h) / 2, Math.hypot(v - x, h - y) + 0.045, r, r, c, Math.atan2(h - y, v - x))
  const chain = (u: number) => deck + 1.53 + 5.23 * (u / halfSpan) ** 2
  box(0, axis, deck - 0.17, 80.4, 0.34, 5.5, '#936e50')
  for (const sign of [-1, 1]) {
    const x = sign * halfSpan
    // Masonry ramps sit on the dry floodplain, well back from the water.
    box(x + sign * 7.4, axis, deck - 4.9, 17.1, 9.5, 10.6, '#ad997a')
    box(x + sign * 7.4, axis, deck - 0.18, 17.45, 0.36, 10.96, cream)
    box(x + sign * 26, axis, 0.19, 20.33, 0.46, 5.65, '#c7af93', -sign * 0.044)
    const end = sign < 0 ? 99 : 102
    const start = halfSpan + 36
    box(sign * ((start + end) / 2), axis, -0.21, end - start, 0.39, 5.65, '#c7af93')
    for (const k of [-1, 1]) {
      const d = axis + 3.46 * k
      box(x, d, deck - 3.27, 3.7, 7.8, 3.56, '#c6af8a')
      box(x, d, deck + 0.46, 3.82, 0.29, 3.71, coping)
      // Rotated chords form circular courses, with narrower rings higher up.
      function course(y: number, height: number, r: number, c: string) {
        for (let i = 0; i < 6; i++)
          box(x, d, deck + y + height / 2, 1.932 * r, height, 0.518 * r, c, 0, (i * Math.PI) / 6)
      }
      for (let j = 0; j < 10; j++)
        course(0.58 + j * 0.554, 0.558, 1.29 - 0.036 * j, [cream, '#d7c19a', '#dac7a4'][j % 3])
      course(6.11, 0.22, 1.13, cream)
      course(6.33, 0.32, 1.4, coping)
      course(6.65, 0.42, 0.99, bronze)
      for (const delta of [-0.14, 0.14]) beam(x, chain(x), sign * 55, deck + 0.16, d + delta, 0.16)
      const outside = axis + k * 4.52
      box(sign * 48, outside, deck + 1.1, 15.7, 0.12, 0.13, iron)
      for (let j = 0; j < 7; j++) {
        const a = sign * (halfSpan + j * 2.2),
          b = a + sign * 2.2
        box(b, outside, deck + 0.55, 0.13, 1.12, 0.13, iron)
        beam(a, deck, b, deck + 1.1, outside, 0.08)
        beam(b, deck, a, deck + 1.1, outside, 0.08)
      }
      // Recumbent stone sphinxes on paired entrance plinths.
      const base = sign * 52.85,
        stone = '#b7aa91'
      box(base, d, deck + 0.56, 2.52, 1.13, 1.65, cream)
      box(base, d, deck + 1.15, 2.63, 0.19, 1.83, coping)
      box(base - sign * 0.28, d, deck + 1.53, 1.48, 0.61, 0.88, stone)
      for (const dir of [-1, 1]) box(base + sign * 0.65, d + 0.29 * dir, deck + 1.34, 1, 0.22, 0.21, '#d4c6a9')
      box(base + sign * 0.44, d, deck + 1.93, 0.62, 0.87, 0.8, stone, -sign * 0.29)
      box(base + sign * 0.64, d, deck + 2.18, 0.54, 0.56, 0.52, '#d4c6a9')
    }
    const edge = axis + sign * 2.74
    box(0, edge, deck - 0.38, 80.42, 0.65, 0.22, bronze)
    box(0, edge, deck + 1.12, 80.4, 0.12, 0.14, iron)
    for (let i = 0; i < 36; i++) {
      const u = halfSpan * (i / 18 - 1),
        v = u + halfSpan / 18,
        y = chain(u)
      for (const t of [-0.12, 0.12]) beam(u, y, v, chain(v), axis + sign * 3.1 + t, 0.14)
      box(u, axis + sign * 3.1, (y + deck - 0.54) / 2, 0.083, y - deck + 0.54, 0.11, iron)
      box(u, edge, deck + 0.51, 0.113, 1.21, 0.13, iron)
      beam(u, deck, v, deck + 1.11, edge, 0.076)
      beam(v, deck, u, deck + 1.11, edge, 0.076)
      if (sign === 1) box(u, axis, deck - 0.58, 0.19, 0.25, 6.52, bronze)
    }
    for (const i of [6, 7, 9, 23, 26, 27])
      prop('walker', sign * i, axis + sign * (i % 3) * 0.65, 0.93, i % 2 ? '#b15537' : '#534636', 0.7 * i, deck)
  }
}

export function appiaCrossing(track: Track, station: number, place: Place<'alloy'>) {
  const origin = trackAt(track, station)
  function ground(s: number, d: number, road: number, base: number) {
    const u = s - station,
      w = Math.abs(d)
    const k = (1 - smooth(Math.abs(u), 216, 412)) * (1 - smooth(w, 230, 485))
    if (!k) return base
    const bank = margin(u, d)
    const grass =
      origin.y - 0.17 + smooth(w, 36, 195) * (0.67 * Math.sin(0.126 * u + 0.021 * d) + 0.84 * Math.cos(0.091 * d))
    const y = lerp(road - 0.13, grass, smooth(w, 4.2, 12) * (1 - smooth(Math.abs(u), 115, 203)))
    const bed = lerp(origin.y + level - 3, y, smooth(bank, -7, 14))
    return lerp(base, lerp(y, bed, smooth(w, 4.1, 7.5)), k)
  }
  function colour(s: number, d: number) {
    const u = s - station
    if (Math.abs(u) > 263 || Math.abs(d) > 295 || Math.abs(d) < 4.2) return
    const bank = margin(u, d)
    return bank < 4 ? '#948568' : bank < 9 ? '#7b894f' : Math.sin(u * 0.084 + d * 0.069) > 0.4 ? '#93a25d' : '#7f944e'
  }
  function water(material: THREE.Material) {
    // Give the near reflections a finer mesh than the distant reaches.
    const across = 32
    const surface = new THREE.PlaneGeometry(1, 1, across, 160)
    const pos = surface.getAttribute('position'),
      depth = new Float32Array(pos.count),
      shore = new Float32Array(pos.count),
      flow = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const row = Math.floor(i / (across + 1)) - 80
      const d = row + Math.sign(row) * Math.max(0, Math.abs(row) - 44) * 4
      const offset = (2 * (i % (across + 1))) / across - 1
      const x = centre(d) + offset * (radius(d) + 7)
      pos.setXYZ(i, origin.x + x, origin.y + level, origin.z + d)
      shore[i] = Math.max(0, -margin(x, d))
      depth[i] = Math.min(9, shore[i] * 0.87)
      flow[i * 3 + 2] = 0.46
    }
    surface.computeVertexNormals()
    for (const [key, values] of Object.entries({
      wShore: shore,
      wDepth: depth,
      wSea: new Float32Array(pos.count),
      wClass: new Float32Array(pos.count).fill(riverGreen),
      wFlow: flow,
    }))
      surface.setAttribute(key, new THREE.BufferAttribute(values, key === 'wFlow' ? 3 : 1))
    return new THREE.Mesh(surface, material)
  }
  function render() {
    const kit: PassageKit = {
      box(u, d, y, w, h, l, c, lean = 0, turn = 0, shape = 'box') {
        place(shape, origin.x + u, origin.y + y, origin.z + d, w, h, l, c, turn, lean)
      },
      prop(shape, u, d, size = 1, ink = 1, turn = 0, rise = 0) {
        place(shape, origin.x + u, origin.y + rise, origin.z + d, size, size, size, ink, turn)
      },
    }
    garigliano(kit)
    const { box, prop } = kit
    // Footpath from the old alignment back towards the Appia bend.
    box(-99.8, axis - 3.14, -0.21, 8.67, 0.4, 4.12, '#c7af93', 0, -0.89)
    for (const side of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        const u = side * (76 + j * 6)
        prop('bench', u, axis + 4.16, 0.95, 1, 0, -0.14)
        prop('walker', u + 2.5, axis - 1.15, 0.96, j % 2 ? '#915641' : '#f6daa9', 1.4)
      }
      // A low timber fence, bushes and riprap follow the irregular bank
      // between the two bridges. Leave the underside of both spans open.
      for (let j = 0; j < 20; j++) {
        const d = 6.9 + j * 1.17,
          edge = centre(d) + side * radius(d)
        const wave = Math.sin(j * 137 + side * 25.8)
        prop('rock', edge + side * (1.85 + wave), d, 1.3 + wave * 0.57, '#847861', j * 0.83, -5.43)
        if (d > 20) continue
        const rise = ground(station + edge + side * 8, d, origin.y, origin.y) - origin.y
        prop('shrub', edge + side * 8, d, 1.45 + 0.53 * wave, 1, j, rise - 0.28)
        if (j % 2 === 0) box(edge + side * 12, d, -0.08, 0.14, 1.81, 0.16, '#685136')
      }
      for (const h of [0.25, 0.66]) box(-3 + side * 36, 13.43, h, 0.13, 0.11, 13.1, '#755738')
      // Floodplain orchards frame the straight stretches before and after the
      // crossing. Use the local tangent at the bend to keep the verge clear.
      for (let j = 0; j < 24; j++) {
        const wave = Math.cos(j * 11.71 + side)
        const u = side * (78 + j * 5.7),
          s = station + u,
          a = trackAt(track, s),
          [tx, tz] = tangentAt(track, s)
        for (const sign of [-1, 1]) {
          if (sign > 0 && u < 0 && u > -137) continue
          const d = sign * (11.2 + 1.6 * wave)
          const b = 1.09 + 0.32 * wave
          if (j % 4 !== 1)
            place(
              j % 5 === 1 ? 'poplar' : j % 3 ? 'broadleaf' : 'olive',
              a.x - d * tz,
              a.y - 0.45,
              a.z + d * tx,
              b,
              b,
              b,
              1,
              j,
            )
          place('shrub', a.x - sign * 6.6 * tz, a.y - 0.24, a.z + sign * 6.6 * tx, 1.66, 1.11, 1.31, 1, j)
          if (j % 3 === 0)
            place('blooms', a.x - sign * 5.4 * tz, a.y - 0.14, a.z + sign * 5.4 * tx, 1.2, 1.11, 1.3, 1, j)
        }
      }
      for (let j = 0; j < 14; j++) {
        const n = Math.sin(87 * j + side)
        const d = side * (22 + j * 6.41)
        prop(j % 4 === 0 ? 'poplar' : 'holm-oak', 94 + n * 7, d, 1.92 + 0.28 * n, 1, j, -0.54)
        prop('broadleaf', 113 + n * 6, d + 2, 1.38 + 0.33 * n, 1, j, -0.54)
      }
      for (let j = 0; j < 4; j++)
        prop(j % 2 ? 'casa-red' : 'locanda', 84 + 14 * j, side * (36 + j * 3), 1.21, 1, j * 0.04, -0.55)
      // Guardrails and concrete footways on SS7 follow the ridden grade.
      for (let i = -16; i <= 15; i++) {
        const s = station + i * 3,
          a = trackAt(track, s),
          [tx, tz] = tangentAt(track, s),
          turn = -Math.atan2(tz, tx)
        const grade = Math.atan2(trackAt(track, s + 1.5).y - trackAt(track, s - 1.5).y, 3)
        const d = side * 4.64
        place('box', a.x - d * tz, a.y - 0.54, a.z + d * tx, 3.12, 1.28, 2.98, '#bbb29e', turn, grade)
        for (const y of [0.42, 0.96])
          place('box', a.x - d * tz, a.y + y, a.z + d * tx, 3.11, 0.135, 0.17, '#778887', turn, grade)
        place('box', a.x - d * tz, a.y + 0.53, a.z + d * tx, 0.16, 1.12, 0.16, '#596867', turn)
      }
      for (const x of [-33, 31]) {
        box(x, side * 3.47, -4.76, 2.7, 8.31, 5.4, '#aaa38f')
        box(x, side * 3.47, -1.34, 3.49, 0.73, 5.59, '#beb6a5')
      }
      for (let i = 0; i < 53; i++) {
        const d = i * 6.37 - 167
        const edge = centre(d) + side * radius(d)
        const wave = Math.cos(i * 41.51 + side * 8.6)
        const x = edge + side * (17 + 3.4 * wave)
        if (d > 8 && d < 42) continue
        if (Math.abs(d) > 12) {
          prop(i % 4 === 0 ? 'poplar' : 'broadleaf', x, d, 1.22 + 0.42 * wave, 1, i, -0.66)
          prop('shrub', x - side * 4, d - 1, 2.4 + wave, 1, i, -0.82)
          if (Math.abs(d) > 38) {
            prop(i % 3 ? 'broadleaf' : 'poplar', x + side * (15 + wave * 8.8), d, 1.35 + 0.46 * wave, 1, i, -0.89)
            prop('holm-oak', x + side * 34, d + 1, 1.56 + 0.42 * wave, 1, i, -1)
          }
        }
        prop('rock', edge + side * (1.9 + wave), d, 1.75 + wave * 0.6, '#a1937e', i, -5.51)
      }
      for (let i = 0; i < 6; i++) {
        prop(
          'poplar',
          side * (58 + i * 5.2),
          axis + 6.85 + 1.1 * Math.sin(i),
          0.94 + 0.19 * Math.sin(i * 17),
          1,
          i,
          -0.33,
        )
        prop('shrub', side * (62 + i * 4.1), axis - 5.7, 1.48, 1, i, -0.26)
      }
      for (let i = 0; i < 9; i++) {
        prop(
          'fan',
          side * (55 + i * 1.08),
          -5.4 + 0.35 * Math.sin(i),
          0.94,
          ['#cb4475', '#e7c04e', '#48777f'][i % 3],
          0.3 * i,
          -0.12,
        )
      }
    }
  }
  function frame(u: number) {
    const k = smooth(u, -144, -59) * (1 - smooth(u, 6, 69))
    return {
      yaw: (0.3 + 0.19 * smooth(u, -73, -23)) * k,
      up: 1.55 * k,
      back: 1.56 * k,
      pitch: 0.018 * k,
      side: -0.68 * k,
    }
  }
  return { ground, colour, water, render, frame }
}
