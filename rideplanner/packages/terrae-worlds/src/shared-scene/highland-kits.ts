import { groundColour } from './ground-colour'
import { tangentAt } from '@terrae/engine/simulation'
import { WALL_RIDGES } from '../shared/open-world/worlds/highlands'
import { FRONTIER_RANGES } from './frontier-ranges'
import { besideWall } from './great-wall'
import { smoothstep, vnoise } from '@terrae/engine/scene-kit'
import type { OpenWorldApi, OpenWorldShape } from './open-world-landscape'
import type { WorldKit } from './open-world-kits'

type Region = 'asturias' | 'china' | 'mexico'
type Tile = Pick<OpenWorldApi, 'w' | 'prop' | 'H' | 'rand'>
const ochres = ['#b95628', '#ce832c', '#d04219', '#df9b32', '#668037', '#32614b']
const plaster = ['#ffc653', '#fff2ca', '#e7714a', '#f4cc98']

function mountainKit(id: Region): WorldKit {
  const picos = id === 'asturias'
  const wall = id === 'china'
  return {
    tarmac: picos ? '#464c62' : wall ? '#52566b' : '#63566a',
    sea: picos,
    waterClass: 'glacial-turquoise',
    lakeBounds: picos ? { x0: -3630, z0: 930, x1: 2750, z1: 2200 } : undefined,
    backdrop: FRONTIER_RANGES[id],
    backdropBase: picos ? 846 : wall ? 440 : 1200,
    ground(x, z, y, slope, w, out) {
      const field = vnoise(x / 133, z / 127)
      const brush = vnoise(x / 37, z / 42)
      const patch = .74 * field + brush * .26
      if (picos) {
        out.copy(groundColour('#76ab38')).lerp(groundColour('#215336'), smoothstep(-.35, .39, patch + slope * .24))
        const limestone = Math.max(smoothstep(.33, .85, slope + .31 * brush), smoothstep(1220, 1420, y + field * 136))
        out.lerp(groundColour(brush < 0 ? '#75727c' : '#b2ad9c'), limestone)
        if (y < 866) out.lerp(groundColour('#b5ad81'), 1 - smoothstep(w.def.waterLevel!, 866, y))
      } else if (wall) {
        const canopy = patch + .16 * Math.sin(y / 26 + x / 75)
        out.copy(groundColour('#254638')).lerp(groundColour('#78522d'), smoothstep(-.24, .38, canopy))
        if (brush > .05) out.lerp(groundColour('#ac3c1b'), Math.min(.72, brush))
        out.lerp(groundColour('#84706b'), smoothstep(.47, .98, slope + brush * .14))
      } else {
        const plot = Math.floor((x - z * .33) / 118) + Math.floor((z + .34 * x) / 79)
        out.copy(groundColour(plot % 3 ? '#ab5030' : '#c08e41')).lerp(groundColour('#547731'), smoothstep(-.22, .42, patch))
        out.lerp(groundColour('#785760'), smoothstep(.35, .9, slope))
      }
      out.multiplyScalar(.94 + .24 * brush + .12 * field)
    },
    scatter(x, z, size, api) {
      highlandTile(x, z, size, api)
    },
    place() {},
  }
}

export const HIGHLAND_KITS = {
  asturias: mountainKit('asturias'),
  china: mountainKit('china'),
  mexico: mountainKit('mexico'),
}

// Small settlements on the approaches to the second fork, far side
// of the perimeter and inland climbs. Keep the centre clear of trees.
const settlements = {
  asturias: [[-220, 2030], [-1150, 2230], [400, -2570], [-3070, -2760]],
  china: [[990, 1890], [2240, 1670], [-520, 2140], [3540, 1910], [-3600, 330], [140, -1210]],
  mexico: [[-340, 2225], [4100, 2250], [-3120, -3400], [2040, 2270], [470, -3550]],
}

// Plan a level foundation on the cut, with the stone base buried uphill.
function building({ prop, H }: Tile, name: OpenWorldShape, x: number, z: number, yaw: number, r: number, ink: string) {
  const y = H(x, z)
  prop('box', x, y - 3.26, z, 8.6 * r, 6, 8.3 * r, '#8e7561', yaw)
  prop(name, x, y - .27, z, r, r, r, ink, yaw)
}

// The Blender mesh has four deep stone supports. Keep the open space
// beneath the drying chamber visible even when the ground falls away.
function granary({ H, prop }: Tile, x: number, z: number, yaw: number, r: number) {
  prop('horreo', x, H(x, z) - .22, z, r, r, r, '#ffffff', yaw)
}

export function highlandTile(x0: number, z0: number, size: number, api: Tile) {
  const { w, prop, rand, H } = api
  const owns = (x: number, z: number) => x >= x0 && x < x0 + size && z >= z0 && z < z0 + size
  const picos = w.def.id === 'asturias'
  const wall = w.def.id === 'china'
  const mexico = w.def.id === 'mexico'
  const hamlets = settlements[picos ? 'asturias' : wall ? 'china' : 'mexico']
  for (const [x, z] of hamlets) {
    if (!owns(x, z) || w.roadNear(x, z).d < 26) continue
    const y = H(x, z)
    prop(picos ? 'alpage-chapel' : wall ? 'pavilion' : 'mission', x, y - .18, z,
      wall ? 1.64 : 1, wall ? 1.67 : 1, wall ? 1.64 : 1, '#ffffff', .46)
    for (const [dx, dz] of [[-48, -12], [-30, -6], [-22, 12], [25, 4], [41, 12], [56, 12], [44, -15]]) {
      const px = x + dx
      const pz = z + dz
      if (w.roadNear(px, pz).d < 19 || Math.abs(H(px, pz) - y) > 5) continue
      building(api, picos ? 'field-barn' : wall ? 'cottage' : 'casa-red', px, pz, -.26, 1.07,
        mexico ? plaster[Math.abs(dx) % 4] : '#ffe4be')
    }
  }
  if (picos) {
    // Traditional square hórreos have open spaces between the four feet.
    for (const [x, z, r, yaw] of [[-3266, 2130, 1.52, .45], [-3788, 2115, 1.12, .5],
      [-1410, 2275, 1.3, .7], [1830, 2155, 1.24, -.2], [181, -3400, 1.34, .4]]) {
      if (!owns(x, z) || w.roadNear(x, z).d < 12) continue
      granary(api, x, z, yaw, r)
    }
    for (const [x, z, k] of [[-3303, 2125, 1.58], [-3274, 2149, 1.27], [-3249, 2158, 1.03],
      [-3223, 2156, .85], [-3216, 2095, .82], [-3160, 2068, .91]]) {
      if (owns(x, z)) prop('oak', x, H(x, z) - .42, z, k, k, k, '#507629', x)
    }
    for (const [x, z] of [[-3254, 2131], [-3246, 2136], [-3231, 2144], [-3188, 2145], [-3200, 2147], [-3278, 2125]]) {
      if (owns(x, z) && w.roadNear(x, z).d > 9) prop('montbeliarde', x, H(x, z), z, 1.36, 1.36, 1.36, '#ffffff', x === -3278 ? 2 : x * .26)
    }
    for (const [x, z] of [[-3253, 2080], [-3225, 2070], [-3212, 2080], [-3172, 2040], [-3150, 2000],
      [-3120, 1980], [-3105, 1975], [-3080, 2008], [-3030, 1980], [-2970, 2010], [-2920, 1990]]) {
      if (owns(x, z)) building(api, x % 2 ? 'field-barn' : 'casa', x, z, x * .12, 1.2, '#fff0d6')
    }
  }
  if (wall) {
    // The oak and maple belt below the first bastion frames the view
    // of the towers across the valley. Keep its silhouette below the walk.
    if (owns(-3120, 1940)) {
      for (let j = 0; j < 47; j++) {
        const x = -3190 + j * 2.71
        const z = 1917 + 7 * Math.sin(j * 2.3) + .21 * (x + 3120)
        if (w.roadNear(x, z).d < 17 || z + 10 > WALL_RIDGES[1].axis(x)) continue
        const r = 3 + 2.4 * Math.cos(j)
        prop('canopy', x, H(x, z) - .32, z, r * 1.3, r, r, ochres[j % 6], j)
      }
    }
    for (const [x, z, k] of [[-3288, 1864, 1.65], [-3258, 1864, 1.7], [-3245, 1876, 1.46],
      [-3134, 1874, 1.45], [-3080, 1865, 1.24]]) {
      if (!owns(x, z) || w.roadNear(x, z).d < 10) continue
      prop(x < -3150 ? 'beech' : 'pine', x, H(x, z) - .5, z, k, k, k, x < -3150 ? '#b53014' : '#324736', x)
    }
  }
  if (mexico) {
    // An estate entrance off the inside bend, with the two belfries
    // above the opposite terrace. The rider passes beside the gateway.
    for (const [x, z, yaw] of [[-3112, 2263, 1.33], [1390, 2260, 1.88], [3600, 2080, 1.55]]) {
      if (owns(x, z)) prop('hacienda', x, H(x, z), z, 1.16, 1.25, 1.16, '#ffffff', yaw)
    }
    if (owns(-3026, 2369)) prop('mission', -3026, H(-3026, 2369), 2369, 1.54, 1.8, 1.54, '#ffffff', 1.47)
    for (const [x, z, k] of [[-3150, 2267, 2.05], [-3181, 2267, 1.6], [-3111, 2240, 1.18],
      [-3095, 2255, 1.27], [-3117, 2316, 1.61], [-3054, 2340, 1.36], [-3010, 2284, 1.13]]) {
      if (owns(x, z)) prop('holm-oak', x, H(x, z) - .4, z, k, k, k, '#637425', .4)
    }
    for (const [x, z, yaw] of [[-3106, 2309, -.41], [-3089, 2317, -.42], [-3070, 2328, -.3],
      [-3048, 2327, -.28], [-3020, 2344, -.25], [-2990, 2341, -.06], [-2970, 2340, .14],
      [-3040, 2281, -.14], [-3010, 2296, -.2], [-2975, 2291, .32]]) {
      if (!owns(x, z)) continue
      building(api, x % 2 ? 'casa-red' : 'casa', x, z, yaw, 1.1, plaster[Math.abs(x) % 4])
      prop('bougainvillea', x, H(x, z) - .1, z - 5, 2.4, 2.2, 2.3, '#ffffff', yaw)
    }
  }

  // Group trees on the contours. Keep clear sightlines across the lake,
  // along the parapets and through the agave plots.
  const groups = wall ? 110 : picos ? 71 : 52
  for (let i = 0; i < groups; i++) {
    const x = x0 + rand() * size
    const z = z0 + rand() * size
    const hot = Math.floor(5 * rand())
    for (let j = 0; j < (wall ? 12 : 7); j++) {
      const px = x + 88 * rand() - 44
      const pz = z + 65 * rand() - 32
      if (w.roadNear(px, pz).d < 42 || (wall && besideWall(px, pz))) continue
      if (hamlets.some(([cx, cz]) => Math.abs(px - cx) < 70 && Math.abs(pz - cz) < 34)) continue
      if (picos && px > -3400 && px < -2840 && pz > 1880 && pz < 2170) continue
      if (mexico && px > -3330 && px < -2900 && pz > 2070 && pz < 2400) continue
      const y = H(px, pz)
      if (picos && (y < 864 || y > 1260)) continue
      if (Math.abs(H(px + 4, pz) - y) + Math.abs(H(px, pz + 4) - y) > (wall ? 8.5 : 4.7)) continue
      const r = .93 + rand() * 1.16
      const ink = wall ? ochres[j % 5 ? hot : 5] : picos ? j % 3 ? '#37653e' : '#667f2a' : '#81742b'
      if (wall && j % 6 !== 0) {
        prop('canopy', px, y - .82, pz, r * 7.6, r * 6, r * 7.25, ink, rand() * 6)
      } else {
        prop(wall ? 'forest-fir' : 'oak-far', px, y - .62, pz, r, r * .93, r, ink, rand() * 6)
      }
    }
  }
}

export function highlandRoadside(x0: number, z0: number, size: number, api: Tile) {
  const { w, H, rand, prop } = api
  const picos = w.def.id === 'asturias'
  const wall = w.def.id === 'china'
  const mexico = w.def.id === 'mexico'
  for (const { track: t, def } of w.roads.values()) {
    for (let i = 2; i < t.n - 2; i += 2) {
      const x = t.x[i]
      const z = t.z[i]
      if (x < x0 || z < z0 || x >= x0 + size || z >= z0 + size) continue
      const [tx, tz] = tangentAt(t, t.s[i])
      const yaw = Math.atan2(-tz, tx)
      const grade = Math.atan2(t.y[i+1] - t.y[i-1], 8)
      const at = (d: number, s = 0) => {
        const px = x - tz * d + tx * s
        const pz = z + tx * d + tz * s
        return { x: px, z: pz, y: H(px, pz) }
      }
      const clear = (p: { x: number; z: number; y: number }, d: number) =>
        p.y > (w.def.waterLevel ?? 0) + .75 && w.roadNear(p.x, p.z).d > d
      const first = def.id === 'south' && x > -3820 && x < -2930
      const vista = first && x > -3440
      const village = w.def.stops.some(p => !p.viewpoint && Math.hypot(p.x - x, p.z - z) < 121)
      const side = i % 4 ? -1 : 1
      const field = Math.floor(i / 29)
      const high = vista || i % 56 < 39
      const edge = vista ? -1 : field % 2 ? 1 : -1

      if (!mexico && (first || high)) {
        const d = edge * (picos ? 4.28 : 4.96)
        const p = at(d)
        if (clear(p, Math.abs(d) - .25) && clear(at(d, -4), 4) && clear(at(d, 4), 4)) {
          prop(picos ? 'fell-wall' : 'parapet', p.x, t.y[i] - .07, p.z, 2.02, picos ? .92 : 1.35, 1, '#e1be94', yaw, grade)
        }
      }

      if (mexico) {
        const strip = def.id === 'south' && x > -3170 && x < -3120
        if (strip) {
          const p = at(6.7)
          if (clear(p, 6.24)) {
            prop('box', p.x, p.y + .68, p.z, 8.2, 3.3, .6, '#fff0bd', yaw, grade)
            prop('box', p.x, p.y + 2.35, p.z, 8.3, .23, .79, '#bb552e', yaw, grade)
            prop('bougainvillea', p.x, p.y - .1, p.z - .33, 1.4, .89, .95, '#ffffff', yaw)
            for (let j = -6; j <= 6; j++) {
              const b = at(6.34, j * .54)
              if (clear(b, 5.8)) prop('canopy', b.x, b.y + 1.84 + .47 * rand(), b.z, .84, .52 + .52 * rand(), .61,
                j % 4 === 0 ? '#54722b' : j % 3 ? '#d41568' : '#fa529c', j)
            }
          }
        }
        if (!village && (!vista || x < -3131)) {
          const sign = first ? -1 : edge
          if (first || field % 4 !== 0) {
            for (let row = 0; row < (first ? 9 : 5); row++) {
              for (let j = -1; j <= 1; j++) {
                const p = at(sign * (6.6 + row * 3.75), j * 2.65 + row % 2)
                if (!clear(p, 6.1)) continue
                const r = .89 + .42 * rand()
                prop('agave', p.x, p.y, p.z, r, r, r, '#ffffff', rand() * 6)
              }
            }
          }
        }
      }

      for (const sign of [-1, 1]) {
        const d = sign * ((picos ? 5.45 : 5.87) + rand() * 1.25)
        const p = at(d, rand() * 5 - 2.5)
        if (!clear(p, picos ? 5.2 : 5.63)) continue
        const ink = picos ? '#efbd50' : wall ? '#e5621e' : '#e79524'
        prop('flower-drift', p.x, p.y - .03, p.z, 1.55, .81 + rand(), 1, ink, yaw)
        if (!mexico && high && sign !== edge) {
          const r = at(sign * (8.5 + rand() * 2.1))
          const meadow = picos && first && x > -3300 && x < -3245
          if (!meadow && clear(r, 8.4)) prop('gneiss', r.x, r.y - .12, r.z, 2.48, 1.3 + rand() * 3, 2.3, picos ? '#928d7c' : '#93705c', rand() * 6)
          prop(picos ? 'bracken' : 'garrigue', p.x, p.y - .04, p.z, 1, .81, 1, picos ? '#749732' : ochres[i % 5], yaw)
          if (first) for (let j = 0; j < 11; j++) {
            const b = at(sign * (5.9 + rand() * 6.6), rand() * 8 - 4)
            if (!clear(b, 5.74)) continue
            const k = meadow ? .48 + rand() * .44 : .45 + rand() * .75
            prop(picos ? 'bracken' : 'canopy', b.x, b.y, b.z, k, k, k, picos ? '#7e9f23' : ochres[j % 5], j)
          }
        }
      }
      if (village) {
        const p = at(side * 14)
        if (clear(p, 12) && Math.abs(p.y - t.y[i]) < 3) {
          const home = picos ? 'field-barn' : wall ? 'cottage' : i % 6 ? 'casa-red' : 'casa-tall'
          building(api, home, p.x, p.z, yaw + (side < 0 ? Math.PI : 0), 1, mexico ? plaster[i % 3] : '#ffe9bb')
        }
        continue
      }
      if (picos && !first && i % 22 === 0) {
        const p = at(side * (17 + rand() * 11))
        if (clear(p, 13) && Math.abs(H(p.x + 2, p.z) - p.y) < .5) {
          if (field % 5 === 0) granary(api, p.x, p.z, yaw, 1.15)
          else prop('montbeliarde', p.x, p.y, p.z, 1.15, 1.15, 1.15, '#ffffff', rand() * 6)
        }
      }
      if (vista) continue
      if (!wall && (i % 6 === 0 || !high)) continue
      const p = at((mexico ? first ? 1 : -edge : side) * (12 + 15 * rand()))
      if (!clear(p, 11) || Math.abs(p.y - t.y[i]) > 10 || (wall && besideWall(p.x, p.z))) continue
      const r = .95 + rand() * .82
      const tree = picos ? 'oak' : mexico ? 'holm-oak' : i % 8 ? 'beech' : 'pine'
      const ink = wall ? tree === 'pine' ? '#31503c' : ochres[i % 5] : picos ? '#4e762e' : '#737520'
      prop(tree, p.x, p.y - .4, p.z, r, r, r, ink, yaw + rand() * 6)
    }
  }
}
