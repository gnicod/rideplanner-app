import type { AtelierWorldData } from '../types'
import {
  alpinePeakField,
  buildAnalyticalWorld,
  COASTAL_TERRAIN_BOUNDS,
  ridgeCrest,
  smooth,
  volcanicConeHeight,
  WEST_CORRIDOR_TERRAIN_BOUNDS,
} from './catalunya-worlds'

const SEA_BOUNDS = {
  xMin: -2800,
  xSegs: [
    { end: -400, step: 180 },
    { end: 1800, step: 16 },
    { end: 6800, step: 38 },
    { end: 12000, step: 120 },
  ],
  zMin: -600,
  zSegs: [
    { end: -40, step: 45 },
    { end: 720, step: 14 },
    { end: 4200, step: 95 },
    { end: 14000, step: 420 },
  ],
}

// =========================================================================
// STAGE 1: Mont-Saint-Michel & Cancale Bay (~15.2 km, Flat Coastal Sprint)
// =========================================================================
export function buildTdfMontSaintMichelData(): AtelierWorldData {
  const seaZ = (px: number): number => 115 + Math.sin(px * 0.0014) * 34 + Math.cos(px * 0.0005) * 28

  const waypoints: Array<[number, number, number]> = [
    [-260, 5, seaZ(-260) - 42],
    [40, 4, seaZ(40) - 22],
    [460, 4, seaZ(460) - 18],
    [1020, 5, seaZ(1020) - 20],
    [1720, 12, seaZ(1720) - 36],
    [2580, 26, seaZ(2580) - 55],
    [3520, 18, seaZ(3520) - 44],
    [4580, 9, seaZ(4580) - 28],
    [5750, 7, seaZ(5750) - 24],
    [7050, 16, seaZ(7050) - 38],
    [8350, 28, seaZ(8350) - 62],
    [9650, 18, seaZ(9650) - 42],
    [11050, 8, seaZ(11050) - 26],
    [12500, 6, seaZ(12500) - 22],
    [14050, 8, seaZ(14050) - 26],
    [14950, 9, seaZ(14950) - 30],
  ]

  return buildAnalyticalWorld({
    id: 'tdf-01-mont-saint-michel',
    worldKind: 'coastal',
    regionStyle: 'normandy-coast',
    waterStyle: 'sea',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 6,
    waterSurfaceY: 0,
    originLng: -1.511,
    originLat: 48.636,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Baie du Mont-Saint-Michel' },
      { sFraction: 0.36, name: 'Cancale' },
      { sFraction: 0.96, name: 'Pointe du Grouin' },
    ],
    seaSouthOfZ: seaZ,
    villageSpecs: (wpS) => [
      {
        id: 'beauvoir-bay',
        name: 'Beauvoir',
        sStart: wpS[1] + 20,
        sEnd: wpS[2] + 60,
        side: -1,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: false,
      },
      {
        id: 'cancale-port',
        name: 'Cancale',
        sStart: wpS[7] - 60,
        sEnd: wpS[8] + 60,
        side: 0,
        hasPlaza: true,
        density: 'town',
        mountainStyle: false,
      },
    ],
    signatureLandmarks: [
      { kind: 'mont-saint-michel', x: 560, z: seaZ(560) + 340, yaw: -0.25, scale: 1.35, wallHex: '#eae0cb', roofHex: '#3c4556' },
      { kind: 'chapel', x: 320, z: seaZ(320) - 64, yaw: 0.25, scale: 1.05, wallHex: '#ede3cf', roofHex: '#4f5763' },
      { kind: 'windmill', x: 1850, z: seaZ(1850) - 115, yaw: 0.2, scale: 1.1, wallHex: '#ede3ce', roofHex: '#505864' },
    ],
    masiaSpecs: [
      { x: 145, z: seaZ(145) - 62, yaw: 0.12, w: 12, h: 6.2, d: 9.2, wallHex: '#ede4d1', roofHex: '#4e5662' },
    ],
    forestZone: { oakRatio: 0.72, cypressRatio: 0.08, pineRatio: 0.2, valleyClusterTarget: 260 },
    lightOverride: { sunAzDeg: 205, sunElDeg: 22, skyTop: '#2b7cd0', skyMid: '#7bc0ec', skyBot: '#f8ebd4' },
    heroCamera: {
      camOffset: [-55, 34, 72],
      lookAt: [540, 48, seaZ(540) + 315],
      fadeDistM: 225,
    },
    birdCenters: [
      [540, 68, seaZ(540) + 280],
      [280, 44, seaZ(280) + 120],
    ],
    waterBounds: SEA_BOUNDS,
    terrainBounds: COASTAL_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const cz = seaZ(px)
      const inland = smooth(cz - 10, cz - 480, pz) * (24 + ridgeCrest(px * 0.0007, pz * 0.0007) * 42)
      const shoreBench = smooth(cz + 6, cz - 14, pz) * 3.5
      const cape = Math.exp(-Math.pow((px - 2600) / 720, 2)) * smooth(cz + 20, cz - 140, pz) * 28
      const farHills = smooth(cz - 620, cz - 4200, pz) * (85 + ridgeCrest(px * 0.00035, pz * 0.00035) * 140)
      return shoreBench + inland + cape + farHills
    },
  })
}

// =========================================================================
// STAGE 2: Falaises d'Étretat & Côte d'Albâtre (~14.0 km, Coastal Punchy)
// =========================================================================
export function buildTdfEtretatCliffsData(): AtelierWorldData {
  const seaZ = (px: number): number => 95 + Math.sin(px * 0.0018) * 38

  const waypoints: Array<[number, number, number]> = [
    [-220, 26, seaZ(-220) - 108],
    [120, 20, seaZ(120) - 96],
    [520, 8, seaZ(520) - 36],
    [1040, 12, seaZ(1040) - 38],
    [1820, 48, seaZ(1820) - 68],
    [2750, 74, seaZ(2750) - 92],
    [3880, 42, seaZ(3880) - 58],
    [5050, 14, seaZ(5050) - 30],
    [6280, 56, seaZ(6280) - 72],
    [7620, 84, seaZ(7620) - 98],
    [9020, 44, seaZ(9020) - 62],
    [10450, 24, seaZ(10450) - 44],
    [11950, 68, seaZ(11950) - 82],
    [13650, 78, seaZ(13650) - 88],
  ]

  return buildAnalyticalWorld({
    id: 'tdf-02-etretat-cliffs',
    worldKind: 'coastal',
    regionStyle: 'normandy-coast',
    biomeMode: 'chalk-cliffs',
    waterStyle: 'sea',
    festiveBanners: true,
    baseAlt: 12,
    waterSurfaceY: 0,
    originLng: 0.204,
    originLat: 49.707,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Étretat' },
      { sFraction: 0.45, name: 'Yport' },
      { sFraction: 0.96, name: 'Fécamp Cap Fagnet' },
    ],
    seaSouthOfZ: seaZ,
    villageSpecs: (wpS) => [
      {
        id: 'etretat-bourg',
        name: 'Étretat',
        sStart: wpS[1] + 25,
        sEnd: wpS[3] - 15,
        side: -1,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: false,
      },
      {
        id: 'yport-cove',
        name: 'Yport',
        sStart: wpS[6] + 40,
        sEnd: wpS[7] - 10,
        side: -1,
        hasPlaza: true,
        density: 'hamlet',
        mountainStyle: false,
      },
    ],
    signatureLandmarks: [
      { kind: 'chalk-arch', x: 520, z: seaZ(520) + 46, yaw: 1.12, scale: 1.32, wallHex: '#f3efe6' },
      { kind: 'chalk-arch', x: 2480, z: seaZ(2480) + 64, yaw: 0.96, scale: 1.12, wallHex: '#ece8dd' },
      { kind: 'chapel', x: 420, z: seaZ(420) - 110, yaw: -0.22, scale: 1.05, wallHex: '#ece4d2', roofHex: '#4f5763' },
    ],
    cliffFormations: [],
    forestZone: { oakRatio: 0.78, cypressRatio: 0.04, pineRatio: 0.18, valleyClusterTarget: 260 },
    lightOverride: { sunAzDeg: 215, sunElDeg: 25, skyTop: '#2b7fd4', skyMid: '#7bc4ef', skyBot: '#faf0dc' },
    heroCamera: {
      camOffset: [-60, 48, 86],
      lookAt: [520, 40, seaZ(520) + 46],
      fadeDistM: 225,
    },
    birdCenters: [
      [620, 82, seaZ(620) + 115],
      [250, 56, seaZ(250) + 60],
    ],
    waterBounds: SEA_BOUNDS,
    terrainBounds: COASTAL_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const cz = seaZ(px)
      const cliffRise = smooth(cz - 10, cz - 260, pz) * (44 + 12 * Math.sin(px * 0.0022))
      const downs = smooth(cz - 160, cz - 1400, pz) * (42 + ridgeCrest(px * 0.0006, pz * 0.0006) * 65)
      const valleeCut = 1 - 0.82 * Math.exp(-Math.pow((px - 420) / 360, 2))
      return cliffRise * valleeCut + downs
    },
  })
}

// =========================================================================
// STAGE 3: Enfer du Nord — Pavé d'Arenberg & Flandres (~14.8 km, Cobbles)
// =========================================================================
export function buildTdfParisRoubaixData(): AtelierWorldData {
  const canalCenterX = (z: number): number => 245 + Math.sin((z - 520) * 0.0024) * 55

  const waypoints: Array<[number, number, number]> = [
    [420, 4, 960],
    [245, 5, 520],
    [70, 5, 80],
    [-420, 6, -340],
    [-1280, 9, -620],
    [-2380, 11, -380],
    // Straight pavé through the forest, then sharp field boundaries and a short rise.
    [-3540, 8, -264],
    [-4700, 14, -148],
    [-5560, 16, -62],
    [-5920, 17, -385],
    [-6510, 28, -438],
    [-6950, 15, -94],
    [-7970, 12, -36],
    [-8430, 10, 308],
    [-9770, 12, 342],
    [-10380, 14, -80],
    [-11850, 18, -320],
    [-13250, 16, 40],
    [-14200, 15, -60],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1600; z <= 1600; z += 160) riverLine.push([canalCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-03-paris-roubaix-pave',
    worldKind: 'mountain',
    regionStyle: 'flanders-pave',
    biomeMode: 'golden-plains',
    roadStyle: 'cobble',
    waterStyle: 'river',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 24,
    waterSurfaceY: 0,
    originLng: 3.395,
    originLat: 50.382,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Wallers' },
      { sFraction: 0.42, name: 'Mons-en-Pévèle' },
      { sFraction: 0.96, name: 'Vélodrome de Roubaix' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 42), sEnd: wpS[1] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'wallers-corons',
        name: 'Wallers',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 40,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
      {
        id: 'cysoing-hamlet',
        name: 'Cysoing',
        sStart: wpS[7] - 110,
        sEnd: wpS[7] + 110,
        side: -1,
        hasPlaza: true,
        density: 'hamlet',
        mountainStyle: true,
      },
    ],
    signatureLandmarks: [
      { kind: 'windmill', x: -120, z: 320, yaw: 0.45, scale: 1.25, wallHex: '#d87a58', roofHex: '#4b525e' },
      { kind: 'windmill', x: -780, z: -180, yaw: -0.3, scale: 1.18, wallHex: '#e5d8c0', roofHex: '#505864' },
      { kind: 'tower', x: -138, z: -165, yaw: 0.25, scale: 1.32, wallHex: '#c86c4e', roofHex: '#464e5a' },
    ],
    masiaSpecs: [
      { x: -340, z: -90, yaw: 0.15, w: 14, h: 6.5, d: 10, wallHex: '#cc6f52', roofHex: '#4b525d' },
      { x: -1580, z: -380, yaw: -0.2, w: 15, h: 6.6, d: 10.5, wallHex: '#c9684c', roofHex: '#4d5460' },
    ],
    forestZone: { oakRatio: 0.78, cypressRatio: 0.14, pineRatio: 0.08, valleyClusterTarget: 280 },
    lightOverride: { sunAzDeg: 118, sunElDeg: 24, skyTop: '#3a84cf', skyMid: '#8bc8ee', skyBot: '#f8edd8' },
    heroCamera: {
      camOffset: [-36, 26, -68],
      lookAt: [-240, 14, -40],
      fadeDistM: 225,
    },
    birdCenters: [
      [-150, 72, 120],
      [210, 56, 480],
    ],
    riverCenterX: canalCenterX,
    riverHalfWidth: 16,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 80, step: 28 },
        { end: 420, step: 6.5 },
        { end: 760, step: 28 },
      ],
      zMin: -3000,
      zSegs: [
        { end: -1000, step: 140 },
        { end: 1300, step: 18 },
        { end: 3000, step: 140 },
      ],
    },
    terrainBounds: WEST_CORRIDOR_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      // Low fields along the route. Keep the high skyline on the flanks only.
      const fields = 4 + smooth(300, 14000, -px) * 9 + ridgeCrest(px * 0.0004, pz * 0.0004) * 5
      const knoll = 14 * Math.exp(-(((px + 6510) / 390) ** 2 + ((pz + 438) / 280) ** 2))
      return fields + knoll + smooth(900, 3400, Math.abs(pz)) * (30 + ridgeCrest(px * 0.0003, pz * 0.0003) * 55)
    },
  })
}

// =========================================================================
// STAGE 4: Châteaux de la Loire — Chambord to Blois (~16.0 km, Flat Sprint)
// =========================================================================
export function buildTdfChambordLoireData(): AtelierWorldData {
  const loireCenterX = (z: number): number => 270 + Math.sin((z - 460) * 0.0022) * 58

  const waypoints: Array<[number, number, number]> = [
    [470, 5, 920],
    [270, 6, 460],
    [40, 6, 40],
    [-460, 7, -260],
    [-1320, 9, -460],
    [-2540, 10, -240],
    [-3880, 11, 80],
    [-5340, 12, -160],
    [-6860, 14, -440],
    [-8400, 12, -120],
    [-9980, 10, 180],
    [-11560, 13, -100],
    [-13180, 16, -280],
    [-14680, 15, -40],
    [-15680, 14, -80],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1800; z <= 1800; z += 180) riverLine.push([loireCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-04-chambord-loire',
    worldKind: 'mountain',
    regionStyle: 'loire-chateau',
    biomeMode: 'golden-plains',
    waterStyle: 'river',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 76,
    waterSurfaceY: 0,
    originLng: 1.517,
    originLat: 47.616,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Château de Chambord' },
      { sFraction: 0.45, name: 'Cheverny' },
      { sFraction: 0.96, name: 'Blois' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 58), sEnd: wpS[1] + 58, pierCount: 3 }],
    villageSpecs: (wpS) => [
      {
        id: 'chambord-village',
        name: 'Chambord',
        sStart: wpS[2] + 40,
        sEnd: wpS[3] - 40,
        side: 1,
        hasPlaza: true,
        churchAtSide: 1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    signatureLandmarks: [
      { kind: 'chateau', x: -240, z: -260, yaw: 0.18, scale: 1.85, wallHex: '#f6f0e1', roofHex: '#3d4758' },
      { kind: 'chateau', x: -4920, z: -380, yaw: -0.25, scale: 1.15, wallHex: '#f4eddc', roofHex: '#434d5c' },
    ],
    masiaSpecs: [
      { x: -120, z: 240, yaw: 0.25, w: 14, h: 6.4, d: 10, wallHex: '#f4ecdb', roofHex: '#46505e' },
    ],
    forestZone: { oakRatio: 0.65, cypressRatio: 0.27, pineRatio: 0.08, valleyClusterTarget: 310 },
    lightOverride: { sunAzDeg: 118, sunElDeg: 23, skyTop: '#2c80d2', skyMid: '#7fc4ee', skyBot: '#faf0da' },
    heroCamera: {
      camOffset: [-34, 28, -74],
      lookAt: [-240, 28, -255],
      fadeDistM: 225,
    },
    birdCenters: [
      [-180, 82, -160],
      [250, 52, 420],
    ],
    riverCenterX: loireCenterX,
    riverHalfWidth: 28,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 80, step: 28 },
        { end: 480, step: 7.5 },
        { end: 820, step: 28 },
      ],
      zMin: -3200,
      zSegs: [
        { end: -1100, step: 150 },
        { end: 1300, step: 18 },
        { end: 3200, step: 150 },
      ],
    },
    terrainBounds: WEST_CORRIDOR_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 100, pz)
      const sologne = 5 + smooth(-400, -15000, px) * 10 + ridgeCrest(px * 0.00045, pz * 0.00045) * 18
      const rim = smooth(2600, 7600, distOut) * (58 + ridgeCrest(px * 0.0003, pz * 0.0003) * 95)
      return sologne + rim
    },
  })
}

// =========================================================================
// STAGE 5: Mûr-de-Bretagne & Lac de Guerlédan (~13.2 km, Punchy Classic)
// =========================================================================
export function buildTdfBretagneMurData(): AtelierWorldData {
  const lakeCenter: [number, number] = [390, 140]
  const lakeRadiusFn = (px: number, pz: number): number => {
    const dx = px - lakeCenter[0]
    const dz = pz - lakeCenter[1]
    const ang = Math.atan2(dz, dx)
    return 295 + 62 * Math.cos(ang * 2 - 0.4) + 34 * Math.sin(ang * 3 + 0.5)
  }
  const lakePoly: Array<[number, number]> = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const r = lakeRadiusFn(lakeCenter[0] + Math.cos(a) * 300, lakeCenter[1] + Math.sin(a) * 300)
    lakePoly.push([lakeCenter[0] + Math.cos(a) * r, lakeCenter[1] + Math.sin(a) * r])
  }

  const waypoints: Array<[number, number, number]> = [
    [130, 5, 860],
    [55, 6, 410],
    [35, 8, 20],
    [-120, 22, -260],
    [-460, 48, -420],
    [-1120, 76, -120],
    [-1980, 54, 240],
    [-2950, 96, 80],
    [-4120, 132, -260],
    [-5420, 108, -480],
    [-6780, 152, -160],
    [-8180, 188, 140],
    [-9580, 212, -140],
    [-10980, 258, -320],
    [-12180, 294, -180],
  ]

  return buildAnalyticalWorld({
    id: 'tdf-05-bretagne-mur',
    worldKind: 'mountain',
    regionStyle: 'bretagne-granite',
    waterStyle: 'lake',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 122,
    waterSurfaceY: 0,
    originLng: -2.998,
    originLat: 48.198,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Lac de Guerlédan' },
      { sFraction: 0.44, name: 'Saint-Connec' },
      { sFraction: 0.96, name: 'Mûr-de-Bretagne' },
    ],
    villageSpecs: (wpS) => [
      {
        id: 'caurel-lac',
        name: 'Caurel',
        sStart: wpS[3] - 35,
        sEnd: wpS[4] + 85,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
      {
        id: 'mur-finish',
        name: 'Mûr-de-Bretagne',
        sStart: wpS[13] - 80,
        sEnd: wpS[14] - 30,
        side: 0,
        hasPlaza: true,
        density: 'hamlet',
        mountainStyle: true,
      },
    ],
    signatureLandmarks: [
      { kind: 'chapel', x: -240, z: -320, yaw: 0.35, scale: 1.18, wallHex: '#dcd3c1', roofHex: '#464f5b' },
      { kind: 'tower', x: -12040, z: -150, yaw: 0.2, scale: 1.25, wallHex: '#cfc6b6', roofHex: '#454e59' },
    ],
    forestZone: { oakRatio: 0.72, cypressRatio: 0.08, pineRatio: 0.2, valleyClusterTarget: 310 },
    lightOverride: { sunAzDeg: 116, sunElDeg: 25 },
    heroCamera: {
      camOffset: [-34, 40, 108],
      lookAt: [90, 18, 120],
      fadeDistM: 225,
    },
    birdCenters: [
      [280, 62, 180],
      [-450, 110, -240],
    ],
    lakeCenter,
    lakeRadiusFn,
    minimapLakes: [lakePoly],
    waterBounds: {
      xMin: 20,
      xSegs: [
        { end: 110, step: 14 },
        { end: 760, step: 8.5 },
        { end: 900, step: 28 },
      ],
      zMin: -280,
      zSegs: [
        { end: -160, step: 22 },
        { end: 520, step: 8.5 },
        { end: 760, step: 34 },
      ],
    },
    terrainBounds: WEST_CORRIDOR_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 100, pz)
      const granite = 6 + smooth(100, -12200, px) * 284 + ridgeCrest(px * 0.0006, pz * 0.0006) * 44
      const farHills = smooth(2400, 7200, distOut) * (120 + ridgeCrest(px * 0.00032, pz * 0.00032) * 190)
      return granite + farHills
    },
  })
}

// =========================================================================
// STAGE 6 (ITT): Vignobles de Champagne & Reims (~12.6 km, Rolling ITT)
// =========================================================================
export function buildTdfChampagneReimsData(): AtelierWorldData {
  const marneCenterX = (z: number): number => 250 + Math.sin((z - 480) * 0.0032) * 52

  const waypoints: Array<[number, number, number]> = [
    [430, 5, 920],
    [250, 7, 480],
    [55, 8, 60],
    [-420, 28, -220],
    [-1180, 68, -420],
    [-2120, 102, -120],
    [-3160, 78, 220],
    [-4280, 116, -60],
    [-5480, 144, -360],
    [-6740, 118, -80],
    [-8040, 92, 180],
    [-9380, 128, -120],
    [-10720, 152, -260],
    [-11850, 110, -40],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1600; z <= 1600; z += 160) riverLine.push([marneCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-06-champagne-reims',
    worldKind: 'mountain',
    regionStyle: 'champagne-vineyard',
    biomeMode: 'golden-plains',
    waterStyle: 'river',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 88,
    waterSurfaceY: 0,
    originLng: 3.954,
    originLat: 49.044,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Hautvillers' },
      { sFraction: 0.48, name: 'Montagne de Reims' },
      { sFraction: 0.96, name: 'Cathédrale de Reims' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 46), sEnd: wpS[1] + 46, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'hautvillers',
        name: 'Hautvillers',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 20,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    signatureLandmarks: [
      { kind: 'cathedral', x: -340, z: -260, yaw: 0.25, scale: 1.45, wallHex: '#eee4cd', roofHex: '#48515e' },
      { kind: 'abbey', x: -165, z: 185, yaw: -0.3, scale: 0.95, wallHex: '#ece2cb', roofHex: '#505864' },
    ],
    terraceWallSpecs: [
      { x0: -260, z0: 40, x1: -180, z1: 165, height: 1.8 },
    ],
    forestZone: { oakRatio: 0.7, cypressRatio: 0.22, pineRatio: 0.08, valleyClusterTarget: 290 },
    lightOverride: { sunAzDeg: 112, sunElDeg: 25 },
    heroCamera: {
      camOffset: [160, 56, 170],
      lookAt: [-290, 32, -165],
      fadeDistM: 225,
    },
    birdCenters: [
      [-260, 95, -180],
      [230, 56, 440],
    ],
    riverCenterX: marneCenterX,
    riverHalfWidth: 18,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 80, step: 28 },
        { end: 440, step: 6.5 },
        { end: 780, step: 28 },
      ],
      zMin: -3000,
      zSegs: [
        { end: -1000, step: 140 },
        { end: 1300, step: 18 },
        { end: 3000, step: 140 },
      ],
    },
    terrainBounds: WEST_CORRIDOR_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 100, pz)
      const coteaux = 6 + smooth(180, -9000, px) * 145 + ridgeCrest(px * 0.00055, pz * 0.00055) * 32
      const rim = smooth(2500, 7400, distOut) * (95 + ridgeCrest(px * 0.0003, pz * 0.0003) * 145)
      return coteaux + rim
    },
  })
}

// =========================================================================
// STAGE 7: Puy de Dôme — Chaîne des Puys (~12.2 km, Volcanic Summit Finish)
// =========================================================================
export function buildTdfPuyDeDomeData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 245 + Math.sin((z - 650) * 0.0036) * 44

  const waypoints: Array<[number, number, number]> = [
    [400, 12, 1140],
    [245, 16, 650],
    [115, 24, 390],
    [15, 36, 90],
    [-145, 76, -370],
    [-310, 134, -740],
    [-465, 196, 470],
    [-510, 265, 1190],
    [-685, 326, 460],
    [-835, 392, -720],
    [-925, 456, -1200],
    [-1175, 512, -620],
    [-1325, 562, 450],
    [-1465, 608, 970],
    [-1680, 636, 550],
    [-1780, 658, -550],
    [-1920, 678, -1270],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([riverCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-07-puy-de-dome',
    worldKind: 'mountain',
    regionStyle: 'auvergne-volcano',
    biomeMode: 'volcanic',
    waterStyle: 'river',
    festiveBanners: true,
    baseAlt: 785,
    waterSurfaceY: 0,
    originLng: 2.962,
    originLat: 45.772,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Royat' },
      { sFraction: 0.56, name: 'Col de Ceyssat' },
      { sFraction: 0.97, name: 'Sommet du Puy de Dôme' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 42), sEnd: wpS[1] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'royat-bourg',
        name: 'Royat',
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
      { kind: 'observatory', x: -1940, z: -245, yaw: 0.2, scale: 1.25, wallHex: '#f5f1e8' },
      { kind: 'chapel', x: -1160, z: -480, yaw: -0.4, scale: 1.05, wallHex: '#d5cbb9', roofHex: '#4a525e' },
    ],
    forestZone: { oakRatio: 0.42, cypressRatio: 0.08, pineRatio: 0.5, valleyClusterTarget: 340 },
    lightOverride: { sunAzDeg: 112, sunElDeg: 24 },
    heroCamera: {
      camOffset: [210, 95, 240],
      lookAt: [-1750, 440, -280],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1720, 740, -240],
      [210, 96, 480],
    ],
    riverCenterX,
    riverHalfWidth: 15,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 90, step: 24 },
        { end: 410, step: 6.5 },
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
      const distOut = Math.hypot(px - 180, pz - 150)
      const puysBase = 10 + smooth(260, -1850, px) * 510 + ridgeCrest(px * 0.0005, pz * 0.0005) * 38
      const puyDome = volcanicConeHeight(px, pz, -2150, -340, 1150, 250)
      const puyPariou = volcanicConeHeight(px, pz, -1580, -1080, 920, 240, 140)
      const petitPuy = volcanicConeHeight(px, pz, -2360, 420, 880, 260)
      const puyCome = volcanicConeHeight(px, pz, -1850, 920, 820, 220)
      const farChain = smooth(2100, 6500, distOut) * (240 + alpinePeakField(px, pz, 0.00034) * 380)
      return puysBase + Math.max(puyDome, puyPariou, petitPuy, puyCome) + farChain
    },
  })
}
