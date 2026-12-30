import * as THREE from 'three'
import { tangentAt, type Track } from '@terrae/engine/simulation'
import type { ApproachPlan } from './stage-approaches'
import type { Place, RoadsideProp } from './tour-roadside'
import { tourSites } from './tour-sites'

export const pavedSquare = (p: ApproachPlan) =>
  ['piazza', 'avenue', 'river', 'works', 'ruins', 'quay', 'village'].includes(p.setting)

// Coordinates in this file are measured along the route from the sight,
// then across it. Each row or parapet follows the sampled road incline.
export function stagePlace(
  group: THREE.Group,
  plan: ApproachPlan,
  track: Track,
  sight: number,
  mirror: boolean,
  side: (s: number, d: number) => { x: number; y: number; z: number },
  height: (s: number, d: number) => number,
  place: Place,
) {
  const { site, setting, bankM, label } = plan
  const bank = Math.sign(bankM) || 1,
    other = -bank
  const waterside = ['gt-miramare', 'gt-cherbourg'].includes(site)
  const oppositeWater = ['gt-mersey', 'gt-napoli', 'gt-sacile', 'gt-angers', 'gt-albi'].includes(site)
  const flags = tourSites[site].flags
  const stone = '#d7bd93',
    light = '#f3e5c4',
    iron = '#39434c',
    wood = '#925339'
  const blue = '#284862',
    brick = '#bc684c',
    slate = '#55576a'
  const facade = ['gt-campo', 'gt-norcia', 'gt-koper', 'gt-sacile', 'gt-laruns'].includes(site)
    ? ['#d3c4ab', '#eee2c9', '#c4b8a5', '#f4e3bf', '#c7afa1']
    : ['#dbab72', '#c88167', '#ead8ae', '#a8b7ac', '#d0997d']
  const pavement = ['gt-milano', 'gt-lanciano', 'gt-mersey', 'gt-aprica', 'gt-sacile'].includes(site)
    ? '#aaa9a1'
    : site === 'gt-capitole'
      ? '#c29c88'
      : '#d7c8af'
  const crowd = ['#c64837', '#378194', '#e6b851', '#f7eed1', '#2c4667', '#5c6141']
  const at = (u: number, d: number) => {
    const s = sight + u,
      p = side(s, d),
      [tx, tz] = tangentAt(track, s)
    // Bridge piers and deck railings are measured from the roadway.
    return { x: p.x, y: site === 'gt-albi' ? p.y : height(s, d), z: p.z, yaw: -Math.atan2(tz, tx) }
  }
  function prop(
    shape: RoadsideProp,
    u: number,
    d: number,
    size = 1,
    ink: string | number = '#ffffff',
    rise = 0,
    angle = 0,
  ) {
    const p = at(u, d)
    place(shape, p.x, p.y + rise, p.z, size, size, size, ink, p.yaw + (d * (mirror ? -1 : 1) < 0 ? Math.PI : 0) + angle)
  }
  function strip(u: number, d: number, w: number, depth: number, h: number, lift: number, ink: string) {
    const a = at(u - w / 2, d),
      b = at(u + w / 2, d)
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    place(
      'box',
      (a.x + b.x) / 2,
      (a.y + b.y) / 2 + lift,
      (a.z + b.z) / 2,
      length + 0.05,
      h,
      depth,
      ink,
      -Math.atan2(b.z - a.z, b.x - a.x),
      Math.atan2(b.y - a.y, length),
    )
  }
  // A building or grandstand is rigid even on steep slopes.
  function block(u: number, d: number) {
    const p = at(u, d),
      dir = Math.sign(d) * (mirror ? -1 : 1)
    return (x: number, y: number, inset: number, w: number, h: number, depth: number, ink: string) => {
      const z = -inset * dir
      place(
        'box',
        p.x + x * Math.cos(p.yaw) + z * Math.sin(p.yaw),
        p.y + y,
        p.z - x * Math.sin(p.yaw) + z * Math.cos(p.yaw),
        w,
        h,
        depth,
        ink,
        p.yaw,
      )
    }
  }
  function row(a: number, n: number, d: number, roof: string, wall?: string, storeys = 3, arcade = false) {
    for (let j = 0; j < n; j++) {
      const u = a + j * 11
      const box = block(u, d)
      const t = storeys + (j % 2)
      const h = 3.5 + 2.9 * t
      const paint = wall ?? facade[j % 5]
      // Support the rear row on a solid basement where the terrace meets
      // the steep banks behind the square.
      const foot = Math.abs(d) > 34 ? 11 : 2
      box(0, (h - foot) / 2, 0, 11.38, h + foot, 8, paint)
      box(0, h + 0.5, 0, 11.62, 1.1, 8.48, roof)
      box(0, h, 4, 11.45, 0.24, 0.64, light)
      box(-3, h + 1.3, -1, 1, 1.8, 1, paint)
      box(0, 1.5, 4, 10.5, 3.3, 0.22, arcade ? iron : blue)
      for (const x of [-3.4, 0, 3.4]) {
        for (let f = 0; f < t; f++) {
          const y = 4.98 + 2.9 * f
          box(x, y, 4.07, 1.45, 2, 0.22, blue)
          box(x, y, 4.2, 0.09, 2, 0.08, light)
          box(x, y - 1, 4.23, 1.86, 0.19, 0.52, light)
          if (f === 0) {
            box(x, y - 0.44, 4.51, 1.94, 0.13, 0.11, iron)
            for (let k = -2; k <= 2; k++) box(x + k * 0.42, y - 0.74, 4.51, 0.07, 0.52, 0.07, iron)
            if ((j + Math.round(x)) % 3 === 0) {
              box(x, y - 0.82, 4.7, 1.54, 0.29, 0.45, wood)
              for (const k of [-0.54, 0, 0.54]) box(x + k, y - 0.58, 4.7, 0.48, 0.32, 0.5, k ? '#51703e' : '#d54843')
            }
          }
          if (!arcade && j % 3 !== 0)
            for (const side of [-1, 1]) box(x + side * 0.96, y, 4.12, 0.41, 1.98, 0.19, j % 2 ? '#435952' : '#6d4940')
        }
        if (arcade) {
          for (const sign of [-1, 1]) {
            box(x + sign * 1.52, 1.33, 5, 0.47, 3.48, 1.85, light)
            for (let k = 0; k < 4; k++) box(x + sign * (1.22 - k * 0.19), 2.22 + k * 0.22, 5, 0.41, 0.38, 1.8, light)
          }
        } else box(x, 2.95, 4.83, 3.22, 0.39, 1.76, j % 2 ? flags[0] : flags[2])
      }
      if (arcade) box(0, 3.4, 5, 11.3, 0.48, 2, stone)
    }
  }
  function wall(a: number, b: number, d: number, h: number, c: string) {
    for (let i = a; i < b; i += 5) {
      strip(i, d, 5, 0.68, h + 0.74, h / 2 - 0.37, c)
      strip(i, d, 5, 0.81, 0.19, h, light)
    }
  }
  function grove(shape: RoadsideProp, a: number, n: number, step: number, d: number, k = 1) {
    for (let i = 0; i < n; i++) prop(shape, a + step * i, d, k * (1 + (i % 3) * 0.065), 1, -0.12, i * 1.65)
  }
  function plaza() {
    for (let i = -135; i <= 100; i += 5)
      for (const dir of [-1, 1]) {
        const w = (dir === bank ? waterside : oppositeWater)
          ? 3.52
          : dir === bank && i >= -88 && i <= 56
            ? Math.max(12, Math.abs(bankM) + 10)
            : 5.7
        for (let k = 0; k < w; k += 5) {
          const span = Math.min(5, w - k)
          strip(i, dir * (3.52 + k + span / 2), 5, span + 0.04, 0.46, -0.13, pavement)
        }
        strip(i, dir * 3.59, 5, 0.23, 0.18, 0.04, light)
        if (i % 20 === 0 && (dir !== bank || i < -80 || i > 35)) prop('lamp', i, dir * 6.2, 1, '#ffffff', 0.11)
      }
  }
  function cafe(a: number, n: number, d: number) {
    for (let j = 0; j < n; j++) {
      const u = a + j * 9
      prop('umbrella', u, d, 1.19, j % 2 ? light : flags[0], 0.1)
      prop('bench', u, d - 0.8 * Math.sign(d), 1, '#ffffff', 0.1)
      prop('walker', u + 1.58, d - 1.6 * Math.sign(d), 1, crowd[j % 6], 0.11)
      prop('pot', u + 3.1, d, 1.14, '#ffffff', 0.11)
    }
  }
  if (pavedSquare(plan) && site !== 'gt-albi') plaza()

  // Carry the local skyline through the gaps at either end of each frontage.
  // Leave the central approach free of trees on the facade side.
  function woodland(tree: RoadsideProp, distance: number, size: number) {
    for (let j = 0; j < 31; j++) {
      const u = -85 + j * 5.2
      prop(
        tree,
        u,
        bank * (Math.max(distance, Math.abs(bankM) + 23) + 4 * Math.sin(j * 9.3)),
        size * (1 + 0.21 * Math.sin(j * 3.8)),
        1,
        -0.29,
        j,
      )
    }
  }
  switch (site) {
    case 'gt-miramare':
      for (let j = -66; j <= 42; j += 3) prop('rock', j, bank * (8.1 + Math.cos(j)), 1.6, '#aea99c', -0.8, j)
      grove('broadleaf', -110, 24, 8, other * 22, 1.56)
      break
    case 'gt-valence':
      for (const dir of [-1, 1]) {
        grove('broadleaf', -109, 23, 9, dir * 39, 1.31)
        grove('bench', -73, 7, 16, dir * 9, 1)
      }
      break
    case 'gt-canova':
    case 'gt-pau':
    case 'gt-sallanches':
    case 'gt-livata':
    case 'gt-due-santi':
      woodland(site === 'gt-due-santi' ? 'spruce' : 'broadleaf', site === 'gt-canova' ? 48 : 41, 1.55)
      break
    case 'gt-sibillini':
    case 'gt-saisies':
    case 'gt-campiglio':
      woodland('spruce', 47, site === 'gt-sibillini' ? 0.77 : 1.28)
      break
    case 'gt-lanciano':
    case 'gt-sacile':
    case 'gt-reggio':
    case 'gt-veneto':
      // A single sloped layer avoids floating duplicate paving at bends.
      if (site === 'gt-veneto') {
        for (let i = -32; i < 26; i += 4) strip(i, bank * 12, 4, 14, 0.62, -0.23, pavement)
        row(34, 5, bank * 21, brick, '#c7b995', 2)
      }
      if (site === 'gt-lanciano') row(-99, 17, bank * 51, brick, '#ceb69b', 3)
      if (site === 'gt-veneto') grove('parasol', -31, 4, 14, other * 16, 1.26)
      break
    case 'gt-cardiff':
      woodland('broadleaf', 44, 1.52)
      break
    case 'gt-colombier':
    case 'gt-portet':
      for (let j = 0; j < 29; j++) {
        const d = 9 + ((j * 13) % 26)
        prop('rock', -69 + j * 4.8, bank * d, 0.57 + (j % 5) * 0.24, '#8c8a83', -0.48, j)
      }
      break
    case 'gt-cherbourg':
      for (let j = 0; j < 39; j++) {
        prop('rock', -71 + j * 3.3, bank * (8.4 + Math.sin(j) * 0.9), 0.95, '#797977', -0.48, j)
      }
      break
  }
  // Enclose the far sides of metropolitan squares. These rows sit behind
  // the landmark, outside both the plinth and the inside of the bend.
  if (['gt-milano', 'gt-colosseo', 'gt-capitole'].includes(site)) {
    const rome = site === 'gt-colosseo'
    const finish = site === 'gt-capitole' ? brick : '#e5c597'
    row(-121, 22, bank * (Math.abs(bankM) + 54), brick, finish, rome ? 3 : 4, false)
    if (rome) {
      grove('parasol', 66, 4, 17, bank * 43, 1.07)
      row(-109, 19, other * 46, brick, undefined, 3)
    }
  }
  if (['gt-koper', 'gt-reggio', 'gt-campo', 'gt-plumelec', 'gt-laruns'].includes(site)) {
    row(-84, 14, bank * (Math.abs(bankM) + 25), site === 'gt-plumelec' ? slate : brick, undefined, 2)
  }

  switch (setting) {
    case 'piazza':
    case 'avenue': {
      const red = site === 'gt-capitole'
      const roof = brick
      const col = red ? '#db886d' : site === 'gt-milano' ? '#f8deb5' : undefined
      row(-130, 19, other * 15, roof, col, site === 'gt-milano' ? 5 : 3, true)
      row(-136, 3, bank * 14, roof, col, 3)
      row(48, 6, bank * 16, roof, col, 3, true)
      if (site === 'gt-reggio' || site === 'gt-koper') {
        for (let j = 0; j < 7; j++)
          prop(site === 'gt-koper' ? 'bench' : 'stall', -56 + j * 10, other * 8, 1, j % 2 ? light : brick, 0.1)
        prop('pennants', -93, 0)
      } else if (red) cafe(-62, 9, other * 8)
      else {
        grove('broadleaf', -129, 8, 12, other * 8, 0.86)
        for (let i = -50; i < 65; i += 6) strip(i, other * 7, 1.1, 6, 0.035, 0.115, light)
      }
      break
    }
    case 'village': {
      if (site === 'gt-aprica') {
        // Corso Roma runs through the timber portal, between hotels and shops.
        row(-134, 21, bank * 15, wood, '#d7c0a3', 2)
        grove('chalet', -123, 14, 16, other * 15, 1.04)
        for (const dir of [-1, 1]) {
          grove('spruce', -107, 8, 24, dir * 24, 1.38)
          for (const j of [-44, -25, 19, 41]) prop('car', j, dir * 6.9, 0.95, dir === 1 ? iron : '#9a4538', Math.PI / 2)
        }
        break
      }
      const mountain = site === 'gt-sallanches'
      const breton = site === 'gt-plumelec'
      if (mountain) {
        grove('chalet', -110, 12, 16, other * 15, 0.88)
        grove('spruce', -129, 4, 7, bank * 11, 0.92)
      } else {
        row(-115, 15, other * 14, breton ? slate : brick, breton ? light : undefined, 2)
        if (site === 'gt-laruns')
          for (let j = 0; j < 7; j++) prop('stall', -56 + j * 10, other * 7.7, 0.95, flags[j % 3], 0.1)
        else wall(-88, 22, other * 7, 0.77, breton ? slate : stone)
      }
      for (const u of [-115, -97, -78, 42, 61, 83])
        prop(mountain ? 'chalet' : breton ? 'cottage' : 'casa-tall', u, bank * 15, 0.89, light, -0.4)
      if (site === 'gt-campo') grove('cypress', -137, 6, 10, bank * 8, 0.77)
      prop('pennants', -99, 0)
      break
    }
    case 'circuit': {
      const mugello = site === 'gt-mugello'
      for (let u = -166; u <= 110; u += 2)
        for (const sign of [-1, 1]) {
          strip(u, sign * 4.25, 2, 1.4, 0.15, 0.06, u % 4 === 0 ? '#d92e2b' : light)
          strip(u, sign * 7.24, 2, 0.6, 1.25, 0.5, iron)
        }
      // Pit straight catch fencing with exposed posts above the barrier.
      for (const dir of [-1, 1])
        for (let u = -129; u < 54; u += 6) {
          strip(u, dir * 7.26, 0.084, 0.085, 2.52, 1.89, iron)
          for (const h of [1.4, 2.21, 3.04]) strip(u + 3, dir * 7.26, 6, 0.037, 0.04, h, iron)
        }
      for (let j = 0; j < 11; j++) {
        const u = -106 + j * 14,
          stand = block(u, other * 17)
        for (let k = 0; k < 7; k++) {
          stand(0, 0.35 + k * 0.69, 6 - k * 1.22, 14.1, 1.15, 1.44, k % 3 ? slate : flags[0])
          for (let l = 0; l < 9; l++)
            prop('fan', u - 6 + l * 1.5, other * (11 + k * 1.22), 0.92, crowd[(k + j + l) % 6], 0.93 + 0.69 * k)
        }
        for (const x of [-6.4, 6.4]) stand(x, 4.5, -4, 0.32, 10, 0.32, iron)
        stand(0, 9.3, 0.6, 14.1, 0.42, 12.5, mugello ? light : '#bc3830')
        stand(0, 9.02, 6.79, 14.1, 0.8, 0.25, mugello ? '#4c9648' : blue)
      }
      for (let j = 0; j < 12; j++) {
        const x = -96 + j * 8
        strip(x, bank * 10, 8, 4, 0.21, 0, slate)
        if (j < 7) prop('van', x, bank * 16, 0.91, flags[j % 3])
      }
      if (mugello) grove('cypress', -206, 9, 7, bank * 10, 0.94)
      break
    }
    case 'river': {
      if (site === 'gt-albi') {
        // View downstream from Pont Neuf. Pont Vieux and the episcopal
        // district share a brick palette, below Sainte-Cécile's tower.
        // https://www.albi-tourisme.fr/decouvrir-albi/patrimoine-unesco/le-pont-vieux/
        for (const dir of [-1, 1]) {
          for (let u = -211; u <= 19; u += 5) {
            strip(u, dir * 5.03, 5, 3.04, 0.42, -0.15, '#baa899')
            strip(u, dir * 6.32, 5, 0.42, 1.05, 0.23, '#9b5039')
            strip(u, dir * 6.32, 5, 0.59, 0.16, 0.82, light)
            if ((u + 211) % 35 === 0) prop('lamp', u, dir * 6.26, 0.84, iron, 0.81)
          }
          row(27, 11, dir * 15, brick, undefined, 3)
          row(-227, 2, dir * 18, brick, '#ca815f', 2)
        }
        // Keep the deck below the approach. Each arch fills the
        // spandrel above its opening in narrow stepped courses.
        const bridge = block(-104, 38)
        bridge(0, -1.2, 0, 180, 0.62, 5.25, '#934b36')
        bridge(0, -0.8, 0, 180, 0.25, 5.38, '#d7a47f')
        for (let i = 0; i < 8; i++) {
          const mid = (i - 3.5) * 22
          for (let j = -10; j <= 10; j++) {
            const t = j / 10
            const h = 4.88 - 3.86 * Math.sqrt(1 - t * t)
            bridge(mid + j, -1.3 - h / 2, 0, 1.06, h, 4.76, '#b36343')
            bridge(mid + j, -1.31 - h, 0, 1.12, 0.38, 4.96, '#e1ac84')
          }
          bridge(mid - 11, -4.24, 0, 2.38, 6.42, 5.55, '#8e4835')
          bridge(mid - 11, -4.97, 2.94, 1.62, 3.76, 1.42, '#aa6549')
        }
        wall(-13, 10, 57, 2.16, brick)
        row(14, 9, 47, brick, '#b76648', 2)
        row(-7, 12, 119, brick, undefined, 3)
        row(-17, 11, -39, brick, '#d18a61', 3)
        grove('poplar', -18, 5, 5, -24, 1.03)
        for (const v of [62, 105]) {
          const bastion = block(-1, v)
          bastion(0, 3.35, 0, 17, 13, 9, '#a75038')
          bastion(0, 10.02, 0, 17.4, 0.63, 9.28, '#d29b6b')
          for (let j = -4; j <= 4; j++) bastion(j * 1.89, 10.77, 0, 1.19, 1.1, 9.08, '#a65239')
        }
        break
      }
      const pale = site === 'gt-sacile'
      for (const dir of [-1, 1]) {
        wall(-132, -67, dir * 6, 1.01, stone)
        for (let j = -128; j < -70; j += 12) {
          strip(j, dir * 6, 0.99, 1, 1.45, 0.68, light)
          if (j % 24 === -8) prop('lamp', j, dir * 6, 1, '#ffffff', 1.45)
        }
      }
      if (oppositeWater) {
        row(-134, 3, bank * 15, brick, undefined, 3, pale)
        row(36, 7, bank * 15, brick, undefined, 2, pale)
        row(-90, 14, bank * (Math.abs(bankM) + 32), brick, undefined, 3, pale)
        wall(-66, 82, other * 6.4, 0.65, stone)
      } else row(-69, 13, other * 15, brick, undefined, 3, pale)
      if (site === 'gt-lanciano') row(49, 5, bank * 18, brick, '#ca8060', 3)
      if (pale) cafe(-47, 5, bank * 7.6)
      break
    }
    case 'quay':
    case 'cliff': {
      const port = site === 'gt-mersey'
      const toSea = oppositeWater ? other : bank
      wall(-140, 94, toSea * 6.8, 0.82, port ? slate : stone)
      if (port) {
        row(-123, 5, bank * 19, slate, stone, 4, true)
        row(36, 6, bank * 19, slate, stone, 4, true)
        row(-118, 20, bank * 100, slate, light, 4)
        for (let j = -95; j <= 58; j += 16) prop('bench', j, bank * 8)
      } else if (site === 'gt-napoli') {
        row(-147, 7, bank * 17, brick, undefined, 4)
        row(45, 5, bank * 18, brick, undefined, 5)
        grove('palm', -98, 12, 15, other * 6.7, 0.86)
      } else {
        const park = site === 'gt-miramare'
        grove(park ? 'cypress' : 'broadleaf', -141, 16, 14, other * 16, 0.86)
        for (let j = -124; j < 92; j += 5) {
          prop(park ? 'hedge' : 'gorse', j, other * 8, park ? 0.86 : 1.21, 1)
          prop('blooms', j + 1, other * 6, 1.52)
          if (!park) prop('rock', j, toSea * (9 + Math.abs(j % 4)), 1.18, '#8e8976', -0.46, j)
        }
        if (!park) for (const j of [-83, -58, 51]) prop('cottage', j, other * 14, 0.9, light, -0.38)
      }
      break
    }
    case 'ruins': {
      grove('parasol', -126, 14, 15, other * 19, 1.12)
      wall(-116, 64, other * 7, 0.91, stone)
      for (let j = 0; j < 17; j++) {
        const col = block(-86 + j * 8, other * (11 + (j % 3) * 1.32)),
          h = 3 + (j % 5)
        col(0, h / 2, 0, 1.31, h, 1.31, stone)
        col(0, h, 0, 1.72, 0.52, 1.72, light)
        if (j % 4 === 0) col(0, 0.69, 0, 6, 2, 1.5, brick)
      }
      break
    }
    case 'vines': {
      for (const sign of [-1, 1])
        for (let u = -152; u < 94; u += 4) {
          if (sign === bank && u > -80 && u < 40) continue
          for (let j = 0; j < 4; j++) {
            const d = sign * (9 + 5 * j)
            strip(u, d, 0.18, 0.17, 1.66, 0.77, wood)
            strip(u, d, 4, 1.22, 0.84, 0.83, j % 2 ? '#748632' : '#95aa43')
            strip(u, d, 4, 0.09, 0.08, 1.35, iron)
          }
        }
      if (site === 'gt-libourne') grove('broadleaf', -106, 6, 14, other * 31, 0.91)
      if (site === 'gt-veneto') grove('cypress', -115, 10, 15, other * 7, 0.86)
      if (site === 'gt-libourne')
        for (let u = -57; u <= -17; u += 4)
          for (const d of [8.6, 11.8]) {
            strip(u, bank * d, 3.7, 1.1, 0.71, 0.64, '#697d38')
            strip(u, bank * d, 0.14, 0.12, 1.31, 0.61, wood)
          }
      break
    }
    case 'temple':
    case 'estate':
    case 'park': {
      const tree =
        site === 'gt-canova' ? 'cypress' : site === 'gt-valence' ? 'olive' : site === 'gt-pau' ? 'poplar' : 'broadleaf'
      for (const sign of [-1, 1]) {
        for (let j = -166; j < 96; j += 10) {
          if (sign === bank && j > -86 && j < 36) continue
          prop(tree, j, sign * 11.8, site === 'gt-valence' ? 0.89 : 1.04, 1, -0.15, j)
          if (setting !== 'temple' || site === 'gt-canova')
            for (let k = 0; k < 3; k++) prop('hedge', j + k * 3.4, sign * 7.9, 0.87, 1)
          if (setting === 'park' || site === 'gt-pau') prop(j % 20 === -6 ? 'lamp' : 'bench', j, sign * 6.6)
        }
      }
      wall(-100, 58, other * 7.1, 0.71, stone)
      grove('blooms', -78, 42, 3, other * 6, 1.44)
      break
    }
    case 'fort': {
      const red = site === 'gt-carlisle'
      const c = red ? '#aa6953' : stone
      if (site === 'gt-angers') {
        // Banded turrets at the left verge, plane trees on the opposite walk.
        row(-134, 23, other * 23, slate, '#e1d7bc', 4)
        grove('broadleaf', -132, 20, 13, other * 10, 1.36)
        for (let i = -136; i < 119; i += 4) {
          strip(i, other * 11, 4, 14, 0.32, -0.07, '#b1aaa0')
          strip(i, bank * 6, 4, 5, 0.34, -0.07, '#ccc0a6')
          strip(i, bank * 9, 4, 0.53, 0.76, 0.32, stone)
        }
        break
      }
      for (const [a, b] of [
        [-156, -65],
        [35, 103],
      ]) {
        wall(a, b, bank * 15, 4.4, c)
        for (let j = a; j < b; j += 3) strip(j, bank * 15, 1.4, 0.85, 0.96, 4.98, c)
      }
      if (site === 'gt-norcia') {
        grove('casa-red', -127, 10, 17, other * 18, 0.97)
        grove('cypress', -105, 8, 12, other * 9, 0.86)
      } else {
        row(-139, 16, other * 18, slate, red ? '#b2775f' : '#e6bb84', 2)
        grove('broadleaf', -117, 12, 15, other * 9, 0.78)
        if (!red) wall(-98, 28, other * 7.2, 1.1, stone)
      }
      break
    }
    case 'lift':
    case 'summit':
    case 'ridge':
    case 'lodge': {
      const alpine = setting === 'lodge' || setting === 'lift'
      const rail = alpine ? wood : iron
      for (const dir of [-1, 1])
        for (let u = -138; u < 88; u += 4) {
          if (dir === bank && u > -98 && u < 39) continue
          strip(u, dir * 6.6, 0.18, 0.18, 1.35, 0.47, rail)
          for (const y of [0.52, 0.97]) strip(u, dir * 6.6, 4, 0.13, alpine ? 0.16 : 0.09, y, rail)
          if (u % 12 === -6) prop('blooms', u + 1, dir * 5.8, 1.4)
          if (dir === other && !alpine)
            prop('rock', u, dir * (10 + Math.abs(u % 9)), 0.79 + Math.abs(u % 5) * 0.24, '#aaa59a', -0.39, u)
        }
      if (site === 'gt-campiglio') {
        for (let u = -52; u < 43; u += 5) strip(u, bank * 10, 5, 12, 0.59, -0.23, '#b3a998')
        grove('chalet', -38, 7, 16, bank * (Math.abs(bankM) + 33), 1.13)
        cafe(-34, 4, bank * 8.7)
      }
      if (alpine) {
        const leafy = site === 'gt-livata'
        grove(leafy ? 'broadleaf' : 'spruce', -166, 11, 8, bank * 12, 1.22)
        grove(leafy ? 'broadleaf' : 'spruce', -151, 19, 10, other * 22, 1.18)
        if (site !== 'gt-sibillini') grove('chalet', -97, site === 'gt-campiglio' ? 11 : 5, 17, other * 15, 1)
        if (setting === 'lift')
          for (let j = 0; j < 8; j++) {
            strip(-110 + 16 * j, other * 8, 0.15, 0.15, 3.25, 1.54, j % 2 ? flags[0] : flags[2])
            strip(-110 + 16 * j, other * 8, 0.19, 0.19, 0.53, 2.38, light)
          }
      } else {
        if (setting === 'ridge')
          for (let j = -75; j < 52; j += 9) {
            strip(j, other * 8, 0.17, 0.17, 2.3, 1, flags[0])
            strip(j, other * 8, 0.2, 0.2, 0.43, 1.77, light)
          }
        if (site === 'gt-bobbio' || site === 'gt-colombier') grove('cow', -86, 5, 13, other * 17, 0.94)
        if (site === 'gt-zoncolan') grove('spruce', -198, 11, 9, other * 14, 1.1)
        if (site === 'gt-portet') grove('sheep', -140, 7, 6, other * 19)
      }
      for (const u of [-71, -57, 29]) prop('van', u, other * 10, 1, light, 0, 0.32)
      break
    }
    case 'airfield':
      for (let u = -110; u < 88; u += 5) {
        strip(u, other * 19, 5, 19, 0.25, 0, slate)
        if (u % 10 === 0) strip(u, other * 19, 4, 0.36, 0.25, 0.07, light)
      }
      prop('van', -32, other * 8, 0.97, flags[0])
      break
    case 'works':
      row(-126, 19, other * 16, slate, brick, 2)
      for (const u of [-91, -66, 46]) {
        const mill = block(u, bank * 24)
        mill(0, 5, 0, 19, 14, 18, brick)
        mill(0, 15, 0, 3, 28, 3, brick)
        mill(0, 28, 0, 3.6, 0.85, 3.6, slate)
        for (let j = -3; j <= 3; j++) mill(j * 2.52, 6, 9, 1.6, 5, 0.3, blue)
      }
      break
  }
  // A local road or square name on the way in, with a pair of steel posts.
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 146
  const ctx = canvas.getContext('2d')!
  const town = pavedSquare(plan)
  ctx.fillStyle = town ? '#163957' : '#faf2d9'
  ctx.fillRect(0, 0, 768, 146)
  ctx.strokeStyle = town ? '#fdf1d0' : flags[0]
  ctx.lineWidth = 9
  ctx.strokeRect(10, 10, 748, 126)
  ctx.fillStyle = town ? '#fff5dc' : '#222831'
  ctx.textAlign = 'center'
  ctx.font = 'bold 76px sans-serif'
  ctx.fillText(label, 384, 100, 694)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshBasicMaterial({ map: tex })
  const width = Math.min(4.55, Math.max(2.4, label.length * 0.24))
  const u = -plan.previewM - 29,
    d = other * 6.88
  const p = at(u, d)
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, (width * 146) / 768), mat)
  mesh.position.set(p.x, p.y + 2.69, p.z)
  mesh.rotation.y = p.yaw - Math.PI / 2
  group.add(mesh)
  for (const dir of [-1, 1]) strip(u + 0.08, d + dir * width * 0.34, 0.076, 0.08, 2.84, 1.32, iron)
  return () => {
    tex.dispose()
    mat.dispose()
  }
}
