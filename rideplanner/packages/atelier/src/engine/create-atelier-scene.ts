import { buildRoadsideGroves } from '../builders/roadside-groves'
import { carveRoadbed } from './roadbed'
import { clearVillagePlan } from '../builders/placement'
import * as THREE from 'three'
import { buildAtelierArchitecture, buildRoadFrames } from '../builders/architecture-builder'
import { buildAtelierFoliage } from '../builders/foliage-builder'
import { buildAtelierLife } from '../builders/life-builder'
import { planWorldDressing } from '../builders/montmartre-dressing'
import { buildCostaBravaVillagePlan, type VillagePlan } from '../builders/village-layout'
import { buildMontserratVillagePlan } from '../builders/montserrat-village-layout'
import { buildScenicVillagePlan } from '../builders/scenic-village-layout'
import { AtelierPostPipeline } from '../post/atelier-post'
import {
  makeCliffRockMaterial,
  makePaintedSolidMaterial,
  makeRoadMaterial,
  makeRoofTileMaterial,
  makeStoneWallMaterial,
  makeStuccoMaterial,
} from '../shaders/architecture-shader'
import { createAtelierSharedUniforms } from '../shaders/atelier-common'
import {
  makeBarkMaterial,
  makeCanopyMaterial,
  makeCypressCardMaterial,
  makeDioramaClayMaterial,
  makeGhibliPuffMaterial,
  makeGrassTuftMaterial,
} from '../shaders/foliage-shader'
import { makeTerrainMaterial } from '../shaders/terrain-shader'
import { makeWaterMaterial } from '../shaders/water-shader'
import { makeAtelierSky } from '../shaders/sky-clouds-shader'
import { createPaintedAtlas } from '../textures/painted-atlas'
import { atelierSeasonValues, clampAtelierWeather } from './season-weather'
import type {
  AtelierLightSpec,
  AtelierSceneHandle,
  AtelierSeason,
  AtelierStyleMode,
  AtelierWeatherSpec,
  AtelierWorldData,
} from '../types'

interface AxisSegment {
  end: number
  step: number
}

function buildAdaptiveAxis(start: number, segments: AxisSegment[]): Float32Array {
  const vals: number[] = [start]
  let cur = start
  for (const seg of segments) {
    while (cur + seg.step * 0.5 < seg.end) {
      cur = Math.min(seg.end, cur + seg.step)
      vals.push(cur)
    }
  }
  return Float32Array.from(vals)
}

function hashSkyAzOffset(id: string): number {
  if (id === 'costa-brava-ghibli' || id === 'montserrat-ghibli') return 0
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (((h >>> 0) % 1000) / 1000 - 0.5) * 3.0
}

function buildTerrainGeometry(
  data: AtelierWorldData,
  villagePlan: VillagePlan,
  mobile: boolean,
  initialSunDir: THREE.Vector3,
): THREE.BufferGeometry {
  const sScale = mobile ? 1.55 : 1.0
  const bounds = data.terrainBounds ?? {
    xMin: -1500,
    xSegs: [
      { end: -320, step: 95 },
      { end: 290, step: 3.6 },
      { end: 4950, step: 26 },
      { end: 6450, step: 4.0 },
      { end: 10_920, step: 28 },
      { end: 11_760, step: 5.5 },
      { end: 13_600, step: 115 },
    ],
    zMin: -2500,
    zSegs: [
      { end: -440, step: 75 },
      { end: -160, step: 5.5 },
      { end: 220, step: 3.8 },
      { end: 980, step: 52 },
      { end: 2800, step: 260 },
    ],
  }
  const xs = buildAdaptiveAxis(
    bounds.xMin,
    bounds.xSegs.map((s) => ({ end: s.end, step: s.step * sScale })),
  )
  const zs = buildAdaptiveAxis(
    bounds.zMin,
    bounds.zSegs.map((s) => ({ end: s.end, step: s.step * sScale })),
  )

  const nx = xs.length
  const nz = zs.length
  const pos = new Float32Array(nx * nz * 3)
  const urban = new Float32Array(nx * nz)
  const shadeAttr = new Float32Array(nx * nz * 2)

  const hLen = Math.hypot(initialSunDir.x, initialSunDir.z) || 1
  const sx = initialSunDir.x / hLen
  const sz = initialSunDir.z / hLen
  const sunSlope = Math.max(0.12, initialSunDir.y / hLen)
  const marchD = [28, 70, 150, 300, 560, 980, 1650]

  for (let iz = 0; iz < nz; iz++) {
    const z = zs[iz]
    for (let ix = 0; ix < nx; ix++) {
      const x = xs[ix]
      let y = data.groundHeight(x, z)
      const rq = data.nearestRoad(x, z)
      const onBridge = (data.bridgeSpans ?? []).some((b) => rq.s >= b.sStart - 8 && rq.s <= b.sEnd + 8)
      if (!onBridge && rq.dist < 16 && data.waterDepth(x, z) === 0 && (rq.signedSide > -5.5 || rq.dist < 9.5)) {
        y = Math.min(y, rq.roadY - 0.28)
      }
      const vi = iz * nx + ix
      const o = vi * 3
      pos[o] = x
      pos[o + 1] = y
      pos[o + 2] = z
      urban[vi] = villagePlan.urbanBlendAt(x, z)

      let maxExcess = 0
      for (let mi = 0; mi < marchD.length; mi++) {
        const d = marchD[mi]
        const hRay = y + sunSlope * d
        const hSample = data.groundHeight(x + sx * d, z + sz * d)
        const ex = (hSample - hRay) / (d * 0.16 + 8)
        if (ex > maxExcess) maxExcess = ex
      }
      const st = maxExcess <= 0 ? 0 : maxExcess >= 1 ? 1 : maxExcess * maxExcess * (3 - 2 * maxExcess)
      const sunOcc = 1 - st

      const avgNeighborY =
        (data.groundHeight(x + 22, z) +
          data.groundHeight(x - 22, z) +
          data.groundHeight(x, z + 22) +
          data.groundHeight(x, z - 22)) *
        0.25
      const cavRaw = 1 - Math.max(0, (avgNeighborY - y) / 14) * 0.45
      const cavityAO = cavRaw < 0.58 ? 0.58 : cavRaw > 1 ? 1 : cavRaw

      shadeAttr[vi * 2] = sunOcc
      shadeAttr[vi * 2 + 1] = cavityAO
    }
  }

  carveRoadbed(pos, xs, zs, buildRoadFrames(data, villagePlan.townCorridors))
  const idx: number[] = []
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = iz * nx + ix
      const b = a + 1
      const c = a + nx
      const d = c + 1
      // Positive +Y upward winding
      idx.push(a, c, b, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('aUrban', new THREE.BufferAttribute(urban, 1))
  geo.setAttribute('aTerrainShade', new THREE.BufferAttribute(shadeAttr, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

function buildWaterGeometry(data: AtelierWorldData, mobile: boolean): THREE.BufferGeometry {
  const sScale = mobile ? 1.5 : 1.0
  const bounds = data.waterBounds ?? {
    xMin: -2400,
    xSegs: [
      { end: -300, step: 130 },
      { end: 290, step: 4.5 },
      { end: 5200, step: 38 },
      { end: 5820, step: 7.5 },
      { end: 11_000, step: 42 },
      { end: 11_750, step: 9.0 },
      { end: 17_500, step: 220 },
    ],
    zMin: -420,
    zSegs: [
      { end: -140, step: 35 },
      { end: 240, step: 4.5 },
      { end: 1400, step: 65 },
      { end: 14_000, step: 450 },
    ],
  }
  const xs = buildAdaptiveAxis(
    bounds.xMin,
    bounds.xSegs.map((s) => ({ end: s.end, step: s.step * sScale })),
  )
  const zs = buildAdaptiveAxis(
    bounds.zMin,
    bounds.zSegs.map((s) => ({ end: s.end, step: s.step * sScale })),
  )

  const nx = xs.length
  const nz = zs.length
  const pos = new Float32Array(nx * nz * 3)
  const norm = new Float32Array(nx * nz * 3)
  const depth = new Float32Array(nx * nz)
  const shore = new Float32Array(nx * nz)

  const wy = data.waterSurfaceY ?? 0
  for (let iz = 0; iz < nz; iz++) {
    const z = zs[iz]
    for (let ix = 0; ix < nx; ix++) {
      const x = xs[ix]
      const i = iz * nx + ix
      pos[i * 3] = x
      pos[i * 3 + 1] = wy
      pos[i * 3 + 2] = z
      norm[i * 3 + 1] = 1
      depth[i] = data.waterDepth(x, z)
      shore[i] = data.shoreDist(x, z)
    }
  }

  const idx: number[] = []
  for (let iz = 0; iz < nz - 1; iz++) {
    for (let ix = 0; ix < nx - 1; ix++) {
      const a = iz * nx + ix
      const b = a + 1
      const c = a + nx
      const d = c + 1
      idx.push(a, c, b, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3))
  geo.setAttribute('aDepth', new THREE.BufferAttribute(depth, 1))
  geo.setAttribute('aShore', new THREE.BufferAttribute(shore, 1))
  geo.setIndex(idx)
  return geo
}

export const DEFAULT_ATELIER_LIGHT: AtelierLightSpec = {
  sunElDeg: 34,
  sunAzDeg: 142,
  sunColor: '#fff5dd',
  sunIntensity: 1.45,
  hemiSky: '#8cc7f0',
  hemiGround: '#dec08e',
  hemiIntensity: 0.72,
  shadowTint: '#6b8cc2',
  bounceTint: '#dec08e',
  fogColor: '#a6d0f0',
  skyTop: '#3c8fd8',
  skyMid: '#7cc2ec',
  skyBot: '#f7efe0',
}

export const DEFAULT_MONTSERRAT_LIGHT: AtelierLightSpec = {
  ...DEFAULT_ATELIER_LIGHT,
  sunElDeg: 31,
  sunAzDeg: 24,
  sunColor: '#fff2d6',
  sunIntensity: 1.46,
  shadowTint: '#637cb8',
  bounceTint: '#e2bd89',
  fogColor: '#b8d7ee',
  skyTop: '#3c86cf',
  skyMid: '#7fc2eb',
  skyBot: '#e8eff4',
}

export function createAtelierScene(
  data: AtelierWorldData,
  renderer: THREE.WebGLRenderer,
  mobile = false,
  shadowMapSize = 2048,
  compactFoliage = mobile,
): AtelierSceneHandle {
  const scene = new THREE.Scene()
  const shared = createAtelierSharedUniforms()
  if (data.worldKind === 'mountain') {
    shared.uFogFar.value = 22_500
  }

  const atlas = createPaintedAtlas(mobile ? 2 : renderer.capabilities.getMaxAnisotropy())

  const hemi = new THREE.HemisphereLight(DEFAULT_ATELIER_LIGHT.hemiSky, DEFAULT_ATELIER_LIGHT.hemiGround, DEFAULT_ATELIER_LIGHT.hemiIntensity * Math.PI)
  const sun = new THREE.DirectionalLight(DEFAULT_ATELIER_LIGHT.sunColor, DEFAULT_ATELIER_LIGHT.sunIntensity * Math.PI)
  sun.castShadow = true
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.06
  sun.shadow.radius = 1.0
  scene.add(hemi, sun, sun.target)

  const baseLight = data.worldKind === 'mountain' ? DEFAULT_MONTSERRAT_LIGHT : DEFAULT_ATELIER_LIGHT
  const defaultLight: AtelierLightSpec = data.lightOverride ? { ...baseLight, ...data.lightOverride } : baseLight
  const initEl = (defaultLight.sunElDeg * Math.PI) / 180
  const initAz = (defaultLight.sunAzDeg * Math.PI) / 180
  const initialSunDir = new THREE.Vector3(
    Math.cos(initEl) * Math.sin(initAz),
    Math.sin(initEl),
    Math.cos(initEl) * Math.cos(initAz),
  ).normalize()

  const sky = makeAtelierSky(atlas, shared, data.worldKind === 'mountain', hashSkyAzOffset(data.id))
  scene.add(sky)

  const terrainMat = makeTerrainMaterial(
    atlas,
    shared,
    data.worldKind === 'mountain',
    data.snowLineY ?? 0,
    data.waterSurfaceY ?? 0,
    data.waterStyle === 'lake',
    data.biomeMode ?? 'default',
    data.waterStyle === 'sea' || data.worldKind !== 'mountain',
  )
  const waterMat = makeWaterMaterial(
    shared,
    data.worldKind === 'mountain',
    data.waterStyle ?? (data.worldKind === 'mountain' ? 'river' : 'sea'),
  )
  const roadMat = makeRoadMaterial(atlas, shared, data.worldKind === 'mountain', data.roadStyle ?? 'asphalt')
  const stoneMat = makeStoneWallMaterial(atlas, shared, data.worldKind === 'mountain', data.biomeMode === 'santorini-caldera')
  const cliffMat = makeCliffRockMaterial(atlas, shared, data.worldKind === 'mountain')
  const stuccoMat = makeStuccoMaterial(atlas, shared)
  const roofMat = makeRoofTileMaterial(atlas, shared)
  const solidMat = makePaintedSolidMaterial(shared)
  const barkMat = makeBarkMaterial(atlas, shared)
  const canopy = makeCanopyMaterial(atlas, shared)
  const ghibliPuff = makeGhibliPuffMaterial(atlas, shared)
  const cypress = makeCypressCardMaterial(atlas, shared)
  const dioramaClayMat = makeDioramaClayMaterial(shared)
  const grassTuftMat = makeGrassTuftMaterial(atlas, shared)

  const villagePlan =
    data.id === 'montserrat-ghibli'
      ? buildMontserratVillagePlan(data, mobile)
      : data.id === 'costa-brava-ghibli'
        ? buildCostaBravaVillagePlan(data, mobile)
        : buildScenicVillagePlan(data, mobile)

  const placement = clearVillagePlan(data, villagePlan)
  // Hand-modelled dressing (Blender kit) claims its ground before terrain, streets and trees
  const dressing = planWorldDressing(data, placement, mobile)
  dressing?.claim(villagePlan)
  const terrainGeo = buildTerrainGeometry(data, villagePlan, mobile, initialSunDir)
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat)
  terrainMesh.receiveShadow = true
  terrainMesh.castShadow = false

  const waterGeo = buildWaterGeometry(data, mobile)
  const waterMesh = new THREE.Mesh(waterGeo, waterMat)
  waterMesh.renderOrder = 2

  scene.add(terrainMesh, waterMesh)

  const arch = buildAtelierArchitecture(data, {
    mobile,
    villagePlan,
    placement,
    roadMat,
    stoneMat,
    cliffMat,
    stuccoMat,
    roofMat,
    solidMat,
  })
  scene.add(arch.group)
  const groves = buildRoadsideGroves(data, placement, villagePlan, solidMat, compactFoliage)
  scene.add(groves.group)

  const foliage = buildAtelierFoliage(data, {
    mobile: compactFoliage,
    villagePlan,
    canopyMat: canopy.material,
    canopyDepthMat: canopy.depthMaterial,
    ghibliPuffMat: ghibliPuff.material,
    ghibliPuffDepthMat: ghibliPuff.depthMaterial,
    cypressMat: cypress.material,
    cypressDepthMat: cypress.depthMaterial,
    dioramaClayMat,
    barkMat,
    grassTuftMat,
  })
  scene.add(foliage.group)

  const life = buildAtelierLife(data, villagePlan, { mobile, solidMat })
  scene.add(life.group)

  const dressed = dressing?.mount({ solidMat, mobile }) ?? null
  if (dressed) scene.add(dressed.group)

  const post = new AtelierPostPipeline(renderer, compactFoliage)
  let activeReach = -1
  let styleMode: AtelierStyleMode = 'ghibli'

  let activeLightSpec: AtelierLightSpec = defaultLight
  let activeSeason: AtelierSeason = 'summer'

  // Season tints layered over the time-of-day light (never replacing the dusk or dawn palette)
  const SEASON_TINTS: Record<AtelierSeason, { bounce: string; shadow: string; k: number }> = {
    summer: { bounce: '#dec08e', shadow: '#6b8cc2', k: 0 },
    autumn: { bounce: '#dfa86c', shadow: '#6a7fb8', k: 0.6 },
    winter: { bounce: '#c4beaa', shadow: '#7596cc', k: 0.6 },
    spring: { bounce: '#d2c588', shadow: '#6892c9', k: 0.5 },
  }

  const applyResolvedLight = (spec: AtelierLightSpec) => {
    const isDio = styleMode === 'diorama'
    const el = (spec.sunElDeg * Math.PI) / 180
    const az = (spec.sunAzDeg * Math.PI) / 180
    shared.uSunDir.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize()
    shared.uSunCol.value.set(spec.sunColor)
    shared.uShadowTint.value.set(spec.shadowTint)
    shared.uBounceCol.value.set(spec.bounceTint)
    shared.uFogCol.value.set(spec.fogColor)
    shared.uSkyTop.value.set(spec.skyTop)
    shared.uSkyMid.value.set(spec.skyMid)
    shared.uSkyBot.value.set(spec.skyBot)

    if (isDio) {
      shared.uSunCol.value.lerp(new THREE.Color('#fff0cf'), 0.42)
      shared.uShadowTint.value.lerp(new THREE.Color('#6b5e54'), 0.65)
      shared.uBounceCol.value.lerp(new THREE.Color('#e8cfa2'), 0.45)
      shared.uFogCol.value.lerp(new THREE.Color('#e9e0cd'), 0.35)
    }

    hemi.color.set(spec.hemiSky)
    hemi.groundColor.set(isDio ? '#9a8668' : spec.hemiGround)
    hemi.intensity = spec.hemiIntensity * Math.PI * (isDio ? 0.94 : 1)
    sun.color.copy(shared.uSunCol.value)
    sun.intensity = spec.sunIntensity * Math.PI * (isDio ? 1.06 : 1)
    const tint = SEASON_TINTS[activeSeason]
    if (tint.k > 0) {
      shared.uBounceCol.value.lerp(new THREE.Color(tint.bounce), tint.k)
      shared.uShadowTint.value.lerp(new THREE.Color(tint.shadow), tint.k)
    }
    renderer.setClearColor(shared.uFogCol.value)
  }

  const setLight = (spec: AtelierLightSpec) => {
    activeLightSpec = spec
    applyResolvedLight(spec)
  }
  setLight(defaultLight)

  const setStyleMode = (mode: AtelierStyleMode) => {
    styleMode = mode
    const isDio = mode === 'diorama'
    shared.uDiorama.value = isDio ? 1.0 : 0.0
    foliage.setStyleMode(mode)
    life.setStyleMode(mode)
    post.setDioramaMode(isDio)
    applyResolvedLight(activeLightSpec)
  }

  const setSeason = (season: AtelierSeason) => {
    activeSeason = season
    groves.setSeason(season)
    const sv = atelierSeasonValues(season, data.worldKind === 'mountain')
    shared.uAutumn.value = sv.autumn
    shared.uSpring.value = sv.spring
    shared.uSnowCover.value = sv.snow
    applyResolvedLight(activeLightSpec)
  }

  const setWeather = (weather: AtelierWeatherSpec) => {
    const w = clampAtelierWeather(weather)
    shared.uOvercast.value = w.overcast
    shared.uFogDensity.value = w.fogDensity
    shared.uWet.value = w.wet
    // Flat grey light casts almost no sun shadow
    sun.shadow.intensity = 1 - w.overcast * 0.85
  }

  return {
    insideBuilding: villagePlan.isInsideHouse,
    scene,
    sun,
    hemi,
    update: (dt, elapsed, camPos, sunDir, shadowTarget, shadowReach) => {
      shared.uTime.value = elapsed
      shared.uSunDir.value.copy(sunDir).normalize()
      sky.position.copy(camPos)
      groves.update(camPos)
      life.update(dt, elapsed)
      dressed?.update(elapsed, camPos)

      if (Math.abs(shadowReach - activeReach) > 4) {
        activeReach = shadowReach
        Object.assign(sun.shadow.camera, {
          left: -shadowReach,
          right: shadowReach,
          top: shadowReach,
          bottom: -shadowReach,
          near: 1,
          far: 1200,
        })
        sun.shadow.camera.updateProjectionMatrix()
      }
      sun.position.copy(shadowTarget).addScaledVector(shared.uSunDir.value, 520)
      sun.target.position.copy(shadowTarget)
      sun.target.updateMatrixWorld()
    },
    setLight,
    setSeason,
    setWeather,
    setStyleMode,
    setWind: (toX, toZ, strength) => {
      const l = Math.hypot(toX, toZ)
      if (l > 1e-6) shared.uWindDir.value.set(toX / l, toZ / l)
      shared.uWindStrength.value = Math.max(0, Math.min(3, strength))
    },
    setSize: (w, h, dpr) => post.setSize(w, h, dpr),
    setBloomEnabled: (on) => post.setBloomEnabled(on),
    render: (camera) => {
      if (!post.render(scene, camera, shared.uSunDir.value)) {
        renderer.setRenderTarget(null)
        renderer.render(scene, camera)
      }
    },
    stats: () => ({
      trees: foliage.treeCount + groves.count,
      houses: arch.houseCount,
      boats: arch.boatCount,
      grassTufts: foliage.grassTuftCount,
      streets: arch.streetCount,
      villagers: life.villagerCount + (dressed?.fanCount ?? 0),
    }),
    dispose: () => {
      post.dispose()
      arch.dispose()
      foliage.dispose()
      groves.dispose()
      life.dispose()
      dressed?.dispose()
      terrainGeo.dispose()
      waterGeo.dispose()
      sky.geometry.dispose()
      ;(sky.material as THREE.Material).dispose()
      terrainMat.dispose()
      waterMat.dispose()
      roadMat.dispose()
      stoneMat.dispose()
      cliffMat.dispose()
      stuccoMat.dispose()
      roofMat.dispose()
      solidMat.dispose()
      barkMat.dispose()
      canopy.material.dispose()
      canopy.depthMaterial.dispose()
      ghibliPuff.material.dispose()
      ghibliPuff.depthMaterial.dispose()
      cypress.material.dispose()
      cypress.depthMaterial.dispose()
      dioramaClayMat.dispose()
      grassTuftMat.dispose()
      atlas.dispose()
    },
  }
}

export const createAtelierCostaBravaScene = createAtelierScene
