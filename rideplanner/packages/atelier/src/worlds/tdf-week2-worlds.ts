import type { AtelierWorldData } from '../types'
import {
  alpinePeakField,
  buildAnalyticalWorld,
  cirqueWallHeight,
  gorgeCanyonHeight,
  ridgeCrest,
  smooth,
  WEST_CORRIDOR_TERRAIN_BOUNDS,
} from './catalunya-worlds'

// =========================================================================
// STAGE 8: Rocamadour & Vallée de la Dordogne (~13.4 km, Hilly Cliff Canyon)
// =========================================================================
export function buildTdfRocamadourData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 255 + Math.sin((z - 580) * 0.0034) * 52

  const waypoints: Array<[number, number, number]> = [
    [420, 8, 1080],
    [255, 10, 580],
    [95, 16, 220],
    [-45, 28, -80],
    [-220, 52, -720],
    [-410, 86, -1180],
    [-590, 122, -320],
    [-640, 168, 860],
    [-860, 206, 1160],
    [-1060, 248, 160],
    [-1190, 286, -940],
    [-1490, 314, -1040],
    [-1680, 330, -80],
    [-1790, 335, 980],
    [-1910, 338, 120],
    [-1980, 340, -380],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([riverCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-08-rocamadour-dordogne',
    worldKind: 'mountain',
    regionStyle: 'dordogne-cliff',
    waterStyle: 'river',
    festiveBanners: true,
    baseAlt: 120,
    waterSurfaceY: 0,
    originLng: 1.617,
    originLat: 44.799,
    waypoints,
    townStops: [
      { sFraction: 0.07, name: 'Gorges de l’Alzou' },
      { sFraction: 0.48, name: 'L’Hospitalet' },
      { sFraction: 0.96, name: 'Sanctuaire de Rocamadour' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 45), sEnd: wpS[1] + 45, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'albiac-valley',
        name: 'Albiac',
        sStart: wpS[1] + 100,
        sEnd: wpS[3] - 10,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
      {
        id: 'rocamadour-spur',
        name: 'L’Hospitalet',
        sStart: wpS[12] - 80,
        sEnd: wpS[12] + 90,
        side: -1,
        hasPlaza: true,
        density: 'hamlet',
        mountainStyle: true,
      },
    ],
    cliffFormations: [
      { x: -1360, z: -220, rx: 195, rz: 135, botY: 120, topY: 420, yaw: 0.25, leanX: -8, leanZ: 6, kind: 'cliff-wall', phase: 0.6, ribFreq: 6, steps: 9, tintHex: '#e6d4b5' },
    ],
    signatureLandmarks: [
      { kind: 'citadel', x: -1450, z: -260, yaw: 0.3, scale: 1.12, wallHex: '#e8d7b6', roofHex: '#6c5a4b' },
      { kind: 'sanctuary', x: -1290, z: -185, yaw: 0.25, scale: 0.92, wallHex: '#eadac0', roofHex: '#9d593e' },
    ],
    forestZone: { oakRatio: 0.78, cypressRatio: 0.14, pineRatio: 0.08, valleyClusterTarget: 320 },
    lightOverride: { sunAzDeg: 108, sunElDeg: 24 },
    heroCamera: {
      camOffset: [-95, 48, -165],
      lookAt: [-1260, 250, -210],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1360, 390, -240],
      [215, 92, 420],
    ],
    riverCenterX,
    riverHalfWidth: 18,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 90, step: 24 },
        { end: 420, step: 6.5 },
        { end: 760, step: 24 },
      ],
      zMin: -3200,
      zSegs: [
        { end: -1000, step: 140 },
        { end: 1300, step: 16 },
        { end: 3200, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 180, pz - 120)
      const gorgeWalls = gorgeCanyonHeight(px, pz, riverCenterX, 140, 175, 340)
      const causse = 8 + smooth(180, -1900, px) * 280 + ridgeCrest(px * 0.00055, pz * 0.00055) * 36
      const farRim = smooth(2100, 6400, distOut) * (200 + alpinePeakField(px, pz, 0.0003) * 310)
      return causse + gorgeWalls + farRim
    },
  })
}

// =========================================================================
// STAGE 9: Col du Tourmalet & Pic du Midi (~12.6 km, Pyrenees HC)
// =========================================================================
export function buildTdfTourmaletData(): AtelierWorldData {
  const gaveCenterX = (z: number): number => 240 + Math.sin((z - 640) * 0.0036) * 46

  const waypoints: Array<[number, number, number]> = [
    [400, 14, 1140],
    [240, 18, 640],
    [110, 28, 380],
    [5, 44, 60],
    [-145, 96, -560],
    [-295, 168, -1030],
    [-465, 248, -570],
    [-510, 334, 450],
    [-685, 412, 1100],
    [-845, 496, 290],
    [-945, 578, -710],
    [-1220, 648, -1280],
    [-1395, 706, -220],
    [-1540, 752, 1080],
    [-1760, 782, 380],
    [-1910, 800, -740],
    [-2040, 810, -1080],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([gaveCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-09-col-du-tourmalet',
    worldKind: 'mountain',
    regionStyle: 'pyrenees-hc',
    waterStyle: 'river',
    festiveBanners: true,
    baseAlt: 1305,
    waterSurfaceY: 0,
    snowLineY: 640,
    originLng: 0.145,
    originLat: 42.908,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Barèges' },
      { sFraction: 0.62, name: 'La Mongie' },
      { sFraction: 0.97, name: 'Col du Tourmalet (2115 m)' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 42), sEnd: wpS[1] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'bareges-bourg',
        name: 'Barèges',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 20,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [
      { x: -2360, z: -860, rx: 195, rz: 150, botY: 480, topY: 1220, yaw: -0.2, leanX: -12, leanZ: 14, kind: 'agulla', phase: 1.9, ribFreq: 7, steps: 10, tintHex: '#c7c1ba' },
    ],
    waterfalls: [
      { topX: -1580, topY: 640, topZ: -380, botX: -1480, botY: 360, botZ: -320, width: 14, tintHex: '#dff6ff' },
    ],
    signatureLandmarks: [
      { kind: 'observatory', x: -2340, z: -840, yaw: 0.3, scale: 1.35, wallHex: '#f4efe4' },
      { kind: 'chalet-refuge', x: -1990, z: -420, yaw: 0.45, scale: 1.1 },
    ],
    forestZone: { oakRatio: 0.25, cypressRatio: 0.0, pineRatio: 0.75, valleyClusterTarget: 310 },
    lightOverride: { sunAzDeg: 118, sunElDeg: 22 },
    heroCamera: {
      camOffset: [-85, 110, 290],
      lookAt: [-1680, 560, -340],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1860, 860, -480],
      [215, 110, 480],
    ],
    riverCenterX: gaveCenterX,
    riverHalfWidth: 15,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 90, step: 24 },
        { end: 400, step: 6.5 },
        { end: 720, step: 24 },
      ],
      zMin: -3600,
      zSegs: [
        { end: -1200, step: 140 },
        { end: 1300, step: 16 },
        { end: 3600, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 200, pz - 150)
      const pyrenees = 10 + smooth(260, -2100, px) * 795 + ridgeCrest(px * 0.00052, pz * 0.00052) * 56
      const cirqueRim = cirqueWallHeight(px, pz, -780, -380, 1550, 2380, 520)
      const farPeaks = smooth(2100, 6800, distOut) * (460 + alpinePeakField(px, pz, 0.00028) * 1250)
      return pyrenees + cirqueRim + farPeaks
    },
  })
}

// =========================================================================
// STAGE 10: Cirque de Gavarnie (~12.0 km, Glacial Amphitheatre & Waterfalls)
// =========================================================================
export function buildTdfGavarnieData(): AtelierWorldData {
  const gaveCenterX = (z: number): number => 245 + Math.sin((z - 630) * 0.0038) * 44

  const waypoints: Array<[number, number, number]> = [
    [400, 12, 1120],
    [245, 16, 630],
    [110, 26, 360],
    [5, 42, 60],
    [-150, 88, -800],
    [-315, 148, -1240],
    [-465, 212, -460],
    [-520, 278, 860],
    [-695, 344, 1160],
    [-865, 410, 240],
    [-985, 474, -960],
    [-1240, 526, -1080],
    [-1415, 574, -120],
    [-1580, 604, 760],
    [-1750, 626, 560],
    [-1880, 640, -180],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([gaveCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-10-cirque-gavarnie',
    worldKind: 'mountain',
    regionStyle: 'pyrenees-hc',
    waterStyle: 'river',
    festiveBanners: true,
    baseAlt: 1365,
    waterSurfaceY: 0,
    snowLineY: 540,
    originLng: -0.011,
    originLat: 42.732,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Gèdre' },
      { sFraction: 0.45, name: 'Village de Gavarnie' },
      { sFraction: 0.96, name: 'Cirque de Gavarnie' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 42), sEnd: wpS[1] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'gavarnie-village',
        name: 'Gavarnie',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 20,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [],
    waterfalls: [
      { topX: -1880, topY: 940, topZ: -180, botX: -1760, botY: 395, botZ: -145, width: 22, tintHex: '#dcf6ff' },
      { topX: -2020, topY: 980, topZ: -560, botX: -1910, botY: 420, botZ: -510, width: 17, tintHex: '#e4f8ff' },
    ],
    signatureLandmarks: [
      { kind: 'chapel', x: -1840, z: -120, yaw: 0.25, scale: 1.05, wallHex: '#ddd4c2', roofHex: '#48505b' },
    ],
    forestZone: { oakRatio: 0.28, cypressRatio: 0.0, pineRatio: 0.72, valleyClusterTarget: 330 },
    lightOverride: { sunAzDeg: 128, sunElDeg: 23 },
    heroCamera: {
      camOffset: [40, 52, -165],
      lookAt: [-1850, 520, -240],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1740, 790, -220],
      [210, 96, 460],
    ],
    riverCenterX: gaveCenterX,
    riverHalfWidth: 16,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 90, step: 24 },
        { end: 400, step: 6.5 },
        { end: 720, step: 24 },
      ],
      zMin: -3400,
      zSegs: [
        { end: -1100, step: 140 },
        { end: 1300, step: 16 },
        { end: 3400, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 200, pz - 120)
      const cirqueSlope = 10 + smooth(260, -2050, px) * 630 + ridgeCrest(px * 0.00054, pz * 0.00054) * 52
      const amphitheatreWall = cirqueWallHeight(px, pz, -750, -220, 1380, 2150, 620)
      const farPeaks = smooth(2100, 6600, distOut) * (440 + alpinePeakField(px, pz, 0.0003) * 1250)
      return cirqueSlope + amphitheatreWall + farPeaks
    },
  })
}

// =========================================================================
// STAGE 11: Cité de Carcassonne & Corbières (~15.0 km, Rolling Fortress)
// =========================================================================
export function buildTdfCarcassonneData(): AtelierWorldData {
  const audeCenterX = (z: number): number => 260 + Math.sin((z - 480) * 0.0028) * 48

  const waypoints: Array<[number, number, number]> = [
    [450, 6, 940],
    [260, 8, 480],
    [65, 10, 40],
    [-420, 26, -240],
    [-1240, 48, -420],
    [-2360, 68, -140],
    [-3580, 92, 180],
    [-4880, 124, -120],
    [-6240, 154, -440],
    [-7640, 118, -140],
    [-9080, 162, 180],
    [-10520, 204, -120],
    [-11980, 236, -320],
    [-13480, 198, -60],
    [-14550, 182, -120],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1600; z <= 1600; z += 160) riverLine.push([audeCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-11-carcassonne-corbieres',
    worldKind: 'mountain',
    regionStyle: 'languedoc-citadel',
    biomeMode: 'golden-plains',
    waterStyle: 'river',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 108,
    waterSurfaceY: 0,
    originLng: 2.364,
    originLat: 43.206,
    waypoints,
    townStops: [
      { sFraction: 0.07, name: 'Cité de Carcassonne' },
      { sFraction: 0.48, name: 'Lagrasse' },
      { sFraction: 0.96, name: 'Corbières' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 48), sEnd: wpS[1] + 48, pierCount: 3 }],
    villageSpecs: (wpS) => [
      {
        id: 'carcassonne-bastide',
        name: 'Trèbes-Bastide',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 25,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    signatureLandmarks: [
      { kind: 'citadel', x: -320, z: -260, yaw: 0.22, scale: 1.55, wallHex: '#dec89d', roofHex: '#525b68' },
      { kind: 'chapel', x: -5800, z: -380, yaw: -0.3, scale: 1.15, wallHex: '#e4cca4', roofHex: '#b2684b' },
    ],
    forestZone: { oakRatio: 0.62, cypressRatio: 0.3, pineRatio: 0.08, valleyClusterTarget: 290 },
    lightOverride: { sunAzDeg: 118, sunElDeg: 24 },
    heroCamera: {
      camOffset: [135, 48, 155],
      lookAt: [-310, 42, -230],
      fadeDistM: 225,
    },
    birdCenters: [
      [-310, 108, -240],
      [240, 62, 460],
    ],
    riverCenterX: audeCenterX,
    riverHalfWidth: 22,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 80, step: 28 },
        { end: 460, step: 7.0 },
        { end: 800, step: 28 },
      ],
      zMin: -3200,
      zSegs: [
        { end: -1000, step: 140 },
        { end: 1300, step: 18 },
        { end: 3200, step: 140 },
      ],
    },
    terrainBounds: WEST_CORRIDOR_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 100, pz)
      const hill = 6 + smooth(150, -12000, px) * 195 + ridgeCrest(px * 0.0005, pz * 0.0005) * 44
      const farCorbieres = smooth(2500, 7400, distOut) * (180 + ridgeCrest(px * 0.0003, pz * 0.0003) * 280)
      return hill + farCorbieres
    },
  })
}

// =========================================================================
// STAGE 12: Viaduc de Millau & Gorges du Tarn (~13.8 km, Gorge & Viaduct)
// =========================================================================
export function buildTdfMillauTarnData(): AtelierWorldData {
  const tarnCenterX = (z: number): number => 240 + Math.sin((z - 600) * 0.003) * 55

  const waypoints: Array<[number, number, number]> = [
    [410, 8, 1080],
    [240, 10, 600],
    [95, 16, 260],
    [-40, 28, -40],
    [-210, 56, -370],
    [-420, 96, -860],
    [-610, 142, 230],
    [-680, 192, 1120],
    [-910, 236, 550],
    [-1120, 282, -910],
    [-1240, 324, -1300],
    [-1560, 352, -400],
    [-1780, 368, 840],
    [-1890, 374, 1200],
    [-1980, 378, 60],
    [-2040, 380, -860],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([tarnCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-12-millau-gorges-tarn',
    worldKind: 'mountain',
    regionStyle: 'tarn-viaduct',
    waterStyle: 'river',
    festiveBanners: true,
    baseAlt: 342,
    waterSurfaceY: 0,
    originLng: 3.022,
    originLat: 44.078,
    waypoints,
    townStops: [
      { sFraction: 0.07, name: 'Gorges du Tarn' },
      { sFraction: 0.48, name: 'Viaduc de Millau' },
      { sFraction: 0.96, name: 'Causse du Larzac' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 46), sEnd: wpS[1] + 46, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'creissels',
        name: 'Creissels',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 15,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [],
    signatureLandmarks: [
      { kind: 'cable-viaduct', x: 230, z: -320, yaw: 0.04, scale: 0.88 },
      { kind: 'chapel', x: -1200, z: -180, yaw: 0.3, scale: 1.05, wallHex: '#eadac0', roofHex: '#aa5f42' },
    ],
    forestZone: { oakRatio: 0.6, cypressRatio: 0.22, pineRatio: 0.18, valleyClusterTarget: 310 },
    lightOverride: { sunAzDeg: 116, sunElDeg: 22 },
    heroCamera: {
      camOffset: [95, 44, 240],
      lookAt: [215, 112, -280],
      fadeDistM: 225,
    },
    birdCenters: [
      [-340, 210, -220],
      [215, 92, 420],
    ],
    riverCenterX: tarnCenterX,
    riverHalfWidth: 20,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 90, step: 24 },
        { end: 430, step: 6.5 },
        { end: 760, step: 24 },
      ],
      zMin: -3200,
      zSegs: [
        { end: -1000, step: 140 },
        { end: 1300, step: 16 },
        { end: 3200, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 180, pz - 120)
      const gorgeWalls = gorgeCanyonHeight(px, pz, tarnCenterX, 135, 175, 310)
      const tarnSlope = 8 + smooth(180, -1980, px) * 320 + ridgeCrest(px * 0.00052, pz * 0.00052) * 38
      const causseRim = smooth(2100, 6400, distOut) * (240 + alpinePeakField(px, pz, 0.0003) * 340)
      return tarnSlope + gorgeWalls + causseRim
    },
  })
}

// =========================================================================
// STAGE 13: Plateau de Valensole & Verdon (~14.4 km, Lavender & Turquoise Gorge)
// =========================================================================
export function buildTdfValensoleVerdonData(): AtelierWorldData {
  const verdonCenterX = (z: number): number => 255 + Math.sin((z - 480) * 0.0032) * 50

  const waypoints: Array<[number, number, number]> = [
    [430, 8, 960],
    [255, 10, 480],
    [70, 14, 60],
    [-390, 42, -220],
    [-1180, 88, -420],
    [-2280, 128, -120],
    [-3480, 162, 180],
    [-4760, 188, -140],
    [-6120, 212, -420],
    [-7520, 184, -80],
    [-8940, 216, 180],
    [-10380, 252, -120],
    [-11840, 278, -320],
    [-13300, 260, -80],
    [-14150, 285, -140],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1600; z <= 1600; z += 160) riverLine.push([verdonCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-13-valensole-verdon',
    worldKind: 'mountain',
    regionStyle: 'provence-lavender',
    biomeMode: 'lavender',
    waterStyle: 'river',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 420,
    waterSurfaceY: 0,
    originLng: 6.085,
    originLat: 43.838,
    waypoints,
    townStops: [
      { sFraction: 0.07, name: 'Moustiers-Sainte-Marie' },
      { sFraction: 0.45, name: 'Plateau de Valensole' },
      { sFraction: 0.96, name: 'Gorges du Verdon' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 44), sEnd: wpS[1] + 44, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'moustiers-village',
        name: 'Moustiers',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 20,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [],
    signatureLandmarks: [
      { kind: 'chapel', x: -380, z: -360, yaw: 0.35, scale: 1.25, wallHex: '#f4d9a6', roofHex: '#bc6d4c' },
    ],
    masiaSpecs: [
      { x: -240, z: -180, yaw: 0.25, w: 13, h: 6.4, d: 9.8, wallHex: '#f1cf92', roofHex: '#bf6d4b', pergola: true },
      { x: -820, z: -240, yaw: -0.2, w: 12.5, h: 6.2, d: 9.5, wallHex: '#f3dcb0', roofHex: '#b46546', pergola: true },
    ],
    forestZone: { oakRatio: 0.45, cypressRatio: 0.45, pineRatio: 0.1, valleyClusterTarget: 240 },
    lightOverride: { sunAzDeg: 118, sunElDeg: 24, sunColor: '#fff1d2', fogColor: '#bddaf2' },
    heroCamera: {
      camOffset: [-34, 42, -88],
      lookAt: [-780, 74, -180],
      fadeDistM: 225,
    },
    birdCenters: [
      [-520, 125, -240],
      [230, 68, 460],
    ],
    riverCenterX: verdonCenterX,
    riverHalfWidth: 18,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 90, step: 24 },
        { end: 430, step: 6.5 },
        { end: 760, step: 24 },
      ],
      zMin: -3200,
      zSegs: [
        { end: -1000, step: 140 },
        { end: 1300, step: 16 },
        { end: 3200, step: 140 },
      ],
    },
    terrainBounds: WEST_CORRIDOR_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 100, pz)
      const valensole = 8 + smooth(180, -3200, px) * 172 + smooth(-3200, -14200, px) * 105 + ridgeCrest(px * 0.00042, pz * 0.00042) * 20
      const farAlps = smooth(3800, 8800, distOut) * (240 + ridgeCrest(px * 0.00028, pz * 0.00028) * 360)
      return valensole + farAlps
    },
  })
}

// =========================================================================
// STAGE 14: Mont Ventoux — Le Géant de Provence (~11.6 km, Chalk Giant HC)
// =========================================================================
export function buildTdfMontVentouxData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 245 + Math.sin((z - 650) * 0.0036) * 44

  const waypoints: Array<[number, number, number]> = [
    [400, 12, 1140],
    [245, 16, 650],
    [110, 26, 380],
    [10, 42, 60],
    [-145, 98, -630],
    [-315, 174, -1210],
    [-465, 256, -200],
    [-510, 344, 660],
    [-690, 424, -70],
    [-855, 512, -860],
    [-955, 594, -1140],
    [-1240, 668, -390],
    [-1415, 728, 680],
    [-1565, 774, 1190],
    [-1690, 789, 1110],
    [-1790, 805, 855],
    [-1750, 819, 635],
    [-1810, 833, 447],
    [-1950, 847, 270],
    [-1960, 857, 105],
    [-1860, 872, -96],
    [-1865, 881, -228],
    [-1980, 894, -402],
    [-2065, 907, -578],
    [-2050, 916, -725],
    [-2108, 927, -888],
    [-2110, 939, -1070],
    [-2150, 950, -1225],
    [-2130, 954, -1260],
    [-2055, 959, -1300],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([riverCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-14-mont-ventoux',
    worldKind: 'mountain',
    regionStyle: 'ventoux-chalk',
    biomeMode: 'chalk-cliffs',
    waterStyle: 'river',
    festiveBanners: true,
    baseAlt: 1095,
    waterSurfaceY: 0,
    snowLineY: 560,
    originLng: 5.278,
    originLat: 44.174,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Bédoin' },
      { sFraction: 0.58, name: 'Chalet Reynard' },
      { sFraction: 1, name: 'Mont Ventoux (1910 m)' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 42), sEnd: wpS[1] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'bedoin-bourg',
        name: 'Bédoin',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 20,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [],
    signatureLandmarks: [
      { kind: 'observatory', x: -2184, z: -1264, yaw: 0.25, scale: 0.89, wallHex: '#f8f6ef' },
      { kind: 'chalet-refuge', x: -1240, z: -560, yaw: 0.35, scale: 1.05 },
    ],
    forestZone: { oakRatio: 0.35, cypressRatio: 0.2, pineRatio: 0.45, valleyClusterTarget: 290 },
    lightOverride: { sunAzDeg: 114, sunElDeg: 24 },
    heroCamera: {
      camOffset: [115, 62, 295],
      lookAt: [-1880, 560, -380],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1860, 860, -360],
      [215, 110, 480],
    ],
    riverCenterX: riverCenterX,
    riverHalfWidth: 14,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 90, step: 24 },
        { end: 400, step: 6.5 },
        { end: 720, step: 24 },
      ],
      zMin: -3600,
      zSegs: [
        { end: -1200, step: 140 },
        { end: 1300, step: 16 },
        { end: 3600, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 200, pz - 150)
      // A long limestone ridge follows the climb, with its crest immediately
      // west of the final bend. Open the eastern shoulder to the Rhône valley.
      const crest = Math.hypot((px + 2184) * 1.9, pz + 1264)
      const ridge = 818 - crest * 0.069 - Math.max(0, px + 2050) * 0.19
      const gullies = smooth(100, 760, crest) * (ridgeCrest(px * 0.002, pz * 0.002) * 22 + 7 * Math.sin(pz / 72))
      const footHills = 10 + smooth(260, -1450, px) * 115 + ridgeCrest(px * 0.0005, pz * 0.0005) * 36
      const farProvence = smooth(2400, 6200, distOut) * (180 + ridgeCrest(px * 0.00028, pz * 0.00028) * 260)
      return Math.max(footHills + farProvence, ridge + gullies - smooth(2300, 4300, crest) * 400)
    },
  })
}
