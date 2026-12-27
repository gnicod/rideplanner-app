import type { LivingRegion } from '../shared/open-world/living-worlds'
import { both, cream, gold, ink, wood, type Stage } from './living-stage'
import { flight } from './living-sky'

// Alternate small, local vignettes with the full-sized travelling shows.
// The palette, plant, building and activity are independent choices.
const districts = {
  catalunya: 'port',
  jura: 'pasture',
  alps: 'high',
  ardennes: 'pasture',
  dales: 'moor',
  outback: 'red',
  canaries: 'port',
  provence: 'vine',
  japan: 'shrine',
  dolomites: 'high',
  atlantic: 'port',
  pyrenees: 'pasture',
  cappadocia: 'red',
  norway: 'fjord',
  iceland: 'fjord',
  tuscany: 'vine',
  rockies: 'high',
  utah: 'red',
  asturias: 'pasture',
  china: 'shrine',
  mexico: 'plaza',
  peru: 'high',
  bali: 'shrine',
  patagonia: 'high',
  newzealand: 'pasture',
  lapland: 'polar',
  jordan: 'red',
  egypt: 'red',
  sweden: 'fjord',
  scotland: 'moor',
  vietnam: 'shrine',
  nepal: 'high',
  greece: 'port',
  cape: 'vine',
  ardennaise: 'pasture',
  flandrienne: 'pasture',
  rio: 'plaza',
} as const satisfies Record<LivingRegion, string>

function lantern(g: Stage, u: number, y: number, v: number, shade: string) {
  g.box(u, y + 0.82, v, 0.12, 2.4, 0.12, wood)
  g.glow = 0.9
  g.oval(u, y + 2, v, 0.33, 0.41, 0.33, shade)
  g.glow = 0
  g.box(u, y + 2.42, v, 0.55, 0.09, 0.55, ink)
  g.footprint(u, v, 1.9, true)
}

// A frozen outcrop in the polar region.
function icefall(g: Stage, u: number, y: number, v: number) {
  for (let i = -3; i <= 3; i++) {
    const x = u + i * 0.78
    const h = 7.6 + Math.cos(i * 2.7) * 1.3 - Math.abs(i) * 0.67
    g.oval(x, y + 1.6, v + 1, 1.36, h - 1.6, 1.58, i % 2 ? '#536776' : '#405262', 5)
    if (Math.abs(i) > 2) continue
    g.glow = 0.14
    g.tri(
      [x - 0.53, y + h - 0.75, v - 0.24],
      [x + 0.54, y + h - 0.74, v - 0.24],
      [x - 0.2, y - 0.4, v - 1.3],
      '#91dcff',
    )
    g.tri([x - 0.52, y + h - 0.73, v - 0.26], [x - 0.21, y - 0.39, v - 1.32], [x - 0.6, y + 0.02, v - 1.25], '#d2f6ff')
    for (let k = 0; k < 5; k++) {
      g.oval(
        x + 0.12 * Math.sin(k),
        y + h - 0.81 - k * 1.1,
        v - 0.36 - k * 0.19,
        0.09,
        0.39,
        0.11,
        '#ebffff',
        4,
      )
    }
    g.motion()
    g.glow = 0
    g.oval(x, y + 0.13, v - 1.2, 0.88, 0.62, 0.85, '#d7f2fe')
  }
}

function turret(g: Stage, u: number, y: number, v: number) {
  g.box(u, y + 2.35, v, 3.54, 8.3, 3.56, '#746963')
  g.box(u, y + 6.46, v, 3.82, 0.54, 3.82, '#a39484')
  for (const s of both)
    for (let j = -1; j <= 1; j++) {
      g.box(u + j * 1.47, y + 7, v + s * 1.49, 0.78, 0.84, 0.78, '#928579')
      if (!j) g.box(u + s * 1.49, y + 7, v, 0.78, 0.84, 0.78, '#928579')
      g.glow = 0.67
      g.box(u + s * 0.88, y + 4.3, v - 1.79, 0.24, 1, 0.05, gold)
      g.glow = 0
    }
  g.box(u, y + 7.82, v, 0.1, 3.55, 0.1, wood)
  g.motion(0.12, 0.08, 0.23, 2)
  g.tri([u, y + 9.54, v], [u, y + 8.41, v], [u + 2.1, y + 9.03, v], g.a)
  g.motion()
}

// An unmarked destination on a side road. Buildings are independent so the
// street can climb, and a second tier can rise behind the road frontage.
export function hiddenCourt(g: Stage) {
  const area = districts[g.site.region]
  const shrine = area === 'shrine',
    polar = area === 'polar'
  const house = shrine
    ? 'watch-pavilion'
    : area === 'port' || area === 'fjord'
      ? 'boathouse'
      : area === 'plaza' || area === 'vine'
        ? 'trattoria'
        : 'croft-shop'
  for (const s of both) {
    for (let i = -1; i <= 1; i++) {
      const u = i * 13,
        v = s * (i === 0 ? 13 : 10)
      const y = g.land(u, v, 4)
      if (y === null) continue
      if (polar) icefall(g, u, y, v)
      else if (area === 'fjord' && i === 0) g.model(g.season === 'winter' ? 'spruce-snow' : 'cedar', u, y, v, 1.1)
      else if (area === 'moor' || area === 'red') turret(g, u, y, v)
      else {
        g.model(house, u, y, v, i === 0 ? 1.32 : 1, s === 1 ? i * 0.21 : 3.14 + i * 0.21)
        if (shrine && !i) g.model('watch-pavilion', u, y + 4.85, v, 0.91)
        if (area === 'plaza' && !i) g.model('trattoria', u, y + 5.7, v, 0.93)
      }
      g.footprint(u, v, 3.8)
    }
    for (let i = -5; i <= 5; i++) {
      const u = i * 4,
        v = s * 6.8
      const y = g.land(u, v, 0.8)
      if (y === null) continue
      lantern(g, u, y, v, i % 2 ? gold : g.a)
    }
  }
  // An arc of rising lights marks even a narrow ledge with no buildable plot.
  for (let i = 0; i < 20; i++) {
    g.glow = 1.12
    g.motion(3, 10, 2, 0.07, i * 0.618, 1)
    g.oval(13 * Math.cos(i * 2.35), 8 + (i % 6), 8 * Math.sin(i * 2.35), 0.39, 0.46, 0.39, i % 3 ? g.b : gold, 4)
  }
  g.motion()
  g.glow = 0
}

export function vergeStory(g: Stage) {
  const { region, seed, kind } = g.site
  const area = districts[region]
  const winter = g.season === 'winter'
  const frost = area === 'polar' || (winter && ['moor', 'high', 'fjord', 'pasture'].includes(area))
  const dry = area === 'red'
  const choice = (seed >>> 8) % 7
  if (kind === 'songbirds') {
    flight(g, true)
    return
  }
  if (['falcons', 'gulls', 'gliders', 'cranes', 'carp', 'kites'].includes(kind) && choice < 4) {
    flight(g)
    return
  }
  for (const v of [10, -10, 13, -13]) {
    const y = g.land(0, v, 3.4)
    if (y === null || Math.abs(g.ground(0, v + 2) - g.ground(0, v - 2)) > 2.1) continue
    g.footprint(0, v, 2.65)
    if (area === 'polar' && choice < 4) icefall(g, 0, y, v)
    else if (area === 'moor' && choice === 0) turret(g, 0, y, v)
    else if (choice === 1 || choice === 2) {
      if (dry) {
        for (let i = -1; i <= 1; i++) {
          const h = 2 + 2 * Math.cos(i)
          g.oval(i * 1.5, y + 0.2, v, 1.25, h, 1.5, '#b8542d', 5)
          g.oval(i * 1.5, y + h - 0.34, v, 1.22, 0.42, 1.23, '#f09453', 5)
        }
      } else {
        const house =
          area === 'shrine'
            ? 'watch-pavilion'
            : area === 'port' || area === 'fjord'
              ? 'boathouse'
              : area === 'plaza' || area === 'vine'
                ? 'trattoria'
                : 'croft-shop'
        g.model(house, 0, y, v, 0.84, v > 0 ? 0.27 : 2.86)
        lantern(g, -2.5, y, v, gold)
      }
    } else if (choice === 3 || dry) {
      for (const s of both) g.box(s * 2.4, y + 1.42, v, 0.14, 4.35, 0.14, wood)
      for (let j = -4; j <= 4; j++) {
        const x = j * 0.51,
          h = y + 2.92 + x * x * 0.1
        g.bar([x - 0.27, h - 0.054 * x, v], [x + 0.27, h + 0.054 * x, v], 0.042, wood)
        g.motion(0.04, 0.04, 0.14, 2.3, j * 0.37)
        g.tri(
          [x - 0.24, h, v],
          [x + 0.24, h, v],
          [x + 0.08, h - 0.9, v + 0.22],
          j % 3 === 0 ? cream : j % 2 ? g.a : g.b,
        )
        g.motion()
      }
      if (dry) g.model('brazier', 0, y, v, 0.85)
      else g.box(0, y + 0.34, v, 3.5, 0.7, 1.18, wood)
    } else {
      const tree = frost
        ? 'spruce-snow'
        : area === 'shrine' || g.season === 'spring'
          ? 'judas'
          : area === 'high' || area === 'fjord'
            ? 'cedar'
            : 'fig'
      g.model(tree, 0, y, v, 0.8 + (seed % 13) * 0.033, seed % 6)
      if (area === 'shrine' || area === 'plaza' || choice === 4) {
        for (const s of both) lantern(g, s * 2.3, y, v, area === 'shrine' ? '#ff633a' : gold)
      } else {
        for (let i = 0; i < 5; i++) {
          const x = i - 2
          g.oval(x, y + 0.21, v - 1, 0.8, 0.58, 0.68, frost ? '#dcf2ff' : g.season === 'autumn' ? '#cd6831' : '#71933d')
          if (!frost) g.oval(x, y + 0.69, v - 1.3, 0.32, 0.21, 0.31, i % 2 ? g.a : g.b)
        }
      }
    }
    return
  }
  flight(g)
}

// Wind carries petals, leaves, lanterns or snow across the festival approach.
// The four seasonal palettes share the existing particle motion in the scene mesh.
export function festivalSeason(g: Stage) {
  const area = districts[g.site.region]
  const winter = g.season === 'winter' && ['high', 'fjord', 'polar', 'moor', 'pasture'].includes(area)
  const spring = g.season === 'spring' || g.site.region === 'japan'
  const autumn = g.season === 'autumn'
  const colour = winter ? '#ceeeff' : spring ? '#ffa6be' : autumn ? '#ff852b' : g.a
  const drifting = winter || spring || autumn
  for (let j = 0; j < 30; j++) {
    const x = 19 * Math.sin(j * 23 + g.site.seed),
      z = 12 * Math.cos(j * 2.42)
    const h = drifting ? 10 : 8 + (j % 9)
    g.motion(6, drifting ? -8 : 15, 2, 0.09 + (j % 5) * 0.009, j * 0.618, 1)
    g.glow = drifting ? 0.14 : 0.74
    const r = drifting ? 0.133 : 0.38
    g.tri([x - r, h, z - r], [x + r, h + 0.1, z], [x, h + r * 1.7, z + r], j % 3 ? colour : gold)
  }
  g.motion()
  g.glow = 0
  if (area === 'plaza' || (area === 'shrine' && g.site.region !== 'china')) {
    for (const s of both)
      for (let k = 0; k < 6; k++) {
        const u = 15 + k * 2.7,
          v = 7 * s,
          y = g.land(u, v, 0.75)
        if (y !== null) lantern(g, u, y, v, k % 2 ? gold : g.a)
      }
  }
}
