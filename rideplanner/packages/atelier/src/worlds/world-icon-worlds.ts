import type { AtelierWorldData } from '../types'
import {
  alpinePeakField,
  buildAnalyticalWorld,
  COASTAL_TERRAIN_BOUNDS,
  gorgeCanyonHeight,
  ridgeCrest,
  smooth,
} from './catalunya-worlds'

const ICON_SEA_BOUNDS = {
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

/** Symmetrical concave Fuji stratovolcano with flat truncated summit crater rim */
function fujiStratovolcanoHeight(
  px: number,
  pz: number,
  peakX: number,
  peakZ: number,
  baseR: number,
  height: number,
): number {
  const dx = px - peakX
  const dz = pz - peakZ
  const d = Math.hypot(dx, dz)
  if (d >= baseR) return 0
  const t = Math.max(0, 1 - d / baseR)
  const cone = Math.pow(t, 1.76) * height
  const ang = Math.atan2(dz, dx)
  const gully = Math.sin(ang * 13 + 0.4) * 14 * smooth(baseR * 0.88, baseR * 0.22, d)
  const plateau = Math.min(cone + gully, height * 0.835)
  const rimDip = d < 142 ? Math.exp(-Math.pow(d / 108, 2)) * 28 : 0
  return Math.max(0, plateau - rimDip)
}

// =========================================================================
// ICON 1: Mount Fuji & Lake Kawaguchiko Sakura (~12.6 km, Spring Blossoms)
// =========================================================================
export function buildIconFujiSakuraBayData(): AtelierWorldData {
  const lakeCenter: [number, number] = [690, 120]
  const lakeRadiusFn = (px: number, pz: number): number => {
    const dx = px - lakeCenter[0]
    const dz = pz - lakeCenter[1]
    const ang = Math.atan2(dz, dx)
    const rEllipse = 1 / Math.hypot(Math.cos(ang) / 460, Math.sin(ang) / 1040)
    return rEllipse + 28 * Math.cos(ang * 2 - 0.3) + 18 * Math.sin(ang * 3 + 0.5) + 12 * Math.cos(ang * 5 - 0.8)
  }
  const lakePoly: Array<[number, number]> = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const r = lakeRadiusFn(lakeCenter[0] + Math.cos(a) * 460, lakeCenter[1] + Math.sin(a) * 1040)
    lakePoly.push([lakeCenter[0] + Math.cos(a) * r, lakeCenter[1] + Math.sin(a) * r])
  }

  const waypoints: Array<[number, number, number]> = [
    [135, 6, 880],
    [60, 7, 420],
    [35, 10, 20],
    [-95, 28, -320],
    [-265, 58, -480],
    [-440, 108, -1180],
    [-610, 174, -440],
    [-675, 240, 860],
    [-895, 305, 1140],
    [-1120, 368, 220],
    [-1250, 426, -940],
    [-1560, 476, -1040],
    [-1760, 512, -140],
    [-1890, 532, 860],
    [-2040, 548, -1020],
    [-2140, 562, 640],
  ]

  return buildAnalyticalWorld({
    id: 'icon-01-fuji-sakura-bay',
    worldKind: 'mountain',
    biomeMode: 'fuji-volcano',
    regionStyle: 'annecy-lake',
    waterStyle: 'lake',
    festiveBanners: true,
    moteStyle: 'sakura',
    baseAlt: 830,
    waterSurfaceY: 0,
    snowLineY: 365,
    originLng: 138.755,
    originLat: 35.512,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Kawaguchiko' },
      { sFraction: 0.44, name: 'Chureito Pagoda' },
      { sFraction: 0.96, name: 'Fuji Fifth Station' },
    ],
    villageSpecs: (wpS) => [
      {
        id: 'kawaguchiko-bay',
        name: 'Kawaguchiko',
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
      { kind: 'torii-gate', x: 285, z: 320, yaw: 0.34, scale: 1.72, wallHex: '#e03a28', roofHex: '#1f252e' },
      { kind: 'pagoda', x: 135, z: 215, yaw: -0.24, scale: 1.85, wallHex: '#d83b29', roofHex: '#283447' },
      { kind: 'pagoda', x: -1820, z: -260, yaw: 0.35, scale: 1.32, wallHex: '#d83b29', roofHex: '#283447' },
      { kind: 'boathouse', x: 185, z: 510, yaw: 0.14, scale: 1.05, roofHex: '#3e4e68' },
      { kind: 'boathouse', x: 190, z: 380, yaw: -0.08, scale: 0.98, roofHex: '#a94836' },
    ],
    waterfalls: [],
    aeri: {
      pts: [
        [20, 26, 210],
        [-210, 128, -95],
        [-470, 248, -320],
      ],
    },
    forestZone: { oakRatio: 0.72, cypressRatio: 0.08, pineRatio: 0.2, valleyClusterTarget: 390, palette: 'sakura' },
    lightOverride: { sunAzDeg: 215, sunElDeg: 26, skyTop: '#1f6bd6', skyMid: '#7bc6f7', skyBot: '#ffeef0' },
    heroCamera: {
      camOffset: [-62, 56, 132],
      lookAt: [520, 195, -520],
      fadeDistM: 235,
    },
    birdCenters: [
      [440, 84, 180],
      [-540, 220, -240],
    ],
    customSailBoats: [
      { cx: 460, cz: 310, rx: 46, rz: 28, ang: 0.5, speed: 0.048, colorHex: '#d94838', fishing: true },
      { cx: 610, cz: 140, rx: 58, rz: 36, ang: 1.8, speed: -0.042, colorHex: '#2f6ea8', fishing: false },
      { cx: 440, cz: 480, rx: 42, rz: 24, ang: 3.1, speed: 0.052, colorHex: '#e09a38', fishing: true },
      { cx: 740, cz: -120, rx: 64, rz: 38, ang: 4.4, speed: 0.038, colorHex: '#358874', fishing: false },
      { cx: 560, cz: -320, rx: 52, rz: 32, ang: 2.3, speed: -0.044, colorHex: '#d94838', fishing: true },
    ],
    lakeCenter,
    lakeRadiusFn,
    minimapLakes: [lakePoly],
    terrainBounds: {
      xMin: -16_000,
      xSegs: [
        { end: -4_200, step: 260 },
        { end: -2_450, step: 24 },
        { end: -450, step: 9.5 },
        { end: 420, step: 8.5 },
        { end: 2_600, step: 38 },
        { end: 9_000, step: 300 },
        { end: 18_000, step: 700 },
      ],
      zMin: -16_000,
      zSegs: [
        { end: -7_500, step: 240 },
        { end: -3_900, step: 140 },
        { end: -600, step: 38 },
        { end: 1_200, step: 14 },
        { end: 3_200, step: 165 },
        { end: 16_000, step: 700 },
      ],
    },
    waterBounds: {
      xMin: 60,
      xSegs: [
        { end: 1320, step: 22 },
      ],
      zMin: -1150,
      zSegs: [
        { end: 1400, step: 22 },
      ],
    },
    extraLandscapeHeight: (px, pz) => {
      const rDist = Math.hypot(px - lakeCenter[0], pz - lakeCenter[1])
      const rEdge = lakeRadiusFn(px, pz)
      const westClimb = 8 + smooth(90, -2100, px) * 535 + ridgeCrest(px * 0.0005, pz * 0.0005) * 44
      const eastShore = smooth(rEdge + 60, rEdge + 960, rDist) * smooth(160, 780, px) * smooth(-1200, 400, pz) * 95
      // Iconic symmetrical snow-crowned Mount Fuji centered in both Chase & Drone northern horizon
      const mountFuji =
        fujiStratovolcanoHeight(px, pz, 960, -2150, 1680, 980) * smooth(rEdge + 80, rEdge + 420, rDist)
      const farPeaks = smooth(3400, 7800, Math.hypot(px - 260, pz + 400)) * (320 + alpinePeakField(px, pz, 0.00028) * 680)
      return westClimb + eastShore + mountFuji + farPeaks
    },
  })
}

// =========================================================================
// ICON 2: Cappadocia · Göreme Sunrise Balloons (~13.0 km, Tuff Spires & Canyon)
// =========================================================================
export function buildIconCappadociaBalloonsData(): AtelierWorldData {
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
  ]

  const riverLine: Array<[number, number]> = []
  for (let z = -1500; z <= 1500; z += 150) riverLine.push([canyonCenterX(z), z])

  // 34 sculpted volcanic tuff & basalt-capped Fairy Chimneys across foreground valley & rims
  const chimneySpots: Array<[number, number, number, number]> = [
    [355, 420, 0.2, 1.35],
    [390, 355, 1.1, 1.15],
    [445, 290, 2.3, 1.55],
    [475, 215, 0.7, 1.75],
    [515, 145, 1.9, 1.4],
    [465, 65, 3.0, 1.25],
    [530, -15, 0.5, 1.68],
    [575, -95, 2.1, 1.85],
    [440, -145, 1.4, 1.5],
    [375, -90, 2.8, 1.3],
    [315, -30, 0.9, 1.45],
    [350, 85, 2.2, 1.2],
    [310, 195, 1.7, 1.38],
    [290, 315, 0.4, 1.52],
    [185, 365, 2.6, 1.28],
    [95, 425, 1.3, 1.42],
    [-15, 345, 0.8, 1.62],
    [-65, 255, 2.4, 1.48],
    [-125, 165, 1.1, 1.72],
    [-45, 115, 3.1, 1.26],
    [-135, 35, 0.3, 1.58],
    [-145, -245, 1.8, 1.65],
    [-165, -295, 2.9, 1.44],
    [65, -255, 0.6, 1.55],
    [135, -325, 1.5, 1.78],
    [225, -285, 2.5, 1.42],
    [295, -365, 1.0, 1.66],
    [390, -345, 2.0, 1.52],
    [495, -385, 0.7, 1.88],
    [585, -315, 2.7, 1.6],
    [-265, -125, 1.2, 1.7],
    [-315, -245, 2.3, 1.5],
    [625, 45, 0.9, 1.64],
    [560, 285, 1.8, 1.45],
    [325, 485, 0.5, 1.48],
    [395, 540, 1.6, 1.65],
    [470, 495, 2.5, 1.38],
    [545, 560, 0.9, 1.72],
    [435, 635, 2.0, 1.54],
    [295, 595, 1.2, 1.42],
    [165, 515, 2.7, 1.35],
    [610, 420, 0.4, 1.58],
    [495, 760, 0.8, 1.55],
    [560, 860, 2.1, 1.42],
    [225, 780, 1.4, 1.6],
    [165, 890, 2.9, 1.48],
    [465, 960, 0.3, 1.35],
    [625, 720, 1.9, 1.62],
  ]

  return buildAnalyticalWorld({
    id: 'icon-02-cappadocia-balloons',
    worldKind: 'mountain',
    biomeMode: 'cappadocia-tuff',
    regionStyle: 'dordogne-cliff',
    waterStyle: 'river',
    festiveBanners: true,
    moteStyle: 'lanterns',
    baseAlt: 1020,
    waterSurfaceY: 0,
    originLng: 34.828,
    originLat: 38.643,
    waypoints,
    townStops: [
      { sFraction: 0.07, name: 'Göreme' },
      { sFraction: 0.48, name: 'Uçhisar' },
      { sFraction: 0.96, name: 'Paşabağ Valley' },
    ],
    bridgeSpans: (wpS) => [{ sStart: Math.max(80, wpS[1] - 44), sEnd: wpS[1] + 44, pierCount: 3 }],
    villageSpecs: (wpS) => [
      {
        id: 'goreme-town',
        name: 'Göreme',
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
      { x: 560, z: -260, rx: 145, rz: 105, botY: 0, topY: 255, yaw: 0.3, leanX: -6, leanZ: 6, kind: 'agulla', phase: 0.4, ribFreq: 7, steps: 9, tintHex: '#ebc499' },
      { x: 640, z: 120, rx: 120, rz: 92, botY: 0, topY: 210, yaw: -0.4, leanX: 4, leanZ: -6, kind: 'agulla', phase: 1.5, ribFreq: 6, steps: 8, tintHex: '#e1ab7d' },
      { x: -165, z: -380, rx: 165, rz: 115, botY: 0, topY: 280, yaw: 0.2, leanX: 8, leanZ: 10, kind: 'fortress', phase: 2.3, ribFreq: 6, steps: 9, tintHex: '#e8bd8f' },
      { x: 350, z: -420, rx: 115, rz: 85, botY: 0, topY: 225, yaw: -0.25, leanX: -5, leanZ: 5, kind: 'agulla', phase: 3.1, ribFreq: 7, steps: 8, tintHex: '#ecd0a8' },
      { x: -1360, z: -260, rx: 210, rz: 145, botY: 140, topY: 640, yaw: 0.25, leanX: -10, leanZ: 8, kind: 'fortress', phase: 4.1, ribFreq: 7, steps: 10, tintHex: '#e5b789' },
    ],
    signatureLandmarks: [
      { kind: 'citadel', x: -135, z: -340, yaw: 0.22, scale: 1.65, wallHex: '#f6d8b4', roofHex: '#3e536b' },
      { kind: 'sanctuary', x: -1920, z: 80, yaw: 0.3, scale: 1.35, wallHex: '#f7e5c6', roofHex: '#a94c36' },
      { kind: 'chapel', x: 520, z: -240, yaw: -0.35, scale: 1.25, wallHex: '#f5dfc2', roofHex: '#b25b3e' },
      ...chimneySpots.map(([x, z, yaw, scale], idx) => ({
        kind: 'fairy-chimney' as const,
        x,
        z,
        yaw,
        scale,
        wallHex: idx % 2 === 0 ? '#ebd0aa' : '#e0b78a',
        roofHex: idx % 3 === 0 ? '#5c463d' : '#6d554a',
      })),
    ],
    waterfalls: [],
    viaduct: {
      pts: [
        [-90, 92, -190],
        [95, 96, -180],
        [285, 98, -195],
        [465, 96, -220],
      ],
    },
    forestZone: { oakRatio: 0.15, cypressRatio: 0.8, pineRatio: 0.05, valleyClusterTarget: 55, palette: 'autumn-gold' },
    lightOverride: {
      sunAzDeg: 232,
      sunElDeg: 18,
      sunColor: '#ffcf86',
      skyTop: '#244b9e',
      skyMid: '#e69478',
      skyBot: '#ffe2a6',
      fogColor: '#f3b784',
    },
    heroCamera: {
      camOffset: [95, 52, 205],
      lookAt: [120, 118, -220],
      fadeDistM: 235,
    },
    birdCenters: [
      [190, 150, -120],
      [-520, 260, -280],
    ],
    skyBalloons: [
      { x: 260, y: 82, z: 450, scale: 1.85, primaryHex: '#e64d3b', stripeHex: '#ffea9f', driftR: 14, speed: 0.19, phase: 0.2 },
      { x: 115, y: 102, z: 380, scale: 1.95, primaryHex: '#2f72b8', stripeHex: '#ffe17a', driftR: 16, speed: 0.17, phase: 0.9 },
      { x: 380, y: 94, z: 310, scale: 1.72, primaryHex: '#ee9b2e', stripeHex: '#fff4da', driftR: 15, speed: 0.21, phase: 1.5 },
      { x: 185, y: 122, z: 255, scale: 1.78, primaryHex: '#c94c7a', stripeHex: '#ffedc8', driftR: 16, speed: 0.19, phase: 0.3 },
      { x: -35, y: 112, z: 220, scale: 1.88, primaryHex: '#358e7c', stripeHex: '#ffe8a8', driftR: 17, speed: 0.16, phase: 2.2 },
      { x: 45, y: 138, z: 65, scale: 1.75, primaryHex: '#2f72b8', stripeHex: '#ffe17a', driftR: 18, speed: 0.17, phase: 1.0 },
      { x: 325, y: 105, z: 145, scale: 1.65, primaryHex: '#ee9b2e', stripeHex: '#fff4da', driftR: 14, speed: 0.22, phase: 2.0 },
      { x: 470, y: 130, z: 160, scale: 1.6, primaryHex: '#d95b38', stripeHex: '#fff2d2', driftR: 16, speed: 0.2, phase: 2.8 },
      { x: 245, y: 92, z: -65, scale: 1.58, primaryHex: '#c94c7a', stripeHex: '#ffedc8', driftR: 15, speed: 0.18, phase: 2.9 },
      { x: -165, y: 135, z: 40, scale: 1.7, primaryHex: '#6c52b8', stripeHex: '#ffe280', driftR: 16, speed: 0.2, phase: 3.4 },
      { x: -75, y: 155, z: -220, scale: 1.82, primaryHex: '#358e7c', stripeHex: '#ffe8a8', driftR: 18, speed: 0.16, phase: 3.7 },
      { x: 420, y: 168, z: -310, scale: 1.6, primaryHex: '#d95b38', stripeHex: '#fff2d2', driftR: 16, speed: 0.2, phase: 4.4 },
      { x: 40, y: 154, z: -120, scale: 1.55, primaryHex: '#e64d3b', stripeHex: '#ffea9f', driftR: 18, speed: 0.18, phase: 0.1 },
      { x: 165, y: 142, z: -30, scale: 1.62, primaryHex: '#2b7bb6', stripeHex: '#ffdf78', driftR: 15, speed: 0.17, phase: 1.9 },
      { x: 245, y: 188, z: -260, scale: 1.55, primaryHex: '#2f72b8', stripeHex: '#ffe17a', driftR: 22, speed: 0.15, phase: 1.2 },
      { x: 410, y: 146, z: -90, scale: 1.48, primaryHex: '#ee9b2e', stripeHex: '#fff4da', driftR: 16, speed: 0.21, phase: 2.3 },
      { x: 540, y: 152, z: -180, scale: 1.45, primaryHex: '#c94c7a', stripeHex: '#ffedc8', driftR: 18, speed: 0.19, phase: 4.1 },
      { x: -180, y: 196, z: -480, scale: 1.48, primaryHex: '#c94c7a', stripeHex: '#ffedc8', driftR: 18, speed: 0.17, phase: 3.1 },
      { x: 110, y: 212, z: -560, scale: 1.42, primaryHex: '#358e7c', stripeHex: '#ffe8a8', driftR: 20, speed: 0.16, phase: 4.0 },
      { x: 520, y: 205, z: -440, scale: 1.38, primaryHex: '#d95b38', stripeHex: '#fff2d2', driftR: 16, speed: 0.2, phase: 5.2 },
      { x: -320, y: 175, z: -180, scale: 1.42, primaryHex: '#6c52b8', stripeHex: '#ffe280', driftR: 15, speed: 0.22, phase: 0.7 },
      { x: -240, y: 118, z: 180, scale: 1.62, primaryHex: '#e64d3b', stripeHex: '#ffea9f', driftR: 16, speed: 0.18, phase: 4.6 },
      { x: 25, y: 78, z: 195, scale: 1.72, primaryHex: '#ee9b2e', stripeHex: '#fff4da', driftR: 14, speed: 0.2, phase: 5.1 },
      { x: 560, y: 108, z: 260, scale: 1.56, primaryHex: '#2b7bb6', stripeHex: '#ffdf78', driftR: 16, speed: 0.17, phase: 1.3 },
      { x: 310, y: 175, z: -380, scale: 1.46, primaryHex: '#d4485c', stripeHex: '#fff0cf', driftR: 18, speed: 0.18, phase: 2.6 },
      { x: -120, y: 162, z: -340, scale: 1.52, primaryHex: '#e08e2e', stripeHex: '#fff5df', driftR: 16, speed: 0.19, phase: 3.5 },
      { x: 75, y: 182, z: -420, scale: 1.48, primaryHex: '#358e7c', stripeHex: '#ffe8a8', driftR: 18, speed: 0.16, phase: 4.9 },
      { x: -45, y: 225, z: -690, scale: 1.4, primaryHex: '#2b7bb6', stripeHex: '#ffdf78', driftR: 22, speed: 0.15, phase: 3.9 },
      { x: 380, y: 236, z: -720, scale: 1.35, primaryHex: '#d4485c', stripeHex: '#fff0cf', driftR: 20, speed: 0.17, phase: 4.8 },
      { x: -340, y: 215, z: -560, scale: 1.35, primaryHex: '#e08e2e', stripeHex: '#fff5df', driftR: 18, speed: 0.18, phase: 5.7 },
      { x: 220, y: 66, z: 95, scale: 1.55, primaryHex: '#6c52b8', stripeHex: '#ffe280', driftR: 12, speed: 0.21, phase: 0.8 },
      { x: -85, y: 92, z: -40, scale: 1.62, primaryHex: '#e64d3b', stripeHex: '#ffea9f', driftR: 14, speed: 0.19, phase: 2.4 },
      { x: 465, y: 88, z: -45, scale: 1.52, primaryHex: '#358e7c', stripeHex: '#ffe8a8', driftR: 14, speed: 0.18, phase: 3.8 },
      { x: 145, y: 124, z: -310, scale: 1.58, primaryHex: '#ee9b2e', stripeHex: '#fff4da', driftR: 16, speed: 0.17, phase: 5.4 },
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

// =========================================================================
// ICON 3: Amalfi Coast · Positano & Ravello (~13.6 km, Cliff Towns & Sea)
// =========================================================================
export function buildIconAmalfiPositanoData(): AtelierWorldData {
  const seaZ = (px: number): number => 118 + Math.sin(px * 0.0014) * 34 + Math.cos(px * 0.00055) * 24

  const waypoints: Array<[number, number, number]> = [
    [-240, 8, seaZ(-240) - 38],
    [60, 7, seaZ(60) - 22],
    [480, 10, seaZ(480) - 22],
    [1040, 22, seaZ(1040) - 36],
    [1720, 54, seaZ(1720) - 68],
    [2520, 98, seaZ(2520) - 115],
    [3420, 158, seaZ(3420) - 155],
    [4400, 132, seaZ(4400) - 122],
    [5440, 82, seaZ(5440) - 78],
    [6540, 138, seaZ(6540) - 124],
    [7700, 225, seaZ(7700) - 178],
    [8900, 305, seaZ(8900) - 218],
    [10150, 372, seaZ(10150) - 245],
    [11450, 412, seaZ(11450) - 262],
    [12650, 424, seaZ(12650) - 252],
  ]

  return buildAnalyticalWorld({
    id: 'icon-03-amalfi-positano',
    worldKind: 'coastal',
    biomeMode: 'amalfi-limestone',
    regionStyle: 'costa-brava',
    waterStyle: 'sea',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 18,
    waterSurfaceY: 0,
    originLng: 14.485,
    originLat: 40.628,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Positano' },
      { sFraction: 0.44, name: 'Praiano' },
      { sFraction: 0.96, name: 'Ravello Belvedere' },
    ],
    seaSouthOfZ: seaZ,
    villageSpecs: (wpS) => [
      {
        id: 'positano-cove',
        name: 'Positano',
        sStart: wpS[1] + 15,
        sEnd: wpS[2] + 120,
        side: -1,
        hasPlaza: true,
        churchAtSide: -1,
        density: 'town',
        mountainStyle: false,
      },
      {
        id: 'praiano-cliff',
        name: 'Praiano',
        sStart: wpS[7] - 75,
        sEnd: wpS[8] + 55,
        side: -1,
        hasPlaza: true,
        density: 'town',
        mountainStyle: false,
      },
    ],
    cliffFormations: [
      { x: 855, z: seaZ(855) - 188, rx: 120, rz: 66, botY: -10, topY: 112, yaw: 0.25, leanX: 0, leanZ: 0, kind: 'gorra', phase: 0.9, ribFreq: 7, steps: 8, tintHex: '#ecd7b5' },
      { x: 1620, z: seaZ(1620) - 252, rx: 165, rz: 82, botY: -10, topY: 135, yaw: 0.22, leanX: 0, leanZ: 0, kind: 'gorra', phase: 0.5, ribFreq: 7, steps: 9, tintHex: '#ecd5ae' },
    ],
    signatureLandmarks: [
      { kind: 'positano-dome', x: 345, z: seaZ(345) - 72, yaw: 0.14, scale: 1.55, wallHex: '#faf2e1', roofHex: '#f0c438' },
      { kind: 'tower', x: 810, z: seaZ(810) - 85, yaw: -0.25, scale: 1.35, wallHex: '#f6ebd5', roofHex: '#be503a' },
      { kind: 'sanctuary', x: 520, z: seaZ(520) - 138, yaw: 0.22, scale: 1.35, wallHex: '#faf1dd', roofHex: '#b45238' },
      { kind: 'tower', x: 1580, z: seaZ(1580) - 18, yaw: 0.35, scale: 1.38, wallHex: '#f4e8d2', roofHex: '#be503a' },
    ],
    waterfalls: [],
    viaduct: {
      pts: [
        [-80, 42, -155],
        [150, 46, -152],
        [430, 49, -162],
        [760, 52, -174],
        [1110, 54, -186],
      ],
    },
    forestZone: { oakRatio: 0.48, cypressRatio: 0.36, pineRatio: 0.16, valleyClusterTarget: 320 },
    lightOverride: { sunAzDeg: 188, sunElDeg: 26, skyTop: '#166dd4', skyMid: '#64c2f4', skyBot: '#fff0d2' },
    heroCamera: {
      camOffset: [-58, 52, 108],
      lookAt: [490, 56, seaZ(490) - 42],
      fadeDistM: 235,
    },
    birdCenters: [
      [540, 68, seaZ(540) + 120],
      [250, 56, seaZ(250) + 85],
    ],
    customSailBoats: [
      { cx: 480, cz: seaZ(480) + 145, rx: 46, rz: 24, ang: 0.3, speed: 0.052, colorHex: '#d84a38', fishing: false },
      { cx: 740, cz: seaZ(740) + 215, rx: 62, rz: 32, ang: 1.7, speed: -0.044, colorHex: '#275996', fishing: false },
      { cx: 1020, cz: seaZ(1020) + 185, rx: 54, rz: 28, ang: 3.1, speed: 0.048, colorHex: '#2c7e74', fishing: true },
      { cx: 1340, cz: seaZ(1340) + 250, rx: 66, rz: 34, ang: 4.5, speed: -0.04, colorHex: '#e29834', fishing: false },
    ],
    waterBounds: ICON_SEA_BOUNDS,
    terrainBounds: COASTAL_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const cz = seaZ(px)
      const cliffRise = smooth(cz - 8, cz - 240, pz) * (64 + ridgeCrest(px * 0.0007, pz * 0.0007) * 68)
      // Terraced coastal amphitheater slope cradling Positano headland right beside the cove
      const amphitheater = smooth(90, 260, px) * smooth(1040, 740, px) * smooth(cz - 22, cz - 195, pz) * 64
      const backMassif = smooth(cz - 280, cz - 1550, pz) * (195 + alpinePeakField(px, pz, 0.0004) * 340)
      return cliffRise + amphitheater + backMassif
    },
  })
}

// =========================================================================
// ICON 4: Dolomites · Lago di Braies & Tre Cime Autumn (~12.8 km)
// =========================================================================
export function buildIconDolomitesAutumnData(): AtelierWorldData {
  const lakeCenter: [number, number] = [760, 315]
  const lakeRadiusFn = (px: number, pz: number): number => {
    const dx = px - lakeCenter[0]
    const dz = pz - lakeCenter[1]
    const ang = Math.atan2(dz, dx)
    const rEllipse = 1 / Math.hypot(Math.cos(ang) / 565, Math.sin(ang) / 1110)
    return rEllipse + 36 * Math.cos(ang * 2 - 0.35) + 22 * Math.sin(ang * 3 + 0.45) + 16 * Math.cos(ang * 5 - 0.85)
  }
  const lakePoly: Array<[number, number]> = []
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2
    const r = lakeRadiusFn(lakeCenter[0] + Math.cos(a) * 565, lakeCenter[1] + Math.sin(a) * 1110)
    lakePoly.push([lakeCenter[0] + Math.cos(a) * r, lakeCenter[1] + Math.sin(a) * r])
  }

  const waypoints: Array<[number, number, number]> = [
    // Approach the lake from the west, then climb the three west-facing bowls.
    [-185, 12, 910],
    [78, 9, 625],
    [116, 10, 455],
    [65, 16, 215],
    [-118, 34, -42],
    [-330, 69, -555],
    [-465, 92, -805],
    [-614, 122, -392],
    [-540, 165, 380],
    [-780, 205, 970],
    [-957, 233, 557],
    [-875, 280, -180],
    [-1005, 335, -956],
    [-1225, 360, -865],
    [-1420, 398, 140],
    [-1340, 451, 995],
    [-1580, 479, 706],
    [-1650, 490, -25],
    [-1530, 462, -756],
    [-1780, 483, -1050],
    [-2010, 522, -274],
    [-1960, 554, 640],
    [-2150, 585, 1040],
  ]

  return buildAnalyticalWorld({
    id: 'icon-04-dolomites-autumn',
    worldKind: 'mountain',
    biomeMode: 'dolomites-limestone',
    regionStyle: 'annecy-lake',
    waterStyle: 'lake',
    festiveBanners: true,
    baseAlt: 1495,
    waterSurfaceY: 0,
    snowLineY: 420,
    originLng: 12.085,
    originLat: 46.694,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Lago di Braies' },
      { sFraction: 0.46, name: 'Cortina d’Ampezzo' },
      { sFraction: 0.96, name: 'Tre Cime Rifugio' },
    ],
    villageSpecs: (wpS) => [
      {
        id: 'braies-village',
        name: 'Braies',
        sStart: wpS[0] + 65,
        sEnd: wpS[1] + 90,
        side: -1,
        hasPlaza: true,
        density: 'town',
        mountainStyle: true,
      },
    ],
    // Seamless terrain-sculpted Tre Cime massif (zero floating cylinder seams!)
    cliffFormations: [],
    signatureLandmarks: [
      { kind: 'boathouse', x: 315, z: 535, yaw: 0.14, scale: 1.85, wallHex: '#a86d42', roofHex: '#3e2d22' },
      { kind: 'boathouse', x: 185, z: 365, yaw: -0.06, scale: 1.05, wallHex: '#b37a4e', roofHex: '#4f3a2a' },
      { kind: 'chapel', x: 155, z: -90, yaw: -0.28, scale: 1.25, wallHex: '#f5efe2', roofHex: '#7d442d' },
      { kind: 'chalet-refuge', x: -1820, z: -240, yaw: 0.35, scale: 1.25 },
    ],
    waterfalls: [],
    aeri: {
      pts: [
        [20, 26, 210],
        [-210, 128, -95],
        [-470, 248, -320],
      ],
    },
    forestZone: { oakRatio: 0.46, cypressRatio: 0.14, pineRatio: 0.4, valleyClusterTarget: 460, palette: 'autumn-gold' },
    lightOverride: { sunAzDeg: 208, sunElDeg: 24, skyTop: '#1d66cf', skyMid: '#7bc2f5', skyBot: '#ffefd9' },
    heroCamera: {
      camOffset: [-52, 58, 128],
      lookAt: [960, 185, 110],
      fadeDistM: 235,
    },
    birdCenters: [
      [560, 84, 340],
      [-540, 220, -240],
    ],
    customSailBoats: [
      { cx: 420, cz: 460, rx: 32, rz: 20, ang: 0.4, speed: 0.045, colorHex: '#7d4c2c', fishing: true },
      { cx: 520, cz: 320, rx: 38, rz: 24, ang: 1.9, speed: -0.04, colorHex: '#8d5b34', fishing: true },
      { cx: 640, cz: 190, rx: 46, rz: 28, ang: 3.1, speed: 0.048, colorHex: '#6c4228', fishing: true },
      { cx: 560, cz: 490, rx: 42, rz: 26, ang: 4.3, speed: 0.038, colorHex: '#8b5330', fishing: true },
    ],
    lakeCenter,
    lakeRadiusFn,
    minimapLakes: [lakePoly],
    terrainBounds: {
      xMin: -16_000,
      xSegs: [
        { end: -4_200, step: 260 },
        { end: -2_450, step: 24 },
        { end: -450, step: 9.5 },
        { end: 420, step: 8.5 },
        { end: 2_600, step: 36 },
        { end: 9_000, step: 320 },
        { end: 18_000, step: 700 },
      ],
      zMin: -16_000,
      zSegs: [
        { end: -7_500, step: 240 },
        { end: -2_200, step: 140 },
        { end: -1_000, step: 45 },
        { end: 1_200, step: 22 },
        { end: 3_200, step: 165 },
        { end: 16_000, step: 700 },
      ],
    },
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
      const shoreMask = smooth(rEdge + 40, rEdge + 420, rDist) * smooth(120, 740, px)
      const calderaRim = shoreMask * (210 + alpinePeakField(px, pz, 0.00038) * 320)
      // 3 monolithic jagged Tre Cime di Lavaredo limestone towers sculpted directly in terrain mesh (zero seams!)
      const tower = (tx: number, tz: number, h: number, rx: number, rz: number): number => {
        const d = Math.hypot((px - tx) / rx, (pz - tz) / rz)
        if (d >= 1) return 0
        const wall = Math.pow(1 - d * d, 1.35) * h
        const chiseled = Math.min(wall, h * 0.9) + ridgeCrest(px * 0.004, pz * 0.004) * 26 * (1 - d)
        return Math.max(0, chiseled)
      }
      const talusBase = tower(1760, 20, 260, 440, 680)
      const treCime =
        Math.max(
          tower(1755, -245, 585, 195, 165),
          tower(1835, 15, 725, 215, 175),
          tower(1745, 265, 545, 185, 160),
        ) * smooth(rEdge + 40, rEdge + 320, rDist)
      const farPeaks = smooth(2500, 7200, Math.hypot(px - 260, pz - 150)) * (360 + alpinePeakField(px, pz, 0.00028) * 820)
      return westClimb + calderaRim + talusBase * shoreMask + treCime + farPeaks
    },
  })
}

// =========================================================================
// ICON 5: Santorini · Oia Caldera & Windmills (~12.0 km, Aegean Sunset)
// =========================================================================
export function buildIconSantoriniOiaData(): AtelierWorldData {
  const seaZ = (px: number): number => 118 + Math.sin(px * 0.0014) * 32 + Math.cos(px * 0.00055) * 24

  const waypoints: Array<[number, number, number]> = [
    // Descend from the caldera rim to Fira before the rolling inland traverse.
    [-280, 42, seaZ(-280) - 205],
    [-30, 25, seaZ(-30) - 51],
    [466, 15, seaZ(466) - 23],
    [980, 35, seaZ(980) - 77],
    [1540, 61, seaZ(1540) - 165],
    [2180, 98, seaZ(2180) - 78],
    [2760, 144, seaZ(2760) - 350],
    [3450, 185, seaZ(3450) - 160],
    [4380, 154, seaZ(4380) - 86],
    [5030, 117, seaZ(5030) - 378],
    [5840, 160, seaZ(5840) - 245],
    [6720, 196, seaZ(6720) - 73],
    [7650, 253, seaZ(7650) - 326],
    [8630, 317, seaZ(8630) - 170],
    [9800, 346, seaZ(9800) - 395],
    [11180, 390, seaZ(11180) - 158],
  ]

  return buildAnalyticalWorld({
    id: 'icon-05-santorini-oia',
    worldKind: 'coastal',
    biomeMode: 'santorini-caldera',
    regionStyle: 'costa-brava',
    waterStyle: 'sea',
    festiveBanners: true,
    flatCorridor: true,
    baseAlt: 115,
    waterSurfaceY: 0,
    originLng: 25.375,
    originLat: 36.461,
    waypoints,
    townStops: [
      { sFraction: 0.06, name: 'Fira' },
      { sFraction: 0.44, name: 'Imerovigli' },
      { sFraction: 0.96, name: 'Oia Windmills' },
    ],
    seaSouthOfZ: seaZ,
    villageSpecs: (wpS) => [
      {
        id: 'oia-caldera',
        name: 'Oia',
        sStart: wpS[1] + 15,
        sEnd: wpS[2] + 100,
        side: -1,
        hasPlaza: true,
        density: 'town',
        mountainStyle: false,
      },
      {
        id: 'imerovigli-cliff',
        name: 'Imerovigli',
        sStart: wpS[7] - 70,
        sEnd: wpS[8] + 55,
        side: -1,
        hasPlaza: true,
        density: 'hamlet',
        mountainStyle: false,
      },
    ],
    // Volcanic caldera cliff cape jutting into Oia Bay + Nea Kameni caldera islet offshore
    cliffFormations: [
      { x: 785, z: seaZ(785) - 230, rx: 125, rz: 66, botY: -10, topY: 98, yaw: 0.25, leanX: 0, leanZ: 0, kind: 'gorra', phase: 0.6, ribFreq: 6, steps: 8, tintHex: '#5c463e' },
      { x: 1620, z: seaZ(1620) - 395, rx: 145, rz: 74, botY: -10, topY: 115, yaw: 0.22, leanX: 0, leanZ: 0, kind: 'gorra', phase: 0.4, ribFreq: 6, steps: 8, tintHex: '#634b42' },
      { x: 1040, z: seaZ(1120) + 386, rx: 225, rz: 112, botY: -20, topY: 27, yaw: 0.1, leanX: 34, leanZ: 10, kind: 'gorra', phase: 0.2, ribFreq: 7, steps: 5, tintHex: '#836359' },
      { x: 1170, z: seaZ(1120) + 382, rx: 172, rz: 114, botY: -25, topY: 56, yaw: 0.35, leanX: 24, leanZ: 0, kind: 'gorra', phase: 1.7, ribFreq: 6, steps: 6, tintHex: '#725455' },
      { x: 1360, z: seaZ(1120) + 396, rx: 184, rz: 98, botY: -13, topY: 33, yaw: 0.25, leanX: -26, leanZ: 0, kind: 'gorra', phase: 3.4, ribFreq: 5, steps: 5, tintHex: '#655563' },
    ],
    signatureLandmarks: [
      // Whitewashed Cycladic blue-domed churches & windmills crowning the cliff rim & cape (Drone + Chase hero)
      { kind: 'aegean-dome', x: 240, z: seaZ(240) - 62, yaw: 0.14, scale: 1.48, wallHex: '#ffffff', roofHex: '#1b64d4' },
      { kind: 'aegean-dome', x: 355, z: seaZ(355) - 86, yaw: -0.18, scale: 1.62, wallHex: '#ffffff', roofHex: '#1b64d4' },
      { kind: 'aegean-dome', x: 485, z: seaZ(485) - 102, yaw: 0.12, scale: 1.52, wallHex: '#ffffff', roofHex: '#1b64d4' },
      { kind: 'aegean-dome', x: 610, z: seaZ(610) - 72, yaw: -0.2, scale: 1.56, wallHex: '#ffffff', roofHex: '#1b64d4' },
      { kind: 'aegean-dome', x: 745, z: seaZ(745) - 24, yaw: 0.22, scale: 1.65, wallHex: '#ffffff', roofHex: '#1b64d4' },
      { kind: 'aegean-dome', x: 1580, z: seaZ(1580) - 22, yaw: 0.35, scale: 1.38, wallHex: '#ffffff', roofHex: '#1b64d4' },
      { kind: 'windmill', x: 195, z: seaZ(195) - 46, yaw: -0.18, scale: 1.48, wallHex: '#ffffff', roofHex: '#2563c2' },
      { kind: 'windmill', x: 415, z: seaZ(415) - 68, yaw: 0.16, scale: 1.46, wallHex: '#ffffff', roofHex: '#b8543c' },
      { kind: 'windmill', x: 675, z: seaZ(675) - 112, yaw: -0.22, scale: 1.54, wallHex: '#ffffff', roofHex: '#2563c2' },
      { kind: 'windmill', x: 795, z: seaZ(795) - 18, yaw: 0.28, scale: 1.58, wallHex: '#ffffff', roofHex: '#b8543c' },
    ],
    spinningWindmills: [
      { x: 195, z: seaZ(195) - 46, yaw: -0.18, scale: 1.48, speed: 1.2 },
      { x: 415, z: seaZ(415) - 68, yaw: 0.16, scale: 1.46, speed: -1.1 },
      { x: 675, z: seaZ(675) - 112, yaw: -0.22, scale: 1.54, speed: 1.3 },
      { x: 795, z: seaZ(795) - 18, yaw: 0.28, scale: 1.58, speed: -1.25 },
    ],
    forestZone: { oakRatio: 0.08, cypressRatio: 0.88, pineRatio: 0.04, valleyClusterTarget: 40 },
    lightOverride: {
      sunAzDeg: 319,
      sunElDeg: 38,
      sunColor: '#fff1d2',
      skyTop: '#1a5ac4',
      skyMid: '#76b4ee',
      skyBot: '#ffe6bd',
    },
    heroCamera: {
      camOffset: [-58, 52, 108],
      lookAt: [500, 58, seaZ(500) - 38],
      fadeDistM: 235,
    },
    birdCenters: [
      [540, 68, seaZ(540) + 125],
      [250, 56, seaZ(250) + 85],
    ],
    customSailBoats: [
      { cx: 520, cz: seaZ(520) + 165, rx: 48, rz: 26, ang: 0.5, speed: 0.05, colorHex: '#1b64d4', fishing: false },
      { cx: 790, cz: seaZ(790) + 215, rx: 64, rz: 34, ang: 1.9, speed: -0.044, colorHex: '#d84e3c', fishing: false },
      { cx: 1050, cz: seaZ(1050) + 180, rx: 52, rz: 28, ang: 3.3, speed: 0.046, colorHex: '#2c8276', fishing: true },
      { cx: 1380, cz: seaZ(1380) + 240, rx: 68, rz: 36, ang: 4.8, speed: -0.042, colorHex: '#1b64d4', fishing: false },
    ],
    waterBounds: ICON_SEA_BOUNDS,
    terrainBounds: COASTAL_TERRAIN_BOUNDS,
    extraLandscapeHeight: (px, pz) => {
      const cz = seaZ(px)
      const calderaSlope = smooth(cz - 10, cz - 260, pz) * (54 + ridgeCrest(px * 0.0007, pz * 0.0007) * 58)
      // Terraced volcanic Oia caldera slope facing the bay & approach road
      const oiaCalderaCliff = smooth(70, 220, px) * smooth(960, 720, px) * smooth(cz - 20, cz - 190, pz) * 68
      const rimCrest = smooth(cz - 300, cz - 1600, pz) * (155 + alpinePeakField(px, pz, 0.00038) * 290)
      return calderaSlope + oiaCalderaCliff + rimCrest
    },
  })
}
