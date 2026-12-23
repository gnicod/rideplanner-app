import type { AtelierWorldData } from '../types'
import {
  alpinePeakField,
  buildAnalyticalWorld,
  COASTAL_TERRAIN_BOUNDS,
  gorgeCanyonHeight,
  ridgeCrest,
  smooth,
} from './catalunya-worlds'

const DREAM_SEA_BOUNDS = {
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
// DREAM 1: Solaria Sky Archipelago (~12.8 km, Floating Islands, Airship & Sea)
// =========================================================================
export function buildDreamSolariaSkyIslandsData(): AtelierWorldData {
  const seaZ = (px: number): number => 118 + Math.sin(px * 0.0014) * 32 + Math.cos(px * 0.00055) * 24

  const waypoints: Array<[number, number, number]> = [
    [-220, 6, seaZ(-220) - 38],
    [70, 5, seaZ(70) - 22],
    [480, 6, seaZ(480) - 20],
    [1020, 12, seaZ(1020) - 32],
    [1680, 38, seaZ(1680) - 62],
    [2480, 84, seaZ(2480) - 108],
    [3360, 146, seaZ(3360) - 148],
    [4320, 122, seaZ(4320) - 115],
    [5350, 74, seaZ(5350) - 76],
    [6450, 128, seaZ(6450) - 118],
    [7600, 212, seaZ(7600) - 172],
    [8800, 286, seaZ(8800) - 210],
    [10050, 345, seaZ(10050) - 240],
    [11350, 380, seaZ(11350) - 255],
    [12450, 392, seaZ(12450) - 245],
  ]

  return buildAnalyticalWorld({
    id: 'dream-01-solaria-sky-islands',
    worldKind: 'coastal',
    regionStyle: 'costa-brava',
    waterStyle: 'sea',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 12,
    waterSurfaceY: 0,
    originLng: 3.165,
    originLat: 42.362,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Port Solaria' },
      { sFraction: 0.44, name: 'Terrasse des Vents' },
      { sFraction: 0.96, name: 'Belvédère Céleste' },
    ],
    seaSouthOfZ: seaZ,
    villageSpecs: (wpS) => [
      {
        id: 'port-solaria',
        name: 'Port Solaria',
        sStart: wpS[1] + 20,
        sEnd: wpS[2] + 95,
        side: -1,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: false,
      },
      {
        id: 'terrasse-vents',
        name: 'Terrasse des Vents',
        sStart: wpS[7] - 75,
        sEnd: wpS[8] + 55,
        side: -1,
        hasPlaza: true,
        density: 'hamlet',
        mountainStyle: false,
      },
    ],
    cliffFormations: [
      { x: 1620, z: seaZ(1620) - 26, rx: 140, rz: 72, botY: -10, topY: 108, yaw: 0.22, leanX: 0, leanZ: 0, kind: 'gorra', phase: 0.4, ribFreq: 6, steps: 8, tintHex: '#ecd2a8' },
      { x: 420, z: -480, rx: 240, rz: 145, botY: 40, topY: 235, yaw: -0.18, leanX: -8, leanZ: 10, kind: 'fortress', phase: 1.5, ribFreq: 6, steps: 9, tintHex: '#e2c5a2' },
    ],
    signatureLandmarks: [
      // Four hovering Laputa-inspired Floating Sky-Islands above the turquoise bay!
      { kind: 'floating-island', x: 740, z: seaZ(740) + 275, yaw: 0.35, scale: 1.48, yOffset: 112, wallHex: '#fbf2e1', roofHex: '#2f6ea8' },
      { kind: 'floating-island', x: 1180, z: seaZ(1180) + 380, yaw: -0.42, scale: 1.12, yOffset: 158, wallHex: '#f8eedc', roofHex: '#b85038' },
      { kind: 'floating-island', x: 420, z: seaZ(420) + 335, yaw: 0.85, scale: 0.88, yOffset: 88, wallHex: '#f6ebd7', roofHex: '#35746e' },
      { kind: 'floating-island', x: 2420, z: seaZ(2420) + 310, yaw: 0.15, scale: 1.32, yOffset: 165, wallHex: '#faf1df', roofHex: '#3b6ea6' },
      // Coastal sea cliffs windmill bluff & hilltop sanctuary
      { kind: 'windmill', x: 245, z: -135, yaw: -0.22, scale: 1.42, wallHex: '#fbf5e6', roofHex: '#b8543c' },
      { kind: 'windmill', x: 565, z: -155, yaw: 0.12, scale: 1.28, wallHex: '#f7efd9', roofHex: '#3b6ea6' },
      { kind: 'windmill', x: 740, z: seaZ(740) + 275, yaw: 0.2, scale: 0.9, wallHex: '#fbf5e6', roofHex: '#2f6ea8' },
      { kind: 'tower', x: 1615, z: seaZ(1615) - 18, yaw: 0.4, scale: 1.35, wallHex: '#f8eed8', roofHex: '#be4e38' },
      { kind: 'sanctuary', x: 410, z: -420, yaw: 0.25, scale: 1.25, wallHex: '#faf2e0', roofHex: '#a94f35' },
    ],
    // Cascading sky-waterfalls spilling right off the front-facing rims of floating islands into the sea!
    waterfalls: [
      { topX: 695, topY: 112, topZ: seaZ(740) + 225, botX: 686, botY: -1, botZ: seaZ(740) + 215, width: 22, tintHex: '#e6faff' },
      { topX: 1138, topY: 158, topZ: seaZ(1180) + 340, botX: 1128, botY: -1, botZ: seaZ(1180) + 330, width: 16, tintHex: '#e6faff' },
      { topX: 2375, topY: 165, topZ: seaZ(2420) + 275, botX: 2365, botY: -1, botZ: seaZ(2420) + 265, width: 16, tintHex: '#e2f9ff' },
    ],
    // Elevated stone coastal viaduct carrying an animated Ghibli rail train right behind Port Solaria
    viaduct: {
      pts: [
        [-80, 40, -148],
        [150, 44, -145],
        [430, 47, -155],
        [760, 50, -168],
        [1110, 52, -182],
      ],
    },
    forestZone: { oakRatio: 0.52, cypressRatio: 0.34, pineRatio: 0.14, valleyClusterTarget: 340 },
    lightOverride: { sunAzDeg: 138, sunElDeg: 24, skyTop: '#1d75d8', skyMid: '#68c8f5', skyBot: '#fff1d4' },
    heroCamera: {
      camOffset: [-58, 52, 108],
      lookAt: [740, 88, seaZ(740) + 215],
      fadeDistM: 235,
    },
    birdCenters: [
      [680, 96, seaZ(680) + 220],
      [260, 62, seaZ(260) + 95],
      [1150, 128, seaZ(1150) + 310],
    ],
    skyBalloons: [
      { x: 460, y: 78, z: seaZ(460) + 175, scale: 1.25, primaryHex: '#e24d3b', stripeHex: '#fbf2d4', driftR: 18, speed: 0.18, phase: 0.2 },
      { x: 565, y: 122, z: seaZ(565) + 205, scale: 1.15, primaryHex: '#2f82c4', stripeHex: '#ffe074', driftR: 15, speed: 0.22, phase: 1.3 },
      { x: 965, y: 136, z: seaZ(965) + 275, scale: 1.3, primaryHex: '#eb9d2e', stripeHex: '#fff5e0', driftR: 22, speed: 0.16, phase: 2.5 },
      { x: 1080, y: 92, z: seaZ(1080) + 185, scale: 1.05, primaryHex: '#3fa37a', stripeHex: '#f8e6b4', driftR: 14, speed: 0.24, phase: 3.4 },
      { x: 310, y: 102, z: -230, scale: 1.15, primaryHex: '#d45282', stripeHex: '#fff0d8', driftR: 16, speed: 0.2, phase: 4.1 },
      { x: 1340, y: 118, z: seaZ(1340) + 195, scale: 1.18, primaryHex: '#7357b8', stripeHex: '#ffd866', driftR: 18, speed: 0.19, phase: 5.0 },
      { x: 2060, y: 138, z: seaZ(2060) + 260, scale: 1.2, primaryHex: '#d95340', stripeHex: '#f9f1df', driftR: 20, speed: 0.17, phase: 0.9 },
      { x: 2680, y: 154, z: seaZ(2680) + 240, scale: 1.25, primaryHex: '#2a7bb8', stripeHex: '#ffe384', driftR: 20, speed: 0.21, phase: 2.1 },
    ],
    skyAirships: [
      { cx: 880, cy: 175, cz: seaZ(880) + 260, rx: 320, rz: 160, scale: 1.62, speed: 0.055, phase: 0.9, hullHex: '#d4483b', finHex: '#f6ebd2' },
    ],
    spinningWindmills: [
      { x: 245, z: -135, yaw: -0.22, scale: 1.42, speed: 1.25 },
      { x: 565, z: -155, yaw: 0.12, scale: 1.28, speed: -1.05 },
      { x: 740, y: 112 + 11.2 * 0.9, z: seaZ(740) + 275, yaw: 0.2, scale: 0.9, speed: 1.4 },
    ],
    waterBounds: DREAM_SEA_BOUNDS,
    terrainBounds: COASTAL_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const cz = seaZ(px)
      const coastHills = smooth(cz - 10, cz - 260, pz) * (48 + ridgeCrest(px * 0.0007, pz * 0.0007) * 58)
      const backMassif = smooth(cz - 320, cz - 1650, pz) * (165 + alpinePeakField(px, pz, 0.00038) * 320)
      return coastHills + backMassif
    },
  })
}

// =========================================================================
// DREAM 2: Sakura Caldera & Floating Torii (~12.2 km, Blossom Lake Shrine)
// =========================================================================
export function buildDreamSakuraCalderaData(): AtelierWorldData {
  const lakeCenter: [number, number] = [780, 320]
  const lakeRadiusFn = (px: number, pz: number): number => {
    const dx = px - lakeCenter[0]
    const dz = pz - lakeCenter[1]
    const ang = Math.atan2(dz, dx)
    const rEllipse = 1 / Math.hypot(Math.cos(ang) / 575, Math.sin(ang) / 1120)
    return rEllipse + 36 * Math.cos(ang * 2 - 0.35) + 24 * Math.sin(ang * 3 + 0.5) + 16 * Math.cos(ang * 5 - 0.9)
  }
  const lakePoly: Array<[number, number]> = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const r = lakeRadiusFn(lakeCenter[0] + Math.cos(a) * 575, lakeCenter[1] + Math.sin(a) * 1120)
    lakePoly.push([lakeCenter[0] + Math.cos(a) * r, lakeCenter[1] + Math.sin(a) * r])
  }

  const waypoints: Array<[number, number, number]> = [
    [135, 6, 880],
    [60, 7, 420],
    [35, 10, 20],
    [-95, 28, -320],
    [-265, 58, -730],
    [-440, 108, -1060],
    [-610, 174, -470],
    [-675, 240, 430],
    [-895, 305, 1190],
    [-1120, 368, 710],
    [-1250, 426, -130],
    [-1560, 476, -1240],
    [-1760, 512, -610],
    [-1890, 532, 870],
    [-2040, 548, 1220],
    [-2140, 562, -780],
  ]

  return buildAnalyticalWorld({
    id: 'dream-02-sakura-caldera',
    worldKind: 'mountain',
    regionStyle: 'annecy-lake',
    waterStyle: 'lake',
    festiveBanners: true,
    moteStyle: 'sakura',
    baseAlt: 620,
    waterSurfaceY: 0,
    snowLineY: 540,
    originLng: 138.73,
    originLat: 35.48,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Sakura-Machi' },
      { sFraction: 0.44, name: 'Torii Overlook' },
      { sFraction: 0.96, name: 'Takayama Shrine' },
    ],
    villageSpecs: (wpS) => [
      {
        id: 'sakura-machi',
        name: 'Sakura-Machi',
        sStart: wpS[0] + 65,
        sEnd: wpS[1] + 90,
        side: -1,
        hasPlaza: true,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [],
    signatureLandmarks: [
      { kind: 'torii-gate', x: 390, z: 265, yaw: 0.28, scale: 1.68, wallHex: '#e03a28', roofHex: '#1f252e' },
      { kind: 'pagoda', x: 165, z: -85, yaw: -0.32, scale: 1.72, wallHex: '#d83b29', roofHex: '#283447' },
      { kind: 'pagoda', x: -1820, z: -260, yaw: 0.35, scale: 1.32, wallHex: '#d83b29', roofHex: '#283447' },
      { kind: 'boathouse', x: 132, z: 540, yaw: 0.14, scale: 1.05, roofHex: '#3e4e68' },
      { kind: 'boathouse', x: 136, z: 380, yaw: -0.08, scale: 0.98, roofHex: '#a94836' },
    ],
    waterfalls: [
      { topX: 1480, topY: 420, topZ: -120, botX: 1315, botY: -1, botZ: -75, width: 22, tintHex: '#e2f9ff' },
    ],
    // Graceful mountain Shrine cable-car climbing up from Sakura Lake terrace
    aeri: {
      pts: [
        [20, 26, 210],
        [-210, 128, -95],
        [-470, 248, -320],
      ],
    },
    forestZone: { oakRatio: 0.72, cypressRatio: 0.08, pineRatio: 0.2, valleyClusterTarget: 390, palette: 'sakura' },
    lightOverride: { sunAzDeg: 118, sunElDeg: 25, skyTop: '#226fd6', skyMid: '#7bc6f7', skyBot: '#ffe8ea' },
    heroCamera: {
      camOffset: [-52, 58, 128],
      lookAt: [690, 96, 210],
      fadeDistM: 225,
    },
    birdCenters: [
      [540, 84, 340],
      [-540, 220, -240],
    ],
    customSailBoats: [
      { cx: 520, cz: 310, rx: 46, rz: 28, ang: 0.5, speed: 0.048, colorHex: '#d94838', fishing: true },
      { cx: 660, cz: 190, rx: 58, rz: 36, ang: 1.8, speed: -0.042, colorHex: '#2f6ea8', fishing: false },
      { cx: 470, cz: 490, rx: 42, rz: 24, ang: 3.1, speed: 0.052, colorHex: '#e09a38', fishing: true },
      { cx: 830, cz: 460, rx: 64, rz: 38, ang: 4.4, speed: 0.038, colorHex: '#358874', fishing: false },
      { cx: 740, cz: 40, rx: 52, rz: 32, ang: 2.3, speed: -0.044, colorHex: '#d94838', fishing: true },
      { cx: 580, cz: -65, rx: 44, rz: 26, ang: 0.9, speed: 0.046, colorHex: '#2f6ea8', fishing: false },
    ],
    skyBalloons: [
      { x: 540, y: 102, z: 180, scale: 1.25, primaryHex: '#ff7ca8', stripeHex: '#fff5f8', driftR: 16, speed: 0.18, phase: 0.3 },
      { x: 820, y: 132, z: 360, scale: 1.35, primaryHex: '#e6493d', stripeHex: '#ffeec6', driftR: 20, speed: 0.16, phase: 1.4 },
      { x: 640, y: 124, z: 60, scale: 1.15, primaryHex: '#ff96be', stripeHex: '#fff5f8', driftR: 16, speed: 0.19, phase: 0.8 },
      { x: 910, y: 158, z: 540, scale: 1.25, primaryHex: '#2e88c8', stripeHex: '#ffe684', driftR: 20, speed: 0.16, phase: 1.9 },
      { x: 1120, y: 142, z: 460, scale: 1.1, primaryHex: '#3d88c8', stripeHex: '#ffffff', driftR: 16, speed: 0.21, phase: 2.7 },
      { x: 480, y: 168, z: -260, scale: 1.15, primaryHex: '#f0a63b', stripeHex: '#fff4df', driftR: 18, speed: 0.19, phase: 3.6 },
      { x: -120, y: 146, z: -180, scale: 1.1, primaryHex: '#ff8eb6', stripeHex: '#fff0f6', driftR: 15, speed: 0.22, phase: 4.5 },
    ],
    lakeCenter,
    lakeRadiusFn,
    minimapLakes: [lakePoly],
    waterBounds: {
      xMin: 120,
      xSegs: [
        { end: 1680, step: 22 },
      ],
      zMin: -980,
      zSegs: [
        { end: 1620, step: 22 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const rDist = Math.hypot(px - lakeCenter[0], pz - lakeCenter[1])
      const rEdge = lakeRadiusFn(px, pz)
      const westClimb = 8 + smooth(90, -2100, px) * 535 + ridgeCrest(px * 0.0005, pz * 0.0005) * 44
      const calderaRim = smooth(rEdge + 40, rEdge + 1250, rDist) * smooth(120, 740, px) * (410 + alpinePeakField(px, pz, 0.00038) * 690)
      const farPeaks = smooth(2100, 6800, Math.hypot(px - 260, pz - 150)) * (380 + alpinePeakField(px, pz, 0.00028) * 980)
      return westClimb + calderaRim + farPeaks
    },
  })
}

// =========================================================================
// DREAM 3: Aurelia Sunset Balloon Canyon (~13.4 km, Golden Autumn Viaduct & Lanterns)
// =========================================================================
export function buildDreamAureliaCanyonData(): AtelierWorldData {
  const canyonCenterX = (z: number): number => 245 + Math.sin((z - 640) * 0.0036) * 46

  const waypoints: Array<[number, number, number]> = [
    [410, 10, 1080],
    [245, 14, 620],
    [105, 22, 260],
    [-40, 38, -110],
    [-220, 76, -780],
    [-405, 134, -1220],
    [-580, 196, -420],
    [-645, 262, 860],
    [-850, 326, 1140],
    [-1060, 390, 210],
    [-1195, 452, -940],
    [-1480, 508, -1040],
    [-1680, 554, -120],
    [-1840, 588, 660],
    [-1980, 610, -820],
    [-2120, 626, 480],
    [-2240, 638, -240],
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([canyonCenterX(z), z])

  return buildAnalyticalWorld({
    id: 'dream-03-aurelia-canyon',
    worldKind: 'mountain',
    regionStyle: 'dordogne-cliff',
    waterStyle: 'river',
    festiveBanners: true,
    moteStyle: 'lanterns',
    baseAlt: 480,
    waterSurfaceY: 0,
    originLng: 34.828,
    originLat: 38.643,
    waypoints,
    townStops: [
      { sFraction: 0.07, name: 'Aurelia-sur-Gorge' },
      { sFraction: 0.48, name: 'Viaduc des Nuages' },
      { sFraction: 0.96, name: 'Citadelle Dorée' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 44), sEnd: wpS[1] + 44, pierCount: 3 }],
    villageSpecs: (wpS) => [
      {
        id: 'aurelia-bourg',
        name: 'Aurelia',
        sStart: wpS[1] + 95,
        sEnd: wpS[3] - 25,
        side: 0,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: true,
      },
    ],
    cliffFormations: [
      { x: 560, z: -260, rx: 145, rz: 105, botY: 20, topY: 270, yaw: 0.3, leanX: -6, leanZ: 6, kind: 'agulla', phase: 0.4, ribFreq: 7, steps: 9, tintHex: '#e7b588' },
      { x: 640, z: 120, rx: 120, rz: 92, botY: 16, topY: 225, yaw: -0.4, leanX: 4, leanZ: -6, kind: 'agulla', phase: 1.5, ribFreq: 6, steps: 8, tintHex: '#dda477' },
      { x: -165, z: -380, rx: 165, rz: 115, botY: 32, topY: 295, yaw: 0.2, leanX: 8, leanZ: 10, kind: 'fortress', phase: 2.3, ribFreq: 6, steps: 9, tintHex: '#e5b182' },
      { x: -1360, z: -260, rx: 210, rz: 145, botY: 160, topY: 660, yaw: 0.25, leanX: -10, leanZ: 8, kind: 'fortress', phase: 3.1, ribFreq: 7, steps: 10, tintHex: '#e2ad7f' },
    ],
    signatureLandmarks: [
      { kind: 'citadel', x: -135, z: -340, yaw: 0.22, scale: 1.65, wallHex: '#f6d8b4', roofHex: '#3e536b' },
      { kind: 'observatory', x: 560, z: -255, yaw: -0.35, scale: 1.32, wallHex: '#f8e6cb' },
      { kind: 'windmill', x: 115, z: -420, yaw: 0.25, scale: 1.38, wallHex: '#f6e8cf', roofHex: '#be533a' },
      { kind: 'windmill', x: -55, z: -340, yaw: -0.18, scale: 1.25, wallHex: '#f5e4c6', roofHex: '#35608a' },
      { kind: 'windmill', x: 380, z: -380, yaw: 0.42, scale: 1.32, wallHex: '#f8ead0', roofHex: '#c66838' },
      { kind: 'sanctuary', x: -1920, z: 80, yaw: 0.3, scale: 1.35, wallHex: '#f7e5c6', roofHex: '#a94c36' },
    ],
    waterfalls: [
      { topX: 505, topY: 195, topZ: -195, botX: 395, botY: 4, botZ: -160, width: 14, tintHex: '#ffe9c6' },
    ],
    // Grand canyon stone railway viaduct arching directly across the river canyon!
    viaduct: {
      pts: [
        [-90, 92, -190],
        [95, 96, -180],
        [285, 98, -195],
        [465, 96, -220],
      ],
    },
    forestZone: { oakRatio: 0.56, cypressRatio: 0.34, pineRatio: 0.1, valleyClusterTarget: 370, palette: 'autumn-gold' },
    lightOverride: {
      sunAzDeg: 242,
      sunElDeg: 17,
      sunColor: '#ffd48a',
      skyTop: '#244b9e',
      skyMid: '#df8c74',
      skyBot: '#ffe2a6',
      fogColor: '#f5b884',
    },
    heroCamera: {
      camOffset: [95, 58, 215],
      lookAt: [130, 118, -240],
      fadeDistM: 235,
    },
    birdCenters: [
      [190, 150, -120],
      [-520, 260, -280],
    ],
    skyBalloons: [
      { x: 185, y: 118, z: 255, scale: 1.65, primaryHex: '#e64d3b', stripeHex: '#ffea9f', driftR: 16, speed: 0.19, phase: 0.3 },
      { x: 45, y: 138, z: 65, scale: 1.75, primaryHex: '#2f72b8', stripeHex: '#ffe17a', driftR: 18, speed: 0.17, phase: 1.0 },
      { x: 325, y: 105, z: 145, scale: 1.55, primaryHex: '#ee9b2e', stripeHex: '#fff4da', driftR: 14, speed: 0.22, phase: 2.0 },
      { x: 245, y: 92, z: -65, scale: 1.48, primaryHex: '#c94c7a', stripeHex: '#ffedc8', driftR: 15, speed: 0.18, phase: 2.9 },
      { x: -75, y: 155, z: -220, scale: 1.82, primaryHex: '#358e7c', stripeHex: '#ffe8a8', driftR: 18, speed: 0.16, phase: 3.7 },
      { x: 420, y: 168, z: -310, scale: 1.6, primaryHex: '#d95b38', stripeHex: '#fff2d2', driftR: 16, speed: 0.2, phase: 4.4 },
      { x: 40, y: 154, z: -120, scale: 1.45, primaryHex: '#e64d3b', stripeHex: '#ffea9f', driftR: 18, speed: 0.18, phase: 0.1 },
      { x: 245, y: 188, z: -260, scale: 1.55, primaryHex: '#2f72b8', stripeHex: '#ffe17a', driftR: 22, speed: 0.15, phase: 1.2 },
      { x: 410, y: 146, z: -90, scale: 1.32, primaryHex: '#ee9b2e', stripeHex: '#fff4da', driftR: 16, speed: 0.21, phase: 2.3 },
      { x: -180, y: 196, z: -480, scale: 1.38, primaryHex: '#c94c7a', stripeHex: '#ffedc8', driftR: 18, speed: 0.17, phase: 3.1 },
      { x: 110, y: 222, z: -560, scale: 1.32, primaryHex: '#358e7c', stripeHex: '#ffe8a8', driftR: 20, speed: 0.16, phase: 4.0 },
      { x: 520, y: 215, z: -440, scale: 1.28, primaryHex: '#d95b38', stripeHex: '#fff2d2', driftR: 16, speed: 0.2, phase: 5.2 },
      { x: -320, y: 175, z: -180, scale: 1.25, primaryHex: '#6c52b8', stripeHex: '#ffe280', driftR: 15, speed: 0.22, phase: 0.7 },
      { x: -45, y: 245, z: -760, scale: 1.4, primaryHex: '#2b7bb6', stripeHex: '#ffdf78', driftR: 22, speed: 0.15, phase: 3.9 },
      { x: 380, y: 256, z: -780, scale: 1.35, primaryHex: '#d4485c', stripeHex: '#fff0cf', driftR: 20, speed: 0.17, phase: 4.8 },
      { x: -480, y: 268, z: -560, scale: 1.3, primaryHex: '#e08e2e', stripeHex: '#fff5df', driftR: 18, speed: 0.18, phase: 5.7 },
    ],
    skyAirships: [
      { cx: 140, cy: 205, cz: -340, rx: 280, rz: 165, scale: 1.5, speed: 0.052, phase: 1.1, hullHex: '#e6a83c', finHex: '#b83c2e' },
    ],
    spinningWindmills: [
      { x: 115, z: -420, yaw: 0.25, scale: 1.38, speed: 1.2 },
      { x: -55, z: -340, yaw: -0.18, scale: 1.25, speed: -1.1 },
      { x: 380, z: -380, yaw: 0.42, scale: 1.32, speed: 1.35 },
    ],
    riverCenterX: canyonCenterX,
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
        { end: 3400, step: 140 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const distOut = Math.hypot(px - 200, pz - 150)
      const climbRise = 8 + smooth(260, -2100, px) * 585 + ridgeCrest(px * 0.00055, pz * 0.00055) * 44
      const canyonWall = gorgeCanyonHeight(px, pz, canyonCenterX, 135, 210, 240) * smooth(950, -350, pz)
      const farSpirePeaks = smooth(2100, 6800, distOut) * (360 + alpinePeakField(px, pz, 0.0003) * 860)
      return climbRise + canyonWall + farSpirePeaks
    },
  })
}
