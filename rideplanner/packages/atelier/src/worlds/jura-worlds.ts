import type { AtelierWorldData } from '../types'
import {
  alpinePeakField,
  buildAnalyticalWorld,
  cirqueWallHeight,
  gorgeCanyonHeight,
  ridgeCrest,
  smooth,
} from './catalunya-worlds'

// =========================================================================
// STAGE 1 (Jura): Baume-les-Messieurs Reculee & Chateau-Chalon (~11.8 km)
// =========================================================================
export function buildBaumeChateauChalonData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 245 + Math.sin((z - 640) * 0.004) * 45

  const waypoints: Array<[number, number, number]> = [
    [405, 12, 1140], // 0: Valley meadow entry
    [325, 14, 880], // 1: Seille valley floor
    [245, 16, 640], // 2: Stone arch bridge over Seille!
    [125, 22, 410], // 3: Baume-les-Messieurs abbey village
    [15, 32, 100], // 4: Baume north houses beside Romanesque abbey
    [-130, 62, -680], // 5: Leg 1 inside sheer limestone reculee amphitheatre
    [-265, 95, -1160], // 6: Hairpin 1 north
    [-415, 148, -520], // 7: Leg 2 south overlooking reculee & cascades
    [-445, 202, 660], // 8: Hairpin 2 south
    [-600, 242, 1040], // 9: Turn north
    [-735, 292, 300], // 10: Leg 3 climbing Jura limestone cornice
    [-770, 336, -780], // 11: Hairpin 3 north
    [-990, 372, -1040], // 12: Switchback toward Nevy-sur-Seille spur
    [-1120, 405, -180], // 13: Vineyard terrace ridge
    [-1240, 422, 620], // 14: Hairpin 4 south
    [-1490, 434, 780], // 15: Vine plateau traverse
    [-1680, 442, 60], // 16: Perched spur approach
    [-1860, 448, -680], // 17: Chateau-Chalon north bend
    [-2040, 452, -160], // 18: Chateau-Chalon perch & watchtower
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1400; z <= 1400; z += 140) {
    riverLine.push([riverCenterX(z), z])
  }

  return buildAnalyticalWorld({
    id: 'baume-chateau-chalon-ghibli',
    worldKind: 'mountain',
    regionStyle: 'jura-recullee',
    waterStyle: 'river',
    baseAlt: 295,
    waterSurfaceY: 0,
    originLng: 5.646,
    originLat: 46.708,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Baume-les-Messieurs' },
      { sFraction: 0.65, name: 'Belvédère des Tufs' },
      { sFraction: 0.97, name: 'Château-Chalon' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[2] - 42), sEnd: wpS[2] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'baume-messieurs',
        name: 'Baume-les-Messieurs',
        sStart: wpS[2] + 95,
        sEnd: wpS[4] - 20,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
      {
        id: 'chateau-chalon',
        name: 'Château-Chalon',
        sStart: wpS[16] + 60,
        sEnd: wpS[17] - 35,
        side: -1,
        hasPlaza: true,
        density: 'hamlet',
        mountainStyle: true,
      },
    ],
    cliffFormations: [
      { x: -1380, z: -260, rx: 195, rz: 135, botY: 140, topY: 540, yaw: 0.3, leanX: -10, leanZ: 8, kind: 'cliff-wall', phase: 0.6, ribFreq: 6, steps: 9, tintHex: '#e6dcc5' },
      { x: -1650, z: -680, rx: 210, rz: 145, botY: 180, topY: 590, yaw: 0.45, leanX: -12, leanZ: 10, kind: 'cliff-wall', phase: 1.5, ribFreq: 7, steps: 10, tintHex: '#dcd0b8' },
    ],
    waterfalls: [
      { topX: -1310, topY: 445, topZ: -210, botX: -1260, botY: 215, botZ: -175, width: 16, tintHex: '#dcf5fc' },
      { topX: -1545, topY: 490, topZ: -620, botX: -1495, botY: 245, botZ: -575, width: 13, tintHex: '#e4f7ff' },
    ],
    signatureLandmarks: [
      { kind: 'abbey', x: 65, z: 215, yaw: -0.45, scale: 0.92, wallHex: '#eae0ca', roofHex: '#505864' },
      { kind: 'tower', x: -2065, z: -185, yaw: 0.5, scale: 1.15, wallHex: '#e4d6ba', roofHex: '#4f5762' },
      { kind: 'chapel', x: -2015, z: -110, yaw: 0.5, scale: 1.0, wallHex: '#ebe1cc', roofHex: '#5a626e' },
    ],
    masiaSpecs: [
      { x: 345, z: 750, yaw: 0.35, w: 13, h: 6.4, d: 10, wallHex: '#eae0cb', roofHex: '#58606a', pergola: false },
      { x: -1085, z: 80, yaw: -0.3, w: 12.5, h: 6.2, d: 9.5, wallHex: '#e2d4b8', roofHex: '#63686f', pergola: false },
    ],
    terraceWallSpecs: [
      { x0: -1160, z0: -10, x1: -1120, z1: 125, height: 2.0 },
      { x0: -1460, z0: 460, x1: -1520, z1: 310, height: 2.2 },
    ],
    forestZone: { oakRatio: 0.65, cypressRatio: 0.0, pineRatio: 0.35, valleyClusterTarget: 330 },
    lightOverride: { sunAzDeg: 114, sunElDeg: 24 },
    heroCamera: {
      camOffset: [-80, 44, -140],
      lookAt: [-1120, 260, -260],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1240, 480, -280],
      [-1880, 560, -450],
      [180, 120, 420],
    ],
    riverCenterX,
    riverHalfWidth: 16,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 90, step: 24 },
        { end: 400, step: 6.5 },
        { end: 720, step: 24 },
      ],
      zMin: -3_600,
      zSegs: [
        { end: -1_200, step: 140 },
        { end: 1_300, step: 16 },
        { end: 3_600, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 220, pz - 180)
      const gorgeWalls = gorgeCanyonHeight(px, pz, riverCenterX, 135, 165, 320)
      const slope = 8 + smooth(180, -1920, px) * 380 + ridgeCrest(px * 0.00055, pz * 0.00055) * 36
      const farRing = smooth(1850, 6400, distOut) * (320 + alpinePeakField(px, pz, 0.0003) * 540)
      return slope + gorgeWalls + farRing
    },
  })
}

// =========================================================================
// STAGE 2 (Jura): Lac de Vouglans & Hydroelectric Dam (~12.2 km)
// =========================================================================
export function buildLacVouglansData(): AtelierWorldData {
  const lakeCenter: [number, number] = [420, 160]
  const lakeRadiusFn = (px: number, pz: number): number => {
    const dx = px - lakeCenter[0]
    const dz = pz - lakeCenter[1]
    const ang = Math.atan2(dz, dx)
    return 305 + 68 * Math.cos(ang * 2 - 0.35) + 32 * Math.sin(ang * 3 + 0.5)
  }

  const lakePoly: Array<[number, number]> = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const tx = lakeCenter[0] + Math.cos(a) * 310
    const tz = lakeCenter[1] + Math.sin(a) * 310
    const r = lakeRadiusFn(tx, tz)
    lakePoly.push([lakeCenter[0] + Math.cos(a) * r, lakeCenter[1] + Math.sin(a) * r])
  }

  const waypoints: Array<[number, number, number]> = [
    [135, 4, 880], // 0: South emerald lakefront
    [60, 4, 420], // 1: Lakeside boat piers overlooking Vouglans hydro dam
    [45, 6, 40], // 2: North emerald cove
    [-70, 18, -280], // 3: Maisod lakeside village
    [-220, 34, -360], // 4: Maisod upper street
    [-355, 76, -1140], // 5: Hairpin 1 north
    [-510, 128, -420], // 6: Balcony road looking back over turquoise Lac de Vouglans!
    [-545, 178, 720], // 7: Hairpin 2 south
    [-735, 214, 1080], // 8: Forest turn
    [-890, 256, 260], // 9: Jura fir slope traverse
    [-950, 294, -920], // 10: Hairpin 3 north
    [-1195, 326, -1040], // 11: Crest loop
    [-1295, 348, -140], // 12: Ridge chalet terrace
    [-1350, 362, 680], // 13: Hairpin 4 south
    [-1590, 372, 760], // 14: Plateau pine grove
    [-1760, 378, -20], // 15: High lake belvedere
    [-1920, 383, -780], // 16: Crest ridge north
    [-2040, 386, -180], // 17: Panoramic finish above Lac de Vouglans
  ]

  return buildAnalyticalWorld({
    id: 'lac-vouglans-ghibli',
    worldKind: 'mountain',
    regionStyle: 'jura-lake',
    waterStyle: 'lake',
    baseAlt: 429,
    waterSurfaceY: 0,
    originLng: 5.668,
    originLat: 46.462,
    waypoints,
    townStops: [
      { sFraction: 0.05, name: 'Lac de Vouglans' },
      { sFraction: 0.16, name: 'Maisod' },
      { sFraction: 0.97, name: 'Belvédère du Barrage' },
    ],
    villageSpecs: (wpS) => [
      {
        id: 'maisod',
        name: 'Maisod',
        sStart: wpS[3] - 40,
        sEnd: wpS[4] + 120,
        side: 0,
        hasPlaza: true,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [
      { x: -2140, z: -620, rx: 155, rz: 96, botY: 220, topY: 560, yaw: 0.35, leanX: 12, leanZ: 10, kind: 'cliff-wall', phase: 0.7, ribFreq: 6, steps: 9, tintHex: '#d9ceb9' },
      { x: -2220, z: -220, rx: 140, rz: 88, botY: 260, topY: 540, yaw: -0.25, leanX: 8, leanZ: 12, kind: 'fortress', phase: 1.9, ribFreq: 6, steps: 9, tintHex: '#cfc3ae' },
    ],
    signatureLandmarks: [
      { kind: 'dam-crest', x: 245, z: 365, yaw: 0.28, scale: 0.85 },
      { kind: 'boathouse', x: 112, z: 340, yaw: 0.08, scale: 1.0, roofHex: '#545d68' },
      { kind: 'boathouse', x: 104, z: 185, yaw: -0.05, scale: 0.95, roofHex: '#5d656f' },
      { kind: 'chapel', x: -165, z: -260, yaw: -0.4, scale: 1.1, wallHex: '#eae0cb', roofHex: '#525a64' },
      { kind: 'chalet-refuge', x: -2010, z: -145, yaw: 0.48, scale: 1.05, roofHex: '#4b535d' },
    ],
    masiaSpecs: [
      { x: -135, z: 165, yaw: 0.2, w: 12.5, h: 6.2, d: 9.8, wallHex: '#ebe0cc', roofHex: '#59616c' },
      { x: -1290, z: -40, yaw: 0.65, w: 12, h: 6.0, d: 9.2, wallHex: '#e3d5bc', roofHex: '#535b66' },
    ],
    forestZone: { oakRatio: 0.4, cypressRatio: 0.0, pineRatio: 0.6, valleyClusterTarget: 340 },
    lightOverride: { sunAzDeg: 72, sunElDeg: 38 },
    heroCamera: {
      camOffset: [-28, 38, 92],
      lookAt: [215, 8, 280],
      fadeDistM: 225,
    },
    birdCenters: [
      [250, 58, 220],
      [-1100, 420, -180],
    ],
    lakeCenter,
    lakeRadiusFn,
    minimapLakes: [lakePoly],
    waterBounds: {
      xMin: -40,
      xSegs: [
        { end: 820, step: 8.5 },
        { end: 1_240, step: 65 },
      ],
      zMin: -320,
      zSegs: [{ end: 760, step: 8.5 }],
    },
    extraLandscapeHeight: (px, pz) => {
      const dLake = Math.hypot(px - lakeCenter[0], pz - lakeCenter[1])
      const hillside = 5 + smooth(40, -1960, px) * 385 + ridgeCrest(px * 0.00055, pz * 0.00055) * 36
      const farRing = smooth(1950, 6400, dLake) * (350 + ridgeCrest(px * 0.00028, pz * 0.00028) * 540)
      return hillside + farRing
    },
  })
}

// =========================================================================
// STAGE 3 (Jura): Arbois · Cirque du Fer-a-Cheval & Poligny (~11.6 km)
// =========================================================================
export function buildArboisPolignyData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 245 + Math.sin((z - 630) * 0.0038) * 46

  const waypoints: Array<[number, number, number]> = [
    [395, 12, 1140],
    [325, 14, 880],
    [245, 16, 630],
    [130, 22, 410],
    [20, 32, -410],
    [-125, 68, -820],
    [-265, 108, 240],
    [-415, 165, 1080],
    [-445, 222, 1200],
    [-595, 265, 460],
    [-730, 318, -460],
    [-770, 365, -1310],
    [-985, 404, -750],
    [-1115, 434, 390],
    [-1210, 452, 1060],
    [-1460, 464, 380],
    [-1650, 472, -660],
    [-1840, 478, -1050],
    [-2020, 482, 250],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1400; z <= 1400; z += 140) {
    riverLine.push([riverCenterX(z), z])
  }

  return buildAnalyticalWorld({
    id: 'arbois-poligny-ghibli',
    worldKind: 'mountain',
    regionStyle: 'jura-vineyard',
    waterStyle: 'river',
    baseAlt: 285,
    waterSurfaceY: 0,
    originLng: 5.774,
    originLat: 46.902,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Arbois' },
      { sFraction: 0.56, name: 'Cirque des Planches' },
      { sFraction: 0.97, name: 'Plateau de Poligny' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[2] - 42), sEnd: wpS[2] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'arbois',
        name: 'Arbois',
        sStart: wpS[2] + 95,
        sEnd: wpS[4] - 20,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
      {
        id: 'les-planches',
        name: 'Les Planches-près-Arbois',
        sStart: wpS[10] - 95,
        sEnd: wpS[10] + 95,
        side: 0,
        hasPlaza: false,
        density: 'hamlet',
        mountainStyle: true,
      },
    ],
    cliffFormations: [
      { x: -1380, z: -240, rx: 195, rz: 135, botY: 160, topY: 560, yaw: 0.28, leanX: -12, leanZ: 8, kind: 'fortress', phase: 0.4, ribFreq: 6, steps: 9, tintHex: '#e6d2b2' },
      { x: -1650, z: -640, rx: 210, rz: 145, botY: 190, topY: 610, yaw: 0.44, leanX: -14, leanZ: 10, kind: 'cliff-wall', phase: 1.4, ribFreq: 7, steps: 10, tintHex: '#dec7a5' },
      { x: -2060, z: -420, rx: 205, rz: 140, botY: 240, topY: 645, yaw: 0.22, leanX: 10, leanZ: 12, kind: 'fortress', phase: 2.8, ribFreq: 6, steps: 9, tintHex: '#ead7b8' },
    ],
    waterfalls: [
      { topX: -1295, topY: 465, topZ: -210, botX: -1245, botY: 215, botZ: -175, width: 14, tintHex: '#e2f7ff' },
    ],
    signatureLandmarks: [
      { kind: 'chapel', x: -1990, z: -150, yaw: 0.45, scale: 1.05, wallHex: '#ebd7b5', roofHex: '#7d5948' },
      { kind: 'tower', x: 75, z: 245, yaw: -0.4, scale: 1.0, wallHex: '#e8d5b3', roofHex: '#5a616d' },
    ],
    masiaSpecs: [
      { x: 340, z: 760, yaw: 0.3, w: 13, h: 6.4, d: 10, wallHex: '#ecd9b7', roofHex: '#8d5b44' },
      { x: -155, z: 140, yaw: -0.25, w: 12.5, h: 6.2, d: 9.6, wallHex: '#e6cfa7', roofHex: '#785343' },
      { x: -580, z: 110, yaw: 0.75, w: 12, h: 6.0, d: 9.4, wallHex: '#eeddc0', roofHex: '#626973' },
    ],
    terraceWallSpecs: [
      { x0: 90, z0: 310, x1: 145, z1: 215, height: 2.1 },
      { x0: -255, z0: -115, x1: -200, z1: -210, height: 2.3 },
      { x0: -640, z0: 190, x1: -590, z1: 75, height: 2.2 },
    ],
    forestZone: { oakRatio: 0.72, cypressRatio: 0.0, pineRatio: 0.28, valleyClusterTarget: 330 },
    lightOverride: { sunAzDeg: 18, sunElDeg: 35 },
    heroCamera: {
      camOffset: [-95, 58, 125],
      lookAt: [95, 22, 410],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1200, 490, -240],
      [200, 120, 450],
    ],
    riverCenterX,
    riverHalfWidth: 15,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 90, step: 24 },
        { end: 400, step: 6.5 },
        { end: 720, step: 24 },
      ],
      zMin: -3_600,
      zSegs: [
        { end: -1_200, step: 140 },
        { end: 1_300, step: 16 },
        { end: 3_600, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 220, pz - 180)
      const slope = 8 + smooth(260, -1890, px) * 474 + ridgeCrest(px * 0.00055, pz * 0.00055) * 38
      const rim = smooth(-1250, -2200, px) * 110
      const farRing = smooth(1850, 6400, distOut) * (360 + ridgeCrest(px * 0.00028, pz * 0.00028) * 560)
      return slope + rim + farRing
    },
  })
}

// =========================================================================
// STAGE 4 (Jura): Col de la Faucille · Haut-Jura Forest Crest (~12.0 km)
// =========================================================================
export function buildColFaucilleData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 240 + Math.sin((z - 620) * 0.0036) * 44

  const waypoints: Array<[number, number, number]> = [
    [395, 12, 1140],
    [325, 14, 880],
    [240, 16, 620],
    [120, 26, 410],
    [0, 42, -700],
    [-145, 96, -1130],
    [-280, 152, -930],
    [-435, 220, 220],
    [-465, 288, 780],
    [-625, 344, -490],
    [-760, 405, -1250],
    [-800, 468, -930],
    [-1020, 524, 130],
    [-1160, 572, 1130],
    [-1240, 608, 600],
    [-1490, 630, -610],
    [-1670, 642, -1150],
    [-1840, 649, -370],
    [-2020, 655, 620],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1400; z <= 1400; z += 140) {
    riverLine.push([riverCenterX(z), z])
  }

  return buildAnalyticalWorld({
    id: 'col-faucille-ghibli',
    worldKind: 'mountain',
    regionStyle: 'jura-ridge',
    waterStyle: 'river',
    baseAlt: 675,
    waterSurfaceY: 0,
    snowLineY: 615, // 675 + 615 = 1290 m light Jura crest frost/snow patches near summit
    originLng: 6.018,
    originLat: 46.369,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Mijoux' },
      { sFraction: 0.71, name: 'Refuge de Mont Rond' },
      { sFraction: 0.97, name: 'Col de la Faucille' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[2] - 42), sEnd: wpS[2] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'mijoux',
        name: 'Mijoux',
        sStart: wpS[2] + 95,
        sEnd: wpS[4] - 20,
        side: 0,
        hasPlaza: true,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [],
    waterfalls: [
      { topX: -1310, topY: 740, topZ: -1100, botX: -1265, botY: 485, botZ: -960, width: 11, tintHex: '#e3f7ff' },
    ],
    signatureLandmarks: [
      { kind: 'chalet-refuge', x: -1220, z: -210, yaw: -0.4, scale: 1.0, roofHex: '#4b525c' },
      { kind: 'ski-lodge', x: -1995, z: -150, yaw: 0.5, scale: 1.2, roofHex: '#3f4752' },
    ],
    forestZone: { oakRatio: 0.22, cypressRatio: 0.0, pineRatio: 0.78, valleyClusterTarget: 330 },
    lightOverride: { sunAzDeg: 110, sunElDeg: 25 },
    heroCamera: {
      camOffset: [-95, 115, 225],
      lookAt: [-1220, 440, -320],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1150, 660, -320],
      [-1750, 790, -560],
    ],
    riverCenterX,
    riverHalfWidth: 14,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -180,
      xSegs: [
        { end: 90, step: 24 },
        { end: 400, step: 6.5 },
        { end: 720, step: 24 },
      ],
      zMin: -3_600,
      zSegs: [
        { end: -1_200, step: 140 },
        { end: 1_300, step: 16 },
        { end: 3_600, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 220, pz - 150)
      const slope = 8 + smooth(260, -1920, px) * 645 + ridgeCrest(px * 0.00055, pz * 0.00055) * 44
      const crest = cirqueWallHeight(px, pz, -780, -300, 1480, 2250, 460)
      const farRing = smooth(1900, 6800, distOut) * (440 + alpinePeakField(px, pz, 0.00028) * 920)
      return slope + crest + farRing
    },
  })
}

// =========================================================================
// STAGE 5 (Jura): Grand Colombier · HC Alpine Pyramid (~12.4 km)
// =========================================================================
export function buildGrandColombierData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 245 + Math.sin((z - 630) * 0.0038) * 44

  const waypoints: Array<[number, number, number]> = [
    [405, 14, 1160],
    [330, 16, 890],
    [245, 18, 630],
    [125, 30, 410],
    [-5, 50, -330],
    [-160, 120, -845],
    [-300, 192, 80],
    [-455, 275, 540],
    [-485, 358, -500],
    [-645, 428, -1180],
    [-780, 505, -240],
    [-820, 582, 810],
    [-1050, 650, 1110],
    [-1180, 710, 180],
    [-1240, 756, -760],
    [-1490, 790, -1190],
    [-1650, 816, -340],
    [-1850, 832, 620],
    [-2040, 845, 960],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1400; z <= 1400; z += 140) {
    riverLine.push([riverCenterX(z), z])
  }

  return buildAnalyticalWorld({
    id: 'grand-colombier-ghibli',
    worldKind: 'mountain',
    regionStyle: 'jura-ridge',
    waterStyle: 'river',
    baseAlt: 690,
    waterSurfaceY: 0,
    snowLineY: 690, // 690 + 690 = 1380 m high Colombier summit pastures with frost/snow trim
    originLng: 5.758,
    originLat: 45.901,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Lochieu · Virieu' },
      { sFraction: 0.72, name: 'Grange de la Chavanne' },
      { sFraction: 0.97, name: 'Grand Colombier' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[2] - 42), sEnd: wpS[2] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'lochieu',
        name: 'Lochieu',
        sStart: wpS[2] + 95,
        sEnd: wpS[4] - 20,
        side: 0,
        hasPlaza: true,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [],
    signatureLandmarks: [
      { kind: 'tower', x: -2015, z: -155, yaw: 0.5, scale: 1.0, wallHex: '#e6dcc6', roofHex: '#48505a' },
      { kind: 'chalet-refuge', x: -1230, z: -190, yaw: -0.42, scale: 0.96, roofHex: '#4b525c' },
    ],
    masiaSpecs: [
      { x: -640, z: 120, yaw: 0.65, w: 13, h: 6.2, d: 9.8, wallHex: '#e6dbc4', roofHex: '#5b636e' },
    ],
    forestZone: { oakRatio: 0.28, cypressRatio: 0.0, pineRatio: 0.72, valleyClusterTarget: 320 },
    lightOverride: { sunAzDeg: 122, sunElDeg: 23 },
    heroCamera: {
      camOffset: [120, 62, -210],
      lookAt: [-1420, 520, -220],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1150, 780, -340],
      [-1820, 940, -560],
    ],
    riverCenterX,
    riverHalfWidth: 14,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -180,
      xSegs: [
        { end: 90, step: 24 },
        { end: 410, step: 6.5 },
        { end: 720, step: 24 },
      ],
      zMin: -3_600,
      zSegs: [
        { end: -1_200, step: 140 },
        { end: 1_300, step: 16 },
        { end: 3_600, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 220, pz - 150)
      const slope = 8 + smooth(260, -1960, px) * 836 + ridgeCrest(px * 0.00055, pz * 0.00055) * 48
      const peak = smooth(-1880, -2400, px) * 140
      const farAlps = smooth(1900, 6800, distOut) * (460 + alpinePeakField(px, pz, 0.0003) * 1020)
      return slope + peak + farAlps
    },
  })
}
