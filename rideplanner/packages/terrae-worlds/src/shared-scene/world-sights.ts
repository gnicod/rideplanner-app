import { crossingSight } from './crossing-kit'
import { isCrossing } from '../shared/open-world/worlds/crossings'
import { isHorizon } from '../shared/open-world/worlds/horizons'
import { horizonSight } from './horizon-kit'
import { latitudeSight } from './latitude-sights'
import { journeySight } from './journey-kit'
import { districtLake, districtWaterAt } from '../shared/open-world/worlds/districts'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { seeded } from '@terrae/engine/scene-kit'
import { besideWall } from './great-wall'
import type { OpenWorldApi, OpenWorldShape as Shape } from './open-world-landscape'
import type { Spring } from './geothermal'
import type { Sight } from './sight-plan'

type SiteApi = Pick<OpenWorldApi, 'w' | 'H' | 'prop'>
const WHITE = '#ffffff'
const PAINT = ['#d45234', '#efa03b', '#efbe53', '#f1d5a4', '#d65746']
const SPIRES = ['sandstone-needle', 'hoodoo', 'sandstone-fin', 'sandstone-needle', 'sandstone-fin'] as const
const LEAVES = ['#375936', '#af451c', '#d58a27', '#bd281c', '#6b7b2c']

// Pool rims and steam need the same centre even across a tile seam.
export function sightSprings(sight: Sight, { w, H }: Pick<SiteApi, 'w' | 'H'>): Spring[] {
  if (sight.kind !== 'springs' && !((sight.kind === 'retreat' || sight.kind === 'crossing') && w.def.id === 'iceland')) return []
  const t = w.roads.get(sight.road)!.track
  const sites: Spring[] = []
  for (const u of [-34, 0, 29]) {
    const s = sight.s + u
    const p = trackAt(t, s)
    const [dx, dz] = tangentAt(t, s)
    const x = p.x + dz * sight.side * 19
    const z = p.z - dx * sight.side * 19
    if (w.roadNear(x, z).d > 16 && H(x, z) > districtWaterAt(w.def, x, z) + .6) {
      sites.push([x, z, 9, 7, u === 0 ? 44 : 24])
    }
  }
  return sites
}

// Reserve both approaches. A neighbouring tile may own the village, so
// filter by position before the normal tree batches are flushed.
const SCATTER = new Set<Shape>(['canopy', 'boulder', 'pine', 'beech', 'oak', 'oak-far', 'olive', 'parasol',
  'holm-oak', 'fir', 'forest-fir', 'silver-fir', 'cypress', 'larch', 'wind-larch', 'agave', 'gneiss'])

export function clearApproaches(sites: Sight[], prop: SiteApi['prop'], tile = false): SiteApi['prop'] {
  if (!sites.length) return prop
  return (k, x, y, z, sx, sy, sz, ink, yaw, lean) => {
    // Keep multi-part settlements, docks and geology in the tile kit
    // intact. Roadside scatter also includes buildings with foundations.
    if ((!tile || SCATTER.has(k) || sites.some(s => s.kind === 'latitude')) && k !== 'flower-drift' && k !== 'wildflowers' && k !== 'meadow' && k !== 'heath'
      && sites.some(s => s.kind !== 'vista' && (s.x-x)**2 + (s.z-z)**2 < 100**2)) return
    prop(k, x, y, z, sx, sy, sz, ink, yaw, lean)
  }
}

// Footprints for Blender buildings with shallow or open foundations.
// A plinth fills the slope under the walls without burying the door.
const BASES: Partial<Record<Shape, [number, number]>> = {
  monastery: [26,16], 'casa-tall': [8.6,8.6], casa: [9.4, 8.5], 'casa-red': [8.6, 8.6], cottage: [9.3, 7.28], barn: [10.26, 7.93],
  windmill: [5, 5], faro: [4.1, 4.1], windpump: [3.8, 3.2], 'station-house': [11.7, 9.5],
  'rain-tank': [4.5, 4.5], 'field-barn': [9.1, 6.1], 'alpage-chapel': [11, 6.45],
  'aiguilles-refuge': [16, 10.1], chalet: [9.7, 8.53], bastide: [12.73, 9.81], casa_torre: [6, 5.9],
}

export function buildSight(sight: Sight, { w, H, prop }: SiteApi) {
  if (isCrossing(w.def.id)) {
    crossingSight(w.def.id,sight,{w,H,prop})
    for (const [x,z,rx,rz] of sightSprings(sight,{w,H})) prop('spring-pool',x,H(x,z),z,rx,1,rz,WHITE)
    return
  }
  if (isHorizon(w.def.id)) return horizonSight(w.def.id,sight,{w,H,prop})
  if (sight.kind === 'latitude') return latitudeSight(sight,{ w,H,prop })
  if (sight.kind === 'journey') return journeySight(sight, { w,H,prop })
  const { kind, road, s, side } = sight
  const rand = seeded(sight.seed)
  const id = w.def.id
  const china = id === 'china'
  const desert = id === 'utah'
  const tuscan = id === 'tuscany'
  const mexican = id === 'mexico'
  const rockies = id === 'rockies'
  const spanish = id === 'asturias'
  const ice = id === 'iceland'
  const water = districtWaterAt(w.def, sight.x, sight.z)
  const t = w.roads.get(road)!.track
  const centre = trackAt(t, s)
  const [tx, tz] = tangentAt(t, s)
  const cross = Math.atan2(-tz, tx) + Math.PI / 2
  // Follow the actual bend rather than projecting a straight street into
  // a hairpin. Every footprint also checks the neighbouring roads.
  function at(along: number, offset: number) {
    const p = trackAt(t, s + along)
    const [dx, dz] = tangentAt(t, s + along)
    const x = p.x - dz * offset
    const z = p.z + dx * offset
    return { x, z, y: H(x, z), lane: p.y, yaw: Math.atan2(-dz, dx) }
  }
  type Location = ReturnType<typeof at>
  const clear = (p: Location, radius: number) => p.y > districtWaterAt(w.def, p.x, p.z) + .6 && w.roadNear(p.x, p.z).d > radius + 4.65
    && !(china && besideWall(p.x, p.z))
  const footprints: { x: number; z: number; r: number }[] = []
  function vacant(p: Location, r: number) {
    return clear(p, r) && !footprints.some(q => (p.x-q.x)**2 + (p.z-q.z)**2 < (r+q.r)**2)
  }
  function place(shape: Shape, u: number, v: number, radius: number, scale = 1, ink = WHITE, rotation = 0) {
    const p = at(u, v)
    const r = radius * scale
    if (!vacant(p, r) || Math.abs(p.y - p.lane) > 15) return false
    const a = r * .66
    const heights = [H(p.x+a, p.z), H(p.x-a, p.z), H(p.x, p.z+a), H(p.x, p.z-a)]
    if (Math.max(...heights) - Math.min(...heights) > 5.2 || Math.min(...heights) < water) return false
    footprints.push({ x: p.x, z: p.z, r })
    const yaw = p.yaw + rotation + (v < 0 ? Math.PI : 0)
    const y = p.y + Math.min(1.35, (Math.max(...heights) - p.y) * .75) - .24
    const base = BASES[shape]
    if (base) prop('box', p.x, y - 2.98, p.z, base[0]*scale, 6, base[1]*scale, '#887a65', yaw)
    prop(shape, p.x, y, p.z, scale, scale, scale, ink, yaw)
    return true
  }
  // Try the chosen bank first. Swap banks on steep cuts and at the
  // water's edge instead of perching a building on a sheer slope.
  function focus(shape: Shape, radius: number, scale: number, u = 0, sign = side) {
    for (const shift of [0, -18, 18, -36, 36, -52, 52]) for (const edge of [sign, -sign]) {
      const d = Math.max(14, radius * scale + 6.7)
      if (place(shape, u + shift, edge*d, radius, scale)) return true
    }
    // A smaller building tucked close to the verge fits a steep pass.
    for (const shift of [0, -32, 32, -60, 60]) for (const edge of [sign, -sign]) {
      const k = .72 * scale
      if (place(shape, u + shift, edge*(k * radius + 5.7), radius, k)) return true
    }
    return false
  }
  function tree(shape: Shape, u: number, v: number, k: number, ink: string) {
    const p = at(u, v)
    const r = (shape === 'cypress' ? 1.3 : shape === 'silver-fir' ? 4.3 : 4.7) * k
    if (vacant(p, r)) prop(shape, p.x, p.y - .38, p.z, k, k, k, ink, rand()*6)
  }
  function rocks(count: number, size: number, ink: string, both = false) {
    for (let j = 0; j < count; j++) {
      const k = size * (.35 + rand() * .86)
      const p = at((j / count - .5) * 144, side * (both && j % 2 ? -1 : 1) * (8 + 1.55*k + 15 * rand()))
      if (vacant(p, k * 1.45)) prop('crag', p.x, p.y - .18*k, p.z, k, k * (.9 + 1.64 * rand()), k, ink, rand()*6)
    }
  }
  function street(shape: Shape, radius: number, start: number, end: number, spacing: number, edge = 0, setback = 0) {
    for (let u = start; u <= end; u += spacing) for (const sign of [-1, 1]) {
      if (edge && sign !== edge) continue
      const k = .85 + rand()*.28
      const paint = mexican ? PAINT[Math.floor(rand()*5)] : '#fff1d2'
      place(shape, u + rand()*3, sign * (radius + 5.5 + rand()*2.9 + setback), radius, k, paint, (rand()-.5)*.24)
    }
  }
  function procession() {
    for (let u = -84; u <= 84; u += 14) for (const edge of [-1, 1]) {
      if (!u) continue
      const p = at(u, edge * 6.48)
      if (clear(p, 1.38)) prop('lantern-post', p.x, p.y, p.z, .96, .96, .96, WHITE, p.yaw)
    }
  }
  function grove(n: number) {
    for (let j = 0; j < n; j++) {
      const u = (rand() - .5) * 177
      const v = (9 + rand() * 43) * (j % 2 ? 1 : -1)
      const k = .85 + rand() * .89
      if (china) tree(j % 3 ? 'beech' : 'pine', u, v, k, LEAVES[j % 5])
      else if (tuscan || mexican) tree('holm-oak', u, v, k, '#596e29')
      else if (spanish) tree('oak', u, v, k, '#537733')
      else if (rockies && (kind === 'gold' || j % 4 === 0)) tree('wind-larch', u, v, k, '#e58e1d')
      else tree(j % 3 ? 'fir' : 'silver-fir', u, v, k, '#285940')
    }
  }
  function arch(shape: Shape, scale = 1) {
    prop(shape, centre.x, centre.y, centre.z, scale, scale, scale, WHITE, cross)
  }
  // Let the spans disappear into rock on either bank even on the
  // valley floor. Leave the central opening clear on the inside of bends.
  function abutments(half: number, colour: string) {
    for (const sign of [-1, 1]) for (let j = -2; j <= 2; j++) {
      const along = j * 12
      const offset = sign * (half + Math.abs(j) * 2.4)
      const x = centre.x + tx * along - tz * offset
      const z = centre.z + tz * along + tx * offset
      const y = H(x, z)
      const r = 15 + rand() * 3
      if (w.roadNear(x, z).d < r * 1.32 + 5 || y > centre.y + 16) continue
      const h = Math.max(12, centre.y - y + 32 - Math.abs(j)*6)
      prop('crag', x, y - 2, z, r, h, r, colour, j)
      footprints.push({ x, z, r: r * .8 })
    }
  }
  function market() {
    for (const edge of [-1, 1]) for (let j = 0; j < 5; j++) {
      const u = edge * (13 + j * 7)
      const p = at(u, edge * 8.1)
      if (vacant(p, 2.7)) {
        const yaw = p.yaw + (edge > 0 ? Math.PI : 0)
        prop('stall', p.x, p.y, p.z, 1.2, 1.2, 1.2, PAINT[j], yaw)
        const visitor = at(u - 1.5, edge * 5.76)
        if (clear(visitor, .68)) prop('walker', visitor.x, visitor.y, visitor.z, 1, 1, 1, LEAVES[j], yaw)
      }
    }
  }

  function bamboo() {
    for (let j = 0; j < 118; j++) {
      const p = at(rand()*156-78, (j%2 ? 1 : -1) * (7.2 + rand()*19))
      if (!vacant(p, 1.5)) continue
      const k = rand()*5 + 6
      prop('box', p.x, p.y + k/2 - .24, p.z, .17, k, .17, '#6d7829', 0, .13 * (rand()-.5))
      prop('canopy', p.x, p.y + k - 1.2, p.z, 2.1, 2.34, 1.75, '#617626', j)
    }
  }
  function cascade(jungle: boolean) {
    if (jungle) {
      // Keep the drop visible along both approaches, framing it with palms.
      for (let j = 0; j < 56; j++) {
        const u = rand()*175-88
        if (j%2 && Math.abs(u) < 70) continue
        tree(j%3 ? 'tropical' : 'palm', u, (j%2 ? side : -side)*(14+rand()*22), 1.15+rand(), '#4a823f')
      }
    }
    // The drop and the pool share a transform. Try both sides of the
    // valley before settling on a smaller cliff in a tight bend.
    let found = false
    for (const edge of [side, -side]) {
      const p = at(0, edge * 53)
      if (!clear(p, 46) || p.y < centre.y - 29) continue
      const a = p.yaw + (edge > 0 ? Math.PI : 0)
      const base = H(p.x + Math.sin(a)*17, p.z + Math.cos(a)*17) - .85
      if (base < water - 2 || base > p.y + 13) continue
      for (const shape of ['sapins-cirque', 'sapins-falls'] as const) {
        prop(shape, p.x, base, p.z, .48, 1.34, .48, WHITE, a)
      }
      found = true
      break
    }
    if (!found) rocks(18, 21, '#706b6d')
  }
  function garlands() {
    for (let u = -66; u <= 66; u += 11) {
      const p = at(u, 0)
      prop('festival-lights', p.x, p.lane, p.z, 1, 1, 1, WHITE, p.yaw + Math.PI/2)
    }
  }
  function settlement() {
    if (china) {
      focus('pagoda', 11.5, 1.21, 28)
      focus('temple', 8.5, 1.34, -42, -side)
      street('tile-house', 8.4, -93, 92, 20)
      street('tile-house', 8.4, -86, 90, 21, side, 21)
      garlands()
      procession()
      market()
    } else if (mexican) {
      focus('mission', 13.7, 1.16)
      street('casa-tall', 7.6, -80, 84, 19)
      for (let u = -60; u <= 60; u += 15) {
        const p = at(u, 0)
        prop('banners', p.x, p.lane, p.z, 1, 1, 1, WHITE, p.yaw + Math.PI/2)
      }
      market()
    } else if (spanish) {
      focus('alpage-chapel', 7.7, 1.58)
      street('horreo', 4.7, -68, 76, 17, side)
      street('field-barn', 6.1, -56, 71, 18, -side)
      grove(29)
    } else if (tuscan) {
      arch('town-gate')
      focus('campanile', 5.2, 1.35, 44, -side)
      street('casa_torre', 4.8, -84, -28, 14)
      street('bastide', 8.5, 27, 85, 21)
      market()
    } else if (rockies) {
      // The lodge sits on the narrow, level shoulder of the forest road.
      focus('aiguilles-refuge', 10.3, .86)
      street('chalet', 6.9, -81, 87, 24, -side)
      grove(70)
    } else if (ice) {
      focus('red-chapel', 6.1, 1.29, -26)
      street('turf-home', 6, -72, 81, 19, -side)
      rocks(10, 5, '#464655')
    } else {
      focus('stave-church', 11.8, 1.18)
      street('cottage', 6.3, -82, 77, 20, -side)
      street('barn', 7, -74, 78, 20, side)
      grove(30)
    }
  }
  function mine() {
    focus('mine-head', 6.3, 1.27)
    focus('windpump', 3, 1.06, 47, -side)
    street('station-house', 8.6, -70, -15, 23, side)
    street('rain-tank', 3.5, 21, 71, 10, side)
    rocks(17, 8, '#b14c2b')
  }
  function quarry() {
    for (let j = -5; j <= 5; j++) for (let tier = 0; tier < 4; tier++) {
      const p = at(j*14,side*(21+tier*13))
      if (!clear(p,11)) continue
      const top = 7 + tier*8 + rand()*3
      prop('box', p.x, p.y + top/2 - 5, p.z, 14.4, top+10, 15, tier%2 ? '#c1c3ba' : '#f2e7d4', p.yaw)
    }
    for (let j = -10; j <= 10; j++) tree('cypress', j*8, -side*8.6, 1.14, '#375539')
  }
  function canyon() {
    for (const edge of [-1,1]) for (let j=-11;j<=11;j++) {
      const k = 7.1 + rand()*3.8
      const p = at(j*8,edge*(7+1.52*k))
      if (!clear(p,1.42*k)) continue
      prop('crag',p.x,p.y-3,p.z,k,18+rand()*22,k,desert ? '#ae4124' : '#918b79',j)
    }
    if (desert) prop('sandstone-arch', centre.x, centre.y-2, centre.z, .83, 1, 1, '#d4703c', cross)
    else arch('stone-span')
  }
  function suspension() {
    // Follow the curved shoulders. Cables and hangers share the same
    // endpoints, including where the grade changes between the two towers.
    for (const u of [-60, 60]) {
      const p = at(u,0)
      prop('suspension-tower',p.x,p.lane,p.z,1,1,1,WHITE,p.yaw + Math.PI/2)
    }
    for (const edge of [-1,1]) {
      const cable = (u: number) => {
        const p = at(u, edge*7.7)
        const h = Math.abs(u) < 60 ? 10 + 24*(u/60)**2 : 34 - .5*(Math.abs(u)-60)
        return { ...p, top: p.lane+h }
      }
      for (let u=-120;u<120;u+=6) {
        const a = cable(u), b = cable(u+6)
        const dx = b.x-a.x, dz = b.z-a.z, dy = b.top-a.top
        const yaw = Math.atan2(-dz,dx)
        prop('box',(a.x+b.x)/2,(a.top+b.top)/2,(a.z+b.z)/2,Math.hypot(dx,dz,dy)+.12,.33,.33,'#614033',yaw,Math.atan2(dy,Math.hypot(dx,dz)))
        prop('box',a.x,(a.top+a.lane-6)/2,a.z,.12,a.top-a.lane+6,.12,'#603f34')
        prop('box',a.x,a.top-.14,a.z,.54,.67,.54,'#bd4429',yaw)
        prop('box',a.x,a.lane+.12,a.z,.62,.86,.61,'#793328',yaw)
        const start = at(u, edge*4.92), end = at(u+6, edge*4.92)
        const length = Math.hypot(end.x-start.x, end.z-start.z)
        const tilt = Math.atan2(end.lane-start.lane, length)
        prop('box', (start.x+end.x)/2, (start.lane+end.lane)/2-.86, (start.z+end.z)/2,
          length+.25, 1.48, 3.8, '#80695d', Math.atan2(start.z-end.z, end.x-start.x), tilt)
        const rail = at(u,edge*5.7)
        prop('rail',rail.x,rail.lane-.11,rail.z,.8,1.17,1,'#a93723',rail.yaw)
      }
    }
  }

  switch (kind) {
    case 'harbour':
      if (desert) mine()
      else {
        const land = districtLake(w.def)!.hand
        // Leave the lake side open all the way through the harbour.
        const home = china ? 'tile-house' : rockies ? 'chalet' : ice ? 'turf-home'
          : tuscan ? 'bastide' : mexican ? 'casa-red' : spanish ? 'horreo' : 'cottage'
        const radius = china || tuscan ? 8.5 : spanish ? 4.7 : mexican ? 7.3 : 7
        street(home, radius, -94, 94, 21, land)
        if (china) {
          arch('paifang')
          procession()
          street('temple', 8.5, -71, 83, 57, land, 21)
        } else if (mexican) arch('banners')
        else if (tuscan) focus('campanile',5.2,1.35,56,land)
        else if (!ice) market()
      }
      break
    case 'retreat':
    case 'lanterns':
      if (desert) mine()
      else if (ice) {
        rocks(16, 8, '#524552')
        for (const [x, z, rx, rz] of sightSprings(sight, { w, H })) prop('spring-pool', x, H(x,z), z, rx, 1, rz, WHITE)
      } else settlement()
      break
    case 'summit':
      if (china) {
        arch('paifang')
        focus('temple', 8.5, 2.14, 14, -side)
        focus('pagoda', 11.5, 1.62, 37, side)
        street('temple', 8.5, -85, -22, 27)
        procession()
      } else if (rockies || ice) {
        focus('lookout', 6.25, 1.19)
        focus('aiguilles-refuge', 10.3, 1.33, 39, -side)
        rocks(21, 16, '#a7b5bf')
      } else if (mexican) {
        focus('pyramid', 31, 1.52, 18)
        for (let j = -7; j <= 7; j++) {
          tree('palm', j*13, -side*10, 1.15+rand()*.65, '#538337')
          tree('tropical', j*13, side*13, .8+rand()*.48, '#39692b')
        }
        street('round-temple', 18, -75, 96, 46, -side)
      } else if (desert) {
        arch('sandstone-arch')
        rocks(26, 19, '#bb552b', true)
      } else if (spanish) {
        focus('monastery', 23, 1.27)
        focus('alpage-chapel', 7.7, 1.64, 51, -side)
        street('field-barn', 6, -83, -30, 18)
      } else settlement()
      break
    case 'crossing':
      if (id === 'norway' || id === 'newzealand') suspension()
      else if (desert || spanish) canyon()
      else if (rockies) {
        arch('trestle')
        abutments(34, '#766f6a')
        grove(58)
      } else if (tuscan) quarry()
      else if (china) {
        arch('paifang')
        bamboo()
        grove(44)
        procession()
      } else if (ice) {
        for (const [x, z, rx, rz] of sightSprings(sight, { w, H })) prop('spring-pool', x, H(x,z), z, rx, 1, rz, WHITE)
        for (let i = 0; i < 13; i++) {
          const u = i * 13 - 78
          const p = at(u, 31 * side)
          if (!clear(p, 22)) continue
          const foot = Math.min(p.y, at(u, 26 * side).y, at(u-10, 26 * side).y, at(u+10, 26 * side).y)
          prop('lava-fan', p.x, foot - 1.8, p.z, 1.18, 2.5+rand()*1.8, 1.32, WHITE, p.yaw)
        }
      } else {
        cascade(true)
      }
      break
    case 'sunflowers':
      focus('windmill', 8.6, 1.24, 21, side)
      for (let u=-84;u<=84;u+=4) {
        for (let row=0; row<4; row++) {
          const p = at(u, -side*(7.4+row*2.7))
          if (vacant(p,2.1)) prop('sunflowers',p.x,p.y,p.z,1,.84+rand()*.41,1,WHITE,p.yaw)
        }
        if (u%12 === 0) tree('cypress',u,side*8.6,1.13,'#3f582b')
      }
      break
    case 'mine':
      mine()
      break
    case 'quarry':
      quarry()
      break
    case 'pyramid':
      focus('pyramid',31,1.09)
      street('round-temple',18,-65,86,42,-side)
      grove(21)
      break
    case 'vista':
      // Leave space for the original painted view. Pick out the verge
      // on both approaches with clustered flowers below the sightline.
      break
    case 'temple':
    case 'pagoda':
    case 'village':
    case 'gate':
      if (kind !== 'pagoda') arch('paifang')
      if (kind === 'gate') {
        for (const u of [-48, 48]) {
          const p = at(u, 0)
          prop('paifang', p.x, p.lane, p.z, 1, .87, 1, WHITE, p.yaw + Math.PI/2)
        }
      }
      if (kind === 'temple' || kind === 'pagoda') {
        focus('pagoda', 11.5, 1.09, 14)
        focus('temple', 8.5, 1.47, -15, -side)
        if (kind === 'temple') {
          street('tile-house', 8.4, -78, -42, 19)
          street('tile-house', 8.4, 43, 82, 19)
        } else {
          for (let u = -74; u <= 74; u += 9) {
            tree('pine', u, -side * 13.2, 1.34, '#2e4933')
            tree('beech', u, side * 13.2, 1.19, '#cc4214')
          }
        }
      } else {
        focus(kind === 'gate' ? 'pavilion' : 'temple', 9.6, 1.38, 29)
        street('tile-house', 8.4, -67, 74, 19, kind === 'gate' ? -side : 0)
        if (kind === 'village') {
          // A second row climbs the slope at the back of the street.
          street('tile-house', 8.4, -61, 71, 23, side, 20)
          market()
        }
      }
      procession()
      grove(kind === 'gate' ? 71 : 32)
      break
    case 'market':
      if (china) {
        arch('paifang')
        focus('pagoda', 11.5, .92, 48)
        street('tile-house', 8.4, -80, 77, 20)
        procession()
      } else {
        arch('banners')
        street('casa-red', 7, -79, 78, 17)
      }
      market()
      break
    case 'bamboo':
      focus('pavilion', 10.5, 1.18)
      bamboo()
      break
    case 'stave':
      focus('stave-church', 11.8, 1.17)
      street('cottage', 6.3, -75, 74, 20, -side)
      grove(32)
      break
    case 'wharf':
    case 'cottages':
    case 'beacon':
      if (kind === 'beacon') focus('faro', 10, 1.68)
      else if (kind === 'wharf') focus('stave-church', 11.8, 1.12)
      street(ice ? 'turf-home' : 'cottage', 6.3, -71, 72, 18, side)
      if (!ice && kind !== 'beacon') street('barn', 7, -54, 54, 20, -side)
      if (kind === 'cottages') grove(52)
      if (kind === 'beacon') rocks(12, 8, '#75717c')
      break
    case 'chapel':
    case 'turf':
      if (kind === 'chapel') focus('red-chapel', 6.1, 1.47)
      else rocks(14, 8, '#636473')
      street('turf-home', 6, -62, 66, 15, -side)
      street('turf-home', 6, 27, 73, 15, side)
      break
    case 'pasture':
    case 'dairy':
    case 'hillside':
      focus(ice ? 'turf-home' : spanish ? 'field-barn' : 'cottage', 6, 1.42)
      if (spanish) focus('horreo', 4.7, 1.24, 35, -side)
      if (kind === 'hillside') {
        street('field-barn', 6.1, -60, 71, 18, -side)
        street('horreo', 4.7, 20, 84, 18, side)
        grove(28)
      }
      street(ice ? 'turf-home' : spanish ? 'casa' : 'barn', 7.3, -74, -25, 16, side)
      for (let j = 0; j < 19; j++) {
        const p = at(rand()*126-63, -side*(8 + rand()*17))
        if (!vacant(p, 2.1) || Math.abs(H(p.x+1.6,p.z) - p.y) + Math.abs(H(p.x,p.z+1.6)-p.y) > .54) continue
        prop(spanish ? 'montbeliarde' : 'sheep', p.x, p.y, p.z, 1.28, 1.28, 1.28, WHITE, rand()*6)
      }
      break
    case 'hermitage':
      focus('alpage-chapel', 7.7, 1.34)
      street('field-barn', 5.9, -64, 69, 19, -side)
      grove(24)
      break
    case 'bridge':
      arch('stone-span')
      abutments(26.5, '#817f74')
      rocks(12, 12, '#938b7e')
      grove(21)
      break
    case 'trestle':
      arch('trestle')
      abutments(34, '#716969')
      rocks(14, 11, '#756764', true)
      grove(36)
      break
    case 'lookout':
    case 'lodge':
      focus(kind === 'lookout' ? 'lookout' : 'aiguilles-refuge', kind === 'lookout' ? 6.2 : 10.25, 1.38)
      street('chalet', 6.9, -78, 79, 24, side)
      grove(44)
      break
    case 'gold':
    case 'pine':
      focus(tuscan ? 'windmill' : 'chalet', 6.9, 1.33)
      grove(108)
      break
    case 'borgo':
    case 'castle':
      arch('town-gate')
      if (kind === 'castle') {
        for (const edge of [-1, 1]) {
          focus('castello', 5.1, 1.37, -37, edge)
          for (let u = 25; u <= 90; u += 7) tree('cypress', u, 8.1*edge, 1.18, '#495728')
        }
      } else market()
      focus('campanile', 5, 1.46, 60)
      street('bastide', 8.42, 27, 83, 20)
      street('casa_torre', 4.8, -82, -31, 16)
      break
    case 'abbey':
      if (!focus('stone-abbey', 7.8, 1.15)) focus('campanile', 5, 1.55)
      street('bastide', 8.5, -63, 76, 20, side)
      for (let u = -90; u < 91; u += 9) tree('cypress', u, -side * 8.3, 1 + .68*rand(), '#354f27')
      break
    case 'olives':
    case 'orchard':
    case 'mill':
    case 'vines':
    case 'hay':
    case 'poppies':
      focus(china ? 'tile-house' : mexican ? 'casa-red' : kind === 'mill' ? 'windmill' : 'bastide', 8.6, 1.27)
      for (let u = -81; u <= 81; u += 9) {
        if (tuscan && kind !== 'hay') tree('cypress', u, side * 8.6, .84 + .42*rand(), '#405724')
        for (let j = 0; j < 4; j++) {
          const v = -side * (11.4 + j*7.7)
          if (kind === 'hay') place('bale', u + rand()*5, v + rand()*3, 1.1, 1.34)
          else if (kind === 'vines' || kind === 'poppies') {
            const p = at(u, v)
            if (clear(p, 4)) prop(kind === 'vines' ? 'vine-bay' : 'flower-drift', p.x, p.y, p.z,
              kind === 'vines' ? 1.37 : 2.7, 1.44, 2.33, kind === 'vines' ? '#739437' : '#f94921', p.yaw)
          } else tree(china ? 'beech' : 'olive', u, v, .88 + .25*rand(), china ? '#e4981e' : '#758842')
        }
      }
      break

    case 'plaza':
    case 'fiesta':
      for (let u = -48; u <= 48; u += 16) {
        const p = trackAt(t, s + u)
        const [dx,dz] = tangentAt(t, s + u)
        prop('banners', p.x, p.y, p.z, 1, 1, 1, WHITE, Math.atan2(-dz, dx) + Math.PI/2)
      }
      focus('mission', 13.7, 1.12, 14)
      street('casa-red', 7.3, -73, 72, 18)
      for (let u = -70; u <= 70; u += 13) {
        const p = at(u, -side*8.15)
        if (vacant(p, 2.45)) prop('bougainvillea', p.x, p.y, p.z, 1.55, 1.52, 1.4, WHITE, p.yaw)
      }
      break
    case 'distillery':
      focus('kiln', 9.1, 1.3)
      street('rain-tank', 3.4, -52, -13, 9)
      street('casa', 7.3, 21, 78, 16, -side)
      break
    case 'ruins':
    case 'agaves':
    case 'terraces':
      if (china) {
        if (!focus('pavilion', 10.6, 1.36)) focus('tile-house', 8.4, .94)
        procession()
      }
      else if (kind === 'ruins') {
        focus('round-temple', 18, 1.12)
        focus('round-temple', 18, .72, 47)
        focus('round-temple', 18, .53, -41)
      } else if (kind === 'terraces') focus('hacienda', 14.7, 1.13)
      else {
        focus('windpump', 3.2, 1.24)
        street('casa-red', 7.3, 0, 62, 18, side)
      }
      for (let u = -75; u <= 75; u += 4) for (let j = 0; j < 5; j++) {
        const p = at(u, -side*(7.6 + j * 4))
        if (!vacant(p, 2.1)) continue
        if (china) prop('canopy', p.x, p.y - .26, p.z, 2.23, .95, 1.23, j % 3 ? '#597d30' : '#9a972f', p.yaw)
        else prop('agave', p.x, p.y, p.z, 1.34, 1.42, 1.34, WHITE, rand()*6)
      }
      break
    case 'observatory':
      focus('observatory', 8.5, 1.55)
      focus('observatory', 8.5, .76, 33)
      rocks(10, 7, '#c35027')
      break
    case 'ranch':
      focus('windpump', 3, 1.46)
      street('station-house', 8.56, -67, 68, 23, side)
      focus('rain-tank', 3.5, 1.36, 22, -side)
      for (let u = -77; u <= 75; u += 8) {
        const p = at(u, 6.64*side)
        if (clear(p, 1.5)) prop('rail', p.x, p.y - .14, p.z, 1, 1, 1, '#a35f35', p.yaw)
      }
      break
    case 'arch':
      prop('sandstone-arch', centre.x, centre.y - 2, centre.z, .83, 1, 1, '#c25428', cross)
      rocks(15, 13, '#ae4828', true)
      break
    case 'mesa':
    case 'hoodoo':
    case 'hoodoos':
    case 'balanced':
      for (let j = -6; j <= 6; j++) {
        const height = 1 - Math.abs(j) / 8
        const large = kind === 'mesa' || (kind === 'balanced' && !!j)
        const r = large ? 17 + rand()*16 : 1 + .68 * height
        const v = (kind === 'hoodoos' && j % 2 ? -side : side) * (r * (large ? 1.6 : 8) + 10 + rand()*9)
        const p = at(j * 13, v)
        if (!clear(p, r * (large ? 1.5 : 6))) continue
        const spire = j === 0 ? 'hoodoo' : SPIRES[(sight.seed + j + 6) % SPIRES.length]
        prop(large ? 'butte' : spire, p.x, p.y - 2, p.z, r, large ? r * (1.3 + height) : .59 + (j ? rand() : 1.6) * height, r, '#ad432a', j)
      }
      break
    case 'wash':
      rocks(18, 4, '#a04d33', true)
      for (let j = 0; j < 29; j++) tree('acacia', rand()*152-76, (j%2 ? 1 : -1)*(11+rand()*19), 1.32, '#7b8637')
      focus('windpump', 3, 1.35)
      break
    case 'lava':
    case 'basalt':
    case 'springs':
      for (let j = -16; j <= 16; j++) {
        const p = at(j * 3.48, side * (18 + 5.5*Math.cos(j*.58)))
        if (!clear(p, 6.6)) continue
        const h = (1 - Math.abs(j)/19) * (16 + 17*rand())
        if (kind === 'lava') prop('lava-fan', p.x, p.y, p.z, .56, h/9, .52, WHITE, p.yaw)
        else prop('basalt-column', p.x, p.y, p.z, 3.23, h, 3.84, '#413e4d', j)
      }
      if (kind === 'springs') {
        for (const [x, z, rx, rz] of sightSprings(sight, { w, H })) {
          prop('spring-pool', x, H(x, z), z, rx, 1, rz, WHITE)
        }
      }
      break
    case 'stones':
      for (let u = -68; u <= 68; u += 13) {
        const k = .74 + rand() * .82
        const p = at(u, side * (13 + rand()*9))
        if (clear(p, 4)) prop('crag', p.x, p.y - .81, p.z, 2.62, 8*k, 1.72, '#636473', rand()*6)
      }
      focus(ice ? 'turf-home' : 'cottage', 7, 1.25, 30, -side)
      break
    case 'jungle':
    case 'falls': {
      cascade(kind === 'jungle')
      break
    }
    case 'cliffs':
    case 'cut':
    case 'ridge':
      rocks(19, kind === 'cut' ? 12 : 21, ice ? '#494551' : desert ? '#ba502d' : '#797779', kind === 'cut')
      if (china) focus('pavilion', 10.5, 1.14, 24, -side)
      else if (!ice && !desert) grove(28)
      break
    default: {
      const unhandled: never = kind
      throw new Error('Unrecognised sight ' + unhandled)
    }
  }

  // Vary the long views between stops. One side stays open to the
  // mountains while the other alternates between colour and shade.
  if (kind !== 'vista') {
    for (const dir of [-1, 1]) {
      const bank = dir * side
      const start = dir * (151 + rand()*34)
      const colour = mexican ? '#9a69cc' : spanish ? '#aac94b' : LEAVES[sight.seed % LEAVES.length]
      for (let j = 0; j < 19; j++) {
        const u = start + dir * (5*j + rand()*4)
        if (s + u < 64 || s + u > t.total - 64) continue
        const v = bank * (10.4 + rand()*8 + 5*Math.sin(j/6))
        const size = .94 + .71*rand()
        if (tuscan) tree(j%4 ? 'cypress' : 'parasol', u, v, size, '#3a572c')
        else if (desert || ice) {
          const p = at(u, v)
          if (clear(p, 4.2)) {
            const h = size * (1.3 + Math.sin(j * .66))
            if (ice) prop('gneiss', p.x, p.y - .37, p.z, 3.58, h * 2.4, 2.56, '#5d5354', j)
            else prop('crag', p.x, p.y - .47, p.z, 3.12, h * 3.1, 2.71, '#c1522b', j)
          }
        } else if (china || mexican || spanish) {
          tree(spanish ? 'oak' : 'beech', u, v, size, j%4 ? colour : '#4c7427')
        } else if (rockies && j%3 && dir > 0) tree('wind-larch', u, v, size, '#dc9a1f')
        else tree('silver-fir', u, v, size, '#295645')
      }
    }
  }

  // Group flowers in drifts, with changing colour and gaps along the
  // approach. Small instances use the existing short-range wind batches.
  const ink = china ? '#ee8538' : ice ? '#b798fb' : tuscan ? '#ec4323' : mexican ? '#ef4393'
    : desert ? '#ffb81c' : spanish ? '#f5cb3a' : rockies ? '#b875df' : '#f069a0'
  for (let j = 0; j < 66; j++) {
    const u = (j%2 ? 1 : -1) * (60 + rand()*75)
    const p = at(u, (j%3 ? side : -side) * (5.92 + rand()*4.7))
    if (clear(p, .85)) prop('flower-drift', p.x, p.y, p.z, 1.15, 1.32 + rand()*.73, 1, ink, p.yaw)
  }
}
