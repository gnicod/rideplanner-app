import { seeded } from '@terrae/engine/scene-kit'
import type { Place } from './tour-roadside'
import type { Motif, tourSites } from './tour-sites'

interface Point {
  x: number
  y: number
  z: number
}
interface Parcel {
  stage?: keyof typeof tourSites
  start: number
  end: number
  motif: Motif
  altitude: number
  mountain: boolean
  coast: boolean
  surface: (s: number, d: number) => Point
  open: (s: number, d: number) => boolean
  place: Place<'drum'>
}

// A field boundary follows the triangles used to draw the ground. Seed it
// separately so changing the crop never moves a village or a roadside tree.
export function tourFields(parcel: Parcel) {
  const { stage, start, end, motif, altitude, mountain, coast, surface, open, place } = parcel
  if (stage) fieldPattern(stage, parcel)
  const rand = seeded(start + 7919 * motif.charCodeAt(0))
  const sign = coast || rand() < 0.5 ? 1 : -1
  const offset = 8 + rand() * 5
  const orchard = motif === 'orchard' || motif === 'cypress'
  const vines = motif === 'vineyard' || motif === 'lavender'
  const pasture = mountain || motif === 'pasture' || motif === 'chalet' || motif === 'pines'
  const stone = coast || motif === 'stone' || motif === 'fishing' || motif === 'terrace'
  const timber = pasture && !stone
  const origin = start + 14 + rand() * 35
  const step = timber ? 3.5 : 2.45
  const width = 45 + rand() * 65
  const bend = rand() * 6
  const edge = (u: number) => sign * (offset + 1.5 * Math.sin(bend + u / 23))
  for (let u = 0; u < width && origin + u + step < end; u += step) {
    const s = origin + u
    const d = edge(u)
    if (!open(s, d) || !open(s + step, edge(u + step))) continue
    const a = surface(s, d),
      b = surface(s + step, edge(u + step))
    const dx = b.x - a.x,
      dz = b.z - a.z,
      dy = b.y - a.y
    const span = Math.hypot(dx, dz)
    if (span < step * 0.6 || span > step * 1.6 || Math.abs(dy) > 0.38 * span) continue
    const yaw = -Math.atan2(dz, dx),
      lean = Math.atan2(dy, span)
    const length = Math.hypot(span, dy)
    const x = (a.x + b.x) / 2,
      y = (a.y + b.y) / 2,
      z = (a.z + b.z) / 2
    if (timber && y + altitude < 2070) {
      place('box', a.x, a.y + 0.48, a.z, 0.15, 1.3, 0.16, '#75513a', yaw)
      for (const h of [0.46, 0.91]) place('box', x, y + h, z, length + 0.12, 0.105, 0.09, '#ad8452', yaw, lean)
    } else if (stone || y + altitude >= 2070) {
      place('box', x, y + 0.26, z, length + 0.04, 0.86, 0.54, '#998777', yaw, lean)
      place('box', x, y + 0.7, z, length + 0.03, 0.17, 0.65, '#d7c6a9', yaw, lean)
      if (rand() < 0.43) place('rock', a.x, a.y + 0.33, a.z, 0.5, 0.5, 0.48, '#a6957f', yaw)
    } else {
      place('rock', x, y + 0.38, z, length * 0.8, 0.7 + rand() * 0.45, 0.85, rand() < 0.4 ? 1 : 2, yaw, lean)
    }
    if (rand() < 0.54 && y + altitude < 2070) {
      const p = surface(s, d - sign * 1.1)
      place('blooms', p.x, p.y - 0.04, p.z, 1.6, 0.64 + rand(), 1, '#ffffff', yaw)
    }
  }
  // Alternate a worked parcel with an open view in the rest of the sector.
  const centre = start + 175 + rand() * 79
  if (centre + 48 >= end || !open(centre, sign * 14)) return
  const farm = surface(centre, sign * 14)
  if (altitude + farm.y > 1980) return
  const usable = (s: number, d: number) => {
    if (!open(s, d)) return
    const p = surface(s, d)
    if (Math.abs(surface(s, d + sign * 2).y - p.y) < 0.64) return p
  }
  if (vines || orchard) {
    const pitch = vines ? 3 : 8
    for (let i = 0; i < 4; i++)
      for (let j = -4; j <= 4; j++) {
        const s = centre + j * pitch + i * 2,
          d = sign * (12 + i * pitch + j * 0.8)
        const p = usable(s, d)
        if (!p) continue
        if (vines) {
          place('box', p.x, p.y + 0.56, p.z, 0.115, 1.33, 0.115, '#735238')
          place('rock', p.x, p.y + 1.12, p.z, 1.92, 0.56, 0.67, i % 2 ? '#729337' : '#92ab39', -0.25 * sign)
        } else {
          const k = 0.48 + rand() * 0.16
          place(motif === 'cypress' ? 'olive' : 'broadleaf', p.x, p.y - 0.14, p.z, k, k, k, 1, rand() * 6)
        }
      }
  } else if (pasture || stone) {
    const sheep = stone || !mountain
    const bearing = rand() * 6
    for (let i = 0; i < (sheep ? 9 : 5); i++) {
      const p = usable(centre + rand() * 27, sign * (11 + rand() * 13))
      if (p) place(sheep ? 'sheep' : 'cow', p.x, p.y - 0.04, p.z, 1, 1, 1, '#ffffff', bearing + rand() * 1.9)
    }
  } else {
    // Round bales with a darker straw core and two binding bands.
    for (let i = 0; i < 8; i++) {
      const p = usable(centre - 34 + 10 * i, sign * (11 + rand() * 18))
      if (!p) continue
      const yaw = rand() * 0.8 - 0.4
      const roll = (diameter: number, width: number, offset: number, colour: string) =>
        place(
          'drum',
          p.x + Math.cos(yaw) * offset,
          p.y + 0.78,
          p.z - Math.sin(yaw) * offset,
          diameter,
          width,
          diameter,
          colour,
          yaw,
          Math.PI / 2,
        )
      roll(1.63, 1.5, 0, '#e1ac55')
      roll(1.19, 1.51, 0, '#c38b3f')
      for (const t of [-0.47, 0.47]) roll(1.65, 0.06, t, '#f8d984')
    }
  }
}

type Farming = 'walls' | 'bocage' | 'vines' | 'avenue' | 'shelter' | 'terraces'
const farms: Partial<Record<keyof typeof tourSites, Farming>> = {
  'gt-carlisle': 'walls',
  'gt-mersey': 'walls',
  'gt-cardiff': 'bocage',
  'gt-cherbourg': 'bocage',
  'gt-plumelec': 'bocage',
  'gt-angers': 'shelter',
  'gt-forge': 'bocage',
  'gt-valence': 'shelter',
  'gt-albi': 'shelter',
  'gt-libourne': 'vines',
  'gt-pau': 'bocage',
  'gt-peyrou': 'terraces',
  'gt-canova': 'avenue',
  'gt-koper': 'terraces',
  'gt-lanciano': 'terraces',
  'gt-napoli': 'terraces',
  'gt-norcia': 'shelter',
  'gt-mugello': 'avenue',
  'gt-veneto': 'vines',
  'gt-sacile': 'shelter',
  'gt-reggio': 'shelter',
  'gt-aprica': 'terraces',
  'gt-mende': 'walls',
}

// Run boundaries up the slope, across the rider's view. Every span follows
// two samples on the rendered terrain, including where the road bends.
// Use the existing sector batches and leave a gate between adjoining fields.
function fieldPattern(key: keyof typeof tourSites, { start, end, surface, open, place }: Parcel) {
  const farm = farms[key]
  if (!farm || end - start < 218) return
  const rand = seeded(start + key.length * 277)
  const origin = start + 52 + rand() * 39
  const direction = rand() < 0.5 ? 1 : -1
  const contour = farm === 'terraces'
  const hedge = farm === 'bocage'
  const vines = farm === 'vines'
  const trees = farm === 'avenue' || farm === 'shelter'
  const lines = trees ? 1 : contour ? 4 : vines ? 11 : 2
  for (let j = 0; j < lines; j++) {
    const pitch = contour ? 9 : vines ? 5.8 : 105
    const front = origin + (contour ? 0 : j * pitch)
    const lean = (vines ? 0.31 : 0.21 + rand() * 0.46) * direction
    const startD = contour ? 25 + pitch * j : trees ? 20 : 17 + rand() * 3
    const step = trees ? 8 : 6
    const length = trees ? 14 : contour ? 20 : vines ? 10 : 17
    let previous: Point | undefined
    for (let i = 0; i <= length; i++) {
      const u = i * step
      const d = startD + (contour ? 3 * Math.sin(u / 42) : u)
      const s = front + (contour ? u : u * lean)
      if (s <= start + 1 || s >= end - 1 || !open(s, d)) {
        previous = undefined
        continue
      }
      const p = surface(s, d)
      if (trees) {
        if (i === 6 || (i === 7 && farm === 'shelter')) continue
        const k = 0.95 + rand() * 0.39
        place(farm === 'avenue' ? 'cypress' : 'poplar', p.x, p.y - 0.4, p.z, k, k, k, 1, rand() * 6)
      } else if (previous) {
        const dx = p.x - previous.x,
          dz = p.z - previous.z,
          dy = p.y - previous.y
        const span = Math.hypot(dx, dz)
        if (span > 3 && span < 11 && Math.abs(dy) < span * (contour ? 0.75 : 0.53)) {
          const yaw = -Math.atan2(dz, dx),
            tilt = Math.atan2(dy, span)
          const x = (p.x + previous.x) / 2,
            y = (p.y + previous.y) / 2,
            z = (p.z + previous.z) / 2
          const length = Math.hypot(span, dy)
          if (vines || hedge) {
            const ink = vines ? (j % 3 ? '#5c792c' : '#798e36') : i % 4 ? '#435c30' : '#52692c'
            place(
              'rock',
              x,
              y + (hedge ? 0.61 : 1.04),
              z,
              length * 0.79,
              hedge ? 1.77 : 0.73,
              hedge ? 1.89 : 0.84,
              ink,
              yaw,
              tilt,
            )
            if (vines) place('box', p.x, p.y + 0.6, p.z, 0.12, 1.66, 0.12, '#745642', yaw)
          } else {
            const lift = contour ? 1.04 : 0.56
            place(
              'box',
              x,
              y + 0.24,
              z,
              length + 0.14,
              lift * 2,
              contour ? 1.04 : 0.77,
              contour ? '#a38467' : '#736d5e',
              yaw,
              tilt,
            )
            place(
              'box',
              x,
              y + lift + 0.31,
              z,
              length + 0.12,
              0.19,
              contour ? 1.14 : 0.89,
              contour ? '#d8c09c' : '#a8a495',
              yaw,
              tilt,
            )
          }
        }
      }
      previous = p
    }
  }
}
