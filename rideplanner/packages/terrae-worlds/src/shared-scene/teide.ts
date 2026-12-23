import { MathUtils } from 'three'
import { tangentAt } from '@terrae/engine/simulation'
import type { OpenWorldApi } from './open-world-landscape'
import type { WorldKit } from './open-world-kits'
import { hills } from './painted-backdrop'
import { volcanicGround } from '@terrae/engine/scene-kit'

const pine = ['#456145', '#475a3d', '#486949', '#617341']
const needles = (rand: () => number) => pine[Math.floor(rand() * pine.length)]
const canopy = (x: number, z: number, y: number) => {
  const edge = (x < -3400 ? 287 : 201) + 15 * Math.sin(z / 143) + 9 * Math.sin(x / 88)
  return MathUtils.smoothstep(y, 65, 98) * (1 - MathUtils.smoothstep(y, edge - 25, edge + 21))
}

export const teideKit: WorldKit = {
  tarmac: '#565362',
  sea: true,
  ground(x, z, y, slope, _w, out) {
    volcanicGround(out, x, z, slope, canopy(x, z, y))
    if (y < 6) out.set('#403740')
    else if (y < 76) {
      const coast = 1 - MathUtils.smoothstep(y, 48, 76)
      out.r *= 1 - .53 * coast
      out.g *= 1 + .21 * coast
      out.b *= 1 + .17 * coast
    }
  },
  scatter(x0, z0, size, { w, prop, rand, H }) {
    for (let i = 0; i < 87; i++) {
      const cx = x0 + size * rand(), cz = z0 + size * rand()
      const grove = canopy(cx, cz, H(cx, cz)) > rand()
      if (!grove && rand() < .38) continue
      for (let j = 0; j < (grove ? 5 : 2); j++) {
        const x = cx + rand() * 74 - 37, z = cz + rand() * 58 - 29
        if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size || w.roadNear(x, z).d < 38) continue
        const y = H(x, z)
        if (y < 3) continue
        if (grove) {
          const k = .74 + rand() * .66
          prop('canary-pine', x, y - .2, z, k, k, k, needles(rand), rand() * 6.28)
        } else if (y < 66 && rand() < .72) {
          const k = .65 + rand() * .54
          prop('palm', x, y - .12, z, k, k, k, '#718047', rand() * 6.28)
        } else {
          const k = .5 + rand() ** 2 * 1.45
          prop('lava-wall', x, y - 1, z, k, k * (.18 + rand() * .5), k, '#ffffff', rand() * 6.28)
        }
      }
    }
  },
  place(p, { prop, foundation }) {
    if (p.kind === 'teide') {
      prop('teide', p.x, 170, p.z, 1, .82, 1, '#ffffff')
    } else if (p.kind === 'roque' || p.kind === 'izana' || p.kind === 'lava-beacon') {
      const k = Number(p.scale ?? 1), yaw = Number(p.yaw ?? 0)
      prop(p.kind, p.x, foundation(p.kind, p.x, p.z, k, yaw), p.z, k, k, k, '#ffffff', yaw)
    }
  },
  backdropBase: 0,
  backdrop: [
    { r: 14500, colour: '#746c88', haze: .41, height: a => Math.max(0, -Math.sin(a)) * hills(a, 480, 1090, 13, 7) },
    { r: 7800, colour: '#87564f', haze: .27, height: a => Math.max(0, -Math.sin(a)) * hills(a, 390, 610, 18, 19) },
  ],
}

export function teideRoadside(x0: number, z0: number, size: number, { w, prop, H, rand }: Omit<OpenWorldApi, 'foundation'>) {
  for (const { track: t, def } of w.roads.values()) {
    for (let i = 2; i < t.n - 2; i += 2) {
      const x = t.x[i], z = t.z[i], s = t.s[i]
      if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue
      const [tx, tz] = tangentAt(t, s)
      const yaw = Math.atan2(-tz, tx)
      const at = (d: number, u = 0) => ({ x: x - tz * d + tx * u, z: z + tx * d + tz * u })
      const clear = (p: { x: number; z: number }, r: number) => w.roadNear(p.x, p.z).d > r
      const forest = canopy(x, z, t.y[i])
      const plateau = t.y[i] > 193 && forest < .3
      const village = Math.hypot(x + 310, z - 1610) < 225 || Math.hypot(x + 4300, z + 480) < 136
      const overlook = def.id === 'link' && s < 1050
      for (const side of [-1, 1]) {
        if (village) {
          const face = yaw + (side < 0 ? Math.PI : 0)
          const house = at(side * (14.4 + rand() * 2))
          if (i % 4 === (side > 0 ? 0 : 2) && rand() < .79 && clear(house, 13)) {
            const kind = rand() < .4 ? 'casa-blue' : rand() < .65 ? 'casa' : 'casa-red'
            prop(kind, house.x, H(house.x, house.z) - .24, house.z, 1, .84 + rand() * .61, 1, '#fff3de', face)
            const vine = at(side * 10, 3.5)
            if (rand() < .38 && clear(vine, 8)) prop('bougainvillea', vine.x, H(vine.x, vine.z), vine.z, 1, 1, 1, '#ffffff', face)
          }
          const p = at(side * 8.6)
          if (clear(p, 8)) {
            const kind = rand() < .29 ? 'palm' : rand() < .24 ? 'stall' : 'pot'
            const ink = kind === 'palm' ? '#6d8438' : kind === 'pot' ? '#ffffff' : side > 0 ? '#a84e33' : '#238683'
            prop(kind, p.x, H(p.x, p.z) - .09, p.z, 1, 1, 1, ink, face)
          }
          continue
        }
        if (t.y[i] < 68 && rand() < .23 && !(side > 0 && x > 490 && x < 1660)) {
          const p = at(side * (10 + rand() * 18))
          const k = .72 + .62 * rand()
          if (clear(p, 9.5)) prop('palm', p.x, H(p.x, p.z) - .09, p.z, k, k, k, '#647b42', rand() * 6)
        } else if (forest > rand() * .91) {
          const p = at(side * (9 + rand() * 22), rand() * 6 - 3)
          const k = .81 + rand() * .49
          if (clear(p, 5 + k * 4.1)) prop('canary-pine', p.x, H(p.x, p.z) - .2, p.z, k, k, k, needles(rand), rand() * 6)
        } else if (i % 4 === 0 && (overlook ? side < 0 && Math.sin(s / 52) > -.54 : rand() < (plateau ? .15 : .045))) {
          // Keep the drop towards the cone open. Check the full cutting at bends and forks.
          const d = side * (overlook ? 14 : 16 + rand() * 17)
          const p = at(d)
          if ([-12, -6, 0, 6, 12].every(u => clear(at(d, u), 11))) {
            // Eroded ledges taper into the gaps in the sheer cuts.
            const fan = Math.sin(s / 26 + side) + Math.cos(x / 14) < .44
            const scale = .3 + rand() * (overlook ? .92 : .52)
            prop(fan ? 'lava-fan' : 'lava-wall', p.x, H(p.x, p.z) - .8, p.z, 1, scale, 1, '#ffffff', yaw + (fan && side < 0 ? 0 : Math.PI))
          }
        }
        const flowers = plateau && rand() < (overlook ? .36 : .16)
        for (let j = 0; j < (overlook ? 8 : 5); j++) {
          const p = at(side * (j === 0 ? 6.4 + rand() * 1.8 : 8 + rand() ** 1.5 * 29), rand() * 7 - 3.5)
          const kind = j === 0 && flowers ? 'tajinaste' : rand() < (overlook ? .37 : .47) ? 'aa-lava' : 'retama'
          const k = .65 + rand() ** 2 * (j && kind === 'aa-lava' ? 2.87 : 1.12)
          if (!clear(p, 4.85 + (kind === 'aa-lava' ? 1.56 : .83) * k)) continue
          prop(kind, p.x, H(p.x, p.z) - .07, p.z, k, k, k, '#ffffff', rand() * 6.28)
        }
      }
    }
  }
}
