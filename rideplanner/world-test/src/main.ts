// Interactive local 3D world showcase ("Col de Belle-Mer"):
// Wires Terrae World v2's complete Tourmalet/Med colour & light pipeline (`createBiomeAir`, `publishGrade`, `PAPER_FACETS`,
// `shadeTerrain`, `backdropMesh` with 4-step painted air fog `fogNearM = 680`, `PostPipeline` with water SSR reflections),
// PLUS a live 0-ms Art-Direction Theme Switcher comparing:
//   1. Aquarelle & Ink (Studio Ghibli / Franco-Belgian Ligne Claire watercolor & fountain-pen ink)
//   2. Riviera Poster  (Mid-century Roger Broders / PLM Côte d'Azur & Route des Pyrénées silkscreen serigraph)
//   3. Painted Facets  (Authentic Terrae World v2 Col du Tourmalet reference)
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { paletteRow } from '@terrae/engine/tooling/shared/biome-palette'
import { createSkyRig } from '@terrae/engine/tooling/v2-scene/sky-rig'
import { adoptMaterial, adoptTree, installLookFog, shadowBox } from '@terrae/engine/tooling/v2-scene/v2-look'
import { BIOME_AIR_UNIFORMS, createBiomeAir } from '@terrae/engine/tooling/v2-scene/biome-air'
import { horizonBot } from '@terrae/engine/tooling/v2-scene/gouache-air'
import { lowSunShare, publishGrade } from '@terrae/engine/tooling/v2-scene/painted-light'
import { publishPaintedSky } from '@terrae/engine/tooling/v2-scene/painted-sky'
import { PAPER_FACETS } from '@terrae/engine/tooling/v2-scene/paper-facets'
import { PostPipeline } from '@terrae/engine/tooling/shared-scene/post'
import { WATER_UNIFORMS } from '@terrae/engine/tooling/shared-scene/water-material'
import { makeWaterV2, setWaterV2, type WaterAir } from '@terrae/engine/tooling/v2-scene/water-v2'
import { setFarSea } from '@terrae/engine/tooling/v2-scene/far-sea'
import { FX, LIFE_UNIFORMS, lightFor, makeToon, riderSheen, setFxStyle, tintWhiteOnly, type Light, type Season } from '@terrae/engine/tooling/shared-scene/gouache'
import { ROAD_UNIFORMS } from '@terrae/engine/tooling/shared-scene/road-material'
import { makeRider, ik2 } from '../../packages/terrae-cycling/src/shared-scene/rider'
import type { Jersey } from '../../packages/terrae-cycling/src/engine/jerseys'
import { LIFE_KIT } from '@terrae/engine/scene-kit'
import { lightRiderGeometry, lightShinGeometry, lightThighGeometry, RIDER_FRAME } from '../../packages/terrae-cycling/riders'
import { headlightLevel } from '@terrae/engine/tooling/v2/traffic-lamps'
import { ROAD_SUN_TINT } from '@terrae/engine/tooling/v2-scene/cell-road-mesh'
import { RIDER_LAMP } from '@terrae/engine/tooling/v2-scene/rider-lamp'
import { NIGHT_UNIFORMS, type V2LightSpec } from '@terrae/engine/tooling/v2-scene/painted-night'
import { localProjection } from '@terrae/engine/tooling/shared/projection'
import { trackFromLocal } from '@terrae/engine/tooling/shared/route-track'
import { planeBody } from '../../game-starter/src/arcade-plane'
import {
  buildCoastalRoadSamples,
  buildFarSeaSkirt,
  buildRoadAndBridge,
  buildTerrainMesh,
  buildWaterMesh,
  groundHeight,
  roadGradeAt,
  sampleRoadAt,
  WORLD_HALF_M,
  type ShowcaseBiome,
} from './landscape'
import { buildSettlement } from './settlement'
import { ART_THEMES, WORLD_THEMES, type ArtThemeId } from './themes'
import { setEngineDebug } from '@terrae/engine/tooling/engine/debug'
import { facetShareOf, styleModeOf } from '@terrae/engine/tooling/shared-scene/world-theme-shader'

const initQ = new URLSearchParams(location.search)
const shotMode = initQ.get('shot') === '1'
const reliefMode = initQ.get('relief') === '1' || initQ.get('paintedRelief') === '1'
const qPostRaw = initQ.get('q')
const qPostMode: 'full' | 'light' | 'off' =
  qPostRaw === 'light' || qPostRaw === 'off' ? qPostRaw : 'full'
const ssrParam = initQ.get('ssr')
const ssrEnabled = ssrParam === '0' ? false : ssrParam === '1' ? true : qPostMode === 'full'
const qBiomeRaw = initQ.get('biome')
const initBiome: ShowcaseBiome =
  qBiomeRaw === 'med-coast' || qBiomeRaw === 'alpine-high' || qBiomeRaw === 'alpine-valley'
    ? qBiomeRaw
    : 'alpine-valley'
const qSeasonRaw = initQ.get('season')
const initSeason: Season =
  qSeasonRaw === 'spring' || qSeasonRaw === 'summer' || qSeasonRaw === 'autumn' || qSeasonRaw === 'winter'
    ? qSeasonRaw
    : 'summer'

if (reliefMode) setEngineDebug({ paintedRelief: true })

installLookFog()
FX.hFog.value.y = 4
NIGHT_UNIFORMS.town.value.set(0.22, 0, -0.97, 0.75)

const stage = document.getElementById('stage') as HTMLElement
const statsEl = document.getElementById('stats') as HTMLElement
const badgeEl = document.getElementById('theme-badge') as HTMLElement

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: shotMode,
})
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.info.autoReset = false
stage.appendChild(renderer.domElement)

// Authentic Terrae World v2 High/Ultra fog distances (`detail.ts`: fogNearM = 650, fogFarM = 14000)
const FOG_NEAR_M = 680
const FOG_FAR_M = 14200

const scene = new THREE.Scene()
scene.fog = new THREE.Fog('#cfe2ec', FOG_NEAR_M, FOG_FAR_M)

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.4, 45000)
function syncCameraAspect() {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight)
  camera.fov = aspect < 1.2 ? Math.min(64, 45 * Math.pow(1.2 / Math.max(0.55, aspect), 0.62)) : 45
  camera.aspect = aspect
  camera.updateProjectionMatrix()
}
syncCameraAspect()

const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.dampingFactor = 0.065
controls.maxPolarAngle = Math.PI * 0.494
controls.minDistance = 1.8
controls.maxDistance = 2600

const sun = new THREE.DirectionalLight('#fff4d8', 3.0)
sun.castShadow = true
shadowBox(sun, { shadowMap: 2048, shadowReachM: 280 })
scene.add(sun)

const hemi = new THREE.HemisphereLight('#bcd8ff', '#7a8a5a', 1.6)
scene.add(hemi)

// ---------- Default State: Morning Daylight (clean blue sky & 32° sculptural shadows), Tourmalet Biome, Aquarelle Theme ----------
let currentSeason: Season = initSeason
let currentLight: V2LightSpec = 'morning'
let currentBiome: ShowcaseBiome = initBiome // Col du Tourmalet / Pyrenean valley palette & air!
let currentTheme: ArtThemeId = 'aquarelle'

const roadSamples = buildCoastalRoadSamples()
const roadTotal = roadSamples[roadSamples.length - 1].s
const terrain = buildTerrainMesh(roadSamples, currentSeason, currentBiome, currentTheme, reliefMode)
scene.add(terrain.mesh)
scene.add(terrain.backdropMesh)

const { roadMesh, bridgeMesh } = buildRoadAndBridge(roadSamples)
scene.add(roadMesh)
scene.add(bridgeMesh)

const farSeaSkirt = buildFarSeaSkirt()
scene.add(farSeaSkirt)

const settlement = buildSettlement(roadSamples, currentSeason)
scene.add(settlement.group)
scene.add(settlement.unlitGroup)
scene.add(settlement.lamps.posts)
if (settlement.lamps.pools) scene.add(settlement.lamps.pools)

const ORIGIN_LNG = 3.084
const ORIGIN_LAT = 42.526
const proj = localProjection(ORIGIN_LNG, ORIGIN_LAT)
const track = trackFromLocal(
  roadSamples.map((r) => [r.x, r.z]),
  (x, z) => groundHeight(x, z),
  { step: 10 },
)!
const routePts = roadSamples
  .filter((_, i) => i % 12 === 0)
  .map((r) => {
    const [lng, lat] = proj.toLngLat(r.x, r.z)
    return { lat, lng, elevation: r.y, distance: r.s }
  })

// ---------- Authentic World v2 Biome Air + Painted Light (`pushAir` from `create-world-v2.ts`) ----------
const biomeAir = createBiomeAir(currentBiome, currentSeason)
biomeAir.snap()

let post: PostPipeline | null = null
let waterMat: THREE.ShaderMaterial | null = null
let lastBaseLight: Light = lightFor('morning', currentSeason)

function findSkyUniforms(): Record<string, { value: THREE.Color }> | null {
  for (const o of scene.children) {
    const u = (o as THREE.Mesh).material && ((o as THREE.Mesh).material as THREE.ShaderMaterial).uniforms
    if (o.userData.hide === 'sky' && u?.top && u?.mid && u?.bot) return u as Record<string, { value: THREE.Color }>
  }
  return null
}

function pushAir() {
  const base = lastBaseLight
  if (!base) return
  // 1. Apply World v2's Biome Air (`alpine-valley` = Tourmalet, `med-coast` = Mediterranean Coast, `alpine-high` = High Col)
  const airM = biomeAir.modify(base)
  const night = NIGHT_UNIFORMS.night.value
  // 2. Apply active Art Theme grade & palette nuance (no-op for 'facets' so Tourmalet reference stays 100% pure)
  const themeSpec = ART_THEMES[currentTheme]
  const modified = themeSpec.tune(airM, night)

  hemi.color.copy(modified.hemiSky)
  hemi.groundColor.copy(modified.hemiGround)
  hemi.intensity = modified.hemiI * Math.PI
  sun.color.copy(modified.sun)
  sun.intensity = modified.sunI * Math.PI
  FX.hFog.value.x = modified.haze
  renderer.setClearColor(modified.fog)
  ;(scene.fog as THREE.Fog).color.copy(modified.fog)

  const su = findSkyUniforms()
  if (su) {
    su.top.value.copy(modified.top)
    su.mid.value.copy(modified.mid)
    horizonBot(su.bot.value, modified.bot, modified.fog)
  }

  post?.setLight(modified)
  publishPaintedSky(modified, night)
  ROAD_SUN_TINT.value.copy(modified.sun)
  ROAD_SUN_TINT.low.value = lowSunShare(modified.el) * Math.max(0, 1 - night)
  // S1: Publish World v2's `GRADE_UNIFORMS` (`gdShadow`, `gdKey`, `gdRim`, `gdCloudTop`, `gdCloudBelly`)!
  publishGrade(modified, BIOME_AIR_UNIFORMS.airShadow.value, BIOME_AIR_UNIFORMS.airAmt.value, night)
  // PF2: Sync Paper Facets rock colour from the active biome row
  PAPER_FACETS.pfRock.value.set(paletteRow(currentBiome, currentSeason).rock)

  if (waterMat) {
    // Use Terrae's official `#4C9CBC` Painted Facets Mediterranean sea (or the theme's curated sea hue) + biome shore reflection tones
    const seaHex = themeSpec.seaHex ?? PALETTES_SEA_DEFAULT
    const waterAir: WaterAir = {
      sea: new THREE.Color(seaHex),
      seaAmt: 1,
      tones: biomeAir.state.tones,
    }
    setWaterV2(waterMat, modified, waterAir)
    setFarSea(waterMat)
  }
}

const PALETTES_SEA_DEFAULT = '#4C9CBC'

const skyRig = createSkyRig({
  scene,
  renderer,
  canvas: renderer.domElement,
  sun,
  hemi,
  proj,
  points: routePts,
  baseAlt: 10,
  season: currentSeason,
  light: currentLight,
  nearFogM: FOG_NEAR_M,
  farFogM: FOG_FAR_M,
  onLight: (L) => {
    lastBaseLight = L
    pushAir()
  },
  demAt: (x, z) => (Math.abs(x) <= WORLD_HALF_M && Math.abs(z) <= WORLD_HALF_M ? groundHeight(x, z) : 0),
  reducedMotion: false,
})
skyRig.setBiome(currentBiome)

waterMat = makeWaterV2(skyRig.sunDir, true)
const waterMesh = new THREE.Mesh(buildWaterMesh(), waterMat)
waterMesh.userData.lookSkip = true
scene.add(waterMesh)

if (qPostMode !== 'off') {
  post = new PostPipeline(renderer, lastBaseLight, qPostMode)
  post.setTheme(currentTheme)
  post.setReflections(ssrEnabled) // Enable screen-space water reflections of mountains, village & boats!
  post.setSize(window.innerWidth, window.innerHeight, renderer.getPixelRatio())
}

// ---------- Stylized 3D Vehicles, Peloton & Monoplane ----------
const toon = makeToon()

const heroRider = makeRider(toon, 1.5)
heroRider.group.traverse((o) => { o.userData.rider = true })
scene.add(heroRider.group)

const PELOTON_N = 6
const pBodyGeo = lightRiderGeometry()
const pThighGeo = lightThighGeometry(6)
const pShinGeo = lightShinGeometry(6)
const pBodyMat = riderSheen(tintWhiteOnly(toon({ vertexColors: true }, true)))
const pLegMat = toon({ vertexColors: true })
const pBodies = new THREE.InstancedMesh(pBodyGeo, pBodyMat, PELOTON_N)
const pThighs = new THREE.InstancedMesh(pThighGeo, pLegMat, PELOTON_N * 2)
const pShins = new THREE.InstancedMesh(pShinGeo, pLegMat, PELOTON_N * 2)
for (let i = 0; i < PELOTON_N; i++) pBodies.setColorAt(i, LIFE_KIT.KITS[i % LIFE_KIT.KITS.length])
const pelotonGroup = new THREE.Group()
for (const m of [pBodies, pThighs, pShins]) {
  m.castShadow = true
  m.frustumCulled = false
  pelotonGroup.add(m)
}
pelotonGroup.userData.kind = 'buildings'
scene.add(pelotonGroup)

const CAR_N = 8
const carGeo = LIFE_KIT.carGeometry()
{
  const col = carGeo.getAttribute('color')
  const head = new THREE.Color('#f3f0e0')
  const tail = new THREE.Color('#a8322c')
  const lamp = new Float32Array(col.count)
  for (let i = 0; i < col.count; i++) {
    const r = col.getX(i), g = col.getY(i), b = col.getZ(i)
    if (Math.abs(r - head.r) + Math.abs(g - head.g) + Math.abs(b - head.b) < 0.02) lamp[i] = 1
    else if (Math.abs(r - tail.r) + Math.abs(g - tail.g) + Math.abs(b - tail.b) < 0.02) lamp[i] = 2
  }
  carGeo.setAttribute('aLamp', new THREE.BufferAttribute(lamp, 1))
}
const carLampU = { value: 0 }
const carMat = tintWhiteOnly(new THREE.MeshLambertMaterial({ vertexColors: true }))
{
  const prev = carMat.onBeforeCompile
  carMat.onBeforeCompile = (sh, r) => {
    prev.call(carMat, sh, r)
    sh.uniforms.uLamps = carLampU
    sh.vertexShader =
      'attribute float aLamp;\nvarying float vLamp;\n' +
      sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n  vLamp = aLamp;')
    sh.fragmentShader =
      'uniform float uLamps;\nvarying float vLamp;\n' +
      sh.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance += uLamps * (step(0.5, vLamp) * step(vLamp, 1.5) * vec3(2.2, 1.95, 1.35) + step(1.5, vLamp) * vec3(1.5, 0.15, 0.1));',
      )
  }
  carMat.customProgramCacheKey = () => 'world-test-car-lamps'
}
const carMesh = new THREE.InstancedMesh(carGeo, carMat, CAR_N)
for (let i = 0; i < CAR_N; i++) carMesh.setColorAt(i, LIFE_KIT.CAR_COLOURS[i % LIFE_KIT.CAR_COLOURS.length])
carMesh.castShadow = true
carMesh.frustumCulled = false
carMesh.userData.kind = 'buildings'
scene.add(carMesh)

const plane = planeBody()
plane.scale.setScalar(1.6)
scene.add(plane)

// Adopt BOTH smooth & faceted terrain materials + scene objects into World v2's gouache look (haze, cloud dapple, shadow grade)
const lookShadows = { on: true, casters: 'all' as const }
adoptMaterial(terrain.facetedMat, false, true)
adoptMaterial(terrain.smoothMat, false, true)
adoptMaterial(terrain.farFacetedMat, false, true)
adoptMaterial(terrain.farSmoothMat, false, true)
adoptTree(terrain.mesh, lookShadows, () => false, { cloud: true, shadows: true, compiled: false })
adoptTree(terrain.backdropMesh, lookShadows, () => false, { cloud: true, shadows: false, compiled: false })
adoptTree(roadMesh, lookShadows, () => false, { cloud: true, shadows: true, compiled: false })
adoptTree(bridgeMesh, lookShadows, () => false, { cloud: true, shadows: true, compiled: false })
adoptTree(farSeaSkirt, lookShadows, () => false, { cloud: false, shadows: false, compiled: false })
adoptTree(settlement.group, lookShadows, () => false, { cloud: true, shadows: true, compiled: false })
adoptTree(heroRider.group, lookShadows, (o) => o.userData.rider === true, { cloud: false, shadows: true, compiled: false })
adoptTree(pelotonGroup, lookShadows, () => true, { cloud: false, shadows: true, compiled: false })
adoptTree(carMesh, lookShadows, () => false, { cloud: false, shadows: true, compiled: false })
adoptTree(plane, lookShadows, () => false, { cloud: false, shadows: false, compiled: false })

function applyTheme(id: ArtThemeId) {
  currentTheme = id
  const spec = ART_THEMES[id]
  FX.facet.value = facetShareOf(id)
  setFxStyle(styleModeOf(id))
  PAPER_FACETS.pfFacet.value = facetShareOf(id)
  post?.setTheme(id)
  badgeEl.textContent = spec.badge
  terrain.setSmoothShading(spec.smoothTerrain)
  terrain.repaint(currentSeason, currentBiome, currentTheme)
  pushAir()
}
applyTheme(currentTheme)

// ---------- Interactive HUD: Theme, Camera Views, Light, Biome, Season & Rider ----------
const THEME_ORDER: readonly ArtThemeId[] = WORLD_THEMES
const themesWrap = document.getElementById('themes')!
const themeBtns: HTMLButtonElement[] = []
THEME_ORDER.forEach((tid) => {
  const spec = ART_THEMES[tid]
  const b = document.createElement('button')
  b.className = 'pill' + (tid === currentTheme ? ' active' : '')
  b.textContent = spec.label
  b.addEventListener('click', () => {
    applyTheme(tid)
    themeBtns.forEach((x, j) => x.classList.toggle('active', THEME_ORDER[j] === tid))
  })
  themesWrap.appendChild(b)
  themeBtns.push(b)
})

interface CamPreset {
  name: string
  followRider?: boolean
  pos: [number, number, number]
  target: [number, number, number]
}
const CAM_PRESETS: CamPreset[] = [
  { name: '1 · Bay & Pyrenees', pos: [-58, 72, 295], target: [78, 52, -75] },
  { name: '2 · Cyclist & Peloton', followRider: true, pos: [-16.5, 3.4, 4.6], target: [2.5, 1.35, 0] },
  { name: '3 · Quay & Bistro', pos: [14, 11.5, 48], target: [96, 9.5, -14] },
  { name: '4 · Bridge & Viaduct', pos: [-136, 40, 96], target: [-74, 22, -125] },
  { name: '5 · Lighthouse & Sea', pos: [176, 44, 46], target: [272, 14, 148] },
  { name: '6 · Gorge & Plane', pos: [195, 185, 65], target: [-115, 108, -460] },
]

let followRider = false
const riderLocalBack = new THREE.Vector3(-16.5, 3.4, 4.6)
const riderLocalLook = new THREE.Vector3(2.5, 1.35, 0)
const lastRiderPos = new THREE.Vector3()
const lastRiderTan = new THREE.Vector2(1, 0)

function computeFollowCam(camPosOut: THREE.Vector3, targetOut: THREE.Vector3) {
  const tx = lastRiderTan.x
  const tz = lastRiderTan.y
  const nx = -tz
  const nz = tx
  camPosOut.set(
    lastRiderPos.x + tx * riderLocalBack.x + nx * riderLocalBack.z,
    lastRiderPos.y + riderLocalBack.y,
    lastRiderPos.z + tz * riderLocalBack.x + nz * riderLocalBack.z,
  )
  targetOut.set(
    lastRiderPos.x + tx * riderLocalLook.x + nx * riderLocalLook.z,
    lastRiderPos.y + riderLocalLook.y,
    lastRiderPos.z + tz * riderLocalLook.x + nz * riderLocalLook.z,
  )
}

const camBtns: HTMLButtonElement[] = []
function selectCamera(idx: number) {
  const p = CAM_PRESETS[idx]
  followRider = !!p.followRider
  camBtns.forEach((b, i) => b.classList.toggle('active', i === idx))
  if (followRider) {
    riderLocalBack.set(...p.pos)
    riderLocalLook.set(...p.target)
    computeFollowCam(camera.position, controls.target)
  } else {
    camera.position.set(...p.pos)
    controls.target.set(...p.target)
  }
  controls.update()
}

const camsWrap = document.getElementById('cams')!
CAM_PRESETS.forEach((p, i) => {
  const b = document.createElement('button')
  b.className = 'pill' + (i === 0 ? ' active' : '')
  b.textContent = p.name
  b.addEventListener('click', () => selectCamera(i))
  camsWrap.appendChild(b)
  camBtns.push(b)
})

const LIGHT_OPTS: Array<[V2LightSpec, string]> = [
  ['dawn', 'Dawn'],
  ['morning', 'Morning'],
  ['midday', 'Midday'],
  ['golden', 'Golden'],
  ['dusk', 'Dusk'],
  ['night', 'Night'],
]
const lightsWrap = document.getElementById('lights')!
const lightBtns: HTMLButtonElement[] = []
LIGHT_OPTS.forEach(([spec, label]) => {
  const b = document.createElement('button')
  b.className = 'pill' + (spec === currentLight ? ' active' : '')
  b.textContent = label
  b.addEventListener('click', () => {
    currentLight = spec
    skyRig.setLight(spec)
    lightBtns.forEach((x, j) => x.classList.toggle('active', LIGHT_OPTS[j][0] === spec))
  })
  lightsWrap.appendChild(b)
  lightBtns.push(b)
})

const BIOME_OPTS: Array<[ShowcaseBiome, string]> = [
  ['alpine-valley', 'Tourmalet'],
  ['med-coast', 'Med Coast'],
  ['alpine-high', 'High Col'],
]
const biomesWrap = document.getElementById('biomes')!
const biomeBtns: HTMLButtonElement[] = []
BIOME_OPTS.forEach(([bid, label]) => {
  const b = document.createElement('button')
  b.className = 'pill' + (bid === currentBiome ? ' active' : '')
  b.textContent = label
  b.addEventListener('click', () => {
    currentBiome = bid
    biomeAir.setMix({ a: bid, b: null, t: 0 }, currentSeason)
    biomeAir.snap()
    skyRig.setBiome(bid)
    terrain.repaint(currentSeason, currentBiome, currentTheme)
    pushAir()
    biomeBtns.forEach((x, j) => x.classList.toggle('active', BIOME_OPTS[j][0] === bid))
  })
  biomesWrap.appendChild(b)
  biomeBtns.push(b)
})

const SEASON_OPTS: Array<[Season, string]> = [
  ['spring', 'Spring'],
  ['summer', 'Summer'],
  ['autumn', 'Autumn'],
  ['winter', 'Winter'],
]
const seasonsWrap = document.getElementById('seasons')!
const seasonBtns: HTMLButtonElement[] = []
SEASON_OPTS.forEach(([se, label]) => {
  const b = document.createElement('button')
  b.className = 'pill' + (se === currentSeason ? ' active' : '')
  b.textContent = label
  b.addEventListener('click', () => {
    currentSeason = se
    biomeAir.setMix({ a: currentBiome, b: null, t: 0 }, se)
    biomeAir.snap()
    skyRig.setSeason(se)
    terrain.repaint(se, currentBiome, currentTheme)
    settlement.setSeason(se)
    pushAir()
    seasonBtns.forEach((x, j) => x.classList.toggle('active', SEASON_OPTS[j][0] === se))
  })
  seasonsWrap.appendChild(b)
  seasonBtns.push(b)
})

const riderWrap = document.getElementById('rider-opts')!
let ttMode = false
let paused = shotMode
const ttBtn = document.createElement('button')
ttBtn.className = 'pill'
ttBtn.textContent = 'Aero'
ttBtn.addEventListener('click', () => {
  ttMode = !ttMode
  heroRider.setTT(ttMode)
  ttBtn.textContent = ttMode ? 'TT Bike' : 'Aero'
  ttBtn.classList.toggle('active', ttMode)
})
riderWrap.appendChild(ttBtn)

const JERSEYS: Array<[Jersey | null, string]> = [
  [null, 'Kit'],
  ['yellow', 'Yellow'],
  ['green', 'Green'],
  ['polka', 'Polka'],
  ['white', 'White'],
]
let jerseyIdx = 0
const jerseyBtn = document.createElement('button')
jerseyBtn.className = 'pill'
jerseyBtn.textContent = 'Kit'
jerseyBtn.addEventListener('click', () => {
  jerseyIdx = (jerseyIdx + 1) % JERSEYS.length
  const [j, label] = JERSEYS[jerseyIdx]
  heroRider.setJersey(j)
  jerseyBtn.textContent = label
  jerseyBtn.classList.toggle('active', j !== null)
})
riderWrap.appendChild(jerseyBtn)

const pauseBtn = document.createElement('button')
pauseBtn.className = 'pill'
pauseBtn.textContent = 'Pause'
pauseBtn.addEventListener('click', () => {
  paused = !paused
  pauseBtn.textContent = paused ? 'Resume' : 'Pause'
  pauseBtn.classList.toggle('active', paused)
})
riderWrap.appendChild(pauseBtn)

const keys = new Set<string>()
const hudEl = document.getElementById('hud')!
const toggleUiBtn = document.getElementById('toggle-ui') as HTMLButtonElement
if (shotMode) {
  hudEl.style.display = 'none'
  toggleUiBtn.style.display = 'none'
}
function toggleHud() {
  const hide = hudEl.style.display !== 'none'
  hudEl.style.display = hide ? 'none' : ''
  toggleUiBtn.textContent = hide ? 'Show UI (H)' : 'Hide UI (H)'
}
toggleUiBtn.addEventListener('click', toggleHud)

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase()
  keys.add(k)
  if (k >= '1' && k <= '6') selectCamera(Number(k) - 1)
  if (k === 't') {
    const nextIdx = (THEME_ORDER.indexOf(currentTheme) + 1) % THEME_ORDER.length
    themeBtns[nextIdx].click()
  }
  if (k === 'h') toggleHud()
  if (k === ' ') {
    e.preventDefault()
    pauseBtn.click()
  }
})
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))

window.addEventListener('resize', () => {
  syncCameraAspect()
  renderer.setSize(window.innerWidth, window.innerHeight)
  post?.setSize(window.innerWidth, window.innerHeight, renderer.getPixelRatio())
})

// ---------- Animation Loop ----------
let worldTime = 0
let heroS = 695
let lastNow = performance.now()
let frames = 0
let fpsAcc = 0
let fpsShown = 60

{
  const rs0 = sampleRoadAt(roadSamples, heroS)
  lastRiderPos.set(rs0.x + rs0.tz * 1.45, rs0.y + 0.09, rs0.z - rs0.tx * 1.45)
  lastRiderTan.set(rs0.tx, rs0.tz)
  const q = new URLSearchParams(location.search)
  const qTheme = q.get('theme') as ArtThemeId | null
  if (qTheme && THEME_ORDER.includes(qTheme)) {
    applyTheme(qTheme)
    themeBtns.forEach((x, j) => x.classList.toggle('active', THEME_ORDER[j] === qTheme))
  }
  const qLight = q.get('light') as V2LightSpec | null
  if (qLight && LIGHT_OPTS.some(([s]) => s === qLight)) {
    currentLight = qLight
    skyRig.setLight(qLight)
    lightBtns.forEach((x, j) => x.classList.toggle('active', LIGHT_OPTS[j][0] === qLight))
  }
  const qCam = Number(q.get('cam'))
  selectCamera(Number.isFinite(qCam) && qCam >= 1 && qCam <= CAM_PRESETS.length ? qCam - 1 : 0)
}

const UP = new THREE.Vector3(0, 1, 0)
const M = new THREE.Matrix4()
const W = new THREE.Matrix4()
const LMat = new THREE.Matrix4()
const Q = new THREE.Quaternion()
const E = new THREE.Euler()
const V = new THREE.Vector3()
const S = new THREE.Vector3(1, 1, 1)
const hip = new THREE.Vector3()
const foot = new THREE.Vector3()
const knee = new THREE.Vector3()
const dir = new THREE.Vector3()
const fwdMove = new THREE.Vector3()
const rightMove = new THREE.Vector3()
const { BB, HIP } = RIDER_FRAME

function legMatrix(a: THREE.Vector3, b: THREE.Vector3): THREE.Matrix4 {
  dir.subVectors(b, a)
  const len = dir.length()
  return LMat.compose(V.addVectors(a, b).multiplyScalar(0.5), Q.setFromUnitVectors(UP, dir.normalize()), S.set(1, len, 1))
}

let shotFrames = 0
let rafId = 0

function animate(now: number) {
  rafId = requestAnimationFrame(animate)
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000))
  lastNow = now
  const dt = paused ? 0 : rawDt
  worldTime += dt

  if (keys.size) {
    const moveSpeed = (keys.has('shift') ? 190 : 75) * rawDt
    camera.getWorldDirection(fwdMove)
    fwdMove.y = 0
    fwdMove.normalize()
    rightMove.crossVectors(fwdMove, UP).normalize()
    const delta = new THREE.Vector3()
    if (keys.has('w') || keys.has('arrowup')) delta.addScaledVector(fwdMove, moveSpeed)
    if (keys.has('s') || keys.has('arrowdown')) delta.addScaledVector(fwdMove, -moveSpeed)
    if (keys.has('d') || keys.has('arrowright')) delta.addScaledVector(rightMove, moveSpeed)
    if (keys.has('a') || keys.has('arrowleft')) delta.addScaledVector(rightMove, -moveSpeed)
    if (keys.has('e')) delta.y += moveSpeed * 0.7
    if (keys.has('q')) delta.y -= moveSpeed * 0.7
    if (delta.lengthSq() > 0) {
      followRider = false
      camera.position.add(delta)
      controls.target.add(delta)
    }
  }

  WATER_UNIFORMS.time.value = worldTime
  LIFE_UNIFORMS.lifeTime.value = worldTime

  const heroSpeed = 8.4
  heroS = (heroS + heroSpeed * dt) % roadTotal
  const rs = sampleRoadAt(roadSamples, heroS)
  const grade = roadGradeAt(roadSamples, rs.s)
  const laneOff = 1.45
  const hx = rs.x + rs.tz * laneOff
  const hz = rs.z - rs.tx * laneOff
  const hy = rs.y + 0.09
  const yaw = Math.atan2(-rs.tz, rs.tx)
  const pitch = Math.atan(grade)

  const prevHero = lastRiderPos.clone()
  lastRiderPos.set(hx, hy, hz)
  lastRiderTan.set(rs.tx, rs.tz)
  heroRider.group.position.copy(lastRiderPos)
  heroRider.group.rotation.set(0, yaw, pitch)
  heroRider.pose(-worldTime * 8.2, -heroS / 0.34)

  const nightAmt = NIGHT_UNIFORMS.night.value
  const eveningAmt = currentLight === 'night' ? 1 : currentLight === 'dusk' ? 0.58 : currentLight === 'dawn' ? 0.25 : nightAmt
  RIDER_LAMP.pos.value.set(hx, hy + 0.85, hz, nightAmt > 0.02 ? nightAmt : 0)
  RIDER_LAMP.dir.value.set(rs.tx, grade - 0.12, rs.tz).normalize()

  if (followRider) {
    const stepMove = V.subVectors(lastRiderPos, prevHero)
    if (stepMove.lengthSq() < 36) {
      const desiredPos = hip.set(0, 0, 0)
      const desiredTarget = foot.set(0, 0, 0)
      computeFollowCam(desiredPos, desiredTarget)
      camera.position.lerp(desiredPos, Math.min(1, rawDt * 8))
      controls.target.lerp(desiredTarget, Math.min(1, rawDt * 10))
    } else {
      computeFollowCam(camera.position, controls.target)
    }
  }

  for (let i = 0; i < PELOTON_N; i++) {
    const ps = heroS - 5.2 - i * 3.0
    const pr = sampleRoadAt(roadSamples, ps)
    const pg = roadGradeAt(roadSamples, pr.s)
    const lat = 1.15 + ((i % 2) * 0.65 - 0.2)
    const px = pr.x + pr.tz * lat
    const pz = pr.z - pr.tx * lat
    const py = pr.y + 0.09
    E.set(0, Math.atan2(-pr.tz, pr.tx), Math.atan(pg))
    M.compose(V.set(px, py, pz), Q.setFromEuler(E), S.set(1, 1, 1))
    pBodies.setMatrixAt(i, M)
    W.copy(M)
    const crank = -worldTime * 8.0 + i * 0.9
    for (const sd of [-1, 1]) {
      const a = crank + (sd > 0 ? 0 : Math.PI)
      const z = 0.115 * sd
      foot.set(BB.x + Math.cos(a) * 0.17, BB.y + Math.sin(a) * 0.17 + 0.03, z)
      hip.set(HIP.x, HIP.y, 0.095 * sd)
      const [kx, ky] = ik2(hip.x, hip.y, foot.x, foot.y, 0.45, 0.45, 1)
      knee.set(kx, ky, (hip.z + z) / 2 + 0.01 * sd)
      const j = i * 2 + (sd > 0 ? 1 : 0)
      pThighs.setMatrixAt(j, M.copy(W).multiply(legMatrix(hip, knee)))
      pShins.setMatrixAt(j, M.copy(W).multiply(legMatrix(knee, foot)))
    }
  }
  pBodies.instanceMatrix.needsUpdate = true
  pThighs.instanceMatrix.needsUpdate = true
  pShins.instanceMatrix.needsUpdate = true

  const sunElDeg = Math.asin(Math.max(-1, Math.min(1, skyRig.sunDir.y))) * (180 / Math.PI)
  carLampU.value = Math.max(headlightLevel(sunElDeg), eveningAmt)
  for (let i = 0; i < CAR_N; i++) {
    const cs = roadTotal - ((worldTime * 13.0 + i * (roadTotal / CAR_N)) % roadTotal)
    const cr = sampleRoadAt(roadSamples, cs)
    const cg = -roadGradeAt(roadSamples, cr.s, 3)
    const lane = -1.75
    const cx = cr.x + cr.tz * lane
    const cz = cr.z - cr.tx * lane
    E.set(0, Math.atan2(cr.tz, -cr.tx), Math.atan(cg))
    M.compose(V.set(cx, cr.y + 0.08, cz), Q.setFromEuler(E), S.set(1, 1, 1))
    carMesh.setMatrixAt(i, M)
  }
  carMesh.instanceMatrix.needsUpdate = true

  {
    const a = worldTime * 0.16 + 0.65
    const nextA = a + 0.02
    const posAt = (ang: number): [number, number, number] => [
      -35 + Math.sin(ang) * 265,
      142 + Math.cos(ang * 2) * 22,
      -265 + Math.sin(ang * 2) * 155,
    ]
    const [ax, ay, az] = posAt(a)
    const [bx, by, bz] = posAt(nextA)
    const dx = bx - ax, dy = by - ay, dz = bz - az
    const horiz = Math.hypot(dx, dz) || 1e-4
    const heading = Math.atan2(dx, -dz)
    const pPitch = Math.atan2(dy, horiz)
    const bank = Math.cos(a * 2) * 0.44
    plane.position.set(ax, ay, az)
    plane.rotation.set(pPitch, -heading, -bank, 'YXZ')
  }

  settlement.update(dt, worldTime, eveningAmt)
  controls.update()
  skyRig.update(rawDt, lastRiderPos, camera, heroS, track)
  ROAD_UNIFORMS.sunDirView.value.copy(skyRig.sunDir).transformDirection(camera.matrixWorldInverse)

  renderer.info.reset()
  if (!post || !post.render(scene, camera, skyRig.sunDir, 30, rawDt)) {
    renderer.setRenderTarget(null)
    renderer.render(scene, camera)
  }

  if (shotMode) {
    shotFrames++
    if (shotFrames >= 2) {
      cancelAnimationFrame(rafId)
      const w = window as unknown as { __shotData?: string; __shotReady?: boolean }
      w.__shotData = renderer.domElement.toDataURL('image/png')
      w.__shotReady = true
    }
    return
  }

  frames++
  fpsAcc += rawDt
  if (fpsAcc >= 0.5) {
    fpsShown = Math.round(frames / fpsAcc)
    frames = 0
    fpsAcc = 0
    const info = renderer.info.render
    statsEl.textContent = `${fpsShown} FPS · ${(info.triangles / 1000).toFixed(0)}k tris · ${info.calls} calls · ${currentTheme} · ${String(currentLight)}`
  }
}

rafId = requestAnimationFrame(animate)
