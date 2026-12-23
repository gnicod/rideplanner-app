// Mirror of the index.css tokens for canvas, MapLibre paint, map pins and print, which
// cannot read CSS variables cheaply. Change a colour here AND in index.css.
// Components never hold hex values: they read this file or use the Tailwind tokens.

import type { POICategoryKey, SurfaceType } from '../types'

type Mode = 'light' | 'dark'

/** Gradient ramp, lightness drops as the road steepens. Thresholds live in gradeColor() */
export const GRADE = {
  light: { down: '#3f86d6', flat: '#6fb25a', easy: '#c3cc3d', moderate: '#edb12e', hard: '#e4602a', steep: '#b0122e', casing: 'rgba(21, 24, 29, 0.55)' },
  dark: { down: '#6aa6ee', flat: '#7cc766', easy: '#d2da4f', moderate: '#f2be45', hard: '#f07040', steep: '#ef4056', casing: 'rgba(0, 0, 0, 0.6)' },
}

/**
 * The course: map route line, profile selection, your position. The map basemap stays
 * light in both themes, so the map line uses `line`; the dark UI (profile canvas) uses `lineDark`
 */
export const COURSE = {
  line: '#e0187a',
  lineDark: '#ff3d96',
  casing: '#ffffff',
  halo: 'rgba(21, 24, 29, 0.35)',
  haloDark: 'rgba(0, 0, 0, 0.5)',
}

/** Brand surfaces and ink, for the browser chrome and SVG drawn outside the DOM tree */
export const SURFACE = {
  light: { bgMain: '#eef0f3', card: '#ffffff', ink: '#15181d', muted: '#5a6472', border: '#d6dbe1' },
  dark: { bgMain: '#0f1216', card: '#161a21', ink: '#eceff3', muted: '#9aa4b2', border: '#2a313b' },
}

/**
 * Route data drawn on the profile canvas and the map. Wind: violet head, teal tail, slate
 * cross (hatched). Cross is not ochre: the loose-gravel brown sits in the band right under it
 */
export const DATA = {
  light: {
    gap: '#b91c1c', gapTint: 'rgba(185, 28, 28, 0.08)', gapHatch: 'rgba(185, 28, 28, 0.2)',
    gapStale: '#a16207', gapStaleTint: 'rgba(161, 98, 7, 0.08)', gapStaleHatch: 'rgba(161, 98, 7, 0.22)',
    head: '#6a48d7', tail: '#0e9384', cross: '#4d6a86',
    axis: '#5a6472', grid: 'rgba(21, 24, 29, 0.08)', ink: '#15181d', area: 'rgba(21, 24, 29, 0.07)',
    guide: 'rgba(21, 24, 29, 0.35)', cursor: 'rgba(21, 24, 29, 0.75)',
    stageOdd: 'rgba(21, 24, 29, 0.035)', stageEven: 'rgba(21, 24, 29, 0.09)', stageMarker: '#15181d',
    danger: '#b91c1c', warning: '#a16207', success: '#15803d', info: '#1d4ed8',
  },
  dark: {
    gap: '#f87171', gapTint: 'rgba(248, 113, 113, 0.12)', gapHatch: 'rgba(248, 113, 113, 0.28)',
    gapStale: '#facc15', gapStaleTint: 'rgba(250, 204, 21, 0.1)', gapStaleHatch: 'rgba(250, 204, 21, 0.25)',
    head: '#8b6cf0', tail: '#2bb5a3', cross: '#8aa4bf',
    axis: '#9aa4b2', grid: 'rgba(236, 239, 243, 0.08)', ink: '#eceff3', area: 'rgba(236, 239, 243, 0.07)',
    guide: 'rgba(236, 239, 243, 0.35)', cursor: 'rgba(236, 239, 243, 0.8)',
    stageOdd: 'rgba(236, 239, 243, 0.03)', stageEven: 'rgba(236, 239, 243, 0.08)', stageMarker: '#eceff3',
    danger: '#f87171', warning: '#facc15', success: '#4ade80', info: '#60a5fa',
  },
}

/** Effort presets: a ramp of the course colour, effort is about you */
export const EFFORT = {
  light: { endurance: '#f3b6ce', tempo: '#e0187a', race: '#7a0a36' },
  dark: { endurance: '#6b2344', tempo: '#ff3d96', race: '#ffb3d1' },
}

/**
 * Category colours: pins, note markers, list tiles. Pins always carry an icon, so a hue
 * may repeat at pin scale; never on the route line or the profile.
 * `light` values carry a white glyph (map pins, light UI); `dark` values carry an ink glyph
 */
export const CATEGORY: Record<Mode, Record<POICategoryKey, string>> = {
  light: {
    water: '#0284c7', food: '#b45309', rest: '#9a3412', bicycle: '#334155', mountain: '#6b4f3a',
    viewpoint: '#15803d', danger: '#b91c1c', firstaid: '#0f766e', sprint: '#1d4ed8', feed: '#4d7c0f',
    meeting: '#334155', generic: '#5a6472', toilets: '#6b5b8c',
  },
  dark: {
    water: '#38bdf8', food: '#fbbf24', rest: '#fb923c', bicycle: '#cbd5e1', mountain: '#d6b89c',
    viewpoint: '#4ade80', danger: '#f87171', firstaid: '#2dd4bf', sprint: '#60a5fa', feed: '#a3e635',
    meeting: '#cbd5e1', generic: '#9aa4b2', toilets: '#c4b5fd',
  },
}

/** No-go zones on the map: saved ones are a hard avoid, session-only ones are temporary */
export const NOGO = { saved: '#b91c1c', session: '#a16207', drawing: '#b91c1c', firstVertex: '#15803d', vertexRim: '#ffffff' }

/** Roadbook print: black ink on white paper, it must survive a photocopier */
export const PRINT = { ink: '#15181d', paper: '#ffffff', rule: '#bbbbbb', area: '#d9d9d9' }

/**
 * Descent strip: slate, never blue (blue is water). Lightness steps with the drop (0-3, 3-6,
 * 6-9, 9-12, 12%+), so it reads in greyscale; `rise` is a block that climbs inside a descent.
 * `text` is the figure's colour on each step. `line`/`casing` draw a picked block on the map
 */
export const DESCENT = {
  light: {
    steps: ['#e2e8f0', '#cbd5e1', '#94a3b8', '#64748b', '#334155'],
    text: ['#15181d', '#15181d', '#15181d', '#ffffff', '#ffffff'],
    rise: '#f8fafc', riseText: '#5a6472',
  },
  dark: {
    steps: ['#1e293b', '#334155', '#475569', '#64748b', '#94a3b8'],
    text: ['#eceff3', '#eceff3', '#eceff3', '#ffffff', '#0f1216'],
    rise: '#0f1216', riseText: '#9aa4b2',
  },
  line: '#334155',
  casing: '#ffffff',
  /** Print tint per step: ink at these opacities on paper */
  printAlpha: [0.06, 0.18, 0.34, 0.55, 0.8],
}

/** The ramp step of a descent block: 0 (under 3% down) to 4 (12% and more), -1 for a rise */
export function descentStep(grad: number): number {
  if (grad > 0.5) return -1
  const drop = -grad
  if (drop < 3) return 0
  if (drop < 6) return 1
  if (drop < 9) return 2
  if (drop < 12) return 3
  return 4
}

/**
 * Road surface band (profile and roadbook). The fills step down in lightness (paved
 * lightest, dirt darkest) so they still read in greyscale and on a black-and-white print;
 * loose gravel, cobbles and unknown also carry a pattern (SURFACE_PATTERNS) drawn in `ink`.
 * Cobbles are a stone grey, not a hue: purple already means headwind. The roadbook uses
 * `light` on paper with PRINT.ink patterns
 */
export const SURFACE_COLORS = {
  light: {
    fill: {
      'paved': SURFACE.light.border,
      'compacted-gravel': '#d2a85a',
      'loose-gravel': '#b7832f',
      'unpaved-dirt': '#6b4423',
      'cobbles': '#8a8178',
      'unknown': SURFACE.light.bgMain,
    } satisfies Record<SurfaceType, string>,
    ink: withAlpha(SURFACE.light.ink, 0.55),
  },
  dark: {
    fill: {
      'paved': '#4a5360',
      'compacted-gravel': '#c9a55f',
      'loose-gravel': '#a8752a',
      'unpaved-dirt': '#8a5a33',
      'cobbles': '#8c857d',
      'unknown': SURFACE.dark.border,
    } satisfies Record<SurfaceType, string>,
    ink: withAlpha(SURFACE.dark.ink, 0.6),
  },
}

/** Texture on top of the surface fill: dots = loose stones, checker = setts, hatch = no data */
export const SURFACE_PATTERNS: Partial<Record<SurfaceType, 'dots' | 'checker' | 'hatch'>> = {
  'loose-gravel': 'dots',
  'cobbles': 'checker',
  'unknown': 'hatch',
}

/**
 * Basemap cartography for the vector map styles (lib/map-styles.ts paints the OpenFreeMap
 * layers with these). Rules, so the course line and the data overlays always win:
 * - no ramp hue on the basemap: roads are greys, never red, orange or yellow (the gradient
 *   ramp and the magenta course own those); traffic = heavier grey, quiet roads = white
 * - blue = water and cycleways; browns = surface (tracks, unpaved), the same family as the
 *   profile's surface band; summits and passes use the mountain category brown
 * - drinking water uses the water category colour, the same as the refill pins
 */
export interface MapPalette {
  land: string; landuse: string; industrial: string; wood: string; grass: string; sand: string; glacier: string
  water: string; waterLine: string; building: string; buildingLine: string
  motorway: string; motorwayCasing: string; main: string; mainCasing: string
  secondary: string; secondaryCasing: string; quiet: string; quietCasing: string
  minor: string; minorCasing: string; track: string; trackCasing: string
  path: string; cycleway: string; rail: string; boundary: string
  labelPlace: string; labelRoad: string; labelPoi: string; labelWater: string; labelHalo: string
  summit: string; summitLabel: string; drinkingWater: string; pointRim: string
  cycleRoute: string; gravel: string; dirt: string; cobbles: string
}

export const MAP_STYLE = {
  /** Road map: a quiet paper map, grey where the traffic is, white where you want to ride */
  road: {
    land: '#f2f1ed', landuse: '#e9e7e2', industrial: '#e5e3de', wood: '#d5e2c7', grass: '#e4ebd8', sand: '#ece6d6', glacier: '#eef3f6',
    water: '#b9d4e6', waterLine: '#8fb6d2', building: '#dedbd4', buildingLine: '#cfcbc3',
    motorway: '#a9aeb5', motorwayCasing: '#7f858d', main: '#c7cbd0', mainCasing: '#8f959d',
    secondary: '#e6e8ea', secondaryCasing: '#9ea3a9', quiet: '#ffffff', quietCasing: '#9f9a90',
    minor: '#ffffff', minorCasing: '#b9b4aa', track: '#ead8ae', trackCasing: '#c2a06a',
    path: '#9a948a', cycleway: '#2f6690', rail: '#b3b6ba', boundary: '#b5b0b8',
    labelPlace: '#2a2f36', labelRoad: '#5a6472', labelPoi: '#5a6472', labelWater: '#46708f', labelHalo: '#ffffff',
    summit: CATEGORY.light.mountain, summitLabel: '#4a3a2c', drinkingWater: CATEGORY.light.water, pointRim: '#ffffff',
    cycleRoute: '#2f6690', gravel: '#b7832f', dirt: '#6b4423', cobbles: '#8a8178',
  } satisfies MapPalette,
  /** Gravel map: tracks and trails are the hero in surface browns, paved roads step back */
  gravel: {
    land: '#f1efe8', landuse: '#e8e5dd', industrial: '#e4e1da', wood: '#c9d8b8', grass: '#dde6cc', sand: '#ebe2cc', glacier: '#eef3f6',
    water: '#b6d2e4', waterLine: '#8ab2cf', building: '#dcd8cf', buildingLine: '#cdc8be',
    motorway: '#c3c6ca', motorwayCasing: '#a0a4aa', main: '#d6d8db', mainCasing: '#aaaeb3',
    secondary: '#f3f3f1', secondaryCasing: '#bdbdb8', quiet: '#ffffff', quietCasing: '#c4c0b6',
    minor: '#ffffff', minorCasing: '#cdc9c0', track: '#a8742a', trackCasing: '#f1efe8',
    path: '#6b4423', cycleway: '#2f6690', rail: '#b8bbbe', boundary: '#bab5bc',
    labelPlace: '#2a2f36', labelRoad: '#5a6472', labelPoi: '#5a6472', labelWater: '#46708f', labelHalo: '#ffffff',
    summit: CATEGORY.light.mountain, summitLabel: '#4a3a2c', drinkingWater: CATEGORY.light.water, pointRim: '#ffffff',
    cycleRoute: '#2f6690', gravel: '#b7832f', dirt: '#6b4423', cobbles: '#8a8178',
  } satisfies MapPalette,
  /** Dark map: lifted a step above the dark app chrome, labels AA on the land */
  dark: {
    land: '#1b1f25', landuse: '#20252c', industrial: '#22272e', wood: '#1a261f', grass: '#1e2822', sand: '#27251f', glacier: '#242b32',
    water: '#132a3c', waterLine: '#28506f', building: '#272d35', buildingLine: '#2f363f',
    motorway: '#5b6470', motorwayCasing: '#3a414b', main: '#4b535e', mainCasing: '#343b44',
    secondary: '#3f4650', secondaryCasing: '#2e343c', quiet: '#39404a', quietCasing: '#2a3037',
    minor: '#333a43', minorCasing: '#262b32', track: '#7a6040', trackCasing: '#1b1f25',
    path: '#6b7480', cycleway: '#5b93c6', rail: '#3f464f', boundary: '#4d525a',
    labelPlace: '#e2e6eb', labelRoad: '#a3adba', labelPoi: '#8f99a7', labelWater: '#7ea6c7', labelHalo: '#12151a',
    summit: CATEGORY.dark.mountain, summitLabel: '#d6b89c', drinkingWater: CATEGORY.dark.water, pointRim: '#12151a',
    cycleRoute: '#5b93c6', gravel: '#c9a55f', dirt: '#8a5a33', cobbles: '#8c857d',
  } satisfies MapPalette,
  /** Raster maps can't be repainted: calm them so the course line stays on top */
  raster: {
    // Topo is dense at z12 (contours, orange roads): greyed and lifted so the course wins
    topo: { saturation: -0.7, contrast: -0.2, brightnessMin: 0.12 },
    cycling: { saturation: -0.15, contrast: 0, brightnessMin: 0 },
    satellite: { saturation: -0.2, contrast: 0, brightnessMin: 0 },
  },
  /** Hillshade over the light maps and over the dark map */
  hillshade: {
    light: { shadow: '#000000', highlight: '#ffffff', accent: '#000000' },
    dark: { shadow: '#000000', highlight: 'rgba(255, 255, 255, 0.12)', accent: '#000000' },
  },
  /** Layers sheet thumbnails for the raster maps (the vector ones use their palette) */
  thumb: {
    topo: { land: '#f3efdc', wood: '#b9d59b', water: '#9fd1ec', road: '#e7a35c', contour: '#c9a77c' },
    cycling: { land: '#f2efe6', wood: '#cfe3b5', water: '#aad3df', road: '#ffffff', contour: '#2f5fd0' },
    satellite: { land: '#4b5a3c', wood: '#2f3f28', water: '#1f3f55', road: '#b8b1a2', contour: '#6a6f5a' },
  },
}

export function isDarkTheme(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
}

export function palette(isDark: boolean) {
  const mode: Mode = isDark ? 'dark' : 'light'
  return {
    grade: GRADE[mode],
    data: DATA[mode],
    effort: EFFORT[mode],
    surface: SURFACE[mode],
    category: CATEGORY[mode],
    course: isDark ? COURSE.lineDark : COURSE.line,
  }
}

/** Same thresholds as before the redesign; utils/geo.gradientColor delegates here */
export function gradeColor(pct: number, isDark = false): string {
  const g = GRADE[isDark ? 'dark' : 'light']
  if (pct < -1) return g.down
  if (pct < 1) return g.flat
  if (pct < 4) return g.easy
  if (pct < 7) return g.moderate
  if (pct < 11) return g.hard
  return g.steep
}

/** `#rrggbb` to `rgba(r, g, b, a)`, for canvas fills built from a token */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}
