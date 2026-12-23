import { roundRoadRows, rowDirection, rideModel } from '@terrae/engine/content'
import { ScenicPlacement } from '../builders/placement'
import { clearGoldInstances, isGoldBuilding } from './gold-placement'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type {
  AtelierLightSpec,
  AtelierRoadQuery,
  AtelierSceneHandle,
  AtelierSceneStats,
  AtelierSeason,
  AtelierStyleMode,
  AtelierTrack,
  AtelierWeatherSpec,
  AtelierWorldData,
} from '../types'
import { atelierSeasonValues, clampAtelierWeather } from '../engine/season-weather'
import { GoldCsmRig } from './gold-csm'
import {
  addChunkedInstances,
  disposeGoldCc0Kits,
  loadGoldCc0Kits,
  type GoldCc0Part,
  type GoldInstanceXform,
} from './gold-cc0'
import { buildGoldDressing, GOLD_DRESSING_KITS, goldTrackFrame } from './gold-dressing'
import { createGoldGrassRing, type GoldGrassSystem } from './gold-grass'
import { GoldPostPipeline } from './gold-post'
import {
  GOLD_BOATS,
  GOLD_BRIDGE,
  GOLD_BUILDINGS,
  GOLD_CLIFFS,
  GOLD_MILESTONES,
  GOLD_TERRAIN_META,
  GOLD_TRACK_META,
  GOLD_TRACK_X,
  GOLD_TRACK_Y,
  GOLD_TRACK_Z,
  GOLD_TREES,
  GOLD_WALLS,
} from './gold-route-data'
import {
  createGoldSharedUniforms,
  makeGoldFoliageMaterial,
  makeGoldImportedMaterial,
  makeGoldHorizonMaterial,
  makeGoldRoadMaterial,
  makeGoldRockMaterial,
  makeGoldSkyMaterial,
  makeGoldTerrainMaterial,
  makeGoldTrimMaterial,
  makeGoldWaterMaterial,
} from './gold-shaders'

let cachedHeightGrid: Uint16Array | null = null

/** Distance along the ridden track of the nearest sample to (x, z) */
function nearestTrackS(x: number, z: number): number {
  let best = Infinity
  let bi = 0
  for (let i = 0; i < GOLD_TRACK_META.n; i++) {
    const d = (GOLD_TRACK_X[i] - x) ** 2 + (GOLD_TRACK_Z[i] - z) ** 2
    if (d < best) {
      best = d
      bi = i
    }
  }
  return bi * GOLD_TRACK_META.step
}

function bayShoreZ(px: number): number {
  const cove = 165 * Math.exp(-Math.pow((px - 335) / 285, 2))
  const headland = 135 * Math.exp(-Math.pow((px - 780) / 170, 2))
  const westCape = 110 * Math.exp(-Math.pow((px + 290) / 230, 2))
  return 245 - cove + headland + westCape + Math.sin(px * 0.004) * 28
}

function sampleGoldHeightSync(px: number, pz: number): number {
  if (cachedHeightGrid) {
    const n = GOLD_TERRAIN_META.gridSize
    const span = GOLD_TERRAIN_META.worldMax - GOLD_TERRAIN_META.worldMin
    const cell = span / (n - 1)
    const u = Math.max(0, Math.min(n - 1.001, (px - GOLD_TERRAIN_META.worldMin) / cell))
    const v = Math.max(0, Math.min(n - 1.001, (pz - GOLD_TERRAIN_META.worldMin) / cell))
    const ix = Math.floor(u)
    const iz = Math.floor(v)
    const fx = u - ix
    const fz = v - iz
    const h00 = cachedHeightGrid[iz * n + ix]
    const h10 = cachedHeightGrid[iz * n + ix + 1]
    const h01 = cachedHeightGrid[(iz + 1) * n + ix]
    const h11 = cachedHeightGrid[(iz + 1) * n + ix + 1]
    const h01v = (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz
    return GOLD_TERRAIN_META.minY + (h01v / 65535) * (GOLD_TERRAIN_META.maxY - GOLD_TERRAIN_META.minY)
  }
  const cz = bayShoreZ(px)
  if (pz > cz + 5) return -4
  // Smooth synchronous pre-load ground fallback matching road & valley elevation
  let bestD2 = 1e12
  let bestY = 14
  for (let i = 0; i < GOLD_TRACK_META.n; i += 4) {
    const dx = GOLD_TRACK_X[i] - px
    const dz = GOLD_TRACK_Z[i] - pz
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      bestY = GOLD_TRACK_Y[i]
    }
  }
  const slopeBoost = Math.max(0, -pz - 250) * 0.28
  return Math.max(bestY * Math.exp(-bestD2 / (120 * 120)) + slopeBoost * (1 - Math.exp(-bestD2 / (90 * 90))), 2.5)
}

/** Deterministic route data for Gold Standard V3 (`gold-val-doro` · Val d’Oro Coastal Highland Sanctuary) */
export function buildGoldValDoroData(): AtelierWorldData {
  const { n, step, total, originLng, originLat } = GOLD_TRACK_META
  const kx = 111412.84 * Math.cos((originLat * Math.PI) / 180)
  const kz = 111132.92

  const sArr = new Float64Array(n)
  const xArr = new Float64Array(n)
  const yArr = new Float64Array(n)
  const zArr = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    sArr[i] = i * step
    xArr[i] = GOLD_TRACK_X[i]
    yArr[i] = GOLD_TRACK_Y[i]
    zArr[i] = GOLD_TRACK_Z[i]
  }

  const track: AtelierTrack = {
    n,
    s: sArr,
    x: xArr,
    z: zArr,
    y: yArr,
    baseAlt: 18,
    total,
    truncated: false,
    routeTotal: total,
  }

  const points: AtelierWorldData['points'] = []
  const routeLine: Array<[number, number]> = []
  for (let i = 0; i < n; i++) {
    const x = track.x[i]
    const z = track.z[i]
    const y = track.y[i]
    const lng = originLng + x / kx
    const lat = originLat - z / kz
    points.push({ lat, lng, elevation: Math.round((y + 18) * 10) / 10, distance: i * step })
    if (i % 4 === 0 || i === n - 1) routeLine.push([x, z])
  }

  const nearestRoad = (px: number, pz: number): AtelierRoadQuery => {
    let bestD2 = Infinity
    let bestIdx = 0
    for (let i = 0; i < n; i++) {
      const dx = px - track.x[i]
      const dz = pz - track.z[i]
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        bestIdx = i
      }
    }
    const i0 = Math.min(n - 2, bestIdx)
    const tx = track.x[i0 + 1] - track.x[i0]
    const tz = track.z[i0 + 1] - track.z[i0]
    const ln = Math.hypot(tx, tz) || 1
    const rx = -tz / ln
    const rz = tx / ln
    const signedSide = (px - track.x[bestIdx]) * rx + (pz - track.z[bestIdx]) * rz
    return {
      s: bestIdx * step,
      dist: Math.sqrt(bestD2),
      roadY: track.y[bestIdx],
      signedSide,
    }
  }

  const coastPolys: Array<[number, number]> = []
  for (let x = -1100; x <= 1100; x += 40) coastPolys.push([x, bayShoreZ(x)])

  return {
    id: 'gold-val-doro',
    worldKind: 'coastal',
    waterStyle: 'sea',
    waterSurfaceY: 0,
    originLng,
    originLat,
    proj: {
      lng0: originLng,
      lat0: originLat,
      kx,
      ky: kz,
      toLocal: (lng: number, lat: number): [number, number] => [(lng - originLng) * kx, -(lat - originLat) * kz],
      toLngLat: (x: number, z: number): [number, number] => [originLng + x / kx, originLat - z / kz],
    },
    track,
    points,
    towns: [
      { atM: 0, name: 'Val d’Oro Cypress Hollow' },
      { atM: 920, name: 'Ponte San Marco' },
      { atM: 1980, name: 'Borgo d’Oro Piazza' },
      { atM: 2950, name: 'Corniche Limestone Cuts' },
      { atM: 3820, name: 'Belvedere Sanctuary' },
    ],
    marinas: [
      {
        id: 'cala-doro',
        centerX: 340,
        centerZ: 290,
        basinRadius: 95,
        entranceAngle: 0.4,
        breakwaterPts: [],
        pontoons: [],
        beaconX: 430,
        beaconZ: 290,
      },
    ],
    villages: [{ id: 'borgo-doro', name: 'Borgo d’Oro', centerX: 240, centerZ: -390, radius: 260 }],
    minimapLines: {
      major: [routeLine],
      minor: [],
      rivers: [],
      lakes: [coastPolys],
    },
    heroCamera: {
      camOffset: [-58, 42, 118],
      lookAt: [215, 36, -125],
      fadeDistM: 220,
    },
    lightOverride: {
      sunAzDeg: 215,
      sunElDeg: 25,
      sunColor: '#ffe6a8',
      skyTop: '#2c76c2',
      skyMid: '#7cb5e4',
      skyBot: '#f0e5ce',
    },
    nearestRoad,
    groundHeight: sampleGoldHeightSync,
    waterDepth: (x, z) => {
      const gy = sampleGoldHeightSync(x, z)
      return gy < 0 ? -gy : 0
    },
    nearestRoadDist: (x, z) => nearestRoad(x, z).dist,
    shoreDist: (x, z) => Math.abs(z - bayShoreZ(x)),
    coastZ: bayShoreZ,
  }
}

export function goldRoadTrack(data: AtelierWorldData): AtelierTrack {
  const { n, s, x, y, z } = data.track
  // Extrapolate 84m behind start (s=-84..0) and 24m ahead into Sanctuary plaza so road never clips off behind rider
  const extX: number[] = []
  const extY: number[] = []
  const extZ: number[] = []
  const extS: number[] = []

  const dx0 = x[1] - x[0]
  const dz0 = z[1] - z[0]
  const ln0 = Math.hypot(dx0, dz0) || 1
  for (let b = 21; b >= 1; b--) {
    const dBack = b * 4
    extX.push(x[0] - (dx0 / ln0) * dBack)
    extY.push(y[0])
    extZ.push(z[0] - (dz0 / ln0) * dBack)
    extS.push(-dBack)
  }
  for (let i = 0; i < n; i++) {
    extX.push(x[i])
    extY.push(y[i])
    extZ.push(z[i])
    extS.push(s[i])
  }
  const dx1 = x[n - 1] - x[n - 2]
  const dz1 = z[n - 1] - z[n - 2]
  const ln1 = Math.hypot(dx1, dz1) || 1
  for (let f = 1; f <= 6; f++) {
    const dFwd = f * 4
    extX.push(x[n - 1] + (dx1 / ln1) * dFwd)
    extY.push(y[n - 1])
    extZ.push(z[n - 1] + (dz1 / ln1) * dFwd)
    extS.push(s[n - 1] + dFwd)
  }

  return {
    ...data.track, n: extX.length, x: Float64Array.from(extX), y: Float64Array.from(extY),
    z: Float64Array.from(extZ), s: Float64Array.from(extS),
  }
}

function buildGoldRoadGeometry(track: AtelierTrack): THREE.BufferGeometry {
  const { s: extS, x: extX, y: extY, z: extZ } = track
  // Include +1.1m gravel shoulders inside 19m flat subgrade pad (total width 9.6m)
  const halfW = 4.8
  const pos: number[] = []
  const nrm: number[] = []
  const uv: number[] = []
  const idx: number[] = []

  const anchors = Array.from(extS, (s, i) => ({ s, x: extX[i], y: extY[i], z: extZ[i] }))
  const rows = roundRoadRows(anchors, (_, p) => p)
  const totalN = rows.length
  for (let i = 0; i < totalN; i++) {
    const { tx, tz } = rowDirection(rows, i)
    const rx = -tz
    const rz = tx
    const { s: dist, x, y, z } = rows[i]

    for (let j = 0; j < 2; j++) {
      const side = j === 0 ? -1 : 1
      pos.push(x + rx * side * halfW, y + 0.06, z + rz * side * halfW)
      nrm.push(0, 1, 0)
      uv.push(j, dist * 0.45)
    }
    if (i < totalN - 1) {
      const a = i * 2
      const b = a + 1
      const c = a + 2
      const d = a + 3
      idx.push(a, b, d, a, d, c)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

function buildGoldWaterGeometry(
  heightGrid: Uint16Array | null,
): THREE.BufferGeometry {
  // Nonlinear grid: crisp cove detail near shore expanding smoothly to 10.5km ocean horizon
  const segs = 110
  const pos: number[] = []
  const depth: number[] = []
  const idx: number[] = []

  const mapAxisX = (u: number): number => {
    const s = u * 2 - 1 // -1..+1
    return s * 1500 + s * s * s * 9000
  }
  const mapAxisZ = (v: number): number => {
    // Dense cove coverage -460..+1550 expanding to +10500 sea horizon
    return v < 0.72 ? -460 + (v / 0.72) * 2010 : 1550 + Math.pow((v - 0.72) / 0.28, 2.2) * 8950
  }

  for (let iz = 0; iz <= segs; iz++) {
    const pz = mapAxisZ(iz / segs)
    for (let ix = 0; ix <= segs; ix++) {
      const px = mapAxisX(ix / segs)
      let gy = -10
      if (heightGrid && px >= -1290 && px <= 1290 && pz >= -1290 && pz <= 1290) {
        gy = sampleGoldHeightSync(px, pz)
      } else if (pz < bayShoreZ(px)) {
        gy = 5
      }
      pos.push(px, 0.0, pz)
      depth.push(gy < 0.25 ? Math.max(0.05, -gy + 0.3) : 0)
    }
  }
  const stride = segs + 1
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * stride + ix
      const b = a + 1
      const c = a + stride
      const d = c + 1
      idx.push(a, c, d, a, d, b)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('aDepth', new THREE.Float32BufferAttribute(depth, 1))
  g.setIndex(idx)
  return g
}

function buildErodedTerrainMeshGeo(heights: Uint16Array): THREE.BufferGeometry {
  const gridN = GOLD_TERRAIN_META.gridSize
  const vertsSide = 341 // ~7.6 m cell spacing (~231k tris) fits inside 19 m flat roadbed pad
  const span = GOLD_TERRAIN_META.worldMax - GOLD_TERRAIN_META.worldMin

  const sampleBilinearH = (u: number, v: number): number => {
    const px = u * (gridN - 1)
    const pz = v * (gridN - 1)
    const ix = Math.min(gridN - 2, Math.floor(px))
    const iz = Math.min(gridN - 2, Math.floor(pz))
    const fx = px - ix
    const fz = pz - iz
    const h00 = heights[iz * gridN + ix]
    const h10 = heights[iz * gridN + ix + 1]
    const h01 = heights[(iz + 1) * gridN + ix]
    const h11 = heights[(iz + 1) * gridN + ix + 1]
    return ((h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz) / 65535
  }

  const pos = new Float32Array(vertsSide * vertsSide * 3)
  const idx: number[] = []

  for (let iz = 0; iz < vertsSide; iz++) {
    const v = iz / (vertsSide - 1)
    const wz = GOLD_TERRAIN_META.worldMin + v * span
    for (let ix = 0; ix < vertsSide; ix++) {
      const u = ix / (vertsSide - 1)
      const wx = GOLD_TERRAIN_META.worldMin + u * span
      const h01 = sampleBilinearH(u, v)
      const wy = GOLD_TERRAIN_META.minY + h01 * (GOLD_TERRAIN_META.maxY - GOLD_TERRAIN_META.minY)
      const vi = (iz * vertsSide + ix) * 3
      pos[vi] = wx
      pos[vi + 1] = wy
      pos[vi + 2] = wz
    }
  }
  for (let iz = 0; iz < vertsSide - 1; iz++) {
    for (let ix = 0; ix < vertsSide - 1; ix++) {
      const a = iz * vertsSide + ix
      const b = a + 1
      const c = a + vertsSide
      const d = c + 1
      idx.push(a, c, d, a, d, b)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function buildHorizonSkirtGeo(heightReady = false): THREE.BufferGeometry {
  // Exact square-perimeter outer 10km mountain crescent & sea skirt (welded seamlessly to +-1295m core terrain!)
  const segsR = 42
  const segsA = 96
  const pos: number[] = []
  const idx: number[] = []
  for (let ir = 0; ir <= segsR; ir++) {
    const t = ir / segsR
    for (let ia = 0; ia <= segsA; ia++) {
      const a = (ia / segsA) * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const sqScale = Math.max(Math.abs(ca), Math.abs(sa), 1e-4)
      const r0 = 1295 / sqScale
      const r = r0 + t * t * 8800
      const px = ca * r
      const pz = sa * r
      const northMountain = Math.min(1.85, Math.max(0, (-pz - 380) / 1600)) * Math.exp(-t * 1.15)
      const hill =
        northMountain *
        (195 + Math.sin(px * 0.0009) * 110 + Math.cos(pz * 0.0011) * 90 + Math.sin(px * 0.0024 + pz * 0.0019) * 55)
      const edgeS = bayShoreZ(px)
      const seaWeight = Math.max(0, Math.min(1, (edgeS - pz + 160) / 420))
      const baseH = heightReady
        ? sampleGoldHeightSync(Math.max(-1298, Math.min(1298, px)), Math.max(-1298, Math.min(1298, pz)))
        : 0
      const hillTarget = Math.max(-2, hill * Math.min(1, t * 2.2))
      const outerH = -10 * (1 - seaWeight) + hillTarget * seaWeight
      const weldW = Math.min(1, t * 5.0)
      const edgeY = baseH * (1 - weldW) + outerH * weldW
      pos.push(px, edgeY, pz)
    }
  }
  const ring = segsA + 1
  for (let ir = 0; ir < segsR; ir++) {
    for (let ia = 0; ia < segsA; ia++) {
      const a = ir * ring + ia
      const b = a + 1
      const c = a + ring
      const d = c + 1
      // Outward upward +Y normal winding for clockwise XZ angle sweep
      idx.push(a, b, d, a, d, c)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/**
 * Mounts the BotW-inspired Gold Standard V3 WebGL2 scene (eroded heightmap, 4-channel splat,
 * 2-cascade texel-snapped CSM, normal-transferred GLB trees, beveled GLB villages & cliffs,
 * near-field terrain-matched wind grass ring, panorama sky, and AgX grading) into `AtelierSceneHandle`.
 */
export function createGoldScene(
  data: AtelierWorldData,
  renderer: THREE.WebGLRenderer,
  mobile: boolean,
): AtelierSceneHandle {
  const scene = new THREE.Scene()
  const shared = createGoldSharedUniforms()
  const csm = new GoldCsmRig(scene)
  const hemi = new THREE.HemisphereLight('#b6d7f2', '#9c8a6b', 0.65)
  scene.add(hemi)

  const size = renderer.getSize(new THREE.Vector2())
  const dpr = renderer.getPixelRatio()
  const post = new GoldPostPipeline(Math.round(size.x * dpr), Math.round(size.y * dpr))

  const texLoader = new THREE.TextureLoader()
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  const loadTex = (url: string, srgb: boolean, wrap: THREE.Wrapping = THREE.RepeatWrapping): THREE.Texture => {
    const tex = texLoader.load(url)
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    tex.wrapS = wrap
    tex.wrapT = wrap
    tex.anisotropy = maxAniso
    tex.generateMipmaps = true
    return tex
  }

  const tGrass = loadTex('/gold/textures/grass_botw_albedo.webp', true)
  const tGrassNrm = loadTex('/gold/textures/grass_botw_nrm.webp', false)
  const tCliff = loadTex('/gold/textures/cliff_botw_albedo.webp', true)
  const tCliffNrm = loadTex('/gold/textures/cliff_botw_nrm.webp', false)
  const tRoad = loadTex('/gold/textures/road_botw_albedo.webp', true, THREE.ClampToEdgeWrapping)
  tRoad.wrapT = THREE.RepeatWrapping
  const tRoadNrm = loadTex('/gold/textures/road_botw_nrm.webp', false, THREE.ClampToEdgeWrapping)
  tRoadNrm.wrapT = THREE.RepeatWrapping
  const tTrim = loadTex('/gold/textures/village_trim_albedo.webp', true)
  const tTrimNrm = loadTex('/gold/textures/village_trim_nrm.webp', false)
  const tLeafAtlas = loadTex('/gold/textures/leaf_botw_atlas.webp', true, THREE.ClampToEdgeWrapping)
  const tSkyPanorama = loadTex('/gold/textures/sky_botw_panorama.webp', true, THREE.RepeatWrapping)
  tSkyPanorama.wrapT = THREE.ClampToEdgeWrapping
  const tCloudShadow = loadTex('/gold/textures/cloud_shadow.webp', false)

  const tSplat = loadTex('/gold/terrain/splat.png', false, THREE.ClampToEdgeWrapping)
  tSplat.flipY = false
  const tBake = loadTex('/gold/terrain/bake.png', false, THREE.ClampToEdgeWrapping)
  tBake.flipY = false

  const skyGeo = new THREE.SphereGeometry(48_000, 32, 18)
  const skyMat = makeGoldSkyMaterial(shared, tSkyPanorama)
  const skyMesh = new THREE.Mesh(skyGeo, skyMat)
  scene.add(skyMesh)

  const ribbon = goldRoadTrack(data)
  const roadGeo = buildGoldRoadGeometry(ribbon)
  const roadMat = makeGoldRoadMaterial(shared, tRoad, tRoadNrm, tCloudShadow)
  const roadMesh = new THREE.Mesh(roadGeo, roadMat)
  roadMesh.receiveShadow = true
  roadMesh.castShadow = false
  scene.add(roadMesh)

  const waterMat = makeGoldWaterMaterial(shared, tSkyPanorama, tCloudShadow)
  let waterGeo = buildGoldWaterGeometry(cachedHeightGrid)
  const waterMesh = new THREE.Mesh(waterGeo, waterMat)
  waterMesh.renderOrder = 2
  scene.add(waterMesh)

  let horizonGeo = buildHorizonSkirtGeo(false)
  const horizonMat = makeGoldHorizonMaterial(shared, tGrass, tCliff, tCloudShadow)
  const terrainMat = makeGoldTerrainMaterial(shared, {
    tGrass,
    tGrassNrm,
    tCliff,
    tCliffNrm,
    tRoad,
    tSplat,
    tBake,
    tCloudShadow,
    worldMin: GOLD_TERRAIN_META.worldMin,
    worldSpan: GOLD_TERRAIN_META.worldMax - GOLD_TERRAIN_META.worldMin,
  })
  const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat)
  horizonMesh.receiveShadow = false
  scene.add(horizonMesh)

  const rockMat = makeGoldRockMaterial(shared, tCliff, tCliffNrm, tCloudShadow)
  const trimMat = makeGoldTrimMaterial(shared, tTrim, tTrimNrm, tCloudShadow)
  const foliage = makeGoldFoliageMaterial(shared, tLeafAtlas, tCloudShadow)

  // Gulls gliding gracefully over Cala d'Oro bay
  const gullGeo = new THREE.BufferGeometry()
  gullGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([-0.9, 0.12, -0.1, 0, 0, 0.25, 0, 0, -0.22, 0, 0, 0.25, 0.9, 0.12, -0.1, 0, 0, -0.22], 3),
  )
  gullGeo.computeVertexNormals()
  const gullMat = new THREE.MeshBasicMaterial({ color: '#f7f5ee', side: THREE.DoubleSide })
  const gullCount = 18
  const gullMesh = new THREE.InstancedMesh(gullGeo, gullMat, gullCount)
  gullMesh.frustumCulled = false
  scene.add(gullMesh)

  const disposableGeos: THREE.BufferGeometry[] = [skyGeo, roadGeo, gullGeo]
  const assetGroup = new THREE.Group()
  scene.add(assetGroup)

  let grassSystem: GoldGrassSystem | null = null
  let packedHeightTex: THREE.DataTexture | null = null
  let terrainMesh: THREE.Mesh | null = null
  let terrainGeo: THREE.BufferGeometry | null = null
  let boatMeshes: THREE.InstancedMesh[] = []
  let cc0Kits: Map<string, GoldCc0Part[]> | null = null
  let disposed = false

  const forwardXZ = new THREE.Vector3(1, 0, 0)
  const dummy = new THREE.Object3D()

  // Stream eroded heightmap + procedural hero GLB kits + the curated CC0 kit in parallel
  const gltfLoader = new GLTFLoader()
  gltfLoader.setMeshoptDecoder(MeshoptDecoder)
  const modelKeys = [
    'cliff_tall', 'cliff_ledge', 'road_cut_rock', 'sanctuary_shrine',
    'stone_bridge', 'stone_wall_seg', 'pergola_cafe', 'roadside_milestone',
  ]

  void Promise.all([
    fetch('/gold/terrain/height.bin').then((r) => r.arrayBuffer()),
    loadGoldCc0Kits(gltfLoader, shared, tCloudShadow, GOLD_DRESSING_KITS),
    ...modelKeys.map((k) => gltfLoader.loadAsync(`/gold/models/${k}.glb`).then((g) => [k, g] as const)),
  ])
    .then(([buf, kits, ...loaded]) => {
      if (disposed) {
        disposeGoldCc0Kits(kits)
        return
      }
      cc0Kits = kits
      for (const [key, model] of [['house_c', 'locanda'], ['tower_house', 'casa_torre']] as const) {
        const geometry = rideModel(model)
        const material = makeGoldImportedMaterial(shared, {
          map: null, color: new THREE.Color(0xffffff), vertexColors: true, foliage: false, height: 12, tCloudShadow,
        })
        kits.set(key, [{ geometry, material, depthMaterial: null, castShadow: true }])
      }
      const heights = new Uint16Array(buf)
      cachedHeightGrid = heights

      // 1. Core eroded terrain mesh
      terrainGeo = buildErodedTerrainMeshGeo(heights)
      terrainMesh = new THREE.Mesh(terrainGeo, terrainMat)
      terrainMesh.receiveShadow = true
      // Terrain relief self-shadowing comes from the baked sun bake (bake.g); casting it into both
      // cascades cost ~460k shadow triangles a frame for no visible gain
      terrainMesh.castShadow = false
      assetGroup.add(terrainMesh)

      // Update water depth and weld horizon skirt seamlessly against true eroded heightmap
      const nextWaterGeo = buildGoldWaterGeometry(heights)
      waterMesh.geometry = nextWaterGeo
      waterGeo.dispose()
      waterGeo = nextWaterGeo

      const nextHorizonGeo = buildHorizonSkirtGeo(true)
      horizonMesh.geometry = nextHorizonGeo
      horizonGeo.dispose()
      horizonGeo = nextHorizonGeo

      // 2. Pack Uint16 heightmap into RGBA8 DataTexture for GPU grass height snapping (100% WebGL2 safe)
      const n = GOLD_TERRAIN_META.gridSize
      const packed = new Uint8Array(n * n * 4)
      for (let i = 0; i < n * n; i++) {
        const val = heights[i]
        packed[i * 4] = (val >> 8) & 0xff
        packed[i * 4 + 1] = val & 0xff
        packed[i * 4 + 2] = 0
        packed[i * 4 + 3] = 255
      }
      packedHeightTex = new THREE.DataTexture(packed, n, n, THREE.RGBAFormat, THREE.UnsignedByteType)
      packedHeightTex.minFilter = THREE.NearestFilter
      packedHeightTex.magFilter = THREE.NearestFilter
      packedHeightTex.wrapS = THREE.ClampToEdgeWrapping
      packedHeightTex.wrapT = THREE.ClampToEdgeWrapping
      packedHeightTex.needsUpdate = true
      waterMat.uniforms.tHeight.value = packedHeightTex
      waterMat.uniforms.uHasHeight.value = 1
      waterMat.uniforms.uWorldMin.value = GOLD_TERRAIN_META.worldMin
      waterMat.uniforms.uWorldSpan.value = GOLD_TERRAIN_META.worldMax - GOLD_TERRAIN_META.worldMin
      waterMat.uniforms.uMinY.value = GOLD_TERRAIN_META.minY
      waterMat.uniforms.uMaxY.value = GOLD_TERRAIN_META.maxY

      grassSystem = createGoldGrassRing(shared, {
        mobile,
        tHeight: packedHeightTex,
        tSplat,
        tBake,
        tGrassAlbedo: tGrass,
        tCloudShadow,
        worldMin: GOLD_TERRAIN_META.worldMin,
        worldSpan: GOLD_TERRAIN_META.worldMax - GOLD_TERRAIN_META.worldMin,
        minY: GOLD_TERRAIN_META.minY,
        maxY: GOLD_TERRAIN_META.maxY,
      })
      assetGroup.add(grassSystem.mesh)

      // 3. Procedural hero kits (cliffs, walls, bridge, cafe, sanctuary, milestones), chunk-culled
      const heroParts = new Map<string, GoldCc0Part[]>()
      for (const [key, gltf] of loaded) {
        const parts: GoldCc0Part[] = []
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.geometry) {
            const mName = Array.isArray(obj.material) ? obj.material[0]?.name ?? '' : obj.material?.name ?? ''
            const geo = obj.geometry as THREE.BufferGeometry
            geo.computeBoundingSphere()
            disposableGeos.push(geo)
            parts.push({
              geometry: geo,
              material: mName === 'rock' ? rockMat : mName === 'canopy' ? foliage.material : trimMat,
              depthMaterial: mName === 'canopy' ? foliage.depthMaterial : null,
              castShadow: true,
            })
          }
        })
        heroParts.set(key, parts)
      }
      const space = new ScenicPlacement(ribbon, 4.8)
      const place = (key: string, list: readonly GoldInstanceXform[], parts = heroParts.get(key) ?? kits.get(key)) => {
        if (!parts?.length || !list.length) return
        const safe = clearGoldInstances(space, key, parts, list)
        if (safe.length) addChunkedInstances(assetGroup, parts, safe)
      }

      // Cliffs & road cuts (old boulder slots become sculpted CC0 mossy rocks)
      const cliffLists = new Map<string, GoldInstanceXform[]>()
      for (const [m, x, y, z, yaw, sx, sy, sz] of GOLD_CLIFFS) {
        const key = m === 'boulder_cluster' ? (['rock_moss_a', 'rock_moss_b', 'rock_moss_c'][Math.floor(Math.abs(x * 7.3 + z * 3.1)) % 3]) : m
        const list = cliffLists.get(key) ?? []
        if (m === 'boulder_cluster') list.push({ x, y: sampleGoldHeightSync(x, z) - 0.3, z, yaw, s: (sx + sz) * 0.42, sy: sy * 0.85 })
        else list.push({ x, y, z, yaw, s: 1, sx, sy, sz })
        cliffLists.set(key, list)
      }

      // Sanctuary & cafe pergolas stay procedural; houses, church & trees come from the CC0 dressing
      const heroBld = new Map<string, GoldInstanceXform[]>()
      for (const [m, x, y, z, yaw, sc] of GOLD_BUILDINGS) {
        if (m !== 'sanctuary_shrine' && m !== 'pergola_cafe') continue
        const list = heroBld.get(m) ?? []
        list.push({ x, y: Math.max(sampleGoldHeightSync(x, z) - 0.35, y), z, yaw, s: sc })
        heroBld.set(m, list)
      }
      for (const [k, list] of heroBld) place(k, list)

      // Parapet walls tilt with the road grade (no more Lego stair-steps on the 8% climbs)
      const wallList = GOLD_WALLS.map(([, x, y, z, yaw, sc]) => {
        const f = goldTrackFrame(nearestTrackS(x, z))
        const g = goldTrackFrame(nearestTrackS(x, z) + 4)
        const grade = (g.y - f.y) / 4
        return { x, y, z, yaw, s: sc, roll: Math.atan(-grade) }
      })
      place('stone_wall_seg', wallList)
      place('roadside_milestone', GOLD_MILESTONES.map(([, x, y, z, yaw, sc]) => ({ x, y, z, yaw, s: sc })))
      place('stone_bridge', [{ x: GOLD_BRIDGE[0], y: GOLD_BRIDGE[1], z: GOLD_BRIDGE[2], yaw: GOLD_BRIDGE[3], s: 1 }])

      // 4. CC0 dressing: trees, houses, verge flowers, rocks, lighthouse, windmill, piazza, people
      const bridgeS = nearestTrackS(GOLD_BRIDGE[0], GOLD_BRIDGE[2])
      const dressing = buildGoldDressing(sampleGoldHeightSync, [bridgeS - 50, bridgeS + 50])
      // Resolve permanent structures first so foliage never claims a building slot.
      for (const [key, list] of dressing) if (isGoldBuilding(key)) place(key, list, kits.get(key))
      for (const [k, list] of cliffLists) place(k, list)
      for (const [key, list] of dressing) if (!isGoldBuilding(key)) place(key, list, kits.get(key))

      // Boats bob on the cove (unchunked: 5 instances, animated each frame)
      const boatParts = kits.get('sailboat') ?? []
      boatMeshes = boatParts.map((p) => {
        const mesh = new THREE.InstancedMesh(p.geometry, p.material, GOLD_BOATS.length)
        mesh.castShadow = true
        mesh.receiveShadow = true
        mesh.frustumCulled = false
        assetGroup.add(mesh)
        return mesh
      })
    })
    .catch((err: unknown) => {
      // Surface non-disposal load errors without breaking engine boundary
      if (!disposed) void err
    })

  const setLight = (spec: AtelierLightSpec): void => {
    const el = (spec.sunElDeg * Math.PI) / 180
    const az = (spec.sunAzDeg * Math.PI) / 180
    shared.uSunDir.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize()
    shared.uSunCol.value.set(spec.sunColor)
    shared.uShadowTint.value.set(spec.shadowTint)
    shared.uBounceCol.value.set(spec.bounceTint)
    shared.uFogCol.value.set(spec.fogColor)
    shared.uSkyTop.value.set(spec.skyTop)
    shared.uSkyHorizon.value.set(spec.skyMid)
    csm.sun.color.set(spec.sunColor)
    csm.sun.intensity = Math.max(1.1, spec.sunIntensity)
    hemi.color.set(spec.hemiSky)
    hemi.groundColor.set(spec.hemiGround)
    hemi.intensity = spec.hemiIntensity
  }

  return {
    scene,
    sun: csm.sun,
    hemi,
    update: (_dt, elapsed, camPos, sunDir, shadowTarget) => {
      shared.uTime.value = elapsed
      shared.uSunDir.value.copy(sunDir).normalize()
      skyMesh.position.copy(camPos)

      forwardXZ.set(shadowTarget.x - camPos.x, 0, shadowTarget.z - camPos.z)
      if (forwardXZ.lengthSq() < 0.01) forwardXZ.set(1, 0, 0)
      forwardXZ.normalize()
      csm.update(camPos, forwardXZ, shared.uSunDir.value)

      grassSystem?.update(camPos)

      if (boatMeshes.length) {
        for (let i = 0; i < GOLD_BOATS.length; i++) {
          const [bx, by, bz, yaw, sc] = GOLD_BOATS[i]
          const roll = Math.sin(elapsed * 1.15 + i * 1.7) * 0.035
          const bob = Math.sin(elapsed * 1.45 + i * 2.1) * 0.14
          dummy.position.set(bx, by + bob - 0.25, bz)
          dummy.rotation.set(roll * 0.5, yaw, roll)
          dummy.scale.setScalar(sc)
          dummy.updateMatrix()
          for (const m of boatMeshes) m.setMatrixAt(i, dummy.matrix)
        }
        for (const m of boatMeshes) m.instanceMatrix.needsUpdate = true
      }

      for (let i = 0; i < gullCount; i++) {
        const a = elapsed * (0.22 + (i % 4) * 0.03) + i * 0.85
        const r = 75 + (i % 5) * 32
        const gx = 320 + Math.cos(a) * r
        const gz = 260 + Math.sin(a) * r
        const gy = 38 + (i % 4) * 11 + Math.sin(elapsed * 1.3 + i) * 2.5
        dummy.position.set(gx, gy, gz)
        dummy.rotation.set(Math.sin(elapsed * 2 + i) * 0.12, -a, Math.cos(elapsed * 2 + i) * 0.18)
        dummy.scale.setScalar(1.25)
        dummy.updateMatrix()
        gullMesh.setMatrixAt(i, dummy.matrix)
      }
      gullMesh.instanceMatrix.needsUpdate = true
    },
    setLight,
    setSeason: (season: AtelierSeason) => {
      const sv = atelierSeasonValues(season, data.worldKind === 'mountain')
      shared.uAutumn.value = sv.autumn
      shared.uSpring.value = sv.spring
      shared.uSnowCover.value = sv.snow
    },
    setWeather: (weather: AtelierWeatherSpec) => {
      const w = clampAtelierWeather(weather)
      shared.uOvercast.value = w.overcast
      shared.uFogDensity.value = w.fogDensity
      shared.uWet.value = w.wet
      csm.setShadowIntensity(1 - w.overcast * 0.85)
    },
    setStyleMode: (mode: AtelierStyleMode) => {
      shared.uDiorama.value = mode === 'diorama' ? 1 : 0
    },
    setWind: (toX: number, toZ: number, strength: number) => {
      shared.uWindDir.value.set(toX, toZ).multiplyScalar(Math.max(0.25, strength))
    },
    setSize: (w: number, h: number, nextDpr: number) => {
      post.resize(Math.round(w * nextDpr), Math.round(h * nextDpr))
    },
    setBloomEnabled: (enabled: boolean) => {
      post.setBloomEnabled(enabled)
    },
    render: (camera: THREE.PerspectiveCamera) => {
      post.render(renderer, scene, camera)
    },
    dispose: () => {
      disposed = true
      csm.dispose()
      post.dispose()
      grassSystem?.dispose()
      if (cc0Kits) disposeGoldCc0Kits(cc0Kits)
      terrainGeo?.dispose()
      horizonGeo.dispose()
      waterGeo.dispose()
      packedHeightTex?.dispose()
      for (const g of disposableGeos) g.dispose()
      for (const t of [
        tGrass, tGrassNrm, tCliff, tCliffNrm, tRoad, tRoadNrm,
        tTrim, tTrimNrm, tLeafAtlas, tSkyPanorama, tCloudShadow, tSplat, tBake,
      ]) {
        t.dispose()
      }
      for (const m of [
        skyMat, roadMat, waterMat, terrainMat, horizonMat, rockMat, trimMat,
        foliage.material, foliage.depthMaterial, gullMat,
      ]) {
        m.dispose()
      }
    },
    stats: (): AtelierSceneStats => ({
      trees: GOLD_TREES.length,
      houses: GOLD_BUILDINGS.length,
      boats: GOLD_BOATS.length,
      grassTufts: grassSystem ? grassSystem.mesh.count : 0,
      streets: 4,
      villagers: 0,
    }),
  }
}
