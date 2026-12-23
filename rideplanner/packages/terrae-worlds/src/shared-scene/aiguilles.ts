import { canopyScale } from '@terrae/engine/simulation'
import { Color, MathUtils } from 'three'
import { tangentAt } from '@terrae/engine/simulation'
import { ridges } from './painted-backdrop'
import type { OpenWorldApi } from './open-world-landscape'
import type { WorldKit } from './open-world-kits'
import { bankDrift, type MeadowSite } from '@terrae/engine/scene-kit'
import { inTorrent } from './alpine-stream'

const { smoothstep } = MathUtils
const variation = (x: number, z: number) => Math.sin(x / 91 - z / 53) + .66 * Math.cos(z / 42 + x / 35)
const pasture = new Color('#718452')
const shade = new Color('#354f43')
const heath = new Color('#827e60')
const granite = new Color('#817d80')
const snow = new Color('#dce5ee')

// The short north face is colder than the exposed western pasture.
// Break up the tree line with fingers of larch and pockets of scree.
export function alpineBelt(x: number, z: number, y: number) {
  return y + variation(x, z) * 24 + 14 * Math.sin(x / 320) - 13 * Math.cos(z / 145)
}

export const alpineKit: WorldKit = {
  tarmac: '#5d5c65',
  sea: false,
  ground(x, z, y, slope, _w, out) {
    const h = alpineBelt(x, z, y)
    const v = variation(x, z)
    out.copy(pasture).lerp(shade, .68 * smoothstep(v, -.5, 1.65))
      .lerp(heath, smoothstep(h, 1360, 1520))
      .lerp(granite, Math.max(smoothstep(slope, .22, .58), smoothstep(h, 1480, 1615)))
      .lerp(snow, smoothstep(h, 1630, 1760) * (1 - smoothstep(slope, .55, 1)))
      .multiplyScalar(.91 + .095 * Math.sin(x / 37 + z / 28) + .055 * Math.cos(z / 13 - x / 23))
  },
  scatter(x0, z0, size, { prop, rand, H, w }) {
    for (let i = 0; i < 145; i++) {
      const cx = x0 + rand() * size, cz = z0 + rand() * size
      const stand = variation(cx, cz)
      const n = stand > -.12 ? 7 : 2
      for (let j = 0; j < n; j++) {
        const x = cx + (rand() - .5) * 62, z = cz + (rand() - .5) * 58
        if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size || inTorrent(x, z)) continue
        if (w.roadNear(x, z).d < 38) continue
        const y = H(x, z), h = alpineBelt(x, z, y)
        if (h > 1450 || stand < -.74) {
          if (j > 2 || h < 1340) continue
          const k = .8 + rand() ** 2 * 4.7
          prop('boulder', x, y - .22 * k, z, k * 1.3, k * .83, k, '#908787', rand() * 6)
        } else {
          const k = (.72 + rand() * .72) * (1 - .5 * smoothstep(h, 1350, 1480))
          const larch = rand() < .39
          prop(larch ? 'wind-larch' : 'fir', x, y - .36, z, k, k * (.9 + rand() * .44) * canopyScale(x, z), k,
            larch ? '#506d4b' : stand > .65 ? '#234844' : '#30574c', rand() * 6)
        }
      }
    }
  },
  place(p, { prop, foundation }) {
    const shape = p.kind === 'aiguilles' ? 'aiguilles' : 'snowrange'
    const k = Number(p.scale), yaw = Number(p.yaw ?? 0)
    prop(shape, p.x, foundation(shape, p.x, p.z, k, yaw) - 16, p.z, k, Number(p.rise ?? k), k, '#ffffff', yaw)
  },
  backdropBase: 1190,
  backdrop: [
    { r: 17000, colour: '#8fa6c3', haze: .42, relief: 'alpine', height: a => ridges(a, 2220, 2690, 17, 53), snow: 3190 },
    { r: 9400, colour: '#687e98', haze: .21, relief: 'alpine', height: a => ridges(a, 760, 1740, 15, 9), snow: 1920 },
  ],
}

export function alpineRoadside(x0: number, z0: number, size: number, { w, prop, rand, H }: Omit<OpenWorldApi, 'foundation'>, sites?: MeadowSite[]) {
  for (const { track: t, def } of w.roads.values()) {
    for (let i = 2; i < t.n - 2; i += 2) {
      const x = t.x[i], z = t.z[i], s = t.s[i]
      if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue
      const [tx, tz] = tangentAt(t, s)
      const yaw = Math.atan2(-tz, tx)
      const side = i % 4 ? -1 : 1
      const h = alpineBelt(x, z, t.y[i])
      const at = (offset: number, along = 0) => {
        const a = x - tz * offset + tx * along, b = z + tx * offset + tz * along
        return { x: a, z: b, y: H(a, b) }
      }
      const clear = (p: ReturnType<typeof at>, d: number) => !inTorrent(p.x, p.z) && w.roadNear(p.x, p.z).d > d
      const valley = def.id === 'valley'
      const crossing = valley && s > 467 && s < 802
      const farm = !valley && h < 1410 && (s + 155) % 1472 < 135
      const hamlet = valley && Math.abs(z - 1660) < 165 && Math.abs(x + 700) < 160
        || def.id === 'east' && Math.hypot(x - 4120, z + 950) < 102
        || def.id === 'west' && Math.hypot(x + 3350, z + 680) < 96
      const village = valley && s >= 805 && s <= 1045 || hamlet
      const refuge = def.id === 'pass' && t.total - s < 130 || def.id === 'ridge' && t.total - s < 140
      if (village || refuge) {
        const chapel = valley && i === 228
        const hut = refuge && Math.abs(t.total - s - 76) < 4
        if (chapel || hut || (village && i % 6 === 0)) {
          const p = at(side * (hut ? 18 : 15))
          if (clear(p, hut ? 16 : 12)) {
            const k = chapel || hut ? 1 : .83 + rand() * .33
            prop(hut ? 'aiguilles-refuge' : chapel ? 'alpage-chapel' : 'chalet', p.x, p.y - .28, p.z,
              k, k, k, '#ffffff', yaw + (side < 0 ? Math.PI : 0))
          }
        }
        if (i % 10 === 0 && (!refuge || t.total - s > 55)) {
          const p = at(side * 6.3)
          if (clear(p, 5.85)) prop('walker', p.x, p.y, p.z, 1, 1, 1, '#c25b39', yaw)
        }
        if (refuge || i % 6 !== 2) continue
      }
      if (sites && !village && !crossing && h < 1900) bankDrift(sites, s, side, '#a7adeb', at, clear)
      for (let j = 0; j < 3; j++) {
        const p = at(side * (6.6 + rand() * 4.7), rand() * 6 - 3)
        if (!clear(p, 6.25)) continue
        const k = .58 + rand() * .65
        const high = h > 1390 + rand() * 120
        if (high && j === 0) prop('gneiss', p.x, p.y - .12, p.z, k, k, k, '#999295', rand() * 6)
        else if (j === 1 && h < 1550) {
          // A run of gentians or buttercups follows the bank, with tufts
          // between colonies. Keep the tree and village seed sequence.
          const wet = Math.sin(s * .066 + 1.8 * side) + .6 * Math.sin(s * .129)
          const light = rand()
          if (wet < -.35) prop('meadow', p.x, p.y, p.z, k, k, k, '#859057', yaw + light)
          else {
            const ink = wet > .8 ? '#a999e4' : light < .7 ? '#f5bc50' : '#fdf2d2'
            prop('wildflowers', p.x, p.y, p.z, k, k, k, ink, yaw)
            const a = at(side * (6 + light * 1.65), light * 5 - 2)
            if (wet > .48 && clear(a, 5.85)) prop('wildflowers', a.x, a.y, a.z, 1, k * .91, 1, ink, yaw + 2.2)
          }
          // Reuse the meadow batch for irregular low tufts beside the
          // gravel. At full growth the innermost blade stays off the road.
          for (let q = 0; q < 3; q++) {
            const b = at(side * (5.55 + q * .83 + .45 * Math.sin(s * 2.3 + q)), (q - 1) * 1.43 + light * 1.1)
            if (clear(b, 5.42)) prop('meadow', b.x, b.y, b.z, 1.17, .85 + .42 * light, .96,
              q === 1 ? '#b49d58' : '#6e8746', yaw + q + light)
          }
        }
        else prop('meadow', p.x, p.y, p.z, k, k, k, high ? '#96895a' : '#7c914e', rand() * 6)
      }
      if (crossing) {
        if (s < 588 || s > 695) {
          const b = at(side * (10 + rand() * 5))
          if (clear(b, 9.5)) prop('wind-larch', b.x, b.y - .26, b.z, .9, .93 + rand() * .24, .9, '#526b42', yaw)
          const a = at(-side * 7.9)
          if (clear(a, 7.6)) prop('gneiss', a.x, a.y - .22, a.z, 1.65, 1.9, 1.65, '#988f89', yaw)
        }
        continue
      }
      if (village) {
        const p = at(-side * 8.8)
        if (clear(p, 8)) prop('wind-larch', p.x, p.y - .2, p.z, .82, 1, .82, '#698244', yaw)
        continue
      }
      if (farm) {
        const p = at(25)
        if ((s + 155) % 1472 < 8 && clear(p, 14) && Math.abs(p.y - t.y[i]) < 3)
          prop('chalet', p.x, p.y - .42, p.z, 1.3, 1.15, 1.3, '#ffffff', yaw)
        if (i % 6 === 0) {
          const b = at(12 + rand() * 9)
          if (clear(b, 9) && Math.abs(b.y - t.y[i]) < 1.4) prop('montbeliarde', b.x, b.y, b.z, 1.23, 1.23, 1.23, '#ffffff', rand() * 6)
        }
        continue
      }
      const bend = Math.abs(t.x[i + 2] + t.x[i - 2] - 2 * x) + Math.abs(t.z[i + 2] + t.z[i - 2] - 2 * z)
      if (h > 1400 || bend > .28) {
        // Leave the downhill sightline open at the hairpins.
        const uphill = at(16).y > at(-16).y ? 1 : -1
        const p = at(uphill * (10 + rand() * 10))
        const k = 1.3 + rand() ** 2 * 3.2
        if (clear(p, 5 + 1.5 * k)) prop('gneiss', p.x, p.y - .16 * k, p.z, k, k * 1.35, k, '#a0958a', yaw)
        if (i % 8 === 0) {
          const b = at(-uphill * 5.85)
          if (clear(b, 5.6)) prop('snow-pole', b.x, b.y, b.z, 1, 1, 1, '#ffffff', yaw)
        }
        continue
      }
      if (h > 1325 && i % 8 === 0) {
        const a = at(-side * 9.3)
        if (clear(a, 8.6)) prop('gneiss', a.x, a.y - .26, a.z, 2.2, 2.55, 2, '#aba192', yaw)
      }
      const grove = variation(x, z)
      if (grove > -.36) {
        for (let j = 0; j < 2; j++) {
          const p = at(side * (11.5 + j * 12 + rand() * 7), rand() * 9 - 4)
          if (!clear(p, 10.8)) continue
          const k = .74 + rand() * .54
          prop(j ? 'fir' : 'wind-larch', p.x, p.y - .4, p.z, k, k * (1 + rand() * .38), k, j ? '#30534a' : '#45684c', yaw + rand() * 5)
        }
        const b = at(side * (7.5 + rand() * 3.4))
        if (clear(b, 7)) prop('dwarf-pine', b.x, b.y - .1, b.z, 1.58, 1.8, 1.58, '#607447', yaw)
      } else if (h < 1360 && s % 560 < 136) {
        const p = at(6.6)
        if (clear(p, 6.35)) prop('rail', p.x, p.y - .08, p.z, 1.02, 1, 1, '#827255', yaw, Math.atan2(t.y[i + 1] - t.y[i - 1], 8))
        if (i % 6 === 0) {
          const b = at(14 + rand() * 14)
          if (clear(b, 9) && Math.abs(b.y - p.y) < 2) prop('montbeliarde', b.x, b.y, b.z, 1.14, 1.14, 1.14, '#ffffff', rand() * 6)
        }
      }
    }
  }
}
