import type { AtelierWorldData } from '../types'
import {
  alpinePeakField,
  buildAnalyticalWorld,
  COASTAL_TERRAIN_BOUNDS,
  ridgeCrest,
  smooth,
  WEST_CORRIDOR_TERRAIN_BOUNDS,
} from './catalunya-worlds'

const CALANQUES_SEA_BOUNDS = {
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
// STAGE 15: Cassis, Route des Crêtes & Calanques (~14.2 km, Med Corniche)
// =========================================================================
export function buildTdfCassisCalanquesData(): AtelierWorldData {
  const seaZ = (px: number): number => 95 + Math.sin(px * 0.0021) * 46 + Math.cos(px * 0.0009) * 24

  const waypoints: Array<[number, number, number]> = [
    [-240, 12, seaZ(-240) - 36],
    [120, 8, seaZ(120) - 24],
    [520, 16, seaZ(520) - 34],
    [1120, 54, seaZ(1120) - 68],
    [1940, 118, seaZ(1940) - 110],
    [2920, 174, seaZ(2920) - 135],
    [4080, 142, seaZ(4080) - 102],
    [5320, 74, seaZ(5320) - 62],
    [6640, 126, seaZ(6640) - 96],
    [8020, 188, seaZ(8020) - 128],
    [9460, 112, seaZ(9460) - 82],
    [10920, 48, seaZ(10920) - 48],
    [12400, 96, seaZ(12400) - 72],
    [13620, 134, seaZ(13620) - 96],
  ]

  return buildAnalyticalWorld({
    id: 'tdf-15-cassis-calanques',
    worldKind: 'coastal',
    regionStyle: 'calanques-sea',
    biomeMode: 'chalk-cliffs',
    waterStyle: 'sea',
    festiveBanners: true,
    baseAlt: 18,
    waterSurfaceY: 0,
    originLng: 5.537,
    originLat: 43.214,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Port de Cassis' },
      { sFraction: 0.42, name: 'Cap Canaille' },
      { sFraction: 0.96, name: 'La Ciotat' },
    ],
    seaSouthOfZ: seaZ,
    villageSpecs: (wpS) => [
      {
        id: 'cassis-harbor',
        name: 'Cassis',
        sStart: wpS[1] + 20,
        sEnd: wpS[2] + 40,
        side: -1,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: false,
      },
    ],
    signatureLandmarks: [
      { kind: 'tower', x: 760, z: seaZ(760) + 12, yaw: 0.15, scale: 1.25, wallHex: '#f5efe0', roofHex: '#c8543d' },
      { kind: 'chalk-arch', x: 1680, z: seaZ(1680) + 92, yaw: -0.22, scale: 1.25, wallHex: '#f0e9da' },
      { kind: 'chapel', x: 380, z: seaZ(380) - 24, yaw: 0.3, scale: 1.05, wallHex: '#f2e4ca', roofHex: '#bc6d4c' },
    ],
    cliffFormations: [
      { x: 1560, z: seaZ(1560) - 45, rx: 220, rz: 120, botY: -14, topY: 225, yaw: 0.12, leanX: 0, leanZ: 0, kind: 'gorra', phase: 0.8, ribFreq: 6, steps: 9, tintHex: '#f4d1a3' },
    ],
    forestZone: { oakRatio: 0.28, cypressRatio: 0.24, pineRatio: 0.48, valleyClusterTarget: 280 },
    lightOverride: { sunAzDeg: 138, sunElDeg: 35 },
    heroCamera: {
      camOffset: [-60, 56, 98],
      lookAt: [920, 62, seaZ(920) + 25],
      fadeDistM: 225,
    },
    birdCenters: [
      [880, 96, seaZ(880) + 65],
      [220, 48, seaZ(220) + 55],
    ],
    waterBounds: CALANQUES_SEA_BOUNDS,
    terrainBounds: COASTAL_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const cz = seaZ(px)
      const capRise = smooth(cz + 6, cz - 140, pz) * (128 + 42 * Math.sin(px * 0.0014))
      const inland = smooth(cz - 260, cz - 2600, pz) * (185 + ridgeCrest(px * 0.00045, pz * 0.00045) * 260)
      const harborCut = 1 - 0.86 * Math.exp(-Math.pow((px - 160) / 260, 2))
      return capRise * harborCut + inland
    },
  })
}

// =========================================================================
// STAGE 16: L'Alpe d'Huez — 21 Virages (~12.2 km, Iconic Alpine Hairpins HC)
// =========================================================================
export function buildTdfAlpeDhuezData(): AtelierWorldData {
  const romancheCenterX = (z: number): number => 245 + Math.sin((z - 650) * 0.0038) * 44

  const waypoints: Array<[number, number, number]> = [
    [400, 12, 1140],
    [245, 16, 650],
    [115, 24, 380],
    [10, 40, 60],
    [-90, 69, -310],
    [-180, 102, 110],
    [-270, 135, -270],
    [-360, 168, 90],
    [-450, 201, -330],
    [-540, 234, 160],
    [-630, 267, -240],
    [-720, 300, 180],
    [-810, 333, -290],
    [-900, 366, 240],
    [-990, 399, -330],
    [-1080, 432, 110],
    [-1170, 465, -360],
    [-1260, 498, 215],
    [-1350, 531, -225],
    [-1440, 564, 375],
    [-1530, 597, -285],
    [-1620, 630, 140],
    [-1710, 663, -420],
    [-1800, 696, 105],
    [-1890, 729, -385],
    [-1980, 762, 165],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([romancheCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-16-alpe-dhuez',
    worldKind: 'mountain',
    regionStyle: 'alps-hc',
    waterStyle: 'river',
    festiveBanners: true,
    baseAlt: 725,
    waterSurfaceY: 0,
    snowLineY: 615,
    originLng: 6.069,
    originLat: 45.091,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Bourg-d’Oisans' },
      { sFraction: 0.56, name: 'Huez-en-Oisans' },
      { sFraction: 0.97, name: 'L’Alpe d’Huez (21 Virages)' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 42), sEnd: wpS[1] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'bourg-oisans',
        name: 'Bourg-d’Oisans',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 20,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
      {
        id: 'huez-village',
        name: 'Huez',
        sStart: wpS[11] - 90,
        sEnd: wpS[12] + 90,
        side: -1,
        hasPlaza: true,
        density: 'hamlet',
        mountainStyle: true,
      },
    ],
    cliffFormations: [],
    signatureLandmarks: [
      { kind: 'ski-lodge', x: -1980, z: -360, yaw: 0.3, scale: 1.3 },
      { kind: 'chapel', x: -1350, z: -160, yaw: 0.35, scale: 1.05, wallHex: '#e6dcc8', roofHex: '#4b535e' },
    ],
    forestZone: { oakRatio: 0.25, cypressRatio: 0.0, pineRatio: 0.75, valleyClusterTarget: 330 },
    lightOverride: { sunAzDeg: 124, sunElDeg: 22 },
    heroCamera: {
      camOffset: [-120, 165, 290],
      lookAt: [-1150, 390, -180],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1580, 740, -320],
      [215, 110, 480],
    ],
    riverCenterX: romancheCenterX,
    riverHalfWidth: 16,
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
      const alpsSlope = 10 + smooth(260, -2060, px) * 775 + ridgeCrest(px * 0.00054, pz * 0.00054) * 52
      const ecrins = smooth(1950, 6500, distOut) * (440 + alpinePeakField(px, pz, 0.00032) * 1450)
      return alpsSlope + ecrins
    },
  })
}

// =========================================================================
// STAGE 17: Col du Galibier & Col du Télégraphe (~12.6 km, Roof of the Tour)
// =========================================================================
export function buildTdfGalibierData(): AtelierWorldData {
  const guisaneCenterX = (z: number): number => 245 + Math.sin((z - 650) * 0.0036) * 44

  const waypoints: Array<[number, number, number]> = [
    [400, 14, 1140],
    [245, 18, 650],
    [110, 28, 380],
    [5, 44, 60],
    [-145, 98, -390],
    [-315, 174, -980],
    [-465, 256, -280],
    [-510, 344, 860],
    [-690, 424, 1210],
    [-855, 510, 400],
    [-955, 592, -760],
    [-1240, 664, -1290],
    [-1415, 720, -650],
    [-1565, 766, 240],
    [-1760, 796, 950],
    [-1910, 814, 520],
    [-2040, 825, -1150],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([guisaneCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-17-col-du-galibier',
    worldKind: 'mountain',
    regionStyle: 'alps-hc',
    waterStyle: 'river',
    festiveBanners: true,
    baseAlt: 1817,
    waterSurfaceY: 0,
    snowLineY: 490,
    originLng: 6.408,
    originLat: 45.064,
    waypoints,
    townStops: [
      { sFraction: 0.08, name: 'Valloire' },
      { sFraction: 0.56, name: 'Plan Lachat' },
      { sFraction: 0.97, name: 'Col du Galibier (2642 m)' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 42), sEnd: wpS[1] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'valloire-bourg',
        name: 'Valloire',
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
      { x: -2380, z: -840, rx: 235, rz: 165, botY: 460, topY: 1120, yaw: -0.25, leanX: -16, leanZ: 14, kind: 'agulla', phase: 1.8, ribFreq: 8, steps: 10, tintHex: '#aeb0b6' },
    ],
    waterfalls: [
      { topX: -1760, topY: 790, topZ: -440, botX: -1650, botY: 420, botZ: -380, width: 15, tintHex: '#e0f7ff' },
    ],
    signatureLandmarks: [
      { kind: 'chalet-refuge', x: -2010, z: -420, yaw: 0.35, scale: 1.2 },
    ],
    forestZone: { oakRatio: 0.16, cypressRatio: 0.0, pineRatio: 0.84, valleyClusterTarget: 280 },
    lightOverride: { sunAzDeg: 102, sunElDeg: 23 },
    heroCamera: {
      camOffset: [215, 130, -195],
      lookAt: [-1680, 560, -360],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1860, 890, -480],
      [215, 110, 480],
    ],
    riverCenterX: guisaneCenterX,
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
      const meijeSlope = 10 + smooth(260, -2100, px) * 812 + ridgeCrest(px * 0.0005, pz * 0.0005) * 56
      const farGlaciers = smooth(2050, 6800, distOut) * (490 + alpinePeakField(px, pz, 0.0003) * 1450)
      return meijeSlope + farGlaciers
    },
  })
}

// =========================================================================
// STAGE 18: Lac d'Annecy & Col de la Forclaz (~13.8 km, Alpine Lake Balcony)
// =========================================================================
export function buildTdfLacAnnecyData(): AtelierWorldData {
  const lakeCenter: [number, number] = [740, 320]
  const lakeRadiusFn = (px: number, pz: number): number => {
    const dx = px - lakeCenter[0]
    const dz = pz - lakeCenter[1]
    const ang = Math.atan2(dz, dx)
    const rEllipse = 1 / Math.hypot(Math.cos(ang) / 565, Math.sin(ang) / 1120)
    return rEllipse + 38 * Math.cos(ang * 2 - 0.3) + 22 * Math.sin(ang * 3 + 0.4) + 18 * Math.cos(ang * 5 - 0.8) + 12 * Math.sin(ang * 7 + 1.1)
  }
  const lakePoly: Array<[number, number]> = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const r = lakeRadiusFn(lakeCenter[0] + Math.cos(a) * 600, lakeCenter[1] + Math.sin(a) * 1100)
    lakePoly.push([lakeCenter[0] + Math.cos(a) * r, lakeCenter[1] + Math.sin(a) * r])
  }

  const waypoints: Array<[number, number, number]> = [
    [130, 5, 860],
    [55, 5, 410],
    [35, 7, 20],
    [-85, 22, -300],
    [-255, 46, -460],
    [-410, 96, -1240],
    [-585, 162, -480],
    [-640, 224, 880],
    [-855, 272, 1180],
    [-1040, 326, 260],
    [-1140, 372, -1040],
    [-1420, 408, -1160],
    [-1620, 420, -140],
    [-1760, 425, 960],
    [-1890, 428, 140],
    [-1940, 430, -480],
  ]

  return buildAnalyticalWorld({
    id: 'tdf-18-lac-annecy-semnoz',
    worldKind: 'mountain',
    regionStyle: 'annecy-lake',
    waterStyle: 'lake',
    festiveBanners: true,
    baseAlt: 447,
    waterSurfaceY: 0,
    snowLineY: 820,
    originLng: 6.185,
    originLat: 45.844,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Talloires-Bay' },
      { sFraction: 0.44, name: 'Menthon-Saint-Bernard' },
      { sFraction: 0.96, name: 'Col de la Forclaz' },
    ],
    villageSpecs: (wpS) => [
      {
        id: 'talloires',
        name: 'Talloires',
        sStart: wpS[3] - 35,
        sEnd: wpS[4] + 100,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [],
    signatureLandmarks: [
      { kind: 'chateau', x: 75, z: 185, yaw: -0.25, scale: 0.85, wallHex: '#f5efe0', roofHex: '#3e4756' },
      { kind: 'boathouse', x: 136, z: 540, yaw: 0.14, scale: 1.0, roofHex: '#505864' },
      { kind: 'boathouse', x: 138, z: 390, yaw: -0.06, scale: 0.95, roofHex: '#9d5940' },
      { kind: 'chalet-refuge', x: -1800, z: -420, yaw: 0.4, scale: 1.1 },
    ],
    forestZone: { oakRatio: 0.45, cypressRatio: 0.0, pineRatio: 0.55, valleyClusterTarget: 330 },
    lightOverride: { sunAzDeg: 112, sunElDeg: 24 },
    heroCamera: {
      camOffset: [-45, 58, 130],
      lookAt: [720, 92, 220],
      fadeDistM: 225,
    },
    birdCenters: [
      [580, 72, 360],
      [-550, 210, -240],
    ],
    lakeCenter,
    lakeRadiusFn,
    minimapLakes: [lakePoly],
    waterBounds: {
      xMin: 60,
      xSegs: [
        { end: 220, step: 14 },
        { end: 1380, step: 16 },
        { end: 1550, step: 34 },
      ],
      zMin: -980,
      zSegs: [
        { end: -400, step: 28 },
        { end: 1200, step: 18 },
        { end: 1620, step: 34 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 220, pz - 150)
      const annecySlope = 6 + smooth(100, -1850, px) * 424 + ridgeCrest(px * 0.00055, pz * 0.00055) * 42
      const aravisEast = smooth(950, 2600, px) * (280 + alpinePeakField(px, pz, 0.00036) * 1100)
      const aravisRim = smooth(2100, 6600, distOut) * (360 + alpinePeakField(px, pz, 0.00028) * 720)
      return annecySlope + aravisEast + aravisRim
    },
  })
}

// =========================================================================
// STAGE 19: Route des Vins d'Alsace & Ballons des Vosges (~13.6 km, Hilly)
// =========================================================================
export function buildTdfAlsaceVosgesData(): AtelierWorldData {
  const illCenterX = (z: number): number => 255 + Math.sin((z - 580) * 0.0032) * 48

  const waypoints: Array<[number, number, number]> = [
    [420, 8, 1080],
    [255, 10, 580],
    [95, 16, 240],
    [-40, 28, -40],
    [-220, 56, -880],
    [-420, 96, -1300],
    [-610, 144, -240],
    [-680, 198, 790],
    [-910, 244, 410],
    [-1120, 294, -640],
    [-1240, 336, -1190],
    [-1560, 366, -770],
    [-1780, 382, 240],
    [-1890, 388, 1130],
    [-1980, 392, -260],
    [-2040, 395, -1110],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([illCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-19-alsace-vosges',
    worldKind: 'mountain',
    regionStyle: 'alsace-wine',
    biomeMode: 'golden-plains',
    waterStyle: 'river',
    festiveBanners: true,
    baseAlt: 230,
    waterSurfaceY: 0,
    originLng: 7.345,
    originLat: 48.248,
    waypoints,
    townStops: [
      { sFraction: 0.07, name: 'Riquewihr' },
      { sFraction: 0.48, name: 'Haut-Kœnigsbourg' },
      { sFraction: 0.96, name: 'Ballons des Vosges' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 42), sEnd: wpS[1] + 42, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'riquewihr-village',
        name: 'Riquewihr',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 15,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    signatureLandmarks: [
      { kind: 'citadel', x: -1360, z: -260, yaw: 0.3, scale: 1.25, wallHex: '#d7a98d', roofHex: '#505864' },
      { kind: 'chapel', x: -165, z: 165, yaw: -0.35, scale: 1.05, wallHex: '#f5e4a4', roofHex: '#9d5940' },
    ],
    forestZone: { oakRatio: 0.35, cypressRatio: 0.08, pineRatio: 0.57, valleyClusterTarget: 330 },
    lightOverride: { sunAzDeg: 114, sunElDeg: 24 },
    heroCamera: {
      camOffset: [160, 72, 185],
      lookAt: [-1220, 290, -240],
      fadeDistM: 225,
    },
    birdCenters: [
      [-1360, 410, -240],
      [215, 92, 420],
    ],
    riverCenterX: illCenterX,
    riverHalfWidth: 16,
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
      const vosgesSlope = 8 + smooth(260, -1980, px) * 388 + ridgeCrest(px * 0.00052, pz * 0.00052) * 44
      const farVosges = smooth(2100, 6400, distOut) * (280 + ridgeCrest(px * 0.0003, pz * 0.0003) * 380)
      return vosgesSlope + farVosges
    },
  })
}

// =========================================================================
// STAGE 20 (ITT): Côte d'Or & Hospices de Beaune (~13.2 km, Golden Hour ITT)
// =========================================================================
export function buildTdfBeauneBurgundyData(): AtelierWorldData {
  const riverCenterX = (z: number): number => 255 + Math.sin((z - 460) * 0.003) * 48

  const waypoints: Array<[number, number, number]> = [
    [430, 5, 920],
    [255, 7, 460],
    [60, 9, 40],
    [-420, 28, -220],
    [-1220, 56, -400],
    [-2280, 82, -120],
    [-3460, 66, 180],
    [-4720, 94, -100],
    [-6060, 118, -360],
    [-7440, 98, -80],
    [-8840, 118, 160],
    [-10240, 130, -100],
    [-11640, 124, -240],
    [-12820, 116, -60],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1600; z <= 1600; z += 160) riverLine.push([riverCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'tdf-20-beaune-burgundy-itt',
    worldKind: 'mountain',
    regionStyle: 'burgundy-gold',
    biomeMode: 'golden-plains',
    waterStyle: 'river',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 219,
    waterSurfaceY: 0,
    originLng: 4.838,
    originLat: 47.022,
    waypoints,
    townStops: [
      { sFraction: 0.07, name: 'Beaune' },
      { sFraction: 0.48, name: 'Pommard & Meursault' },
      { sFraction: 0.96, name: 'Clos de Vougeot' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 44), sEnd: wpS[1] + 44, pierCount: 2 }],
    villageSpecs: (wpS) => [
      {
        id: 'pommard-bourg',
        name: 'Pommard',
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
      { kind: 'chateau', x: -320, z: -260, yaw: 0.25, scale: 1.28, wallHex: '#f1dfc0', roofHex: '#a85a3a' },
      { kind: 'abbey', x: -5120, z: -340, yaw: -0.25, scale: 0.96, wallHex: '#eadac0', roofHex: '#9d593e' },
    ],
    terraceWallSpecs: [
      { x0: -250, z0: 45, x1: -175, z1: 170, height: 1.8 },
    ],
    forestZone: { oakRatio: 0.65, cypressRatio: 0.25, pineRatio: 0.1, valleyClusterTarget: 280 },
    lightOverride: {
      sunAzDeg: 118,
      sunElDeg: 22,
      sunColor: '#ffdca8',
      sunIntensity: 1.54,
      bounceTint: '#f0b86e',
      fogColor: '#edd7be',
      skyTop: '#2f6fc2',
      skyMid: '#7cb8e8',
      skyBot: '#f8ddb0',
    },
    heroCamera: {
      camOffset: [-42, 24, -72],
      lookAt: [-460, 26, -180],
      fadeDistM: 225,
    },
    birdCenters: [
      [-280, 92, -180],
      [230, 56, 440],
    ],
    riverCenterX,
    riverHalfWidth: 16,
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
      const awayCorridor = smooth(90, 620, Math.abs(pz - 120))
      const cote = 6 + smooth(-40, -9000, px) * 124 + ridgeCrest(px * 0.0005, pz * 0.0005) * 30 * awayCorridor
      const morvan = smooth(2500, 7400, distOut) * (105 + ridgeCrest(px * 0.0003, pz * 0.0003) * 160)
      return cote + morvan
    },
  })
}

// =========================================================================
// STAGE 21: Paris finale — Butte Montmartre & Champs-Élysées (~16.3 km)
// The post-2025 Tour finish: from the Seine and Concorde along the Opéra
// boulevards, up the cobbled Côte de la Butte Montmartre by rue Lepic to the
// Sacré-Cœur (1.4 km at ~5.5%, peaks near 8%), down rue Caulaincourt and back
// to a sprint up the Champs-Élysées under the Arc de Triomphe.
// =========================================================================

/** Summit of the Butte (a waypoint, so the spline passes exactly through it) */
export const MONTMARTRE_SUMMIT: readonly [number, number] = [-7520, 20]
/** Radius of the Butte's footprint around the summit, metres */
export const MONTMARTRE_RADIUS_M = 1500

export function buildTdfParisChampsElyseesData(): AtelierWorldData {
  const seineCenterX = (z: number): number => 255 + Math.sin((z - 460) * 0.0022) * 52
  const [sx, sz] = MONTMARTRE_SUMMIT

  const waypoints: Array<[number, number, number]> = [
    [455, 6, 920],
    [255, 8, 460], // Pont Alexandre III
    [45, 8, 40],
    [-460, 10, -160], // Place de la Concorde
    [-1320, 12, -240], // Rue de Rivoli
    [-2480, 14, -120],
    [-3760, 16, 80], // Opéra
    [-4900, 18, 160],
    [-5900, 20, 40], // Boulevard de Clichy, Pigalle
    [-6250, 24, -90], // Foot of rue Lepic
    [-6520, 40, 40],
    [-6760, 58, -60],
    [-7020, 76, 30],
    [-7280, 88, -40],
    [sx, 96, sz], // Sommet de la Butte, Sacré-Cœur
    [-7800, 90, 120], // Place du Tertre
    [-8150, 68, 230], // Rue Caulaincourt descent
    [-8550, 44, 180],
    [-9000, 24, 60],
    [-9800, 16, -60],
    [-10900, 12, -140],
    [-12000, 10, -60], // Concorde again
    [-13100, 16, 40], // Champs-Élysées
    [-14200, 24, 20],
    [-15200, 30, -20], // Finish under the Arc de Triomphe
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1800; z <= 1800; z += 180) riverLine.push([seineCenterX(z), z])

  // The Butte: a radial hill whose flanks follow the climb and descent profiles
  const butte = (px: number, pz: number): number => {
    const d = Math.hypot(px - sx, pz - sz)
    if (d >= MONTMARTRE_RADIUS_M) return 0
    return 84 * (1 + Math.cos((Math.PI * d) / MONTMARTRE_RADIUS_M)) * 0.5
  }

  return buildAnalyticalWorld({
    id: 'tdf-21-paris-champs-elysees',
    worldKind: 'mountain',
    regionStyle: 'paris-boulevard',
    biomeMode: 'paris-boulevard',
    roadStyle: 'boulevard',
    waterStyle: 'river',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 34,
    waterSurfaceY: 0,
    originLng: 2.309,
    originLat: 48.869,
    waypoints,
    townStops: [
      { sFraction: 0.03, name: 'Pont Alexandre III & Seine' },
      { sFraction: 0.1, name: 'Place de la Concorde' },
      { sFraction: 0.27, name: 'Opéra Garnier' },
      { sFraction: 0.4, name: 'Côte de la Butte Montmartre' },
      { sFraction: 0.5, name: 'Sacré-Cœur' },
      { sFraction: 0.76, name: 'Place de la Concorde' },
      { sFraction: 0.99, name: 'Arc de Triomphe · Champs-Élysées' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 62), sEnd: wpS[1] + 62, pierCount: 3 }],
    villageSpecs: (wpS) => [
      { id: 'paris-quais', name: 'Quai de la Seine', sStart: wpS[0] + 18, sEnd: wpS[1] - 65, side: 0, hasPlaza: true, churchAtSide: -1, density: 'town', mountainStyle: true },
      { id: 'paris-concorde', name: 'Place de la Concorde', sStart: wpS[1] + 85, sEnd: wpS[4], side: 0, hasPlaza: true, churchAtSide: 1, density: 'town', mountainStyle: true },
      { id: 'paris-opera', name: 'Boulevards de l’Opéra', sStart: wpS[5], sEnd: wpS[8] - 60, side: 0, hasPlaza: true, churchAtSide: -1, density: 'town', mountainStyle: true },
      { id: 'paris-caulaincourt', name: 'Rue Caulaincourt', sStart: wpS[18], sEnd: wpS[20], side: 0, hasPlaza: false, churchAtSide: 1, density: 'town', mountainStyle: true },
      { id: 'paris-champs', name: 'Champs-Élysées', sStart: wpS[21] + 60, sEnd: wpS[24] - 220, side: 0, hasPlaza: true, churchAtSide: -1, density: 'town', mountainStyle: true },
    ],
    signatureLandmarks: [
      { kind: 'eiffel-tower', x: -340, z: 245, yaw: 0.2, scale: 1.05 },
      { kind: 'arc-triomphe', x: -15560, z: -95, yaw: 0.08, scale: 1.35, wallHex: '#f1e7d2' },
    ],
    forestZone: { oakRatio: 0.85, cypressRatio: 0.15, pineRatio: 0.0, valleyClusterTarget: 220 },
    lightOverride: {
      sunAzDeg: 238,
      sunElDeg: 17,
      sunColor: '#ffdcb0',
      sunIntensity: 1.56,
      shadowTint: '#5560a2',
      bounceTint: '#f2b872',
      fogColor: '#e8c4b0',
      skyTop: '#2458a8',
      skyMid: '#6ea2d8',
      skyBot: '#f9d8bc',
    },
    heroCamera: {
      camOffset: [-34, 34, -72],
      lookAt: [-480, 48, 35],
      fadeDistM: 225,
    },
    birdCenters: [
      [-320, 145, 280],
      [255, 62, 460],
      [sx - 150, 150, sz - 120],
    ],
    riverCenterX: seineCenterX,
    riverHalfWidth: 34,
    minimapRivers: [riverLine],
    waterBounds: {
      xMin: -200,
      xSegs: [
        { end: 70, step: 28 },
        { end: 480, step: 7.5 },
        { end: 840, step: 28 },
      ],
      zMin: -3200,
      zSegs: [
        { end: -1100, step: 150 },
        { end: 1300, step: 18 },
        { end: 3200, step: 150 },
      ],
    },
    // Finer columns over the Butte so its slopes and the basilica plateau read cleanly
    terrainBounds: {
      ...WEST_CORRIDOR_TERRAIN_BOUNDS,
      xSegs: [
        { end: -15800, step: 350 },
        { end: sx - 1700, step: 110 },
        { end: sx + 1500, step: 24 },
        { end: -2600, step: 110 },
        { end: -450, step: 14 },
        { end: 620, step: 8 },
        { end: 2400, step: 140 },
        { end: 8500, step: 360 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 100, pz)
      const plateau = 4 + smooth(-400, -15500, px) * 22 + ridgeCrest(px * 0.00035, pz * 0.00035) * 10
      const basin = smooth(2800, 7800, Math.abs(pz)) * (40 + ridgeCrest(px * 0.00028, pz * 0.00028) * 60) * smooth(1200, 3000, distOut)
      return plateau + butte(px, pz) + basin
    },
  })
}
