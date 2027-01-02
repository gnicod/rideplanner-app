import { RideFramePacer } from '../../lib/world3d/frame-pacer'
import { raceRoadClosed } from './race-road'
import {
  aimChase, CHASE_BACK_M, CHASE_UP_M, chaseFov, RideResolution, DEFAULT_LIGHT, lightForSpec, makeToon,
  patchFogChunks, setFxStyle, type Light, type LightSpec, type Season, styleModeOf, QualityGovernor,
  type PostQuality, makeSnowfall, SNOWFALL,
} from '@terrae/engine/scene'
import { raceTraffic } from './race-traffic'
import * as THREE from 'three'
import {
  DEFAULT_ATELIER_LIGHT,
  DEFAULT_MONTSERRAT_LIGHT,
  createAtelierScene,
  createGoldScene,
  type AtelierLightSpec,
  type AtelierSeason,
  type AtelierWorldData,
} from '../../../packages/atelier/src'
import type { RoutePoint } from '@terrae/engine/core'
import { CaptureQueue } from '@terrae/engine/capture-canvas'
import {
  laneSide, RIDER_LANE_M, setDrivingSide, idleLook, isLooking, lookDrag, lookTick, lookZoom, orbit,
  DETAIL_LEVELS, type DetailLevel, routeSurface, type RouteSurface, type SkyKind, type WeatherMood,
} from '@terrae/engine/environment'
import {
  signPoints, DEFAULT_POWER_W, DEFAULT_SPEED_RIDER, MAX_RIDE_SPEED_MS, stepSpeed,
  buildCornerTable, cornerCapAt, type SpeedRider,
  PedalStroke,
} from '../../../packages/terrae-cycling/riding'
import { gradeAt, riderSurfaceY, tangentAt, trackAt, visualPitchAt } from '@terrae/engine/routes'
import { makeRider } from '../../../packages/terrae-cycling/riders'
import { pickedMood } from '../../lib/world3d/weather-pick'
import { makeRainfall } from './rain-scene'
import { scenicPrecip, scenicWeatherOf, weatherLight } from './scenic-weather'
import { prepareFlyoverRoute } from '../../lib/flyover-camera'
import { curvatureFromTrack } from '../../lib/race/corners'
import { findHairpins } from '../../lib/world3d/hairpins'
import { DEFAULT_TV_PICK } from '../../lib/world3d/tv-director'
import { buildClimbSigns } from './climb-signs-scene'
import { buildGhosts, buildRacers } from './ghost-scene'
import { buildRaceProps, type RacePropsProvider } from './race-props-scene'
import { createDuelView } from './duel-view'
import { createTvCamera } from './tv-camera'
import type { CameraMode, GhostProvider, RacerProvider, WorldHandle, WorldOptions } from './world-scene'
import type { RouteWorld } from './world-stream'

function clampLean(v: number): number {
  return Math.max(-0.42, Math.min(0.42, v))
}

function toAtelierLight(
  spec: LightSpec,
  season: Season,
  mountainMode = false,
  lightOverride?: AtelierWorldData['lightOverride'],
): AtelierLightSpec {
  const l: Light = lightForSpec(spec, season)
  // Preserve luminous Ghibli turquoise-periwinkle sunlit palette across lighting presets
  if ((mountainMode || lightOverride) && (spec === 'morning' || spec === 'midday')) {
    return {
      ...(mountainMode ? DEFAULT_MONTSERRAT_LIGHT : DEFAULT_ATELIER_LIGHT),
      ...(lightOverride ?? {}),
      fogColor: lightOverride?.fogColor ?? `#${l.fog.getHexString()}`,
      skyTop: lightOverride?.skyTop ?? `#${l.top.getHexString()}`,
      skyMid: lightOverride?.skyMid ?? `#${l.mid.getHexString()}`,
      skyBot: lightOverride?.skyBot ?? `#${l.bot.getHexString()}`,
    }
  }
  if (spec === 'golden') return { ...DEFAULT_ATELIER_LIGHT, sunElDeg: 18, sunColor: '#ffcf96', shadowTint: '#6579b6', bounceTint: '#df9c68' }
  return {
    sunElDeg: l.el,
    sunAzDeg: l.az,
    sunColor: `#${l.sun.getHexString()}`,
    sunIntensity: Math.max(1.0, l.sunI * 1.15),
    hemiSky: `#${l.hemiSky.getHexString()}`,
    hemiGround: `#${l.hemiGround.getHexString()}`,
    hemiIntensity: Math.max(0.55, l.hemiI),
    shadowTint: spec === 'dusk' ? '#586ca8' : '#6588c2',
    bounceTint: spec === 'dusk' ? '#c9936a' : '#dbb884',
    fogColor: `#${l.fog.getHexString()}`,
    skyTop: `#${l.top.getHexString()}`,
    skyMid: `#${l.mid.getHexString()}`,
    skyBot: `#${l.bot.getHexString()}`,
  }
}

/**
 * Mounts the standalone Atelier Studio Ghibli 3D engine onto RidePlanner's full WorldHandle
 * interface so trainer physics, FTMS grades, HUD, minimap, cameras, ghosts & races work seamlessly.
 */
export function createScenicWorld(
  stage: HTMLElement,
  route: RouteWorld,
  points: readonly RoutePoint[],
  scenic: AtelierWorldData,
  opts: WorldOptions,
): WorldHandle {
  patchFogChunks()
  setDrivingSide('right')

  const { track } = scenic
  const resolution = new RideResolution(opts.gpuRenderer ?? '')
  let det: DetailLevel = opts.detail ?? DETAIL_LEVELS.high
  const mobile = typeof window !== 'undefined' && 'ontouchstart' in window

  const renderer = new THREE.WebGLRenderer({ antialias: det.antialias && !mobile, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, det.pixelRatio))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const canvas = renderer.domElement
  canvas.style.display = 'block'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  stage.appendChild(canvas)

  let season: Season = opts.season ?? 'summer'
  let lightSpec: LightSpec = opts.light ?? DEFAULT_LIGHT
  let theme = opts.theme ?? 'ghibli'
  // The weather drawn (setWeather, or ?w3dweather=<clear|partly|overcast|fog|rain|snow|storm> for review)
  const weatherParam = new URLSearchParams(window.location.search).get('w3dweather')
  const WEATHER_SKIES: readonly string[] = ['clear', 'partly', 'overcast', 'fog', 'rain', 'snow', 'storm']
  let mood: WeatherMood | null = weatherParam && WEATHER_SKIES.includes(weatherParam) ? pickedMood(weatherParam as SkyKind) : null

  const compact = mobile || (resolution.integrated && (det.tier === 'low' || det.tier === 'medium'))
  const shadowSize = mobile || resolution.integrated ? 1024 : Math.max(2048, det.shadowMap)
  const atelier =
    scenic.id === 'gold-val-doro'
      ? createGoldScene(scenic, renderer, compact)
      : createAtelierScene(scenic, renderer, mobile, shadowSize, compact)
  const { scene } = atelier

  // Falling snow and rain around the camera (one draw call each, hidden when dry)
  const snowfall = makeSnowfall(mobile ? 1200 : 2400)
  scene.add(snowfall)
  const rain = makeRainfall(mobile ? 1600 : 3600)
  scene.add(rain.mesh)

  const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.35, 110_000)

  const toon = makeToon()
  const stroke = new PedalStroke()
  const rider = makeRider(toon, det.tier === 'epic' ? 1.5 : 1, opts.riderKit)
  rider.group.traverse(o => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  scene.add(rider.group)

  const sunDir = new THREE.Vector3(0.56, 0.56, -0.61).normalize()
  const ghosts = buildGhosts(scene, track, sunDir, Math.min(window.devicePixelRatio || 1, det.pixelRatio))
  const racers = buildRacers(scene, track, toon, 60, det.tier === 'epic', undefined, opts.riderKit)
  const raceProps = buildRaceProps(scene, track, toon, scenic.groundHeight, det.tier === 'epic' ? 1.5 : 1)

  let climbSigns = null as ReturnType<typeof buildClimbSigns> | null

  let quality: PostQuality = opts.quality && opts.quality !== 'auto' ? opts.quality : det.post
  const governor = new QualityGovernor(det.post)
  governor.auto = !opts.quality || opts.quality === 'auto'
  atelier.setBloomEnabled(quality !== 'off')

  const applyLight = () => {
    const al = weatherLight(toAtelierLight(lightSpec, season, scenic.worldKind === 'mountain', scenic.lightOverride), mood)
    const el = (al.sunElDeg * Math.PI) / 180
    const az = (al.sunAzDeg * Math.PI) / 180
    sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize()
    atelier.setLight(al)
    atelier.setSeason(season as AtelierSeason)
    atelier.setWeather(scenicWeatherOf(mood))
    const precip = scenicPrecip(mood, season)
    SNOWFALL.snowing.value = precip.snow ? 1 : 0
    rain.setIntensity(precip.rain)
    canvas.dataset.weather = mood?.sky ?? 'fair'
    canvas.dataset.season = season
    canvas.dataset.theme = theme
  }
  const applyTheme = () => {
    const mode = theme === 'diorama' ? 'diorama' : 'ghibli'
    atelier.setStyleMode(mode)
    setFxStyle(styleModeOf(theme))
    canvas.dataset.theme = theme
  }
  applyLight()
  applyTheme()

  const captures = new CaptureQueue()
  let surface: RouteSurface = routeSurface(opts.surface ?? null, 1, null)

  let ghostProvider: GhostProvider | null = null
  const setRaceTraffic = raceTraffic(scene)
  let racerProvider: RacerProvider | null = null
  let racePropsProvider: RacePropsProvider | null = null
  const roadClosed = () => raceRoadClosed(opts.raceRoad, racerProvider, racePropsProvider)

  const state = {
    s: Math.max(0, Math.min(track.total - 1, opts.startM ?? 0)),
    v: 4,
    power: DEFAULT_POWER_W,
    rider: DEFAULT_SPEED_RIDER as SpeedRider,
    k: 1,
    cam: 'chase' as CameraMode,
    paused: !!opts.paused,
    crank: 0,
    wheel: 0,
    standK: 0,
    lean: 0,
    finished: false,
  }

  const fly = prepareFlyoverRoute(points.filter((p) => p.distance <= track.total + 50))
  const drawDuel = createDuelView(track, renderer, scene)
  const tv = createTvCamera(
    {
      track,
      fly,
      summits: route.summits,
      stretches: [],
      townS: () => scenic.towns.map((t) => t.atM),
      galleries: () => [],
      groundY: scenic.groundHeight,
      liveHeight: scenic.groundHeight,
      terrainY: scenic.groundHeight,
      shownAt: () => true,
      clearFraction: (ax, ay, az, bx, by, bz) => {
        if (!atelier.insideBuilding) return 1
        const steps = Math.min(20, Math.ceil(Math.hypot(bx - ax, bz - az) / 2))
        for (let i = 1; i <= steps; i++) {
          const t = i / steps
          const x = ax + (bx - ax) * t
          const z = az + (bz - az) * t
          if (atelier.insideBuilding(x, z, 0.6) && ay + (by - ay) * t < scenic.groundHeight(x, z) + 18) return (i - 1) / steps
        }
        return 1
      },
      waterAt: (x, z) => scenic.waterDepth(x, z) > 0.25,
      laneSide,
      canvas,
    },
    opts.tv ?? DEFAULT_TV_PICK,
    opts.tvAlways,
  )

  const seenTowns = new Set<number>()
  let townName: string | null = null
  let townUntil = 0

  let look = idleLook()
  const camPos = new THREE.Vector3()
  const camLook = new THREE.Vector3()
  const want = new THREE.Vector3()
  const wantLook = new THREE.Vector3()
  const lookPos = new THREE.Vector3()
  const lookTarget = new THREE.Vector3()
  let camInit = false

  const reducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const curv = curvatureFromTrack(track, 0, track.total)
  const corners = buildCornerTable(track.total, curv, MAX_RIDE_SPEED_MS)

  const placeRider = (dt: number) => {
    const p = trackAt(track, state.s)
    const [tx, tz] = tangentAt(track, state.s, 4)
    const lane = RIDER_LANE_M * laneSide()
    const rx = p.x - tz * lane
    const rz = p.z + tx * lane
    const pitch = visualPitchAt(track, state.s)
    const ry = riderSurfaceY(track, state.s, pitch)

    const ci = Math.min(curv.length - 1, Math.floor(state.s / 20))
    const kappa = curv[ci] ?? 0
    const wantLean = clampLean(Math.atan((state.v * state.v * kappa) / 9.81) * (state.v > 2 ? 1 : 0))
    state.lean += (wantLean - state.lean) * Math.min(1, dt * 6)

    rider.group.position.set(rx, ry, rz)
    stroke.lean = state.lean
    const rock = reducedMotion ? 0 : stroke.rock(state.crank)
    rider.group.rotation.set(state.lean + rock, Math.atan2(-tz, tx), pitch, 'YZX')
    rider.pose(state.crank, state.wheel, state.standK, undefined, state.v, reducedMotion ? undefined : stroke, reducedMotion ? undefined : raceProps.coast)
  }

  const updateCamera = (dt: number, timeTrial: boolean) => {
    const R = rider.group.position
    let shadowTarget = R
    if (state.cam === 'chase') {
      const [tx, tz] = tangentAt(track, state.s + 4, 12)
      const gr = Math.max(0, gradeAt(track, state.s))
      const mountain = scenic.worldKind === 'mountain'
      const back = CHASE_BACK_M + (mountain ? 0.4 : 0)
      want.set(R.x - tx * back, R.y + CHASE_UP_M + (mountain ? 0.29 : 0) + gr * 6, R.z - tz * back)
    } else if (scenic.id === 'gold-val-doro') {
      // Heroic northwest-to-southeast drone vista: frames full Arched Stone Bridge, cyclist, bay, and sailboats
      const [dx, dz] = tangentAt(track, state.s + 16, 36)
      const pullBack = 92
      const liftY = 26.0
      const px = R.x - dx * pullBack + dz * 48
      const pz = R.z - dz * pullBack - dx * 48
      want.set(px, Math.max(R.y + liftY, scenic.groundHeight(px, pz) + 8.5), pz)
      wantLook.set(R.x + dx * 32 - dz * 42, 9.0, R.z + dz * 32 + dx * 42)

      const hero = scenic.heroCamera
      if (hero) {
        const heroW = Math.max(0, 1 - state.s / hero.fadeDistM)
        if (heroW > 0.001) {
          const hx = R.x + hero.camOffset[0]
          const hz = R.z + hero.camOffset[2]
          const hy = Math.max(R.y + hero.camOffset[1], scenic.groundHeight(hx, hz) + 4.5)
          want.lerp(new THREE.Vector3(hx, hy, hz), heroW)
          wantLook.lerp(new THREE.Vector3(hero.lookAt[0], hero.lookAt[1], hero.lookAt[2]), heroW)
        }
      }
    } else {
      // Sweeping scenic drone composition; uses heroic world-specific overlook near s = 0
      const [dx, dz] = tangentAt(track, state.s + 26, 40)
      const isMtn = scenic.worldKind === 'mountain'
      const pullBack = isMtn ? 26 : 24
      const liftY = isMtn ? 16.5 : 14.5
      const px = R.x - dx * pullBack + dz * 5.0
      const pz = R.z - dz * pullBack - dx * 5.0
      want.set(px, Math.max(R.y + liftY, scenic.groundHeight(px, pz) + 4.5), pz)
      const lookY = isMtn
        ? R.y + 5.0 + Math.max(0, gradeAt(track, state.s)) * 38
        : Math.max(3.5, R.y - 12.5)
      const lookFwd = isMtn ? 145 : 124
      wantLook.set(R.x + dx * lookFwd - dz * (isMtn ? 18 : 68), lookY, R.z + dz * lookFwd + dx * (isMtn ? 18 : 68))

      const hero = scenic.heroCamera
      if (hero) {
        const heroW = Math.max(0, 1 - state.s / hero.fadeDistM)
        if (heroW > 0.001) {
          const hx = R.x + hero.camOffset[0]
          const hz = R.z + hero.camOffset[2]
          const hy = Math.max(R.y + hero.camOffset[1], scenic.groundHeight(hx, hz) + 4.5)
          want.lerp(new THREE.Vector3(hx, hy, hz), heroW)
          wantLook.lerp(new THREE.Vector3(hero.lookAt[0], hero.lookAt[1], hero.lookAt[2]), heroW)
        }
      }
    }
    const gy = scenic.groundHeight(want.x, want.z) + 2.0
    if (want.y < gy) want.y = gy
    const k = camInit ? 1 - Math.exp(-dt * 3.4) : 1
    camInit = true
    camPos.lerp(want, k)
    const fov = state.cam === 'chase' ? chaseFov(state.v) + (reducedMotion ? 0 : stroke.surge) : 51 + Math.max(0, Math.min(1, (state.v * 3.6 - 20) / 25)) * 6
    if (state.cam === 'chase') aimChase(camPos, R, fov, camLook)
    else camLook.lerp(wantLook, k)

    look = lookTick(look, performance.now(), reducedMotion)
    let outPos = camPos
    let outLook = camLook
    if (isLooking(look)) {
      const hy = R.y + 1.2
      const o = orbit({ x: R.x, y: hy, z: R.z }, camPos, camLook, look)
      lookPos.set(o.pos.x, Math.max(o.pos.y, scenic.groundHeight(o.pos.x, o.pos.z) + 1.5), o.pos.z)
      lookTarget.set(o.look.x, o.look.y, o.look.z)
      outPos = lookPos
      outLook = lookTarget
    }

    const shot = raceProps.camera(state.s, R, outPos, outLook, look, camera.aspect, reducedMotion, fov)
    if (shot) {
      outPos = lookPos.set(shot.pos.x, shot.pos.y, shot.pos.z)
      outLook = lookTarget.set(shot.look.x, shot.look.y, shot.look.z)
    }
    const tvPose = tv.frame({
      dt,
      s: state.s,
      v: state.v,
      rider: R,
      riding: !state.paused && !state.finished,
      held: isLooking(look) || !!shot,
      low: det.tier === 'low',
      still: reducedMotion,
      aspect: camera.aspect,
      timeTrial,
      racers: racerProvider ? racerProvider(state.s, 0) : null,
      powerW: state.power,
      riderPos: outPos,
      riderLook: outLook,
      riderFov: fov,
    })

    if (tvPose && !shot) {
      camera.position.set(tvPose.pos.x, tvPose.pos.y, tvPose.pos.z)
      camera.lookAt(tvPose.look.x, tvPose.look.y, tvPose.look.z)
      if (camera.fov !== tvPose.fov || camera.near !== tvPose.near) {
        camera.fov = tvPose.fov
        camera.near = tvPose.near
        camera.updateProjectionMatrix()
      }
    } else {
      camera.position.copy(outPos)
      camera.lookAt(outLook)
      if (!reducedMotion && state.cam === 'chase' && !shot && !isLooking(look)) {
        camera.rotateZ(stroke.bank(state.s, state.v))
      }
      if (Math.abs(camera.fov - fov) > 0.05 || camera.near !== 0.35) {
        camera.fov = fov
        camera.near = 0.35
        camera.updateProjectionMatrix()
      }
    }
    camera.updateMatrixWorld()

    if (state.cam === 'drone') {
      const dxRay = outLook.x - camera.position.x
      const dzRay = outLook.z - camera.position.z
      const dRay = Math.hypot(dxRay, dzRay) || 1
      const clampDist = Math.min(dRay, 210)
      const sx = camera.position.x + (dxRay / dRay) * clampDist
      const sz = camera.position.z + (dzRay / dRay) * clampDist
      shadowTarget = new THREE.Vector3(sx, Math.max(outLook.y * (clampDist / dRay) + camera.position.y * (1 - clampDist / dRay), scenic.groundHeight(sx, sz)), sz)
    } else {
      const [stx, stz] = tangentAt(track, state.s + 16, 12)
      shadowTarget = new THREE.Vector3(R.x + stx * 42, scenic.groundHeight(R.x + stx * 42, R.z + stz * 42), R.z + stz * 42)
    }
    atelier.update(dt, elapsed, camera.position, sunDir, shadowTarget, state.cam === 'drone' ? 240 : 105)
  }

  let hudTimer = 1
  let elapsed = 0
  let fpsCount = 0
  let fpsAcc = 0
  let frameMaxMs = 0, lastDrawMs = 0
  let readySent = false
  let gone = false
  let raf = 0
  // The standalone review harness measures uncapped throughput by default.
  const limit = new URLSearchParams(location.search).get('w3dfps') === '30'
  const pacer = new RideFramePacer(opts.frameRate ?? (() => limit ? '30' : 'uncapped'))
  let lastNow = performance.now()
  let visible = !document.hidden

  const onVis = () => {
    pacer.reset()
    visible = !document.hidden
    lastNow = performance.now()
  }
  document.addEventListener('visibilitychange', onVis)

  const resize = () => {
    const parent = canvas.parentElement
    const w = parent?.clientWidth || canvas.clientWidth
    const h = parent?.clientHeight || canvas.clientHeight
    if (!w || !h) return
    const cap = Math.min(window.devicePixelRatio || 1, det.pixelRatio)
    const ratio = resolution.ratio(w, h, cap, governor.auto)
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio)
    renderer.setSize(w, h, false)
    atelier.setSize(w, h, renderer.getPixelRatio())
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  if (canvas.parentElement) ro.observe(canvas.parentElement)
  resize()

  opts.onMap?.([scenic.minimapLines])

  const tick = () => {
    if (gone) return
    raf = requestAnimationFrame(tick)
    const now = performance.now()
    if (!pacer.due(now, visible && readySent && !state.paused && !state.finished)) return
    if (!visible) return

    const frameInterval = now - lastNow
    const loadMs = pacer.pressure(frameInterval, lastDrawMs)
    if (governor.auto && readySent && resolution.step(loadMs)) resize()
    const dt = Math.min(0.05, Math.max(0.001, frameInterval / 1000))
    lastNow = now
    const simDt = state.paused || state.finished ? 0 : dt * state.k
    elapsed += dt

    if (simDt > 0) {
      const gr = gradeAt(track, state.s)
      const cornerCap = cornerCapAt(corners, state.s, false, 1, MAX_RIDE_SPEED_MS)
      const vmax = state.rider.vmax !== undefined
        ? Math.min(state.rider.vmax, cornerCap)
        : cornerCap < MAX_RIDE_SPEED_MS - 0.05 ? cornerCap : undefined
      const riderNow: SpeedRider = { ...state.rider, crr: surface.crrAt(state.s), vmax }
      state.v = stepSpeed(state.v, state.power, gr, simDt, riderNow)
      state.s += state.v * simDt
      state.crank -= stroke.advance(simDt, state.v, gr, state.power)
      if (!reducedMotion) state.crank = stroke.coastTurn(state.crank, simDt, state.v)
      state.wheel -= (state.v * simDt) / 0.335
      state.standK = stroke.standing
      if (state.s >= track.total) {
        state.s = track.total
        state.finished = true
      }

      for (let i = 0; i < scenic.towns.length; i++) {
        if (!seenTowns.has(i) && Math.abs(state.s - scenic.towns[i].atM) < 40) {
          seenTowns.add(i)
          townName = scenic.towns[i].name
          townUntil = now + 4500
        }
      }
    }

    const racersNow = racerProvider ? racerProvider(state.s, simDt) : null
    const props = racePropsProvider?.() ?? null
    raceProps.prepareShot(props)
    placeRider(dt)
    rider.setTT(!!props?.tt)
    rider.setJersey(props?.userJersey ?? null, props?.userKit, props)
    racers.setTT(!!props?.tt)
    updateCamera(dt, !!props?.tt)

    ghosts.update(!roadClosed() && ghostProvider ? ghostProvider(state.s) : null, state.s, simDt, reducedMotion)
    racers.update(racersNow, state.s, simDt, reducedMotion)
    raceProps.updateRoad(props, simDt, camera.position, reducedMotion)

    const t0 = performance.now()
    if (!tv.duelActive() || !drawDuel(racersNow, state.s)) atelier.render(camera)
    const frameMs = performance.now() - t0
    lastDrawMs = frameMs
    captures.flush(canvas)

    fpsAcc += dt
    fpsCount++
    frameMaxMs = Math.max(frameMaxMs, frameMs)
    if (fpsAcc >= 0.75) {
      const fps = Math.round(fpsCount / fpsAcc)
      if (governor.auto && readySent) {
        const nextQ = governor.step(Math.min(50, loadMs), quality)
        if (nextQ !== quality) {
          quality = nextQ
          atelier.setBloomEnabled(quality !== 'off')
        }
      }
      const st = atelier.stats()
      opts.onStats?.({
        fps,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        trees: st.trees,
        houses: st.houses,
        styles:
          st.boats > 0
            ? `atelier · ${st.streets} streets · ${st.villagers} villagers · ${st.boats} boats`
            : `atelier · ${st.streets} streets · ${st.villagers} villagers`,
        extras: `${scenic.id} atelier engine`,
        quality,
        auto: governor.auto,
        frameMs: Math.round(frameMaxMs),
      })
      fpsAcc = 0
      fpsCount = 0
      frameMaxMs = 0
    }

    hudTimer += dt
    if (hudTimer >= 0.125) {
      hudTimer = 0
      if (townUntil > 0 && now > townUntil) {
        townName = null
        townUntil = 0
      }
      const p = trackAt(track, state.s)
      const [htx, htz] = tangentAt(track, state.s, 6)
      opts.onHud({
        town: townName,
        scape: 0,
        tunnel: false,
        looking: isLooking(look),
        lookPitch: look.pitch,
        crr: surface.crrAt(state.s),
        surfaceId: surface.idAt(state.s),
        x: p.x,
        z: p.z,
        heading: Math.atan2(htx, -htz),
        distanceM: state.s,
        totalM: track.total,
        altitudeM: p.y + track.baseAlt,
        grade: gradeAt(track, state.s) * 100,
        speedKmh: state.paused || state.finished ? 0 : state.v * 3.6,
        toGoM: Math.max(0, track.total - state.s),
        finished: state.finished,
        ghosts: !roadClosed() && ghostProvider ? ghosts.markers(camera, canvas.clientWidth, canvas.clientHeight, state.s) : [],
        tv: tv.hud(),
      })
    }

    if (!readySent) {
      readySent = true
      opts.onReady?.({ demShare: 1, osmOk: true })
      opts.onIntroDone?.()
    }
  }

  raf = requestAnimationFrame(tick)

  return {
    setPower: (w) => { state.power = w },
    setCadence: (rpm) => { stroke.cadence = rpm },
    setRider: (r) => { state.rider = r },
    crrAt: (s) => surface.crrAt(s),
    setGhosts: (p) => { ghostProvider = p },
    setRacers: (p) => { racerProvider = p },
    setRaceProps: (p, words) => {
      racePropsProvider = p
      setRaceTraffic(!!p)
      if (words) raceProps.setWords(words)
    },
    setPodiumView: (on) => raceProps.setPodiumView(on),
    setClimbs: (marks) => {
      climbSigns?.dispose()
      const pts = signPoints(marks, [])
      const hairpins = findHairpins(track, { summits: route.summits })
        .filter((h) => h.number > 0)
        .map((h) => ({ s: h.s, n: h.number }))
      if (!pts.length && !hairpins.length && !marks.length) {
        climbSigns = null
        return
      }
      climbSigns = buildClimbSigns(
        {
          scene,
          toon,
          track,
          groundY: scenic.groundHeight,
          countryAt: () => 'ES',
          side: laneSide(),
          lean: mobile,
        },
        marks,
        pts,
        hairpins,
      )
    },
    setSeason: (s) => {
      if (s === season) return
      season = s
      applyLight()
    },
    setWind: (toX, toZ, strength) => {
      atelier.setWind(toX, toZ, strength)
      rain.setWind(toX, toZ, strength)
    },
    setWeather: (m) => {
      // The review override (?w3dweather=) wins over the picked or live weather
      if (weatherParam) return
      mood = m
      if (m) {
        // The wind blows from windFromDeg (north = -z) toward the opposite bearing; 15 km/h is a breeze
        const a = ((m.windFromDeg + 180) * Math.PI) / 180
        const k = Math.max(0.15, Math.min(3, m.windKmh / 15))
        atelier.setWind(Math.sin(a), -Math.cos(a), k)
        rain.setWind(Math.sin(a), -Math.cos(a), k)
      }
      applyLight()
    },
    setLight: (l) => {
      lightSpec = l
      applyLight()
    },
    setTheme: (th) => {
      theme = th
      applyTheme()
    },
    setTimeScale: (k) => { state.k = k },
    setSurface: (st) => { surface = routeSurface(st, 1, null) },
    setCamera: (m) => {
      tv.interrupt()
      state.cam = m
      camInit = false
    },
    setTv: (p) => tv.setPick(p),
    setTvBusy: (b) => tv.setBusy(b),
    tvInterrupt: () => tv.interrupt(),
    tvNow: () => tv.now(),
    look: (dx, dy) => {
      tv.interrupt()
      look = lookDrag(look, dx, dy, performance.now())
    },
    lookZoom: (f) => {
      tv.interrupt()
      look = lookZoom(look, f, performance.now())
    },
    setPaused: (p) => { state.paused = p },
    restart: () => {
      state.s = 0
      state.v = 4
      state.finished = false
      seenTowns.clear()
      townName = null
      townUntil = 0
      camInit = false
    },
    swapAhead: async () => null,
    setQuality: (q) => {
      governor.auto = q === 'auto'
      resize()
      quality = q === 'auto' ? det.post : q
      atelier.setBloomEnabled(quality !== 'off')
    },
    setDetail: (d) => {
      atelier.setBloomEnabled(d.post === 'full' || d.post === 'light')
      det = d
      resize()
      const topQ = d.post
      governor.setTop(topQ)
      if (governor.auto) quality = topQ
    },
    captureFrame: () => captures.request(),
    dispose: () => {
      gone = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      captures.clear()
      SNOWFALL.snowing.value = 0
      snowfall.geometry.dispose()
      ;(snowfall.material as THREE.Material).dispose()
      rain.dispose()
      atelier.dispose()
      rider.dispose()
      ghosts.dispose()
      racers.dispose()
      raceProps.dispose()
      climbSigns?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
    dev: () => ({
      seek: (m) => {
        state.s = Math.max(0, Math.min(track.total - 1, m))
        state.finished = false
        camInit = false
      },
      setLife: () => {},
      tvForce: (kind) => tv.force(kind),
      at: () => state.s,
      renderer,
      camera,
      rider: rider.group,
      track,
      stretches: [],
      sideRoads: [],
      heightAt: scenic.groundHeight,
      settled: () => readySent,
      stream: () => ({
        stats: {
          builds: [],
          maxPieceMs: 0,
          overPieces: 0,
          maxTickMs: 0,
          maxRevealMs: 0,
          maxLiveMs: 0,
          maxFreeMs: 0,
          farBuilds: 0,
          farMaxPieceMs: 0,
          freed: 0,
          swaps: 0,
          swapRebuilt: 0,
          maxSwapMs: 0,
        },
        frames: { maxGapMs: 0, frames: 0, maxStreamMs: 0 },
        memory: {
          chunks: 0,
          gpuBytes: 0,
          tiles: { bytes: 0, tiles: 0 },
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
        },
        tiles: { dem: 0, vector: 0, bytes: 0 },
        live: [0],
        doing: 'atelier',
      }),
      boost: () => {},
      resetFrameStats: () => {},
    }),
  }
}
