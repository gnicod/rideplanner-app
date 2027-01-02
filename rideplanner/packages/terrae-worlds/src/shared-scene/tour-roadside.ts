import { frontages } from './village-frontages'
import { RoadsideSpace, supporterGroup } from './supporter-groups'
import { galleryShift } from '../../portet-profile'
import { MathUtils, type InstancedMesh } from 'three'
import type { supporterStance } from './spectator'
import { seeded } from '@terrae/engine/scene-kit'
import { tangentAt, type Track } from '@terrae/engine/simulation'
import type { ScenicStyle } from './scenic-landscape'
import type { Point } from './frontier-models'
import { flagHeight, flagStaff, plantFlag } from './tour-wind'
import type { fanArt } from './tour-paint'
import { masonry } from './highland-models'
import type { TourSite } from './tour-sites'

type Day = Extract<ScenicStyle, object>
type House =
  'cottage' | 'field-barn' | 'chalet' | 'locanda' | 'house' | 'casa-blue' | 'casa-red' | 'casa-tall' | 'bastide' | 'horreo'
type Plant = 'broadleaf' | 'cypress' | 'spruce' | 'olive' | 'poplar' | 'holm-oak' | 'gorse' | 'shrub' | 'blooms' | 'hedge'
export type RoadsideProp =
  | House
  | Plant
  | 'rock'
  | 'palm'
  | 'parasol'
  | 'tower'
  | 'campanile'
  | 'alpage-chapel'
  | 'box'
  | 'pot'
  | 'stall'
  | 'bench'
  | 'umbrella'
  | 'lamp'
  | 'rail'
  | 'fell-wall'
  | 'car'
  | 'van'
  | 'walker'
  | 'fan'
  | 'pennants'
  | 'cafe-front'
  | 'balcony-colours'
  | 'cafe-tables'
  | 'village-paving'
  | 'lavandin-far'
  | 'cow'
  | 'sheep'
export type Place<Extra extends string=never> = (
  shape: RoadsideProp | Extra,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  depth: number,
  ink: string | number,
  yaw?: number,
  lean?: number,
  shade?: number,
) => void

export { supporter } from './spectator'

// The wire and both ends of each pennant share the same sloping segment.
// The fourth point lifts the two faces of the fabric into a soft crease.
export function pennants(colours: readonly string[]) {
  const { block, shell, tri, finish } = masonry()
  for (const sign of [-1, 1]) block(0, -1.6, sign * 5.2, 0.095, 8.4, 0.095, '#584843')
  const sag = (z: number) => 5.97 + 0.03 * z * z
  const end = (z: number): Point[] => [
    [-0.022, sag(z), z],
    [0, sag(z) + 0.039, z],
    [0.022, sag(z), z],
    [0, sag(z) - 0.009, z],
  ]
  for (let i = 0; i < 17; i++) {
    const left = (10.4 * i) / 17 - 5.2,
      right = (10.4 * (i + 1)) / 17 - 5.2
    shell(end(left), end(right), '#4e3b38')
    const tie = (t: number): Point => [0, sag(left) * (1 - t) + sag(right) * t, left + (right - left) * t]
    const [x, y, z] = tie(0.5)
    const gust = Math.cos(i * 0.83)
    const tip: Point = [x + 0.16 + 0.14 * gust, y - 0.61 - 0.083 * Math.sin(i * 3.8), z + 0.11 * gust]
    const crease: Point = [0.044 + 0.095 * gust, y - 0.23, z - 0.061]
    const a = tie(0.046),
      b = tie(0.954)
    const ink = colours[i % colours.length]
    for (const [p, q] of [
      [a, b],
      [b, tip],
      [tip, a],
    ]) {
      tri(p, q, crease, ink)
      tri(q, p, crease, ink)
    }
  }
  return finish()
}

const shirts = ['#b5443d', '#dbb14b', '#33818a', '#f5eee3', '#c87149', '#354c76', '#743b52', '#53734f']
const walls = ['#fff0c9', '#ecd6b6', '#f4ac74', '#fff7ef', '#e59674']

interface Sidewalk {
  x: number
  y: number
  z: number
  length: number
  height: number
  width: number
  yaw: number
  pitch: number
}

// The village pavement is made of tilted box sections. Intersect the
// vertical through the feet with the same top faces used by the renderer.
// Work in horizontal metres, including the uphill shift of each top face.
export function pavementSection(box: Sidewalk) {
  const tx = Math.cos(box.yaw)
  const tz = -Math.sin(box.yaw)
  const cos = Math.cos(box.pitch)
  const sin = Math.sin(box.pitch)
  const top = box.y + box.height * .5 / cos
  return (x: number, z: number) => {
    const dx = x - box.x, dz = z - box.z
    const u = tx * dx + tz * dz
    if (Math.abs(u + sin * box.height * .5) > cos * box.length * .5) return
    if (Math.abs(tx * dz - tz * dx) > box.width * .5) return
    return top + u * sin / cos
  }
}

// Look up the actual top face at each shoe. A stage can double back over
// itself, so a nearby deck on another level must never move a spectator.
export function pavingIndex() {
  type Slab = {
    top: ReturnType<typeof pavementSection>
    nx: number
    nz: number
    edge: number
  }
  const tiles = new Map<number, Slab[]>()
  function key(x: number, z: number) {
    return x * 65536 + z
  }
  function add(box: Sidewalk) {
    const nx = Math.sin(box.yaw), nz = Math.cos(box.yaw)
    const slab = { top: pavementSection(box), nx, nz, edge: nx * box.x + nz * box.z + box.width / 2 }
    const r = Math.hypot(box.length, box.width, box.height) * .5
    for (let x = Math.floor((box.x - r) / 12); x <= (box.x + r) / 12; ++x) {
      for (let z = Math.floor((box.z - r) / 12); z <= (box.z + r) / 12; ++z) {
        const k = key(x, z)
        const list = tiles.get(k)
        if (list) list.push(slab)
        else tiles.set(k, [slab])
      }
    }
  }
  function at(x: number, y: number, z: number) {
    const list = tiles.get(key(Math.floor(x / 12), Math.floor(z / 12)))
    let hit: Slab | undefined, top = -Infinity
    if (list) for (const slab of list) {
      const h = slab.top(x, z)
      if (h !== undefined && h - y < .75 && y - h < .42 && h > top) {
        hit = slab
        top = h
      }
    }
    return hit
  }
  function settle(mesh: InstancedMesh, hand?: (x: number, z: number) => number) {
    if (!tiles.size) return
    const stance = mesh.geometry.userData.stance as ReturnType<typeof supporterStance> | undefined
    const m = mesh.instanceMatrix.array
    for (let i = 0; i < mesh.count * 16; i += 16) {
      const x = m[i + 12], y = m[i + 13], z = m[i + 14]
      if (!stance) {
        const ground = at(x, y, z)?.top(x, z)
        if (ground !== undefined) m[i + 13] = ground
        continue
      }
      const dx = stance.x * m[i] + stance.z * m[i + 8]
      const dz = stance.x * m[i + 2] + stance.z * m[i + 10]
      const sx = x - stance.toe * m[i + 8], sz = z - stance.toe * m[i + 10]
      const a = at(sx - dx, y, sz - dz), b = at(sx + dx, y, sz + dz)
      const slab = a ?? b
      if (!slab) continue
      let left = a?.top(sx - dx, sz - dz), right = b?.top(sx + dx, sz + dz)
      // Tuck overhanging toes onto the kerb. Never step into the race
      // lane or change the raised hand chosen from the Float32 position.
      const { nx, nz, edge } = slab
      const inset = edge - nx * sx - nz * sz - Math.abs(nx * dx + nz * dz)
      if (inset < .09 && inset > -.27) {
        const px = Math.fround(x - nx * (.09 - inset)), pz = Math.fround(z - nz * (.09 - inset))
        if (!hand || hand(x, z) === hand(px, pz)) {
          const u = sx + (px - x), v = sz + (pz - z)
          const l = at(u - dx, y, v - dz)?.top(u - dx, v - dz)
          const r = at(u + dx, y, v + dz)?.top(u + dx, v + dz)
          if (l !== undefined && r !== undefined) {
            left = l
            right = r
            m[i + 12] = px
            m[i + 14] = pz
          }
        }
      }
      // Fit the vertical component across the stance while preserving the
      // existing lean. Limit tilt at steps and favour the higher support.
      const rise = .18 * Math.abs(m[i + 5])
      const target = ((right ?? y) - (left ?? y)) * .5
      const slope = MathUtils.clamp((target - stance.z * m[i + 9]) / stance.x, -rise, rise)
      m[i + 1] = slope
      const half = slope * stance.x + m[i + 9] * stance.z
      m[i + 13] = Math.max((left ?? y) + half, (right ?? y) - half) + stance.toe * m[i + 9]
    }
  }
  function lay(place: Place, bank: number, colour: string, slab: Sidewalk) {
    // The stone lip (+Z) faces the road. Reversing the long axis also
    // reverses the pitch. Register exactly the slab that we draw.
    if (bank > 0) {
      slab.yaw += Math.PI
      slab.pitch = -slab.pitch
    }
    const { x, y, z, length, height, width, yaw, pitch } = slab
    place('village-paving', x, y, z, length, height, width, colour, yaw, pitch)
    add(slab)
  }
  return { add, settle, lay }
}

export function tourRoadside(
  day: Day,
  site: TourSite,
  track: Track,
  startLine: number,
  finish: number,
  sight: number,
  singleBank: boolean,
  side: (s: number, d: number) => { x: number; y: number; z: number },
  height: (s: number, d: number) => number,
  place: Place,
  variation: () => number,
  district?: (s:number)=>boolean,
  walks = pavingIndex(),
) {
  const gallery = finish + galleryShift(finish - startLine)
  const { biome, region } = day
  const { motif, flags } = site
  const city = biome === 'city'
  const mountain = biome === 'alps' || biome === 'dolomites' || biome === 'pyrenees' || region === 'faucille'
  const north = biome === 'scotland' || biome === 'dales' || biome === 'ardennes'
  const warm = ['catalunya', 'provence', 'tuscany'].includes(biome)
  const summit = [
    'gt-bobbio',
    'gt-sibillini',
    'gt-zoncolan',
    'gt-colombier',
    'gt-portet',
  ].includes(day.landmark)
  const mirrored = region === 'garraf'
  const seed = [...day.landmark].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 19)
  const rand = seeded(seed)
  const pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)]
  const tree: Plant = mountain
    ? 'spruce'
    : warm
      ? 'cypress'
      : north
        ? 'broadleaf'
        : biome === 'asturias'
          ? 'holm-oak'
          : 'poplar'
  const homes: House[] = mountain
    ? ['chalet', 'locanda', 'chalet']
    : north
      ? ['cottage', 'field-barn', 'cottage']
      : biome === 'jura'
        ? ['chalet', 'cottage', 'house']
        : biome === 'asturias'
          ? ['horreo', 'casa-red', 'casa-blue']
          : warm
            ? ['locanda', 'bastide', 'casa-red', 'house']
            : ['casa-tall', 'casa-blue', 'casa-red']
  // Vary the length, density and side of each settlement. Intervening sectors
  // have a farm or lookout. Keep a working forecourt around the main sight.
  const sectors = Array.from({ length: Math.ceil(track.total / 320) }, (_, i) => {
    const busy = i % (mountain ? 3 : 2) === seed % (mountain ? 3 : 2)
    const centre = i * 320 + 110 + rand() * 100
    const half = busy ? 47 + 39 * rand() : 18 + rand() * 12
    const sign = singleBank || rand() < 0.55 ? 1 : -1
    return { centre, half, sign, busy, both: !singleBank && busy && rand() > 0.27 }
  })
  function street(s: number, d: number) {
    if (city || Math.abs(d) > 36 || (singleBank && d < 0)) return 0
    const part = sectors[Math.floor(s / 320)]
    const main = part && (part.both || d * part.sign > 0) ? part.half - Math.abs(s - part.centre) : -40
    const plaza = 103 - Math.abs(s - sight)
    return MathUtils.smoothstep(Math.max(main, plaza), -18, 0) * (1 - MathUtils.smoothstep(Math.abs(d), 17, 36))
  }
  function yaw(s: number, d: number) {
    const [tx, tz] = tangentAt(track, s)
    return -Math.atan2(tz, tx) + (d * (mirrored ? -1 : 1) < 0 ? Math.PI : 0)
  }
  // Index only the pavements actually built. A designated town
  // sector may instead contain a bespoke plaza, a bridge or a turn.
  const space = new RoadsideSpace()
  function put(
    shape: RoadsideProp,
    s: number,
    d: number,
    scale = 1,
    ink: number | string = '#ffffff',
    rotation = 0,
    lift = 0,
    sy = scale,
  ) {
    const p = side(s, d)
    if (shape === 'fan' || shape === 'walker' || shape === 'lamp')
      space.occupy(s, mirrored ? -d : d)
    const base = height(s, d)
    const walk = (shape === 'fan' || shape === 'walker') && !city && Math.abs(s - sight) > 118
    const y = walk ? base : base + lift
    place(shape, p.x, y, p.z, scale, sy, scale, ink, yaw(s, d) + rotation)
  }
  function strip(
    s: number,
    d: number,
    length: number,
    w: number,
    h: number,
    ink: string,
    lift: number,
    shape: RoadsideProp = 'box',
  ) {
    const a = side(s - length / 2, d),
      b = side(s + length / 2, d)
    const width = Math.hypot(b.x - a.x, b.z - a.z)
    const ay = height(s - length / 2, d),
      by = height(s + length / 2, d)
    const x = (a.x + b.x) / 2, y = (ay + by) / 2 + lift, z = (a.z + b.z) / 2
    let yaw = -Math.atan2(b.z - a.z, b.x - a.x)
    let pitch = Math.atan2(by - ay, width)
    let span = width + .06
    if (shape === 'village-paving' && width > 0) {
      // Measure along the slope so uphill panels meet at the joint. Turn
      // the kerb (+Z) towards the centreline, including mirrored stages.
      span = Math.hypot(width, by - ay) + .06
      const road = side(s, 0)
      if ((road.x - x) * Math.sin(yaw) + (road.z - z) * Math.cos(yaw) < 0) {
        yaw += Math.PI
        pitch = -pitch
      }
      walks.add({ x, y, z, yaw, pitch, length: span, height: h, width: w })
    }
    place(shape, x, y, z, span / (shape === 'rail' ? 8 : 1), h, w, ink, yaw, pitch)
  }
  function fans(s: number, sign: number, count: number) {
    for (let i = 0; i < count; i++) {
      const along = s + i * 1.15 + 0.52 * rand()
      const paved = street(along, sign) > 0.6 && !(summit && Math.abs(along - sight) < 108)
      const water = singleBank && sign < 0 && region !== 'maresme'
      if (water && along > finish - 210) continue
      const d =
        sign * ((water ? 4.02 : along > finish - 210 ? 5.9 : city || paved ? 4.71 : 4.23) + (water ? 0.12 : 0.37) * rand())
      const scale = rand() < 0.12 ? 0.68 : 0.89 + rand() * 0.2
      const group = supporterGroup(along, sign, seed % 97)
      const free = !water && !city && day.landmark !== 'gt-sacre-coeur' && along < finish - 210
      const coord = mirrored ? -1 : 1
      const lane = free
        ? coord * space.lane(along, coord * d, group.setback * (paved ? .5 : .82), 4.23, (v) => Math.abs(v) <= 5.55)
        : d
      put(
        rand() < 0.58 ? 'fan' : 'walker',
        along,
        lane,
        scale,
        pick(shirts),
        sign * (mirrored ? -1 : 1) * (0.18 + rand() * 0.72 + group.turn),
        city || paved ? 0.19 : 0,
      )
    }
  }
  type Pennant = ReturnType<typeof fanArt>['pennant']
  function flag(s: number, sign: number, pennant?: Pennant) {
    const coord = mirrored ? -1 : 1
    const base = 5.16 * sign * coord
    const lane = city || day.landmark === 'gt-sacre-coeur'
      ? base
      : space.lane(s, base, 0, 4.5, (v) => Math.abs(v) < 5.95)
    space.occupy(s, lane)
    const d = coord * lane
    const p = side(s, d)
    const y = height(s, d)
    const a = yaw(s, d)
    const ink = flags[Math.abs(Math.floor(s / 19)) % flags.length]
    if (pennant) {
      // Reuse three of the old block shades for size, height and tilt.
      // Keep downstream scenery on the same seeded sequence.
      const size = .92 + variation() * .23
      const h = 3.94 + variation() * .49
      const lean = (variation() - .5) * .14
      const dir = sign * (mirrored ? -1 : 1)
      const staff = flagStaff(p.x, y, p.z, dir < 0 ? a - Math.PI : a, flagHeight(h, size, lean), lean)
      plantFlag(place, staff, size, true)
      pennant(staff, s, dir, size, ink, flags[1])
      return
    }
    // Offline scenes without the race canvas still use the prop batch.
    place('box', p.x, y + 1.94, p.z, 0.065, 4.35, 0.065, '#493f39', a)
    for (let j = 0; j < 5; j++) {
      const q = side(s, d + sign * (0.155 + j * 0.294))
      place('box', q.x, y + 3.55, q.z, 0.075, 1.12 - 0.206 * j, 0.31, j === 1 ? flags[1] : ink, a)
    }
  }
  function streetRow(centre: number, half: number, sign: number, busy: boolean) {
    for (let s = centre - half + 3; s < centre + half; s += 6) {
      strip(s, sign * 6.9, 6, 5.75, 0.28, north ? '#ada89b' : '#dcc3a2', -0.035, 'village-paving')
    }
    const market = busy && (motif === 'market' || rand() < 0.53)
    let n = 0
    for (let s = centre - half + 7; s < centre + half - 3; s += 13.7, n++) {
      if (Math.abs(s - sight) < 125) continue
      const d = sign * (12.4 + rand() * 1.7)
      const scale = 0.86 + rand() * 0.16
      const kind = pick(homes)
      const wall = pick(walls)
      const sy = scale * (0.92 + rand() * 0.31)
      put(kind, s, d, scale, wall, 0, -0.18, sy)
      // Use the building's own transform. Sampling the ground a second
      // time at the facade would detach the fittings on a hillside.
      if (busy && Object.hasOwn(frontages, kind)) {
        const front = frontages[kind as keyof typeof frontages]
        const balcony = 'rail' in front
        const occupied = market && n % 3 === 1
        const shop = !occupied && n % 4 !== 2 && (n === 0 || Math.cos(s * .92) < -.12)
        if (balcony ? Math.sin(s * .23) < .57 : shop) {
          const face = (balcony ? front.rail : front.wall) * scale
          const p = side(s, d)
          const angle = yaw(s, d)
          // Short cottages still need headroom beneath the projecting sign.
          const top = sy * front.top
          const y = height(s, d) - .18 + (balcony ? top : Math.max(3.43, top))
          // Do not advance the scenery random stream for a fitting.
          place(balcony ? 'balcony-colours' : 'cafe-front',
            p.x - Math.sin(angle) * face, y, p.z - Math.cos(angle) * face,
            scale, balcony ? scale : Math.min(scale, sy), scale, '#ffffff', angle, 0, 1)
        }
      }
      if (n % 3 === 0) put('lamp', s - 5, sign * 6, 0.87, '#ffffff', 0, 0.1)
      if (market && n % 3 === 1) {
        put('stall', s, sign * 6.8, 1, pick(flags), 0, 0.1)
        put('walker', s + 2.55, sign * 6.2, 1, pick(shirts), 0.55, 0.1)
      } else if (n % 4 === 2) {
        // Tuck the tables into the gap between houses, out from under
        // their eaves. Use the same two draws from the village seed.
        const scale = .87 + .12 * rand()
        const ink = pick(flags)
        const station = s + 5.7
        const lane = sign * 6.96
        const p = side(station, lane)
        const top = height(station, lane)
        const tint = ink === flags[1] ? '#ffebd4' : '#ffffff'
        place('cafe-tables', p.x, top, p.z, scale, scale, scale, tint, yaw(station, lane))
        space.occupy(station, mirrored ? -lane : lane)
      } else {
        put('pot', s + 2, sign * 7.7, 1.18, '#ffffff', 0, 0.1)
        put(tree, s + 6, sign * 8.15, 0.66, 1, rand() * 6)
      }
    }
    if (busy)
      put(
        mountain ? 'alpage-chapel' : north ? 'tower' : 'campanile',
        centre + half * 0.4,
        sign * 25,
        0.78,
        '#ffffff',
        0.1,
        -0.8,
      )
  }
  function countryside(s: number, sign: number) {
    for (let j = 0; j < 5; j++) {
      const t = s + j * 8
      const d = sign * (6.3 + rand() * 1.8)
      if (motif === 'fishing' && j === 2) {
        put('lamp', t, sign * 5.5, 0.9)
        put('walker', t + 3, sign * 5.7, 1, pick(shirts))
      } else if (motif === 'terrace') {
        for (const row of [9, 16, 23]) {
          strip(t, sign * row, 8, 0.58, 1.12, '#ba976a', 0.26)
          put('olive', t, sign * (row + 2.7), 0.68, 1, rand() * 6)
        }
      } else if (motif === 'lavender' || motif === 'vineyard') {
        for (const row of [9, 13, 17, 21]) {
          if (motif === 'lavender') put('lavandin-far', t, sign * row, 1.06, '#9375bf')
          else {
            put('hedge', t, sign * row, 0.95, 2, 0, 0, 0.68)
            put('hedge', t + 3.8, sign * row, 0.95, 1, 0, 0, 0.64)
          }
        }
      } else if (motif === 'pasture' || motif === 'stone' || mountain) {
        strip(t, sign * 5.7, 8, 1, 0.88, '#ffffff', 0, 'rail')
        if (!mountain && j % 2 === 0) put(north ? 'sheep' : 'cow', t, sign * (11 + rand() * 11), 1, '#ffffff', rand() * 6)
      } else if (motif === 'orchard' || motif === 'cypress') {
        for (const row of [9, 17, 25]) put(motif === 'orchard' ? 'broadleaf' : 'cypress', t, sign * row, 0.73, 1, rand() * 6)
      } else if (motif === 'pines' || motif === 'chalet') put('spruce', t, d, 0.88, 1, rand() * 6)
      else put(warm ? 'olive' : tree, t, d, 0.74, 2, rand() * 6)
      put(north ? 'gorse' : 'shrub', t + 2, d, 0.76, 1, rand() * 6)
      put('blooms', t, sign * 5.1, 1.45, '#ffffff', rand() * 6)
    }
  }
  function dress(start: number, end: number, occupied?: (s:number)=>boolean, pennant?: Pennant) {
    const { centre, half, sign, both, busy } = sectors[Math.floor(start / 320)]
    if (end < startLine - 240 || start > finish + 320) return
    // Hand-built blocks take over the street and keep the gate, stairs
    // and bends clear of procedural market stalls and spectators.
    const paris = day.landmark === 'gt-sacre-coeur'
    const peyrou = day.landmark === 'gt-peyrou'
    const reserved = (s:number) => day.landmark==='gt-chambord' ? s>finish-1290 :
      day.landmark==='gt-albi' ? s>sight-260 && s<sight+135 :
      day.landmark==='gt-portet' && s>gallery-1140 && s<gallery-875 ? true :
      paris ? s>sight-809 && s<sight+140 : Math.abs(s-sight)<(peyrou?345:146)
    if (!city && !occupied?.(centre) && !district?.(centre) && !reserved(centre) && Math.abs(centre - sight) > half + 150) {
      streetRow(centre, half, sign, busy)
      if (both) streetRow(centre, half, -sign, false)
      if (busy && Math.abs(centre - half + 3 - finish) > 215) put('pennants', centre - half + 3, 0)
      fans(centre - half + 7, sign, busy ? 10 : 4)
      if (busy) fans(centre + 9, -sign, 7)
    }
    for (let s = start + rand() * 23; s < end - 36; s += 53 + rand() * 39) {
      if (occupied?.(s) || reserved(s) || Math.abs(s - sight) < 80) continue
      const edge = rand() < 0.5 ? 1 : -1
      const inTown = city || district?.(s) || street(s, edge) > 0.5
      const count = inTown ? 6 + Math.floor(rand() * 7) : 3 + Math.floor(rand() * 5)
      fans(s, edge, count)
      if (inTown || mountain || rand() < 0.4) fans(s + 12, -edge, count - 1)
      if (rand() < 0.8) flag(s - 2, edge, pennant)
      if (city) {
        const d = edge * 8.95
        put('bench', s + 3, d, 1, '#ffffff', 0, 0.2)
        put('walker', s + 6, d, 1, pick(shirts), 1.2, 0.2)
        if (rand() < 0.55) {
          put('umbrella', s + 11, d, 1, pick(flags), 0, 0.2)
          put('pot', s + 13, d, 1.1, '#ffffff', 0, 0.2)
          put('walker', s + 10, d, 1, pick(shirts), -1.6, 0.2)
        } else put('stall', s + 11, d, 1, pick(flags), 0, 0.2)
      } else if (!street(s + 16, sign) && Math.abs(s - sight) > 142) countryside(s, sign)
    }
    if (city) {
      for (let s = start + 4; s < end; s += 15 + rand() * 12) {
        if (reserved(s)) continue
        const d = (rand() < 0.5 ? 1 : -1) * (6.6 + rand() * 3.1)
        put('walker', s, d, 1, pick(shirts), rand() * 5, 0.2)
        put('walker', s + 0.92, d, 0.85 + rand() * 0.21, pick(shirts), rand() * 5, 0.2)
      }
    }
    if (city && !reserved(centre) && Math.abs(centre - sight) > 90) put('pennants', centre, 0)
    if (!paris && !peyrou && day.landmark!=='gt-chambord' && sight >= start && sight < end) {
      for (const sign of [-1, 1]) {
        // Leave the foreground open around the sight. Groups gather on
        // the edge of the square and just beyond the race line.
        for (const offset of (sign < 0 ? [-92, -35, 18, 51] : [-75, -24, 30, 65]))
          fans(sight + offset, sign, summit ? 6 : 3 + Math.floor(rand() * 5))
        for (const offset of [-111, 47]) flag(sight + offset, sign, pennant)
      }
    }
  }
  return { street, dress, settle: walks.settle, space }
}
