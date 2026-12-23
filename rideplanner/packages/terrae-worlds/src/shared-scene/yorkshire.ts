import { Color } from 'three'
import type { WorldKit } from './open-world-kits'
import type { OpenWorldApi } from './open-world-landscape'
import { hills, ridges } from './painted-backdrop'
import { BRIDGE_M, inBeck, channel } from './yorkshire-beck'
import { tangentAt, trackAt } from '@terrae/engine/simulation'

type Dressing = Omit<OpenWorldApi, 'foundation'>
const heather = new Color('#946b80')
const ink = ['#637643', '#787e44', '#485f38', '#889348']
const moor = (x: number, z: number) => Math.sin(x / 133 + z / 99) + 0.6 * Math.cos(x / 61 - z / 162)
const field = (x: number, z: number) => Math.floor((x + z * 0.38) / 125) + 3 * Math.floor((z - x * 0.31) / 90)
const upland = (x: number, z: number, y: number) => y > 320 || (z < -940 && y > 225 + 10 * moor(x, z))
const grass = ['#748149', '#607541', '#7d8c46', '#607b4b', '#8e8a52']
const railway = (x: number, z: number) => Math.abs(x + 1230) < 13 && Math.abs(z - 1610) < 290
const village = (x: number, z: number, api: Dressing) => api.w.def.stops.some(p => !p.viewpoint && Math.hypot(p.x - x, p.z - z) < 110)

export const dalesKit: WorldKit = {
  tarmac: '#63606c',
  sea: false,
  ground(x, z, y, slope, _w, out) {
    const m = moor(x, z)
    if (slope > 0.54) out.set('#bcae91')
    else if (upland(x, z, y)) {
      const peat = .5 + .21 * m + .15 * Math.cos(x / 34 - z / 53)
      out.set('#83804a').lerp(heather, Math.max(0, Math.min(1, (peat - .22) * 1.53)))
    }
    else out.set(grass[Math.abs(field(x, z)) % grass.length])
    out.multiplyScalar(0.78 + 0.106 * m + 0.055 * Math.sin(x / 16 + z / 34))
  },
  scatter(x0, z0, size, api) {
    const { prop, H, rand, w } = api
    // Long drystone field boundaries climb over the contours. Each segment
    // belongs to the tile containing its midpoint, regardless of load order.
    for (const axis of [0, 1]) {
      const along = axis ? x0 : z0
      const across = axis ? z0 : x0
      for (let d = along + 4; d < along + size; d += 8) {
        const shift = (axis ? 0.31 : -0.38) * d
        const period = axis ? 90 : 125
        for (let v = Math.ceil((across - shift) / period) * period + shift; v < across + size; v += period) {
          const x = axis ? d : v
          const z = axis ? v : d
          if (inBeck(x, z) || w.roadNear(x, z).d < 12 || railway(x, z) || village(x, z, api) || H(x, z) > 343) continue
          if (w.def.places.some(p => Math.hypot(x - p.x, z - p.z) < 19)) continue
          const dx = axis ? 4 : -1.52
          const dz = axis ? 1.24 : 4
          const from = H(x - dx, z - dz)
          const to = H(x + dx, z + dz)
          const span = Math.hypot(2 * dx, 2 * dz)
          if (Math.abs(to - from) > 3.8) continue
          prop('fell-wall-far', x, (from + to) / 2, z, Math.hypot(span, to - from) / 4, 1, 1, '#ffffff',
            Math.atan2(-dz, dx), Math.atan2(to - from, span))
        }
      }
    }
    // Clumps along folds in the hills leave the central pastures open.
    for (let n = 0; n < 58; n++) {
      const cx = x0 + size * rand()
      const cz = z0 + size * rand()
      if (moor(cx, cz) < -0.5 || upland(cx, cz, H(cx, cz))) continue
      const count = 3 + rand() * 12
      for (let j = 0; j < count; j++) {
        const x = cx + (rand() - 0.5) * 55
        const z = cz + (rand() - 0.5) * 40
        if (railway(x, z) || inBeck(x, z) || w.roadNear(x, z).d < 36) continue
        if (x > -1780 && x < -1060 && Math.abs(z - 1610) < 120) continue
        if (w.def.places.some(p => Math.hypot(x - p.x, z - p.z) < 32)) continue
        const k = 0.57 + rand() * 0.68
        prop(j % 3 ? 'oak' : 'beech', x, H(x, z) - 0.25, z, k * 1.16, k, k, ink[j % 4], rand() * 6)
      }
    }
    // Windbreaks nestle against the limestone and around the churchyard.
    for (let i = 0; i < 86; i++) {
      const x = -1480 + 5.2 * i
      const z = 1610 + (i % 3 ? 1 : -1) * (97 + 59 * Math.sin(i / 19) ** 2 + rand() * 48)
      if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size || railway(x, z) || inBeck(x, z)) continue
      if (w.roadNear(x, z).d < 15 || Math.hypot(x + 1174, z - 1800) < 38) continue
      const k = 0.62 + rand() * 0.63
      prop('oak', x, H(x, z), z, k * 1.25, k, k, ink[i % 4], i)
    }
    // Exposed shelves on the uphill side of the viaduct approach.
    for (let j = 0; j < 72; j++) {
      const x = -1740 + j * 4.7
      for (const layer of [0, 1]) {
        const z = 1564 - 20 * layer + 6 * Math.sin(j * 0.16)
        if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size || w.roadNear(x, z).d < 18) continue
        const h = 0.9 + rand() * 0.86
        prop('dale-scar', x, H(x, z) - 0.7, z, 0.62, h, 1.7, '#ffffff', rand() * 0.3)
        if (j % 4 === 1) {
          prop('heath', x, H(x, z + 4), z + 4, 3.6, 3.4, 3.2, ink[j % 3])
        }
      }
    }
  },
  place(p, { w, prop, H, foundation }) {
    if (p.kind === 'viaduct') {
      const y = w.roadNear(p.x, p.z).y
      for (let j = -8; j <= 8; j++) {
        prop('dale-arch', p.x, y, p.z + 32 * j, 1, 1, 1, '#ffffff', -Math.PI / 2)
      }
    } else if (p.kind === 'escarpment') {
      const r = Number(p.scale)
      prop('escarpment', p.x, foundation('escarpment', p.x, p.z, r, 0) - 8, p.z, r, r, r, '#ffffff')
    } else if (p.kind === 'field-barn' || p.kind === 'dale-church') {
      const r = Number(p.scale)
      prop(p.kind, p.x, H(p.x, p.z) - 0.25, p.z, r, r, r, '#ffffff', Number(p.yaw))
    }
  },
  backdropBase: 220,
  backdrop: [
    { r: 8900, colour: '#506faa', haze: 0.16, height: a => ridges(a, 540, 840, 19, 14) },
    { r: 5800, colour: '#6f866c', haze: 0.13, height: a => hills(a, 165, 550, 20, 4) },
  ],
}

export function dalesRoadside(x0: number, z0: number, size: number, api: Dressing) {
  const { w, prop, rand, H } = api
  const clear = (x: number, z: number, margin: number) => !railway(x, z) && !inBeck(x, z) && w.roadNear(x, z).d > margin
    && !w.def.places.some(p => (p.kind === 'field-barn' || p.kind === 'dale-church') &&
      Math.hypot(x - p.x, z - p.z) < (p.kind === 'field-barn' ? 8 : 24))
  const owns = (x: number, z: number) => x >= x0 && z >= z0 && x < x0 + size && z < z0 + size
  // Willow-like ash along the far bank, with gravel bars and low
  // riverside cover in the foreground. Preserve the mill sightline.
  if (x0 <= -950 && x0 + size > -1175 && z0 < 1663 && z0 + size > 1512) {
    for (let i = 0; i < 114; i++) {
      const x = -1154 + i * 1.7
      if (Math.abs(x + 1057) < 13) continue
      const side = i % 2 ? 1 : -1
      const z = channel(x) + side * (6.2 + 1.3 * Math.sin(i * 3.7))
      if (!owns(x, z) || w.roadNear(x, z).d < 7 || Math.hypot(x + 1020, z - 1568) < 11) continue
      const k = .68 + .34 * Math.sin(i * 2.4)
      prop(i % 4 ? 'scree' : 'meadow', x, H(x, z) - .08, z, k * 1.7, k, k, i % 4 ? '#b5ab93' : '#728447', i)
    }
    for (const cx of [-1132, -1104, -1042, -995, -975]) {
      for (let j = 0; j < 5; j++) {
        const x = cx + Math.cos(j * 3.8) * 8
        const z = channel(x) + (x < -1057 ? 1 : -1) * (15 + j * 2.6)
        if (!owns(x, z) || !clear(x, z, 11)) continue
        const k = .75 + .2 * Math.sin(j * 5 + cx)
        prop(j % 2 ? 'beech' : 'ash', x, H(x, z) - .25, z, k, k * 1.25, k, ink[j % 4], j)
      }
    }
  }
  // The open skyline is punctuated by weathered shelves, not a row
  // of trees. Nested heather clumps lead into the exposed crags.
  const pass = w.roads.get('pass')!.track
  for (const [s, offset, n] of [[4200, 27, 13], [4640, -31, 8], [5212, 33, 12], [5456, -32, 7], [5550, 51, 15]]) {
    const p = trackAt(pass, s)
    const [tx, tz] = tangentAt(pass, s)
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + s
      const x = p.x - tz * offset + Math.cos(a) * Math.sqrt(i) * 5
      const z = p.z + tx * offset + Math.sin(a) * Math.sqrt(i) * 6
      if (!owns(x, z) || !clear(x, z, 10)) continue
      const k = .8 + .17 * Math.cos(i * 3.2)
      prop(i % 4 ? 'ash' : 'oak', x, H(x, z) - .32, z, k * 1.16, k * .96, k * 1.24, ink[i % 4], .25 * Math.sin(i))
    }
  }
  for (let i = 0; i < 48; i++) {
    const s = 4640 + i * 22
    const p = trackAt(pass, s)
    const [tx, tz] = tangentAt(pass, s)
    const d = 49 + 21 * Math.sin(i * .43) + 10 * Math.cos(i * 1.3)
    const x = p.x + tz * d, z = p.z - tx * d
    if (!owns(x, z) || !clear(x, z, 22)) continue
    const k = .81 + .33 * Math.cos(i * .49)
    prop('dale-scar', x, H(x, z) - 1, z, k * 1.23, k * 1.68, 1.42, '#c5c6c6', Math.atan2(-tz, tx) + .1 * Math.sin(i))
  }
  for (const { track: t, def } of w.roads.values()) {
    for (let i = 1; i < t.n - 2; i++) {
      const x = t.x[i]
      const z = t.z[i]
      if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue
      const [tx, tz] = tangentAt(t, t.s[i])
      const yaw = Math.atan2(-tz, tx)
      const byBridge = def.id === 'valley' && x > -1730 && x < -920
      const hamlet = village(x, z, api)
      const high = upland(x, z, t.y[i])
      const crossing = def.id === 'valley' && Math.abs(t.s[i] - BRIDGE_M) <= 16
      const riverside = def.id === 'valley' && Math.abs(t.s[i] - BRIDGE_M) < 115
      const verge = (def.half ?? 3.2) + 1.88
      const point = (side: number, offset: number, along = 0) => {
        const px = x - tz * side * offset + tx * along
        const pz = z + tx * side * offset + tz * along
        return { x: px, z: pz, y: H(px, pz) }
      }
      for (const side of [-1, 1]) {
        if (crossing || def.id === 'pass' && (Math.abs(t.s[i] - 5420) < 9 || Math.abs(t.s[i] - 4144) < 9)) continue
        // Let the water be seen on the inside of both approaches.
        const waterside = riverside && (t.s[i] < BRIDGE_M ? side > 0 : side < 0)
        if (waterside) {
          if (i % 3 === 0) {
            const clump = point(side, 5.75)
            if (clear(clump.x, clump.z, 5.4)) prop('gorse', clump.x, clump.y - .1, clump.z, 1, .7, 1, '#ffffff', yaw)
          }
          continue
        }
        const wall = byBridge || (!hamlet && (high ? side === 1 : (Math.floor(i / 53) + side) % 4 !== 0))
        const b = point(side, verge)
        if (wall && !railway(b.x, b.z)) {
          const a = point(side, verge, -2)
          const c = point(side, verge, 2)
          if (clear(a.x, a.z, verge - 0.12) && clear(c.x, c.z, verge - 0.12)) {
            const tilt = Math.atan2(c.y - a.y, 4)
            const gate = i % 73 === 0 || (def.id === 'valley' && side > 0 && t.s[i] === 3940)
            const age = Math.sin(i * .15 + side) * .09 + Math.sin(i * .48) * .05
            prop(gate ? 'field-gate' : 'fell-wall', b.x, b.y + .05, b.z, 1.055, .89 + age, 1,
              gate ? '#ffffff' : i % 6 === 0 ? '#d5d3b8' : '#e8e4d7', yaw, tilt)
          }
        }
        // Low heather, foxgloves and tufts tucked into the foot of the wall.
        const s = point(side, verge + rand() * 0.6 - 0.48, rand() * 3 - 1.5)
        if (clear(s.x, s.z, verge - 0.55)) {
          const flowers = rand() < 0.18
          const k = 0.72 + rand() * 0.41
          prop(flowers ? 'wildflowers' : 'meadow', s.x, s.y, s.z, k, k, k, flowers ? '#cd9ecc' : '#90a348', yaw)
        }
        if (i % 3 || railway(x, z)) continue
        if (hamlet) {
          const p = point(side, 12 + 3 * rand())
          const face = yaw + (side < 0 ? Math.PI : 0)
          if (clear(p.x, p.z, 11) && rand() < 0.72 && Math.abs(p.y - t.y[i]) < 1.8) {
            prop(i % 15 ? 'cottage' : 'field-barn', p.x, p.y - 0.3, p.z, 1, 0.91 + 0.22 * rand(), 1, '#ffffff', face)
            const garden = point(side, verge + 1.7)
            if (clear(garden.x, garden.z, verge + 1)) prop('hedge', garden.x, garden.y, garden.z, 2.4, 0.62, 0.57, '#617238', yaw)
            if (i % 6 === 0) {
              const bush = point(side, 7.5, 3.1)
              if (clear(bush.x, bush.z, 6.2)) prop('gorse', bush.x, bush.y, bush.z, 1.17, 1, 1, '#ffffff', yaw)
            }
          } else if (clear(b.x, b.z, verge - 0.2)) {
            prop('walker', b.x, b.y, b.z, 1, 1, 1, i % 2 ? '#994033' : '#416076', yaw)
          }
          continue
        }
        const grove = moor(x, z) * side
        const pasture = byBridge && side === 1 && x < -1340
        if (!high && !pasture && (byBridge ? x > -1490 && rand() < 0.23 : grove > 0.1 && rand() < 0.61)) {
          const p = point(side, 10 + 16 * rand())
          const k = 0.68 + 0.54 * rand()
          if (clear(p.x, p.z, 9)) prop(i % 9 ? 'oak' : 'ash', p.x, p.y, p.z, k, k, k, ink[i % 4], yaw - side * Math.PI / 2)
        }
        if (!pasture) {
          for (let j = 0; j < 4; j++) {
            const p = point(side, 6 + 13 * rand(), rand() * 11 - 5)
            if (clear(p.x, p.z, 5.7)) {
              const k = 1.1 + 1.62 * rand()
              const broom = j === 0 && i % 9 === 0
              const scale = broom ? Math.min(k, 1.16) : k
              prop(broom ? 'gorse' : 'heath', p.x, p.y - 0.08, p.z, scale, scale, scale,
                broom ? '#ffffff' : high ? (j % 2 ? '#915e7a' : '#826471') : ink[i % 4], rand() * 6)
            }
          }
        }
        if (!high && (pasture ? i % 24 === 0 : i % 51 === 0 && side > 0)) {
          const farm = point(side, 32 + rand() * 16)
          if (!byBridge && clear(farm.x, farm.z, 16) && Math.abs(farm.y - H(farm.x + 5, farm.z)) < 0.85) {
            prop('field-barn', farm.x, farm.y - 0.18, farm.z, 1, 1, 1, '#ffffff', yaw + rand() * 0.7)
          }
          for (let j = 0; j < 6; j++) {
            const p = point(side, 8 + 14 * rand(), j * 4 - 10)
            if (clear(p.x, p.z, 6.5)) prop('sheep', p.x, p.y, p.z, 1.11, 1.11, 1.11, '#ffffff', rand() * 6)
          }
        }
      }
      if (byBridge && x > -1628 && x <= -1624) {
        for (const [offset, along] of [[10, 0], [15, 5], [12, 12]]) {
          const p = point(1, offset, along)
          if (clear(p.x, p.z, 6.5)) prop('sheep', p.x, p.y, p.z, 1.2, 1.2, 1.2, '#ffffff', along * 1.6)
        }
      }
      if (byBridge && x > -1639 && x <= -1635) {
        const a = point(-1, 9.1)
        prop('ash', a.x, a.y, a.z, 1.44, 1.13, 1.39, '#929732', -Math.PI / 2)
      }
    }
  }
}
