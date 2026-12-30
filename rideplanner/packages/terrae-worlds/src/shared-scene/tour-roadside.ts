import { Color, Float32BufferAttribute, MathUtils } from 'three'
import { seeded } from '@terrae/engine/scene-kit'
import { tangentAt, type Track } from '@terrae/engine/simulation'
import type { ScenicStyle } from './scenic-landscape'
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
) => void

// White cloth takes the instance colour. Mark only the arms for animation.
export function supporter() {
  const { block, shell, finish } = masonry()
  const skin = '#cf885a'
  for (const sign of [-1, 1]) {
    const x = 0.112 * sign
    block(x, 0, -0.05, 0.155, 0.11, 0.33, '#f9ead1')
    block(x, 0.08, 0, 0.135, 0.72, 0.17, '#253249')
  }
  block(0, 0.73, 0, 0.36, 0.65, 0.25, '#ffffff', 1.26)
  block(0, 1.37, 0, 0.13, 0.11, 0.13, skin)
  block(0, 1.45, -0.03, 0.27, 0.29, 0.26, skin, 0.92)
  block(0, 1.565, -0.046, 0.286, 0.063, 0.28, '#25263b')
  block(0, 1.493, -0.161, 0.081, 0.025, 0.018, '#863834')
  block(0, 1.06, 0, .35, .074, .30, '#fff3d4')
  block(0, 1.66, -0.03, 0.3, 0.11, 0.29, '#ffffff', 0.8)
  block(0, 1.65, -0.19, 0.28, 0.035, 0.17, '#ffffff')
  for (const sign of [-1, 1]) {
    const row = (x: number, y: number, z: number): [number, number, number][] => [
      [x * sign - 0.061, y, z - 0.063],
      [x * sign + 0.061, y, z - 0.063],
      [x * sign + 0.061, y, z + 0.063],
      [x * sign - 0.061, y, z + 0.063],
    ]
    const elbow = row(0.39, 1.52, -0.07)
    shell(row(0.155, 1.22, 0), elbow, '#ffffff')
    shell(elbow, row(0.48, 1.84, -0.18), skin)
    block(0.48 * sign, 1.8, -0.18, 0.135, 0.17, 0.14, skin)
  }
  const geo = finish()
  const parts = new Float32Array(geo.attributes.position.count)
  // The sign marks animated arms. The magnitude tells the shader which
  // pigments can vary independently of the team's jersey colour.
  const armStart = parts.length - 2 * (8 + 8 + 12) * 3
  const { position, color } = geo.attributes
  const face = Math.fround(new Color(skin).r)
  for (let i = 0; i < parts.length; i++) {
    const arm = i >= armStart
    if (color.getX(i) === face) parts[i] = arm ? -2 : 2
    else if (arm) parts[i] = -1
    else if (color.getX(i) === 1 && position.getY(i) >= 1.64) parts[i] = 3
  }
  geo.setAttribute('aPart', new Float32BufferAttribute(parts, 1))
  return geo
}

// Hanging cloth, high enough for the finish structures and the TV van.
export function pennants(colours: readonly string[]) {
  const { block, tri, finish } = masonry()
  for (const sign of [-1, 1]) block(0, -1.6, sign * 5.2, 0.095, 8.4, 0.095, '#584843')
  for (let i = 0; i < 17; i++) {
    const z = (i - 8) * 0.61
    const y = 5.97 + 0.03 * z * z
    block(0, y, z, 0.044, 0.045, 0.64, '#4e3b38')
    const ink = colours[i % colours.length]
    for (const k of [-1, 1]) tri([0, y, z - 0.29 * k], [0, y, z + 0.29 * k], [0.09, y - 0.68, z], ink)
  }
  return finish()
}

const shirts = ['#b5443d', '#dbb14b', '#33818a', '#f5eee3', '#c87149', '#354c76', '#743b52', '#53734f']
const walls = ['#fff0c9', '#ecd6b6', '#f4ac74', '#fff7ef', '#e59674']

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
  district?: (s:number)=>boolean,
) {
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
    place(shape, p.x, height(s, d) + lift, p.z, scale, sy, scale, ink, yaw(s, d) + rotation)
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
    place(
      shape,
      (a.x + b.x) / 2,
      (ay + by) / 2 + lift,
      (a.z + b.z) / 2,
      (width + 0.06) / (shape === 'rail' ? 8 : 1),
      h,
      w,
      ink,
      -Math.atan2(b.z - a.z, b.x - a.x),
      Math.atan2(by - ay, width),
    )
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
      put(
        rand() < 0.58 ? 'fan' : 'walker',
        along,
        d,
        scale,
        pick(shirts),
        sign * (mirrored ? -1 : 1) * (0.18 + rand() * 0.72),
        city || paved ? 0.19 : 0,
      )
    }
  }
  function flag(s: number, sign: number) {
    const d = 5.16 * sign
    const p = side(s, d)
    const y = height(s, d)
    const a = yaw(s, d)
    place('box', p.x, y + 1.94, p.z, 0.065, 4.35, 0.065, '#493f39', a)
    // Local colours on a tapered race pennant, independent of national flags.
    const ink = flags[Math.floor(s / 19) % flags.length]
    for (let j = 0; j < 5; j++) {
      const q = side(s, d + sign * (0.155 + j * 0.294))
      place('box', q.x, y + 3.55, q.z, 0.075, 1.12 - 0.206 * j, 0.31, j === 1 ? flags[1] : ink, a)
    }
  }
  function streetRow(centre: number, half: number, sign: number, busy: boolean) {
    for (let s = centre - half + 3; s < centre + half; s += 6) {
      strip(s, sign * 6.9, 6, 5.75, 0.28, north ? '#ada89b' : '#dcc3a2', -0.035)
    }
    const market = busy && (motif === 'market' || rand() < 0.53)
    let n = 0
    for (let s = centre - half + 7; s < centre + half - 3; s += 13.7, n++) {
      if (Math.abs(s - sight) < 125) continue
      const d = sign * (12.4 + rand() * 1.7)
      const scale = 0.86 + rand() * 0.16
      const kind = pick(homes)
      put(kind, s, d, scale, pick(walls), 0, -0.18, scale * (0.92 + rand() * 0.31))
      if (n % 3 === 0) put('lamp', s - 5, sign * 6, 0.87, '#ffffff', 0, 0.1)
      if (market && n % 3 === 1) {
        put('stall', s, sign * 6.8, 1, pick(flags), 0, 0.1)
        put('walker', s + 2.55, sign * 6.2, 1, pick(shirts), 0.55, 0.1)
      } else if (n % 4 === 2) {
        put(rand() < 0.4 ? 'van' : 'car', s, sign * 6.9, 1, pick(flags), Math.PI / 2, 0.12)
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
  function dress(start: number, end: number, occupied?: (s:number)=>boolean) {
    const { centre, half, sign, both, busy } = sectors[Math.floor(start / 320)]
    if (end < startLine - 240 || start > finish + 320) return
    // Hand-built blocks take over the street and keep the gate, stairs
    // and bends clear of procedural market stalls and spectators.
    const paris = day.landmark === 'gt-sacre-coeur'
    const peyrou = day.landmark === 'gt-peyrou'
    const reserved = (s:number) => day.landmark==='gt-chambord' ? s>finish-1290 :
      day.landmark==='gt-albi' ? s>sight-260 && s<sight+135 :
      day.landmark==='gt-portet' && s>finish-1140 && s<finish-875 ? true :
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
      if (rand() < 0.8) flag(s - 2, edge)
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
        for (const offset of [-111, 47]) flag(sight + offset, sign)
      }
    }
  }
  return { street, dress }
}
