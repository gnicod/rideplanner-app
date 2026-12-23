import type { OpenWorldApi } from './open-world-landscape'
import { hills, peak, ridges, type BackdropLayer } from './painted-backdrop'

export const FUJI: BackdropLayer[] = [
  { r: 12200, colour: '#6476a4', haze: 0.21, snow: 1790, height(a) {
    const cone = peak(a, 0.19, 0.6, 2880, 1.4)
    return Math.max(hills(a, 380, 420, 13, 8), Math.min(2630, cone) + ridges(a, 15, 105, 50, 23))
  } },
  { r: 8100, colour: '#40736a', haze: 0.26, height: a => hills(a, 180, 400, 18, 3) },
]

// The lake gate stands in shallow water. Timber posts extend into the bed,
// and the dark cap curves up at both ends of the vermilion lintel.
function torii({ prop, H }: TileApi, x: number, z: number, y: number, yaw: number) {
  const box = (u: number, v: number, width: number, height: number, depth: number, ink: string, lean = 0) =>
    prop('box', x + u * Math.cos(yaw), y + v, z - u * Math.sin(yaw), width, height, depth, ink, yaw, lean)
  const red = '#d33820'
  const slate = '#282d3e'
  for (const sign of [-1, 1]) {
    const floor = Math.min(y - 1, H(x + sign * 4 * Math.cos(yaw), z - sign * 4 * Math.sin(yaw)) - 1)
    box(4 * sign, (10 + floor - y) / 2, 0.86, 10 + y - floor, 0.9, red)
    box(4 * sign, 0.52, 1.05, 1.5, 1.02, slate)
    box(5.9 * sign, 10.1, 3, 0.69, 1, red, sign * 0.12)
    box(5.9 * sign, 10.62, 3.3, 0.38, 1.32, slate, sign * 0.12)
  }
  box(0, 7.8, 11.7, 0.55, 0.58, red)
  box(0, 9.95, 9, 0.72, 1, red)
  box(0, 10.49, 9, 0.39, 1.32, slate)
  box(0, 8.86, 1.25, 1.85, 0.7, slate)
  box(0, 8.86, 0.91, 1.43, 0.72, '#b88739')
}

type TileApi = Pick<OpenWorldApi, 'prop' | 'rand' | 'H' | 'w'>

export function expeditionTile(x0: number, z0: number, size: number, api: TileApi) {
  const { prop, rand, H, w } = api
  const onTile = (x: number, z: number) => x >= x0 && x < x0 + size && z >= z0 && z < z0 + size
  if (w.def.id === 'japan') {
    if (onTile(-3260, 2160)) torii(api, -3260, 2160, 830, 0.72)
    if (onTile(-3390, 1976)) torii(api, -3390, 1976, H(-3390, 1976), 1.23)
    for (let i = 0; i < 6; i++) {
      const x = x0 + size * rand()
      const z = z0 + size * rand()
      if (H(x, z) < 823) prop('sailboat', x, 830, z, 1, 1, 1, '#fff0d1', rand() * 6)
    }
  }
  if (w.def.id === 'atlantic') {
    for (let i = 0; i < 5; i++) {
      const x = x0 + size * rand()
      const z = z0 + size * rand()
      if (z > 2930 && H(x, z) < -10) prop('sloop', x, 0, z, 1.3, 1.3, 1.3, '#fff6db', rand() * 6)
    }
  }
  if (w.def.id !== 'cappadocia') return
  const colours = ['#d74323', '#e7aa3a', '#498aa7', '#ae4966']
  for (let i = 0; i < 5; i++) {
    const x = x0 + rand() * size
    const z = z0 + rand() * size
    const k = 0.9 + rand() * 0.55
    prop('balloon', x, H(x, z) + 60 + rand() * 146, z, k, k, k, colours[i % 4], rand() * 6)
  }
  // Eroded spires with a darker cap, in clusters along the valley walls.
  for (let i = 0; i < 15; i++) {
    const cx = x0 + rand() * size
    const cz = z0 + rand() * size
    for (let j = 0; j < 5; j++) {
      const x = cx + j * 13
      const z = cz + rand() * 16
      if (w.roadNear(x, z).d < 21) continue
      const y = H(x, z)
      const h = 11 + rand() * 23
      prop('boulder', x, y - 2, z, 8, h, 7, '#ecb073', 0)
      prop('basalt', x, y + h * 0.68 - 2, z, 5, 6, 4, '#a46042', rand() * 6)
    }
  }
}
