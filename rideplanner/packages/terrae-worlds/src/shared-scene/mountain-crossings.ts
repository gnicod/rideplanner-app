import * as THREE from 'three'
import { seeded } from '@terrae/engine/scene-kit'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { Place } from './tour-roadside'
import { sequence } from './tour-sequence'

type Point = { x: number; y: number; z: number }
type SpanPlace = Place<'sloop' | 'drum' | 'oak-far' | 'jura-spruce-far'>
const { smoothstep: smooth, lerp } = THREE.MathUtils
const stone = '#ece1cb',
  ash = '#baac97',
  iron = '#353f48',
  rail = '#73888a'

// The D1201 crosses the Usses beside the older Charles-Albert footbridge.
// Deck ends and offsets from the GPX checked against OpenStreetMap contributors
// (https://www.openstreetmap.org/copyright). Distances are local to the ride.
// https://www.cruseilles.fr/decouvrir/3476
export function mountainCrossing(
  key: string,
  track: Track,
  offset: number,
  length: number,
  side: (s: number, d: number) => Point,
  place: SpanPlace,
) {
  const stop = sequence(key, length).find((p) => p.crossing)
  if (!stop) return
  const station = stop.station + offset,
    centre = trackAt(track, station)
  const gorge = stop.crossing === 'caille',
    dam = stop.crossing === 'roselend'
  const lake = Math.min(...[-190, -110, 0, 110, 190].map((u) => trackAt(track, station + u).y)) - 1.55
  const inside = (u: number) => 1 - smooth(Math.abs(u), 173, 235)
  function relief(u: number, d: number, road: number) {
    const w = Math.abs(d)
    const fold =
      Math.sin(u * 0.062 + d * 0.033) + 0.38 * Math.cos(u * 0.097 - d * 0.082) + 0.22 * Math.sin(d * 0.12 - u * 0.15)
    if (gorge) {
      const cross = Math.abs(u - Math.sin(d * 0.026) * Math.min(18, w * 0.12))
      const cliff = 1 - smooth(cross, 12, 100 + fold * 6)
      const hill = smooth(w, 95, 320) * (96 + 48 * Math.cos(u * 0.019 + d * 0.013) + fold * 18)
      return road - 0.14 + smooth(w, 4.35, 4.84) * (-147 * cliff + hill)
    }
    if (d < 0) {
      const slope = dam
        ? -1.32 * Math.min(90, w - 5) * (1 - smooth(Math.abs(u), 140, 198))
        : Math.max(0, w - 7) * (0.86 + 0.15 * fold) + 22 * smooth(w, 11, 27)
      return road - 0.19 + smooth(w, 5, 11) * slope + smooth(w, 93, 430) * (dam ? 60 : 34) * fold
    }
    const start = dam ? 4.75 : 7.95
    const shore = dam ? 274 + 41 * Math.sin(u * 0.033) + fold * 12 : 214 + 39 * Math.cos(u * 0.022) + fold * 9
    const end = smooth(Math.abs(u), 137, 199)
    const edge = smooth(d, shore - 56, shore)
    const far = lake + 3.1 + Math.max(0, d - shore) * (0.72 + fold * 0.26) + smooth(w, 305, 440) * (dam ? 64 : 26)
    const floor = lerp(lake - 12, far, Math.max(end, edge)) + end * (12 + smooth(d, 53, 196) * (46 + fold * 9))
    return lerp(road - 0.17, floor, smooth(d, start, dam ? 5.1 : 12))
  }
  function ground(s: number, d: number, road: number, y: number) {
    const u = s - station,
      w = Math.abs(d)
    if (Math.abs(u) > 235 || w <= 4.2 || w >= 600) return y
    return lerp(y, relief(u, d, road), inside(u) * (1 - smooth(w, 401, 600)))
  }
  function shade(s: number, d: number) {
    const u = s - station,
      w = Math.abs(d)
    if (Math.abs(u) > 199 || w < 4.2 || w > 420) return
    if (w < 5.7) return '#aba49a'
    if (gorge) return Math.abs(u) < 89 && w < 107 ? '#887e70' : '#436342'
    if (d < 0) return dam ? '#486853' : (w > 12 && w < 28) || (w > 82 && w < 119) ? '#c1ba9f' : '#396446'
    if (w < 10) return '#a2a283'
    return relief(u, d, centre.y) > lake + 6 ? (dam ? '#638352' : '#36593c') : '#aca58b'
  }
  function water(mat: THREE.Material) {
    const spans = 260
    const widths = [4.67, ...Array.from({ length: 180 }, (_, i) => 5.8 + i * (0.68 + 0.0076 * i))]
    const geo = new THREE.PlaneGeometry(1, 1, spans, widths.length - 1)
    const pos = geo.getAttribute('position'),
      depth = new Float32Array(pos.count),
      shore = new Float32Array(pos.count)
    for (let i = 0; i <= spans; i++) {
      const u = (i - spans / 2) * 1.6
      for (let j = 0; j < widths.length; j++) {
        const d = widths[j],
          p = side(station + u, d),
          k = j * (spans + 1) + i
        // Both lakes have a single waterline, including where the
        // compressed training profile climbs on the road above it.
        pos.setXYZ(k, p.x, lake, p.z)
        depth[k] = Math.max(0, Math.min(5, lake - relief(u, d, p.y)))
        shore[k] = Math.min(d - 4.67, depth[k] * 6)
      }
    }
    geo.computeVertexNormals()
    for (const [name, data] of Object.entries({
      wSea: new Float32Array(pos.count),
      wShore: shore,
      wDepth: depth,
      wClass: new Float32Array(pos.count),
      wFlow: new Float32Array(pos.count * 3),
    }))
      geo.setAttribute(name, new THREE.BufferAttribute(data, name === 'wFlow' ? 3 : 1))
    return new THREE.Mesh(geo, mat)
  }
  function render(start: number, end: number, surface: (s: number, d: number) => Point) {
    if (station < start || station >= end) return
    const road = (u: number, d: number, y: number, w: number, h: number, l: number, c: string) => {
      const s = station + u,
        p = side(s, d),
        [tx, tz] = tangentAt(track, s)
      const slope = Math.atan2(trackAt(track, s + 2).y - trackAt(track, s - 2).y, 4)
      place('box', p.x, p.y + y, p.z, w, h, l, c, -Math.atan2(tz, tx), slope)
    }
    // Bind vegetation to the same triangles that form the shores.
    const rand = seeded(station | 0)
    for (let j = 0; j < 1750; j++) {
      const u = 380 * rand() - 190
      const d = gorge
        ? 476 * rand() - 299
        : j % 5 === 0
          ? -(15 + rand() * 65)
          : (Math.abs(u) < 137 ? 170 : 26) + rand() * 226
      if (gorge) {
        if (Math.abs(d) < 20 || (Math.abs(u) < 85 && Math.abs(d) < 152)) continue
        if (d < 0 && d > -116 && u < 120) continue
        if (Math.abs(u) < 68) continue
      }
      const p = surface(station + u, d)
      if (!gorge && d > 0 && p.y < lake + 2.7) continue
      const rock = gorge ? Math.abs(u) < 64 : d < 0 && !dam && d > -32
      const size = rock ? 3.7 + rand() * 3 : 0.69 + 0.75 * rand() + 0.0028 * Math.abs(d)
      // A tree across the water never comes close to the bike. Use the
      // matching low-detail crown from the regional tree library.
      const far = Math.abs(d) > 54
      const tree =
        !rock && (dam || rand() < 0.21) ? (far ? 'jura-spruce-far' : 'spruce') : far ? 'oak-far' : 'broadleaf'
      place(
        rock ? 'rock' : tree,
        p.x,
        p.y - (rock ? size * 0.73 : 0.84),
        p.z,
        size,
        size * (rock ? 1.52 : 1),
        size,
        rock ? '#bfb49e' : 1,
        rand() * 6.28,
      )
    }
    if (gorge) {
      suspension(centre, place)
      for (const u of [-187, 129]) {
        for (const d of [-11, -17, -25, -32]) {
          const p = side(station + u, d)
          place('shrub', p.x, p.y - 0.15, p.z, 1.3, 1.1, 1.2, 1, u)
          place('broadleaf', p.x, p.y - 0.18, p.z, 0.8, 0.83, 0.8, 1, u * d)
        }
      }
      for (let i = 0; i < 22; i++) {
        const d = -6 - 3.68 * i
        const a = surface(station - 108, d)
        place('shrub', a.x, a.y - 0.06, a.z, 1.2, 1.2, 1.47, 1, i)
        if (i % 3 === 0) place('walker', a.x - 2, a.y, a.z, 1, 1, 1, 1, -1.7)
      }
      for (let u = -80; u <= 80; u += 8) {
        const y = -4 - 0.0065 * u * u
        road(u, 0, y, 9.3, 4, 7.92, '#afaa9d')
        if (u % 16 === 0) road(u, 0, y / 2, 2, -y, 7.67, '#bfbdb1')
      }
      place('box', centre.x, centre.y - 144, centre.z, 21, 0.29, 230, '#3f868e')
    }
    if (gorge || dam) {
      const span = gorge ? 116 : 168
      for (let u = -span; u <= span; u += 4) {
        road(u, 0, -0.96, 4.19, 1.53, 9.4, '#99988c')
        if (dam) {
          road(u, 3.8, -22, 4.38, 43, 2.4, '#928f81')
          if (u % 16 === 0) road(u, -3.3, -32, 2.26, 62.2, 15, '#bebaae')
        }
        for (const sign of [-1, 1]) {
          road(u, sign * 4.06, -0.02, 4.15, 0.42, 1.27, '#c7c5ba')
          road(u, sign * 4.48, 0.63, 0.156, 1.09, 0.17, dam ? iron : rail)
          for (const h of [0.48, 0.8, 1.15]) road(u, sign * 4.48, h, 4.12, 0.084, 0.093, dam ? '#5c797b' : '#6d989b')
          if (gorge) for (let j = 1; j <= 6; j++) road(u - 2 + j * 0.56, sign * 4.48, 0.66, 0.054, 0.92, 0.065, rail)
          if (u % 24 === 0) {
            road(u, sign * 4.45, 0.68, 0.63, 1.23, 0.44, stone)
            road(u, sign * 4.45, 1.32, 0.72, 0.11, 0.52, ash)
          }
        }
      }
    } else {
      for (let u = -175; u <= 175; u += 5) {
        road(u, 5.86, -0.18, 5.19, 0.47, 4.72, '#bdb39b')
        road(u, 3.67, 0.08, 5.25, 0.19, 0.28, '#efe5cf')
        road(u, 7.96, -2, 5.26, 4.38, 0.48, '#938c7b')
        if (u % 20 === 0) {
          const p = side(station + u, 6.1)
          place('bench', p.x, p.y + 0.13, p.z, 1, 1, 1, 1, Math.PI)
          if (u % 40) place('walker', p.x + 2, p.y + 0.13, p.z, 0.97, 0.97, 0.97, 1, u)
          else if (Math.abs(u) > 107) place('broadleaf', p.x, p.y, p.z, 1.28, 1.28, 1.28, 1, u)
        }
      }
      for (const [u, d, size, angle] of [
        [-71, 35, 0.88, 0.57],
        [-20, 44, 0.96, -0.3],
        [6, 33, 1.2, 0.25],
        [56, 84, 1.5, -0.85],
        [88, 42, 0.92, 1.42],
        [74, 129, 1.26, 0.68],
      ]) {
        const p = side(station + u, d)
        place('sloop', p.x, lake, p.z, size, size, size, '#fff6db', angle)
      }
      for (const u of [-12, 52]) {
        const p = side(station + u, 15)
        place('box', p.x, lake + 0.29, p.z, 2.6, 0.38, 16, '#a0704a')
        for (const dx of [-1, 1])
          for (let z = -6; z < 9; z += 4) place('box', p.x + dx, lake - 0.16, p.z + z, 0.23, 2.56, 0.23, iron)
      }
    }
    if (gorge || dam) {
      // Spectators stay on the raised pavements. A few bunches leave
      // uninterrupted views of the cable span and water.
      for (const [u, sign, n] of [
        [-110, 1, 7],
        [-58, -1, 3],
        [8, 1, 4],
        [73, -1, 8],
        [91, 1, 5],
      ]) {
        for (let i = 0; i < n; i++) {
          const s = station + u + i * 1.22,
            p = side(s, sign * 3.97),
            [tx, tz] = tangentAt(track, s)
          const size = 0.93 + rand() * 0.16
          place(
            'fan',
            p.x,
            p.y + 0.19,
            p.z,
            size,
            size,
            size,
            ['#dfb43d', '#b53e33', '#ede3c9', '#4978aa'][i % 4],
            (sign < 0 ? Math.PI : 0) - Math.atan2(tz, tx) + rand() * 0.43,
          )
        }
      }
    }
    if (!gorge) {
      for (let j = -10; j <= 10; j++) {
        const p = side(station + j * 12, (dam ? 38 : 63) + j * 0.66)
        place('drum', p.x, lake + 0.17, p.z, 0.59, 0.65, 0.59, j % 3 === 0 ? '#e96122' : '#f1cb53')
      }
    }
  }
  function frame(s: number) {
    const u = s - station
    const k = smooth(u, -233, -128) * (1 - smooth(u, 26, 143))
    if (k > 0)
      return {
        back: k * (gorge ? 2 : 1.52),
        up: k * (gorge ? 2.06 : 2.49),
        side: k * (gorge ? -1.14 : 1.12),
        yaw: k * (gorge ? -0.53 : dam ? 0.46 : 0.405),
        pitch: k * (gorge ? 0.036 : 0.063),
      }
  }
  return { station, ground, shade, water: gorge ? undefined : water, render, frame }
}

// Slight convergence towards Cruseilles, where the bridges meet the same bank.
const bridgeZ = (u: number) => -61 + 0.215 * u
function suspension(o: Point, place: SpanPlace) {
  const yaw = -Math.atan(0.215),
    stretch = Math.hypot(1, 0.215)
  function box(u: number, d: number, y: number, w: number, h: number, l: number, c: string, lean = 0, turn = 0) {
    place('box', o.x + u - 0.21 * d, o.y + y, o.z + bridgeZ(u) + 0.978 * d, w, h, l, c, yaw + turn, lean)
  }
  const span = 94,
    deck = -0.8
  const cable = (u: number) => deck + 2.32 + 14.2 * (u / span) ** 2
  box(0, 0, deck - 0.52, 202, 1, 6.04, iron)
  box(0, 0, deck, 202, 0.29, 5.75, '#ad8766')
  for (const sign of [-1, 1]) {
    for (const dir of [-1, 1]) {
      const x = dir * span,
        z = sign * 4.62
      const drum = (y: number, r: number, h: number, c: string) =>
        place('drum', o.x + x - z * 0.21, o.y + deck + y, o.z + bridgeZ(x) + z * 0.978, r, h, r, c)
      drum(-20, 6.25, 41, ash)
      drum(8.66, 4.64, 17.4, '#fff8e4')
      for (let j = 0; j < 9; j++) drum(0.43 + j * 1.94, 4.73, 0.27, j === 0 ? iron : ash)
      drum(16.92, 5.11, 0.58, ash)
      drum(17.36, 5.68, 0.48, stone)
      for (let k = 0; k < 14; k++) {
        const a = (k * Math.PI) / 7
        box(x + 2.38 * Math.cos(a), z + 2.51 * Math.sin(a), deck + 18, 0.65, 1.09, 0.69, ash, 0, -a)
        box(x + 2.17 * Math.cos(a), z + 2.27 * Math.sin(a), deck + 16.58, 0.44, 0.77, 0.53, stone, 0, -a)
      }
      box(x, z - sign * 0.09, deck + 15.37, 4.69, 1.11, 1.16, iron)
      box(x + dir * 11.4, z, deck + 8, 28.6, 0.47, 0.59, iron, -dir * 0.62)
    }
    const x = sign * span
    box(x, 0, deck + 11.44, 2.48, 3.78, 7.56, stone)
    box(x, 0, deck + 13.47, 2.83, 0.4, 7.6, ash)
    for (let k = -3; k <= 3; k++) box(x, k * 0.95, deck + 13.98, 2.48, 0.84, 0.59, stone)
    for (let k = -13; k <= 13; k++) {
      const d = k * 0.207,
        lower = 6.57 + Math.sqrt(7.5 - d * d)
      box(x, d, deck + (lower + 10) * 0.5, 2.42, 10 - lower, 0.217, stone)
      box(x, d, deck + lower, 2.66, 0.35, 0.216, ash)
    }
    const d = sign * 2.85
    for (const y of [0.14, 0.59, 1.34]) box(0, d, deck + y, 193, 0.115, 0.14, rail)
    for (let i = 0; i < 64; i++) {
      const step = (2 * span) / 64,
        u = -span + i * step
      const y = cable(u),
        dy = cable(u + step) - y
      for (const h of [0, 0.38])
        box(
          u + step / 2,
          d,
          y + h + dy / 2,
          Math.hypot(step * stretch, dy) + 0.05,
          0.195,
          0.21,
          iron,
          Math.atan2(dy, step * stretch),
        )
      box(u, d, (y + deck) / 2, 0.098, y - deck, 0.096, iron)
      box(u, d, deck - 0.59, 0.29, 1.41, 0.4, rail)
      box(u + step / 2, d, deck + 0.71, 3.22, 0.11, 0.12, rail, i % 2 ? 0.34 : -0.34)
    }
  }
}
