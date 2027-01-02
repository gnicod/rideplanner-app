import { PelotonSight } from '../../lib/world3d/peloton-sight'
import { rideCounter, RidePresentation } from './ride-presentation'
import { RideFramePacer, type RideFrameRate } from '../../lib/world3d/frame-pacer'
import { raceRoadClosed } from './race-road'
import { StageLighting } from './stage-lighting'
import { lightCumulus } from './sunlit-clouds'
import { CloudCoverage } from './cloud-coverage'
import { prepareRidePost, pacingSample, rideDisplay, StageWater } from './ride-post'
import { stageAsphalt } from './stage-asphalt'
import { directView } from './direct-view'
import { RIDE_THEME } from './ride-theme'
import { RideShadows, prepareRiderShadows, SunCoverage, sunTarget, installDepthClear } from './ride-shadows'
import { ShadowBounds } from './shadow-bounds'
import { SceneryRoot } from './scenery-root'
import { SceneryDraws } from './scenery-draws'
import { CLOSE_CHASE, chaseAimHeight } from '../../lib/world3d/tv-shots'
import type { WorldOptions as BaseOptions } from '@terrae/engine/contracts'
import type { RiderKit } from '../../../packages/terrae-cycling/riders'
import type { CompiledWorld } from '../../../packages/terrae-worlds'
import type { ScenicStyle } from '../../../packages/terrae-worlds/scenery'
import type { GhostProvider, RacerProvider, WorldHandle, SwapSources, SwapResult } from '../../../packages/terrae-cycling'
import {
  PedalStroke, descentFov, previewDistance, surfaceMotion, DEFAULT_POWER_W, DEFAULT_SPEED_RIDER,
  MAX_RIDE_SPEED_MS, stepSpeed, buildCornerTable, cornerCapAt, curvatureFromTrack,
  climbCategory, signPoints, type ClimbMark, type SignPoint, waterTimeScale,
} from '../../../packages/terrae-cycling/riding'
import {
  aimChase, CHASE_BACK_M, CHASE_UP_M, chaseFov, rangeAir, mountainLight, createMeadow, drawTimer,
  RideFrameWindow, SceneryBudget, polarWater, rideAir, wheelContact, reviewRegion,
  FX, LIGHT, DEFAULT_LIGHT, village, makeSky, makeSunGlow, makeToon, patchFogChunks,
  setFxLightTints, setFxStyle, bareCrowns, bareDepth, lodFade, tintWhiteOnly, windy, LIFE_UNIFORMS,
  WIND_DIR, WIND_UNIFORMS, seasonOf, snowy, SNOW_UNIFORMS, lightForSpec, mixLight, skyRamp,
  smoothstep, type Season, type LightSpec, type Light, biomeSky, cloudCover, weatherSky,
  CLOUD_SHADOW, CLOUD_SHADOW_N, updateCloudShadows, withCloudShadow, setAlpenglow, withAlpenglow,
  CLOUD_SEA, makeCloudSea, cityMaterial, type CityRise, sweepClearance, type ClearanceViolation,
  type SweepResult, makeClouds, makeSnowfall, SNOWFALL, makeSkyline, buildIntroRelief,
  type IntroRelief, buildGroundVeil, buildRouteRibbon, introFrame, introPose, RIBBON_REVEAL_S,
  RISE_MS, swoopPose, SWOOP_MS, PostPipeline, QualityGovernor, type PostQuality, facetShareOf,
  styleModeOf, tuneThemeLight, buildTrains, unpaintedGround, roadShading, ROAD_PAINT,
  ROAD_UNIFORMS, unpavedFactors, SHOULDER, horizonGround, GRASS_UNIFORMS, bindWater, makeWater,
  setWaterLight, WATER_UNIFORMS, speciesGeometry, speciesGeometryLow, facetted, gpuBytesOf,
  WC_BARE_CODE, WC_SHRUB_CODE, type Chunk, type ChunkContent, type GroundLook, type SharedMats,
  type WorldEnv,
} from '@terrae/engine/scene'
import { livingLight, tourAtmosphere } from '../../../packages/terrae-worlds/scenery'
import { buildTraffic } from '../../../packages/terrae-cycling/riders'
// The 3D world for one route: the renderer, sky, rider, ghosts and the fly loop (speed from the
// planner physics at the chosen power, chase or drone camera), and the world itself streamed
// along the route in chunks (world-stream.ts, world-chunk.ts): the ground around the rider is
// built a few milliseconds per frame while the ride goes on, chunks behind are freed, so a
// 150 km ride holds the memory of a short one. Plain three.js, WebGL2.
//
// Phone budget (decision §9): ≤150 draw calls and ≤450k triangles. What keeps it there: one
// terrain mesh per chunk, one far layer, road/houses/trees in culled cells, a cap on houses and
// trees per chunk and tier, no shadows but the rider's, pixel ratio capped.

import { roadGround, scenicLandscape, openWorldLandscape, SCENIC_FOG, scenicDaylight } from '../../../packages/terrae-worlds/scenery'
import { livingWeek } from '../../lib/free-ride/living-week'
import { nightOfSpec, nightWeather, v2NightLightForSpec, ShaderWarm, snapShadowCentre, type CameraMode } from '@terrae/engine/graphics'
import { BodyMeter, BUDGET_FLOOR_MS, FRAME_TARGET_MS, type RoutePoint, hiresTemplate, setEngineDebug } from '@terrae/engine/core'
import { RiderMotion, bikeLampPose, makeRider, type Rider } from '../../../packages/terrae-cycling/riders'
import * as THREE from 'three'
import { bearingAt, prepareFlyoverRoute, type FlyoverRoute } from '../../lib/flyover-camera'
import {
  bendLane, gradeAt, riderSurfaceY, tangentAt, trackAt, visualPitchAt, chunkAt, spliceRoute,
  type SpliceBase,
} from '@terrae/engine/routes'
import {
  laneSide, RIDER_LANE_M, setDrivingSide, idleLook, isLooking, lookDrag, lookTick, lookZoom, orbit,
  monthForPick, seasonLook, seasonZone, treeLook, SEASON_ZONES, SEASONS_ALL, type SeasonLook,
  type SeasonZone, type TreeLook, phenology, MID_MONTH_DAY, phenoGroupOf, phenoTreeLook,
  type SeasonTreeLooks, biomeAt, type BiomeInfo, type RenderBiome, regionalBiome, paletteLook,
  biomeLook, type BiomeLook, rockTintAt, type RockTint, approach, visibilityScale, WET_IN_S, WET_DRY_S,
  type WeatherMood, airStretch, heatShimmer, inversionDeck, mistDeck, onTenerife, roadWetness,
  snowFalling, valleyFogAmount, cropStage, cropColours as cropPalette, applySatTint, satMeanAt,
  satReference, type SatRef, groundOfWorldCover, DEFAULT_WORLD_THEME, type WorldTheme, DETAIL_LEVELS,
  richBase, type DetailGeometry, type DetailLevel, scapeAtS, GROUND_CODE, ASPHALT_CRR, reviewSurface,
  routeSurface, type RouteSurface,
} from '@terrae/engine/environment'
import { racerPose, type RacerPosition } from '../../lib/world3d/ghost-riders'
import { relativeCall } from '../../lib/audio/supporter-call'
import { playerDossard } from './player-dossard'
import { buildGhosts, buildRacers } from './ghost-scene'
import { buildRaceProps, reviewProps, type RacePropsProvider } from './race-props-scene'
import {
  HOUSE_STYLES, houseFamily, houseZone, type HouseZone, resolveStyle, type ResolvedStyle,
  WaterRegistry, cityTierFor, SKYLINE_FROM_M, skylineFor, chainRails, SEASON_BIT, stretchAt, SPECIES,
  type Species,
} from '@terrae/engine/landscape'
import { ISLAND_CLOUD_M } from '../../../packages/terrae-worlds'

export type { HudState, GhostProvider, RacerProvider, RenderStats, WorldHandle, WorldHealth, SwapSources, SwapResult } from '../../../packages/terrae-cycling'

/** Cloud drift, m/s along the wind; cloud shadow strength on the direct sun */
const CLOUD_DRIFT_MS = 3
const CLOUD_SHADOW_K = 0.42
import { extrasCover, browserHiresFetcher, createHiresTerrain, hiresOptionsFor, TileStore, type MapLines } from '@terrae/engine/sources'
import { buildTT, onRampLane, RAMP, rampLift, rampSlope } from './tt-scene'
import type { RaceProps, TTProp } from '../../lib/race/props'
import { buildClimbSigns } from './climb-signs-scene'
import { findHairpins, fitCount } from '../../lib/world3d/hairpins'
import { iconicPlacesNear } from '../../lib/world3d/iconic-places'
import { prepareRoute, applySplicedRoute, farStep, WorldStream, type FarLayer, type RouteWorld, type StreamStats } from './world-stream'
import { topUpCrops, topUpCrossings, topUpExtras, topUpForest, topUpLandcover, topUpTint } from './corridor-topup'
import { installReview } from './world3d-review'
import { crossingsAlong } from './crossings-source'
import { createDuelView } from './duel-view'
import { createTvCamera } from './tv-camera'
import { landmarkJpeg } from './landmark-jpeg'
import { CaptureQueue } from '@terrae/engine/capture-canvas'
import { DEFAULT_TV_PICK, type ShotKind } from '../../lib/world3d/tv-director'

/** Biomes whose bare rock takes the GLiM class stone (deserts and steppes keep their regional rock) */
const ROCK_CLASS_BIOMES = new Set<RenderBiome>(['mediterranean', 'subtropical', 'oceanic', 'continental', 'boreal', 'tundra', 'savanna', 'monsoon', 'rainforest'])

export type { CameraMode } from '@terrae/engine/graphics'

/** A swap lands only while the rider is at least this far before the kept road's end (metres) */
export const SWAP_MIN_AHEAD_M = 10

/** Phones and small/slow devices: fewer trees and houses, no MSAA, pixel ratio ≤ 1.25 */
export function isLowTier(): boolean {
  const minSide = Math.min(window.screen?.width ?? 1024, window.screen?.height ?? 768)
  return minSide < 600 || (navigator.hardwareConcurrency || 8) <= 4
}

export type { Chunk } from '@terrae/engine/scene'

/** Streaming work per frame while riding, ms (pieces between two yields run whole) */
export const STREAM_BUDGET_MS = 6
/** ... while the loading screen shows (nothing to draw yet) */
export const LOAD_BUDGET_MS = 40
/** The rider waits when the ground this far ahead is not built yet (only a ×16 slider ride outruns the stream) */
const AHEAD_NEEDED_M = 400

/**
 * Build the world into a fresh canvas inside `stage` and start the loop. One canvas per
 * world: a WebGL context is never shared between a disposed world and the next one
 */
export interface WorldOptions extends BaseOptions {
  raceRoad?: () => boolean
  frameRate?: () => RideFrameRate
  /** Optional benchmark clock, before the next browser refresh. */
  onRideDraw?: (started: number) => void
  /** Benchmark only. Wall time of a refresh declined by the frame limiter. */
  onRideSkip?: (now: number) => void
  /** One completed canvas submission. Preparation can precede this callback. */
  onRidePresent?: (preparedAt: number, started: number) => void
  tvAlways?: () => boolean
  riderKit?: RiderKit
  scenic?: ScenicStyle
  openWorld?: { world: CompiledWorld; origin: { x: number; z: number } }
}

export function createWorld(stage: HTMLElement, route: RouteWorld, points: readonly RoutePoint[], opts: WorldOptions): WorldHandle {
  // E8e: the shared builders (road surface, fauna place) read the switches the world starts with
  setEngineDebug(opts.debug)
  patchFogChunks()
  const canvas = document.createElement('canvas')
  const captures = new CaptureQueue()
  canvas.className = 'absolute inset-0 w-full h-full block touch-none'
  canvas.dataset.testid = 'world3d-canvas'
  // The opening (intro-scene.ts): the canvas fades in on its first aerial frame. Review: ?w3dintro=0 leaves it out
  // Frame 11 experiment. Keep the existing tour and all other routes unchanged by default.
  const query = new URLSearchParams(location.search)
  const allStages = query.get('w3dbroadcast') === '1' && !!(opts.scenic || opts.openWorld)
  const enabled = (key: string) => allStages || query.get(key) === '1'
  const coastal = (opts.scenic === 'tossa' || opts.scenic === 'maresme') && enabled('w3dcoast')
  const gardena = opts.scenic === 'gardena' && enabled('w3dalpine')
  const redCentre = opts.scenic === 'uluru' && enabled('w3doutback')
  const vignoble = opts.openWorld?.world.def.id === 'jura' && enabled('w3djura')
  const fjord = opts.openWorld?.world.def.id === 'norway' && enabled('w3dfjord')
  const sakura = opts.openWorld?.world.def.id === 'japan' && enabled('w3djapan')
  const broadcast = allStages || sakura || fjord || vignoble || redCentre || coastal || gardena || (opts.scenic === 'faucille' && enabled('w3dalpine'))
  const scenicRegion = typeof opts.scenic === 'object' ? opts.scenic.region : opts.scenic
  const stageSky = typeof opts.scenic === 'object' ? tourAtmosphere(opts.scenic.landmark) : undefined
  const introOn = !opts.scenic && new URLSearchParams(window.location.search).get('w3dintro') !== '0'
  if (introOn) {
    canvas.style.opacity = '0'
    canvas.style.transition = 'opacity 1100ms ease'
  }
  stage.appendChild(canvas)
  const low = isLowTier()
  const { track } = route
  let corners = buildCornerTable(track.total, curvatureFromTrack(track, 0, track.total), MAX_RIDE_SPEED_MS)
  let season: Season = opts.season ?? seasonOf(new Date())
  // ---------- the look per 2 km cell: the season table crossed with the climate zone where
  // Europe's house zones are tuned (the Alps, Brittany, Provence), the biome everywhere else
  // (lib/world3d/biome-look.ts: the Sahara is sand, not grass) ----------
  interface LookCell { zone: SeasonZone; tuned: boolean; info: BiomeInfo; lat: number; lng: number; rock: RockTint | null; looks: Partial<Record<Season, BiomeLook>> }
  const lookCells = new Map<number, LookCell>()
  const cellAt = (x: number, z: number): LookCell => {
    const key = (Math.floor(x / 2000) + 5000) * 10000 + (Math.floor(z / 2000) + 5000)
    let c = lookCells.get(key)
    if (!c) {
      const [lng, lat] = route.proj.toLngLat(Math.floor(x / 2000) * 2000 + 1000, Math.floor(z / 2000) * 2000 + 1000)
      const hz = houseZone(lng, lat, 0)
      lookCells.set(key, (c = { zone: seasonZone(hz), tuned: hz !== 'generic', info: biomeAt(lng, lat, track.baseAlt), lat, lng, rock: null, looks: {} }))
      // The place's stone: the region table, then the GLiM class (deserts and steppes keep their tuned regional rock)
      c.rock = rockTintAt(lng, lat, track.baseAlt, ROCK_CLASS_BIOMES.has(c.info.biome) ? c.info.rockClass : null)
    }
    return c
  }
  const LOOKS = Object.fromEntries(SEASONS_ALL.map((se) => [se, Object.fromEntries(SEASON_ZONES.map((z) => [z, seasonLook(se, z)]))])) as Record<Season, Record<SeasonZone, SeasonLook>>
  // Tuned cells share one look per season and zone (the ground colours are cached per look)
  const tunedLooks = new Map<SeasonLook, BiomeLook>()
  const lookAt = (x: number, z: number, se: Season = season): BiomeLook => {
    const c = cellAt(x, z)
    let lk = c.looks[se]
    if (!lk) {
      const base = LOOKS[se][c.zone]
      const id = !opts.scenic && !opts.openWorld && c.info.band !== 'nival'
        && regionalBiome(c.info.country, c.lng, c.lat, track.baseAlt + groundY(
          Math.floor(x / 2000) * 2000 + 1000, Math.floor(z / 2000) * 2000 + 1000))
      if (id) {
        const month = monthForPick(se, c.lat)
        lk = paletteLook(id, se, base, {
          snowCover: c.info.snowCover[month], snowLineM: c.info.snowLineM[month],
          dryBeds: c.info.dryness > 0.4 && c.info.wetness[month] < 0.3,
        })
      } else if (c.tuned) {
        lk = tunedLooks.get(base)
        if (!lk) tunedLooks.set(base, (lk = biomeLook(base, c.info, se, 0, true)))
      } else lk = biomeLook(base, c.info, se, monthForPick(se, c.lat), false)
      c.looks[se] = lk
    }
    return lk
  }
  // Trees through their real year (tree-pheno.ts): in a spring or autumn pick each deciduous tree
  // reads the phenology ramp at its own height (valley beech copper, larches gold above, bare at
  // the tree line); summer and winter keep the season tables. Review: ?w3dpheno=0 leaves it out
  const phenoOn = new URLSearchParams(window.location.search).get('w3dpheno') !== '0'
  const cropsOn = new URLSearchParams(window.location.search).get('w3dcrops') !== '0'
  const forestOn = new URLSearchParams(window.location.search).get('w3dforest') !== '0'
  // (one look per look cell, season, species and 25 m of height: a chunk's trees share a few dozen)
  const phenoLooks = new WeakMap<LookCell, Map<string, TreeLook>>()
  const treeLookAt = (x: number, z: number, altM: number, sp: Species): TreeLook => {
    const group = phenoGroupOf(sp)
    if (!phenoOn || !group || season === 'summer' || season === 'winter') return treeLook(lookAt(x, z), season, sp)
    const c = cellAt(x, z)
    if (c.info.tropical || !c.info.tempC?.length) return treeLook(lookAt(x, z), season, sp)
    let m = phenoLooks.get(c)
    if (!m) phenoLooks.set(c, (m = new Map()))
    const band = Math.round(altM / 25)
    const key = `${season}|${sp}|${band}`
    let lk = m.get(key)
    if (!lk) {
      const r = phenology(c.info.tempC, band * 25, c.lat, MID_MONTH_DAY[monthForPick(season, c.lat)], group, track.baseAlt)
      const looks = Object.fromEntries(SEASONS_ALL.map((se) => [se, treeLook(lookAt(x, z, se), se, sp)])) as SeasonTreeLooks
      m.set(key, (lk = phenoTreeLook(r, looks, season)))
    }
    return lk
  }
  const colours = new Map<string, THREE.Color>()
  const col = (hex: string): THREE.Color => {
    let c = colours.get(hex)
    if (!c) colours.set(hex, (c = new THREE.Color(hex)))
    return c
  }
  // The satellite's patchwork (sat-tint.ts): how each place's Sentinel-2 colour differs from the
  // corridor's mean shifts our open ground a little (fields most, woods least; little in winter).
  // Review: ?w3dsat=0 leaves it out, ?w3dsat=<k> scales it
  const satParam = new URLSearchParams(window.location.search).get('w3dsat')
  const satK = satParam === null ? 1 : Math.max(0, Number(satParam) || 0)
  const tintOf = () => (satK > 0 ? opts.tint ?? null : null)
  const tintSrc = tintOf()
  let satRef: SatRef | null = null
  const SAT_SEASON: Record<Season, number> = { spring: 0.85, summer: 1, autumn: 0.75, winter: 0.4 }
  const satAmt = (ground: number): number =>
    ground === GROUND_CODE.farmland ? 0.55 : ground === 0 || ground === GROUND_CODE.grass ? 0.4 : ground === GROUND_CODE.wood ? 0.3 : ground === WC_SHRUB_CODE || ground === WC_BARE_CODE ? 0.35 : 0
  const satShift = (out: THREE.Color, x: number, z: number, ground: number) => {
    const grid = satRef && tintOf()?.grid()
    if (!grid || !satRef) return
    const a = satAmt(ground) * SAT_SEASON[season] * satK
    if (!a) return
    const [lng, lat] = route.proj.toLngLat(x, z)
    const here = satMeanAt(grid, lng, lat)
    if (here) applySatTint(out, here, satRef, Math.min(0.9, a))
  }
  // Farmland by its real crop and the month shown (EUCROPMAP, crop-palette.ts): the terrain's
  // fields take the crop under each point, the strip fields the majority of their polygon
  const cropGround = (x: number, z: number): readonly [THREE.Color, THREE.Color] | null => {
    if (!cropsOn || !opts.crops) return null
    const crop = opts.crops.cropAt(x, z)
    if (!crop) return null
    const lat = cellAt(x, z).lat
    const st = cropStage(crop, monthForPick(season, lat), lat)
    if (!st) return null
    const [a, b] = cropPalette(crop, st)
    return [col(a), col(b)]
  }
  // Ground colours per look and per rock region (rock-look.ts: Ventoux white, granite grey...)
  const grounds = new Map<string, GroundLook>()
  const lookIds = new Map<SeasonLook, number>()
  const groundLookAt = (x: number, z: number): GroundLook => {
    const lk = lookAt(x, z)
    const rock = cellAt(x, z).rock
    let id = lookIds.get(lk)
    if (id === undefined) lookIds.set(lk, (id = lookIds.size))
    const cell = cellAt(x, z)
    // Snow line: Europe's tuned zones follow the place's own climate within 400 m of their table
    // (the Écrins hold snow longer than Provence in the same "Alps" zone); the biome looks already do
    const climLine = cell.info.snowLineM[monthForPick(season, cell.lat)]
    const snow = lk.tuned && Number.isFinite(climLine) ? Math.round(Math.max(lk.snowLineM - 400, Math.min(lk.snowLineM + 400, climLine)) / 50) * 50 : lk.snowLineM
    const teide = onTenerife(cell.lng, cell.lat)
    const gkey = `${teide}|${id}|${rock ? rock.rock : ''}|${cell.info.rockClass === 'carbonate' ? 'c' : ''}|${snow}|${cell.lat < 0 ? 's' : ''}`
    let g = grounds.get(gkey)
    if (!g) {
      g = { teide, low: col(lk.grass.low), high: col(lk.grass.high), floor: col(lk.grass.floor), fields: lk.fieldsGround.map(col), snow, snowAspect: cell.lat < 0 ? -1 : 1, sat: satShift, crop: cropGround }
      // The biome's bare slopes, mottle and beds (tuned Europe keeps today's terrain colour)
      if (!lk.tuned) {
        const e = lk.ground
        Object.assign(g, { scree: col(e.scree), rock: col(e.rock), screeNy: e.screeNy, rockNy: e.rockNy, mottle: col(e.mottle), mottleAmt: e.mottleAmt, bed: col(e.bed), dryBeds: lk.dryBeds })
      }
      // The place's stone wins over the biome's and today's grey (Europe's tuned zones included: roadmap L1)
      if (rock) Object.assign(g, { rock: col(rock.rock), scree: col(rock.scree) })
      // Beaches: pale pebbles on limestone coasts (the Riviera, Dalmatia), warm sand elsewhere
      g.beach = col(cellAt(x, z).info.rockClass === 'carbonate' ? '#c9c1b0' : '#dccb9e')
      grounds.set(gkey, g)
    }
    return g
  }
  // The house family where the point is (zones.ts houseFamily: Europe's zones, the world's
  // families by region); review: ?w3dregion=region:biome stands in for the climate data
  const reviewPlace = reviewRegion(window.location.search)
  // ESA WorldCover fills the ground OSM left untagged (code 0), beyond Europe's tuned zones only
  // (the Alps and Brittany keep today's ground). OSM always wins; 0 until the grid lands
  const fillGround = (x: number, z: number): number => {
    const lc = opts.landcover ?? null
    if (!lc) return 0
    const cls = lc.landcoverAt(x, z)
    if (!cls) return 0
    const lk = lookAt(x, z)
    if (lk.tuned) return 0
    switch (groundOfWorldCover(cls)) {
      case 'wood': return GROUND_CODE.wood
      case 'scrub': return WC_SHRUB_CODE
      case 'grass': case 'wetland': return lk.desert ? WC_SHRUB_CODE : GROUND_CODE.grass
      // In a desert WorldCover's cropland is mostly sparse cover: real fields are OSM farmland
      case 'farmland': return lk.desert ? WC_SHRUB_CODE : GROUND_CODE.farmland
      case 'residential': return GROUND_CODE.residential
      case 'bare': return WC_BARE_CODE
      case 'ice': return GROUND_CODE.ice
      default: return 0
    }
  }
  const zoneAt = (x: number, z: number, y: number): HouseZone => {
    const [lng, lat] = route.proj.toLngLat(x, z)
    if (reviewPlace) return houseFamily(lng, lat, track.baseAlt + y, { ...reviewPlace, country: null })
    const b = biomeAt(lng, lat, track.baseAlt + y)
    return houseFamily(lng, lat, track.baseAlt + y, b.source === 'window' ? b : null)
  }

  // Rendering by detail level (live); the geometry by the level this world is built at: densities
  // over the Low counts, and the rich base (side-road reach, paint distances) on High and Ultra
  let det: DetailLevel = opts.detail ?? DETAIL_LEVELS[low ? 'low' : 'high']
  const gd: DetailGeometry = { terrainDensity: det.terrainDensity, treeDensity: det.treeDensity, houseDensity: det.houseDensity, flowerDensity: det.flowerDensity, lifeDensity: det.lifeDensity, drawDistance: det.drawDistance, grassDensity: det.grassDensity, rocks: det.rocks, strata: det.strata, houseFrames: det.houseFrames, hiPolyRiders: det.hiPolyRiders }
  const lean = !richBase(det)
  // A themed ride always resolves the 3D scene before the final
  // full-screen pass, even when the automatic effects tier changes.
  const resolveDirect = opts.theme === RIDE_THEME && det.antialias
  // Both post and the direct MSAA fallback resolve into a fullscreen
  // rectangle. Only their offscreen scene targets need a depth buffer.
  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: det.antialias && !resolveDirect, depth: !resolveDirect, powerPreference: 'high-performance',
  })
  const display = rideDisplay(opts.gpuRenderer ?? '', renderer)
  const { resolution } = display
  CLOUD_SHADOW.csCount.value = resolution.integrated ? 4 : CLOUD_SHADOW_N
  let lightSpec: LightSpec = opts.light ?? DEFAULT_LIGHT
  let theme: WorldTheme = opts.theme ?? DEFAULT_WORLD_THEME
  canvas.dataset.theme = theme
  FX.facet.value = facetShareOf(theme)
  setFxStyle(styleModeOf(theme))
  // The sky and haze of the route's biome (biome-sky.ts) where Europe's tuned zones don't apply
  const skyAt = route.proj.toLngLat(track.x[Math.floor(track.n / 2)], track.z[Math.floor(track.n / 2)])
  const skyInfo = houseZone(skyAt[0], skyAt[1], 0) === 'generic' ? biomeAt(skyAt[0], skyAt[1], track.baseAlt) : null
  // Real weather (setWeather, or ?w3dweather=<overcast|fog|rain|snow|storm|partly> for review)
  const weatherParam = new URLSearchParams(window.location.search).get('w3dweather')
  let weather: (Pick<WeatherMood, 'sky' | 'haze' | 'cloud'> & Partial<Pick<WeatherMood, 'wet' | 'precip'>>) | null = weatherParam && ['partly', 'overcast', 'fog', 'rain', 'snow', 'storm'].includes(weatherParam)
    ? { sky: weatherParam as WeatherMood['sky'], haze: weatherParam === 'fog' ? 0.8 : 0.2, cloud: weatherParam === 'partly' ? 0.5 : 1 }
    : null
  const lightOf = (spec: LightSpec, se: Season): Light => {
    if (opts.openWorld && nightOfSpec(spec) > 0) {
      const moon = v2NightLightForSpec(spec, se)
      const lit = weather ? nightWeather(moon, weatherSky(v2NightLightForSpec(spec, se), weather), nightOfSpec(spec), weather.sky) : moon
      return tuneThemeLight(lit, theme)
    }
    const l = lightForSpec(spec, se)
    // Light across the limestone from open water. Leave solar and manual bearings alone.
    if (!opts.openWorld && scenicRegion === 'garraf' && (spec === 'midday' || spec === 'morning')) l.az = 288
    if (opts.openWorld && spec === 'midday') {
      // Raking light across the coast picks out the seaward faces of
      // village walls and throws the tree canopies across the lane.
      const id = opts.openWorld.world.def.id
      l.az = id === 'dales' ? 231 : id === 'jordan' ? -38 : ['china', 'asturias', 'mexico'].includes(id) ? 148 : -28
    }
    if (broadcast && spec === 'midday') {
      // Retain the map's authored bearing. Lower the sun at high latitudes.
      const latitude = Math.abs(opts.openWorld?.world.def.lat ?? 45)
      l.az = sakura ? 314 : fjord ? 320 : vignoble ? 120 : redCentre ? 216 : coastal ? 145 : gardena ? 151 : opts.openWorld || opts.scenic === 'garraf' ? l.az : 158
      l.el = sakura ? 36 : fjord ? 32 : vignoble ? 34 : redCentre ? 29 : gardena ? 39 : opts.openWorld ? 53 - .36 * latitude : 47
    }
    const b = opts.openWorld ? scenicDaylight(l, spec) : stageSky ? stageSky.light(l, spec) : skyInfo ? biomeSky(l, skyInfo, monthForPick(se, skyAt[1]), track.baseAlt) : l
    const local = weather ? weatherSky(b, weather) : b
    const graded = tuneThemeLight(local, theme)
    return stageSky && theme === RIDE_THEME ? stageSky.finish(graded, local, spec) : graded
  }
  const L = lightOf(lightSpec, season)
  renderer.setClearColor(L.fog)
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(L.fog, det.fogNearM, det.fogFarM)
  // The weather closes the view: fog to a few hundred metres, rain and snow to a few km
  let visibility = visibilityScale(weather?.sky)
  const weatherFog = () => {
    const k = visibility
    const f = scene.fog as THREE.Fog
    f.near = det.fogNearM * Math.min(1, k * 2)
    f.far = (opts.scenic ? stageSky?.far ?? SCENIC_FOG.far : det.fogFarM) * k
    if (opts.scenic) f.near = (stageSky ? stageSky.far * 0.05 : SCENIC_FOG.near) * Math.min(1, k * 2)
  }
  weatherFog()
  // e2e and review: the weather the world draws (the sky kind, or fair when none applies)
  canvas.dataset.weather = weather?.sky ?? 'fair'
  // Far plane past the horizon ring's 110 km (precision is set by the near plane, not this)
  const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.3, 125000)
  const hemi = new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemiI * Math.PI)
  const sun = new THREE.DirectionalLight(L.sun, L.sunI * Math.PI)
  const sunDir = new THREE.Vector3()
  /** The sun's direction from a light's elevation and azimuth (in place: the sky and the post pass hold this vector) */
  const aimSun = (l: Light) => {
    const el = (l.el * Math.PI) / 180
    const az = (l.az * Math.PI) / 180
    sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az))
  }
  aimSun(L)
  sun.position.copy(sunDir).multiplyScalar(1000)
  scene.add(hemi, sun, sun.target)
  // ---------- post-processing and shadows by quality tier ----------
  let topQuality: PostQuality = det.post
  const governor = new QualityGovernor(topQuality)
  const detailBudget = opts.openWorld ? new SceneryBudget() : undefined
  const timer = opts.openWorld || opts.frameRate ? drawTimer(renderer.getContext() as WebGL2RenderingContext) : undefined
  let quality: PostQuality = opts.quality && opts.quality !== 'auto' ? opts.quality : topQuality
  governor.auto = !opts.quality || opts.quality === 'auto'
  const post = new PostPipeline(renderer, L, quality)
  post.setTheme(theme)
  // FXAA runs after the theme pass. Sample silhouettes before that pass too.
  const msaa = new URLSearchParams(location.search).get('w3dmsaa')
  function setSceneSampling(tier: DetailLevel['tier']) {
    post.setEpic(tier === 'epic')
    const target = broadcast && post.sceneTarget()
    if (!target || tier === 'epic') return
    const enabled = tier !== 'low' && (tier === 'medium' ? msaa === '1' : msaa !== '0')
    const samples = enabled ? Math.min(renderer.capabilities.maxSamples, 4) : 0
    if (target.samples !== samples) {
      target.dispose()
      target.samples = samples
    }
  }
  setSceneSampling(det.tier)
  const direct = directView(renderer, scene, resolveDirect)
  const stageWater = stageSky && !opts.openWorld ? new StageWater() : undefined
  const covered = new WeakSet<THREE.WebGLRenderTarget>()
  const refreshGrade = prepareRidePost(renderer, post, scene, camera, sunDir, stageWater, covered)

  // Sun shadows: desktop over ~140 m around the rider (trees, houses, rider), phones the rider only
  renderer.shadowMap.enabled = true
  // Epic (opt-in): soft-edged shadows (PCF soft); the other tiers keep the crisp PCF they were tuned with
  renderer.shadowMap.type = det.tier === 'epic' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap
  let activeShadowReach = det.shadowReachM
  const shadowBox = (d: DetailLevel) => {
    const requested = resolution.shadowSize(d.shadowMap, typeof window !== 'undefined' && !('ontouchstart' in window))
    const mapSz = Math.min(requested, renderer.capabilities.maxTextureSize)
    if (renderer.shadowMap.type === THREE.PCFShadowMap) {
      sun.shadow.map = sunTarget(mapSz, renderer.capabilities.reversedDepthBuffer)
      sun.shadow.needsUpdate = true
    }
    sun.shadow.mapSize.set(mapSz, mapSz)
    const r = d.shadowReachM
    activeShadowReach = r
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 900 })
    sun.shadow.camera.updateProjectionMatrix()
  }
  const coverage = new SunCoverage()
  const restoreClear = installDepthClear(renderer, sun.shadow, covered, coverage)
  shadowBox(det)
  sun.shadow.bias = stageSky ? -0.00014 : opts.openWorld || broadcast ? -0.00017 : -0.0006
  sun.shadow.normalBias = stageSky ? 0.043 : opts.openWorld || broadcast ? 0.055 : 0.10
  if (opts.openWorld || broadcast) sun.shadow.radius = .55
  // Crisp sunlit cast shadows that ground houses, trees and riders without acne or blackening
  sun.shadow.intensity = 0.76 + 0.14 * smoothstep(15, 35, L.el)

  // Valley haze sits on the lowest road point (the study's valley floor)
  let minY = Infinity
  let maxY = -Infinity
  for (let i = 0; i < track.n; i++) {
    minY = Math.min(minY, track.y[i])
    maxY = Math.max(maxY, track.y[i])
  }
  FX.hFog.value.set(L.haze, minY + 40)
  FX.rimColor.value.copy(L.rim)
  FX.rimAmt.value = L.rimAmt
  setFxLightTints(L)
  // Pink on the high pale rock and snow at dawn and dusk (alpenglow.ts); the weather's cloud puts it out
  const glowFor = (l: Light) => {
    const sky = weather?.sky
    setAlpenglow(l.el, l.sun, sunDir, track.baseAlt, minY, !sky || sky === 'partly' ? 1 - 0.4 * (weather?.cloud ?? 0) : 0.1)
  }
  glowFor(L)

  const toon = makeToon()
  const disposables: Array<{ dispose(): void }> = []
  const own = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x)
    return x
  }

  // ---------- materials every chunk shares (all made now: no shader is compiled mid-ride) ----------
  const silhouettes = new Map<Species, THREE.BufferGeometry>()
  const species = new Map<Species, THREE.BufferGeometry>()
  const waterMat = own(bindWater(makeWater(L, true, coastal || !!opts.openWorld), sunDir))
  stageWater?.track(waterMat)
  // The far layer: the terrain's shading with no painted road anywhere
  // Review A/B: ?w3dhorizon=0 leaves the horizon out (and the far layer as it was)
  const noHorizon = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('w3dhorizon') === '0'
  // (the far layer takes the cloud shadows too: cloud-shadow.ts)
  const farGround = withAlpenglow(withCloudShadow(facetted(rangeAir(mountainLight(unpaintedGround(toon({ vertexColors: true })), track.baseAlt)), true)), !noHorizon)
  const farMat = own(noHorizon ? farGround : horizonGround(farGround))
  // The real horizon past the far layer (horizon.ts): the same ground, the Earth's curve, summits clearing the haze
  const horizonMat = own(horizonGround(withAlpenglow(facetted(rangeAir(mountainLight(unpaintedGround(toon({ vertexColors: true })), track.baseAlt)), true), true)))
  const mats: SharedMats = {
    // Ours on top of the painted mouth tucked 2 mm under its edge: a constant depth bias only (no slope
    // factor), so the depth buffer holds no step at the seam for the crease AO and ink edges to draw
    ourBase: own(withCloudShadow(roadShading(toon({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4 })))),
    ourOver: own(toon({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -8 })),
    sideBase: own(withCloudShadow(roadShading(toon({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })))),
    sideOver: own(toon({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })),
    // Where a later pass rides an earlier one's road, the later pass sits a hair under it
    laterBase: own(withCloudShadow(roadShading(toon({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -2 })))),
    laterOver: own(toon({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -6 })),
    // Roofs take snow above the season's snow line
    house: own(withCloudShadow(village(snowy(toon({ vertexColors: true, side: THREE.DoubleSide }, true), 0.55)))),
    // One material for every species: tinted crowns, snow on up-facing tiers, bare limbs in winter
    tree: own(withCloudShadow(lodFade(windy(snowy(bareCrowns(tintWhiteOnly(toon({ vertexColors: true }, true))), 0.32), 0.0011, 'tree')))),
    treeDepth: own(bareDepth()),
    water: waterMat,
    integrated: resolution.integrated,
    silhouette: (sp) => {
      let g = silhouettes.get(sp)
      if (!g) silhouettes.set(sp, (g = own(speciesGeometryLow(sp, SPECIES[sp].needles))))
      return g
    },
    species: (sp) => {
      let g = species.get(sp)
      if (!g) species.set(sp, (g = own(speciesGeometry(sp))))
      return g
    },
  }

  // The asphalt and sky belong to the ride renderer. Keep local weather,
  // biomes and route-specific landmarks independent of the surface style.
  const detailedRide = !!stageSky || theme === RIDE_THEME
  if (detailedRide) {
    const biome = opts.openWorld?.world.def.id ?? (typeof opts.scenic === 'object' ? opts.scenic.biome : opts.scenic)
    own(stageAsphalt(mats.ourBase, mats.ourOver, roadGround(biome)))
  }
  // One material tag for procedural foliage leaf textures without touching bareCrowns source
  mats.tree.userData.isFoliage = true
  const tiles = new TileStore(route.proj, opts.endpoints)
  // Fine terrain near the road (IGN, swissALTI3D, MDT05, Tinitaly, GLO-30), the tier's reach and
  // budget (Low/Medium 200 m and 8 MB, skipping low-relief stretches; High/Ultra 300 m; Epic 400 m).
  // ?w3dhires=0 leaves it out (A/B)
  const hiresOff = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('w3dhires') === '0'
  const hires = opts.scenic || hiresOff ? null : createHiresTerrain(track, route.proj, hiresOptionsFor(det.tier), browserHiresFetcher(hiresTemplate(opts.endpoints.api)), route.ranges)
  tiles.setHires(hires)
  // The route's surface: planner metres per track metre maps the stretches onto the world's road
  const plannerTotal = points.length ? points[points.length - 1].distance - points[0].distance : track.total
  let surfaceScale = track.total > 0 ? plannerTotal / track.total : 1
  let surface: RouteSurface = routeSurface(opts.surface, surfaceScale, reviewSurface())
  // The paint bakes run in the worker: it gets the route once (a per-chunk bake then sends only its roads)
  if (!opts.scenic) tiles.paintWorld(track, route.legs, route.field.toData())
  const water = new WaterRegistry()
  let sawSea = false
  const reviewOn = typeof window !== 'undefined' && (new URLSearchParams(window.location.search).has('stats') || new URLSearchParams(window.location.search).has('w3dreview'))
  const live = new Map<number, ChunkContent>()
  // The distant cities' material (made now, like every shared one) and their rise: eased in from
  // the ground when their data comes after the world was shown, at once before
  const cityOn = new URLSearchParams(window.location.search).get('w3dcity') !== '0'
  const cityRise: CityRise = { value: 1 }
  let cityRising = false
  const cityMat = own(cityMaterial(toon, cityRise))
  const cityStyles = new Map<HouseZone, ResolvedStyle>()
  /** Ground height: the chunk owning the point, any live chunk, the DEM, the road */
  const groundY = (x: number, z: number): number => {
    const o = route.owners.ownerAt(x, z)
    const c = o >= 0 ? live.get(o) : undefined
    let h = c?.grid?.heightAt(x, z) ?? null
    if (h === null) for (const q of live.values()) if ((h = q.grid?.heightAt(x, z) ?? null) !== null) break
    if (h !== null) return h
    const d = tiles.demAt(x, z)
    if (d !== null) return d
    const n = route.index.nearest(x, z, 3000)
    return n.i >= 0 ? track.y[n.i] : trackAt(track, 0).y
  }
  const env: WorldEnv = {
    track,
    legs: route.legs,
    index: route.index,
    field: route.field,
    owners: route.owners,
    ranges: route.ranges,
    proj: route.proj,
    tiles,
    geo: gd,
    lean,
    maxTextureSize: renderer.capabilities.maxTextureSize,
    toon,
    mats,
    farMat,
    horizonMat: noHorizon ? undefined : horizonMat,
    lookAt: (x, z) => lookAt(x, z),
    treeLookAt,
    // Fields by their real crop and the month shown (crop-palette.ts); review: ?w3dcrops=0 leaves it out
    fieldCrop: cropsOn ? (ring) => opts.crops?.majorityCrop(ring) ?? '' : undefined,
    // Woods by their real leaf type (forest-source.ts); review: ?w3dforest=0 leaves it out
    forestLeafAt: forestOn && opts.forest ? (x, z) => opts.forest?.leafAt(x, z) : undefined,
    cropColours: cropsOn
      ? (crop, x, z) => {
          const lat = cellAt(x, z).lat
          const st = cropStage(crop, monthForPick(season, lat), lat)
          return st ? cropPalette(crop, st) : null
        }
      : undefined,
    groundLookAt,
    fillGround,
    extras: opts.extras ?? null,
    hires,
    col,
    season: () => season,
    zoneAt,
    stretches: [],
    water,
    builtRanges: () => [...live.values()].map((c) => c.range),
    groundY,
    summits: route.summits,
    routeLoops: route.loops,
    seed: Math.round(track.x[track.n - 1] * 13 + track.z[track.n - 1] * 7 + track.total),
    review: reviewOn,
    seaSeen: () => sawSea,
    surface: () => surface,
    // Only mapped roads have geographic pedestrian crossings. Invented
    // coordinates on a virtual ride can land on unrelated real streets.
    crossings: opts.openWorld || opts.scenic || new URLSearchParams(window.location.search).get('w3dzebra') === '0' ? undefined : crossingsAlong(opts.endpoints.api, points),
    sawSea: () => { sawSea = true },
    // The distant cities past the corridor (city-far-scene.ts); review A/B: ?w3dcity=0 leaves them out
    city: cityOn && opts.builtUp
      ? {
          grid: () => opts.builtUp?.grid() ?? null,
          mat: cityMat,
          tier: cityTierFor(gd.drawDistance),
          houseCullM: 5000 * gd.drawDistance,
          houseReach: (k) => live.get(k)?.houseReachM,
          colours: (x, z, y) => {
            const zone = zoneAt(x, z, y)
            let st = cityStyles.get(zone)
            if (!st) cityStyles.set(zone, (st = resolveStyle(HOUSE_STYLES[zone])))
            return { walls: st.walls, roofs: st.roofs }
          },
        }
      : undefined,
  }
  const stretches = env.stretches
  const world = new SceneryRoot()
  const lighting = new StageLighting(theme === RIDE_THEME)
  const cloudCoverage = new CloudCoverage()
  const shadows = new RideShadows()
  const casters = opts.scenic || opts.openWorld ? new ShadowBounds() : undefined
  const draws = new SceneryDraws(sun.shadow.getFrustum(), resolution.integrated, casters)
  // Only for cameras that refresh the sun map on every render.
  world.name = 'world'
  scene.add(world, draws)
  let shaderWarm: ShaderWarm | undefined
  function prepareProps(group: THREE.Group) {
    applyShadows(group)
    group.traverse(trackDraw)
    shaderWarm?.warm(group)
  }
  const meadow = createMeadow(world)
  const landscape = opts.openWorld ? openWorldLandscape(world, track, opts.openWorld.world, opts.openWorld.origin, season, mats, prepareProps, meadow, livingWeek(), broadcast) : opts.scenic ? scenicLandscape(world, track, opts.scenic, season, mats, meadow, broadcast, sun.shadow.getFrustum(), casters) : null
  let cullList: Chunk[] = []
  let lifeList: Chunk[] = []
  let entries: Array<{ s: number; name: string }> = []
  let farLayer: FarLayer | null = null
  scene.onBeforeRender = (_renderer, _scene, activeCamera) => {
    // Adaptive free rides can retain this map for the following camera.
    coverage.camera = opts.openWorld && governor.auto ? null : activeCamera
    if (stageWater) stageWater.drawn = false
    farLayer?.prepareDraw?.(activeCamera)
    casters?.update(coverage.camera, sunDir)
    if (landscape && 'ridgeCover' in landscape) landscape.ridgeCover?.begin(activeCamera)
    draws.begin(activeCamera, display.sceneHeight)
  }
  scene.onAfterRender = () => {
    coverage.camera = null
    draws.end()
  }
  let climbSigns: ReturnType<typeof buildClimbSigns> | null = null
  // The OSM extras (extras-source.ts) come piece by piece (30 km, from the start): a chunk built
  // before its piece got in gets its extras when it does
  let extrasCame = false
  const lateExtrasPass = () => {
    if (!opts.extras) return
    for (const c of live.values()) {
      if (!c.lateExtras || !extrasCover(opts.extras, c.range.s1)) continue
      c.lateExtras()
      c.lateExtras = undefined
      applyShadows(c.group)
    }
    noteClearance()
  }
  const extrasTimer = opts.extras ? setInterval(lateExtrasPass, 2000) : null
  void opts.extras?.ready.then(() => {
    extrasCame = true
    lateExtrasPass()
    if (extrasTimer) clearInterval(extrasTimer)
  })
  // The climbs (setClimbs) and the OSM saddles and peaks the live chunks found on our road
  let climbMarksNow: ClimbMark[] = []
  const roadPeaks = new Map<string, SignPoint>()
  // The road-clearance guard (clearance-sweep.ts): what every chunk dropped, counted on the
  // canvas (data-clearance: e2e expects 0) and warned about in development
  let signClearance: SweepResult | null = null
  let clearanceShown = -1
  const noteClearance = () => {
    let n = signClearance?.count ?? 0
    const worst: ClearanceViolation[] = [...(signClearance?.violations ?? [])]
    for (const c of live.values()) {
      n += c.clearance.count
      worst.push(...c.clearance.violations)
    }
    if (n === clearanceShown) return
    clearanceShown = n
    canvas.dataset.clearance = String(n)
    if (n && import.meta.env.DEV) console.warn(`world3d road clearance: ${n} placed thing(s) in a carriageway's way (dropped)`, worst.sort((a, b) => b.by - a.by).slice(0, 12).map((v) => `${v.kind} on ${v.on} km ${(v.s / 1000).toFixed(2)} @${v.x.toFixed(0)},${v.y.toFixed(1)},${v.z.toFixed(0)} by ${v.by.toFixed(2)} m`))
  }
  const rebuildSigns = () => {
    climbSigns?.dispose()
    climbSigns = null
    signClearance = null
    noteClearance()
    const points = signPoints(climbMarksNow, [...roadPeaks.values()])
    // Hairpins (lib/world3d/hairpins.ts) numbered per categorised climb; where the iconic manifest
    // knows the panel count (Alpe d'Huez 21, Stelvio 48) the top bends are fitted to it
    const tops = climbMarksNow.filter((m) => climbCategory(m)).map((m) => ({ s: m.endS, rise: m.gain }))
    const found = tops.length ? findHairpins(track, { summits: tops }) : []
    for (const t of tops) {
      const c = trackAt(track, t.s)
      const [lng, lat] = route.proj.toLngLat(c.x, c.z)
      const place = iconicPlacesNear(lat, lng, 15).find((p) => p.numbered)
      if (place?.numbered) fitCount(found, t.s, place.numbered)
    }
    const hairpins = found.filter((h) => h.number > 0).map((h) => ({ s: h.s, n: h.number }))
    if (!points.length && !hairpins.length && !climbMarksNow.length) return
    try {
      // Signs stand on the side traffic keeps to (the driving side at the route's start)
      climbSigns = buildClimbSigns({ scene, toon, track, groundY, side: laneSide(), lean, countryAt: (x, z) => { const [lng, lat] = route.proj.toLngLat(x, z); return biomeAt(lng, lat, track.baseAlt).country } }, climbMarksNow, points, hairpins)
      applyShadows(climbSigns.group)
      // The signs keep off the asphalt too (the road-clearance guard)
      signClearance = sweepClearance(climbSigns.group, climbSigns.clearance)
      noteClearance()
    } catch (e) {
      console.error('world3d climb signs', e)
    }
  }
  const relist = () => {
    cullList = []
    lifeList = []
    entries = []
    for (const c of live.values()) {
      cullList.push(...c.cull)
      lifeList.push(...c.lifeCull)
      entries.push(...c.entries)
    }
    entries.sort((a, b) => a.s - b.s)
    // The trains' lines: every live chunk's rail pieces (one per tile piece), chained across tiles and chunks
    const railSeen = new Map<string, Array<[number, number, number]>>()
    for (const c of live.values()) for (const p of c.railPieces) railSeen.set(p.key, p.pts)
    trains.setLines(chainRails([...railSeen.values()]))
    trains.setCrossings([...live.values()].flatMap((c) => c.signals))
    trafficKey = ''
    trafficRoads()
    if (opts.onMap) {
      const tilesSeen = new Map<string, MapLines>()
      for (const c of live.values()) for (const [k, m] of c.mapTiles) tilesSeen.set(k, m)
      opts.onMap([...tilesSeen.values()])
    }
  }
  // Cars drive the side roads of the chunks owning ground near the rider (they spawn within 1.2 km)
  let trafficKey = ''
  let trafficAt = -Infinity
  const trafficRoads = () => {
    const p = trackAt(track, state.s)
    const near = [...route.owners.chunksNear(p.x, p.z, 2000)].filter((k) => live.has(k)).sort((a, b) => a - b)
    trafficAt = state.s
    const key = near.join(',')
    if (key === trafficKey) return
    trafficKey = key
    traffic.setRoads(near.flatMap((k) => live.get(k)!.sideRoads))
  }
  const stream = new WorldStream(env, route, world, {
    onLive: (c) => {
      live.set(c.k, c)
      meadow.set(c.k, c.meadow)
      // The opening: the chunk rises out of the ground instead of popping in
      if (ribbon && !introStill && !readyOnce) {
        c.group.scale.y = 0.001
        rising.push({ g: c.group, t0: performance.now() })
      }
      for (const x of c.lifeCull) x.off = !extrasOn
      prepareProps(c.group)
      applyAniso(c.group)
      relist()
      // New saddles or peaks on our road: the signs again (a handful, built in a few ms)
      let added = false
      for (const p of c.roadPeaks) {
        const key = `${p.name}:${Math.round(p.s / 100)}`
        if (roadPeaks.has(key)) continue
        roadPeaks.set(key, { s: p.s, name: p.name, ele: p.ele, kind: p.kind })
        added = true
      }
      if (added) rebuildSigns()
      if (opts.extras && c.lateExtras && (extrasCame || extrasCover(opts.extras, c.range.s1))) {
        c.lateExtras()
        c.lateExtras = undefined
        applyShadows(c.group)
      }
      noteClearance()
    },
    onFree: (c) => {
      // (a stale chunk after a swap is freed once its rebuild already took its place)
      if (live.get(c.k) === c) {
        live.delete(c.k)
        meadow.set(c.k)
      }
      relist()
    },
    onFar: (layer) => {
      farLayer?.dispose()
      farLayer = layer
      scene.add(layer.group)
      applyShadows(layer.group)
    },
    onProgress: (p) => { if (!readyOnce) opts.onLoad?.(p) },
  })

  // ---------- sky, sun, clouds ----------
  const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const sky = makeSky(sunDir, L, resolution.integrated)
  const polar = !!opts.openWorld && ['lapland','siljan','lyngen'].includes(opts.openWorld.world.def.id)
  const air = rideAir(scene, sky.material as THREE.ShaderMaterial, reducedMotion, polar, !!opts.openWorld)
  if (polar) polarWater(waterMat, sky.material as THREE.ShaderMaterial)
  let adaptation = 0
  const shafts = opts.openWorld ? livingLight(scene,sunDir) : undefined
  own(sky.geometry)
  own(sky.material as THREE.Material)
  scene.add(sky)
  const glow = makeSunGlow(L)
  own(glow.material)
  scene.add(glow)
  // Big faceted cumulus (sky-clouds.ts): lit tops, flat cool undersides, a few big ones ahead (those over the rider's stretch)
  // A new world starts on the default breeze (setWind and real weather change it)
  WIND_UNIFORMS.windDir.value.copy(WIND_DIR).normalize()
  WIND_UNIFORMS.windK.value = 1
  WATER_UNIFORMS.flow.value.copy(WIND_UNIFORMS.windDir.value)
  // Review (?w3dwind=<toward degrees from north, clockwise>,<strength>): a set wind
  {
    const w = new URLSearchParams(window.location.search).get('w3dwind')?.split(',').map(Number)
    if (w && w.length === 2 && w.every(Number.isFinite)) {
      const a = (w[0] * Math.PI) / 180
      WIND_UNIFORMS.windDir.value.set(Math.sin(a), -Math.cos(a))
      WATER_UNIFORMS.flow.value.copy(WIND_UNIFORMS.windDir.value)
      WIND_UNIFORMS.windK.value = Math.max(0, Math.min(3, w[1]))
    }
  }
  let cloudX = 0
  let cloudZ = 0
  const cover = stageSky ? stageSky.cover : skyInfo ? cloudCover(skyInfo, monthForPick(season, skyAt[1]), season) : 1
  const clouds = makeClouds(track, toon, cover, det.tier === 'epic', opts.openWorld || detailedRide ? 'cumulus' : false, true)
  // The shade of the clouds overhead follows the same cover (a near-empty desert sky casts little);
  // real weather sets it from its cloud cover, none under a sky with no sun to cast it
  const applyWeatherShade = () => {
    // The fair-weather cumulus only under a fair sky (no extra cloud on an overcast or rainy day)
    const fair = !weather || weather.sky === 'clear' || weather.sky === 'partly'
    clouds.setFair(fair)
    if (opts.scenic) air.setVeil(stageSky && fair ? stageSky.veil : .15)
    CLOUD_SHADOW.csCover.value = !weather ? 0.6 * cover : weather.sky === 'clear' || weather.sky === 'partly' ? Math.min(0.9, weather.cloud) : 0
  }
  applyWeatherShade()
  const layerBanks = detailedRide ? lightCumulus(clouds) : undefined
  own(clouds.geometry)
  own(clouds.material as THREE.Material)
  // Opaque foreground and terrain already have depth by this point.
  // Leave the far sky (.25) and transparent weather in their own passes.
  clouds.renderOrder = 0.22
  scene.add(clouds)
  // Distant landmarks on the skyline (skyline.ts): Ventoux's mast, the Pic du Midi, the Eiffel Tower...
  const skyline = makeSkyline(landscape ? [] : skylineFor(points), route.proj, track.baseAlt, toon, (x, z) => tvTerrainY(x, z))
  scene.add(skyline.group)
  // The opening's route ribbon (intro-scene.ts), out of the scene once the swoop is over
  const ribbon = introOn ? buildRouteRibbon(track) : null
  if (ribbon) scene.add(ribbon.group)
  const veil = introOn ? buildGroundVeil(track, new THREE.Color(L.fog).lerp(new THREE.Color(L.hemiGround), 0.45)) : null
  if (veil) scene.add(veil.mesh)
  // Light falling snow, winter only (snowfall.ts)
  const snow = makeSnowfall()
  own(snow.geometry)
  own(snow.material as THREE.Material)
  scene.add(snow)

  // ---------- rider ----------
  const stroke = new PedalStroke()
  const gestures = (opts.openWorld || broadcast) && !reducedMotion ? new RiderMotion() : undefined
  const aimLamp = (mount: THREE.Vector3, forward: THREE.Vector3) => bikeLampPose(rider, mount, forward)
  const rider: Rider = makeRider(toon, gd.hiPolyRiders ? 2.5 : 1, opts.riderKit, broadcast ? 'player' : undefined)
  scene.add(rider.group)
  const dossard = stageSky ? playerDossard(rider.group) : undefined
  const riderInk = prepareRiderShadows(rider.group, detailedRide)
  // The ghost riders: one draw each, no shadow (ghost-scene.ts)
  const ghosts = buildGhosts(scene, track, sunDir, renderer.getPixelRatio())
  let ghostProvider: GhostProvider | null = null
  // Race mode: the peloton, instanced (ghost-scene.ts buildRacers)
  const finishRoad = landscape && 'finishRoad' in landscape ? landscape.finishRoad : undefined
  const racers = buildRacers(scene, track, toon, 60, gd.hiPolyRiders, det.tier === 'low' ? 4 : undefined, opts.riderKit, landscape?.pavement, sun.shadow.getFrustum(), camera, casters, finishRoad)
  let racerProvider: RacerProvider | null = null
  // ...and its props (race-props-scene.ts). Review: ?w3dprops=moto rides the moto with a sample slate
  const raceGround = landscape && 'groundY' in landscape ? landscape.groundY : groundY
  const raceProps = buildRaceProps(
    scene, track, toon, raceGround, gd.hiPolyRiders ? 2.5 : 1, stageSky?.flags,
    stageSky ? (texture) => renderer.initTexture(texture) : undefined,
    landscape && 'stands' in landscape ? landscape.stands : undefined,
    (stand) => {
      // Collect these late batches before the camera pages are submitted.
      world.add(stand)
      applyShadows(stand)
      stand.traverse(trackDraw)
    },
    opts.riderKit,
  )
  let racePropsProvider: RacePropsProvider | null = null
  // A time trial (tt-scene.ts): the start ramp and house, the clock, the following car; the
  // racers and our rider on TT bikes.
  const ttScene = buildTT(scene, track, toon)
  let ttNow: TTProp | null = null
  const ttRacers: RacerPosition[] = []
  const reviewPropsParam = new URLSearchParams(window.location.search).get('w3dprops')
  const reviewMoto = reviewPropsParam === 'moto' || reviewPropsParam === 'moto-stopped' || reviewPropsParam === 'finish' || reviewPropsParam === 'podium' || reviewPropsParam === 'lines'
  const jerseyParam = new URLSearchParams(window.location.search).get('w3djersey')
  const reviewJersey = jerseyParam === 'yellow' || jerseyParam === 'green' || jerseyParam === 'polka' || jerseyParam === 'white' ? jerseyParam : null
  const reviewLinesAt = reviewPropsParam === 'lines' ? Math.max(0, Math.min(track.total - 1, opts.startM ?? 0)) : null
  const reviewFinishM = reviewPropsParam === 'finish' || reviewPropsParam === 'podium' ? Math.max(0, Math.min(track.total - 1, opts.startM ?? 0)) + 150 : undefined
  // Review: ?w3dprops=tt puts the start ramp under the rider (3 on the clock, three riders
  // waiting); tt-car: riding 300 m past it, the following car behind and a time check 60 m ahead.
  // Anchored where the rider is (the review tool seeks), moved when the rider jumps
  const reviewTTOn = reviewPropsParam === 'tt' || reviewPropsParam === 'tt-car'
  let reviewTTAt = NaN
  /** The review time trial as race props (no moto, the finish at the route's end): the check gantries come with them */
  const reviewTTProps = (sNow: number): RaceProps => ({ moto: null, finishM: track.total, flammeRougeM: Math.max(0, track.total - 1000), lines: [], podium: null, userJersey: null, tt: reviewTT(sNow) })
  const reviewTT = (sNow: number): TTProp | null => {
    if (!reviewTTOn) return null
    if (!(Math.abs(sNow - reviewTTAt) < 30)) reviewTTAt = sNow
    const riding = reviewPropsParam === 'tt-car'
    return {
      rampM: riding ? Math.max(0, reviewTTAt - 300) : reviewTTAt,
      countdown: riding ? null : 3,
      checkpoints: [{ n: 1, atM: reviewTTAt + (riding ? 60 : 300) }],
      car: riding ? { distanceM: Math.max(0, sNow - 12), lane: 2.4 } : null,
      waiting: [11, 12, 13],
      waitingKits: ['#d0102a', '#1f9e5a', '#f2b705'],
    }
  }
  /** The podium view: a slow turn around it (none under reduced motion), the free-look drag on top */
  let lastSdt = 0
  // Cyclists on our road and cars on the live chunks' side roads
  const startS = Math.max(0, Math.min(track.total - 1, opts.startM ?? 0))
  // The opening's frame (the big climb) and its preview relief (intro-relief.ts): a few z10 tiles,
  // asked now, one coarse mesh the chunks rise through; out of the scene after the swoop
  const introFr = ribbon ? introFrame(track, startS) : null
  let relief: IntroRelief | null = null
  let reliefIn = 0
  let introOver = false
  const reliefCtrl = new AbortController()
  if (introFr) {
    // The place's colours on it (biome look, its rock and snow line, WorldCover when it has landed)
    const reliefTint = (x: number, z: number) => {
      const lk = lookAt(x, z)
      const c = cellAt(x, z)
      return { low: lk.grass.low, high: lk.grass.high, forest: lk.canopy.conifer[0] ?? lk.canopy.broad[0] ?? lk.grass.floor, rock: c.rock?.rock ?? lk.ground.rock, snowLineM: lk.snowLineM, cover: opts.landcover?.landcoverAt(x, z) ?? 0 }
    }
    void buildIntroRelief(tiles, route.proj, introFr.box, track.baseAlt, sunDir, season, reliefCtrl.signal, reliefTint).then((r) => {
      if (!r) return
      if (reliefCtrl.signal.aborted || introOver) {
        r.dispose()
        return
      }
      relief = r
      reliefIn = performance.now()
      scene.add(r.mesh)
    })
  }
  const dropRelief = () => {
    introOver = true
    if (!relief) return
    scene.remove(relief.mesh)
    relief.dispose()
    relief = null
  }
  const traffic = buildTraffic({ track, index: route.index, geo: gd, own, toon, scene }, [], season, startS, landscape?.pavement,
    opts.openWorld ? s => {
      const p = trackAt(track,s)
      const w = opts.openWorld!
      const near = w.world.roadNear(p.x+w.origin.x,p.z+w.origin.z)
      return w.world.roads.get(near.id)?.def.half ?? 3.2
    } : undefined)
  // Now and then a train on a long line (1 at a time on Low and Medium, 2 on High, 3 on Ultra)
  const trains = buildTrains(scene, toon, own, Math.max(1, Math.min(3, Math.round(gd.lifeDensity))), new URLSearchParams(window.location.search).get('w3dtrain') === 'near', new URLSearchParams(window.location.search).get('w3dtrain') === 'closed')

  const isRiderPart = (o: THREE.Object3D) => {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === rider.group) return true
    return false
  }
  function trackDraw(o: THREE.Object3D) {
    if (o instanceof THREE.InstancedMesh) draws.track(o)
  }
  world.traverse(trackDraw)
  function applyShadows(root: THREE.Object3D = scene) {
    // Keep directional sun shadows active even if QualityGovernor steps post down
    const on = true
    const allCasters = det.shadowCasters === 'all' || (typeof window !== 'undefined' && !('ontouchstart' in window))
    sun.castShadow = on
    root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      if (o === sky || o === (glow as unknown)) return
      o.receiveShadow = on
      // Touch phones on low detail: only the rider casts
      o.castShadow = on && !!o.userData.caster && (allCasters || isRiderPart(o))
      shadows.prepare(o)
      cloudCoverage.prepare(o.material)
      lighting.prepare(o.material)
    })
  }
  // Anisotropic filtering on every material texture by detail level (capped by the GPU)
  function applyAniso(root: THREE.Object3D = scene) {
    const a = Math.max(1, Math.min(det.anisotropy, renderer.capabilities.getMaxAnisotropy()))
    root.traverse((o) => {
      const ms = (o as THREE.Mesh).material
      for (const m of Array.isArray(ms) ? ms : ms ? [ms] : []) {
        const v = (m as THREE.MeshBasicMaterial).map
        if (v && v.anisotropy !== a) {
          v.anisotropy = a
          v.needsUpdate = true
        }
      }
    })
  }
  applyShadows()
  // Compile the actual off-camera variants with the ride's lights, shadows
  // and colour target. Later tiles go through prepareProps once on arrival.
  // Never walk the full landscape in the animation loop.
  if (renderer.extensions.has('KHR_parallel_shader_compile')) {
    shaderWarm = new ShaderWarm(renderer, scene, camera, () => post.sceneTarget())
    // The glow belongs to the scene, outside the terrain group. It can
    // stay behind the camera until a bend brings the sun into view.
    const samples = landscape && 'shaderSamples' in landscape ? landscape.shaderSamples() : []
    const banners = stageSky ? raceProps.shaderSamples() : []
    shaderWarm.warm(landscape ? scene : world, [glow, ...samples, ...banners, ...draws.shaderSamples()])
    shadows.warmOpening(scene, (casters) => {
      const target = sun.shadow.map
      const depthWarm = new ShaderWarm(renderer, scene, camera, () =>
        target instanceof THREE.WebGLRenderTarget ? target : post.sceneTarget(),
      )
      depthWarm.warm(new THREE.Group(), casters)
    })
  }
  renderer.info.autoReset = false

  // ---------- the season: one repaint pass over everything coloured by the table ----------
  const mid = Math.floor(track.n / 2)
  const paintGlobal = () => {
    const midLook = lookAt(track.x[mid], track.z[mid])
    SNOW_UNIFORMS.snowY.value = midLook.snowLineM - track.baseAlt
    // The side roads' shoulders in the biome's verge colour (red laterite in the tropics)
    ROAD_PAINT.shoulder.value.copy(SHOULDER)
    if (midLook.verge) ROAD_PAINT.shoulder.value.lerp(col(midLook.verge), 0.8)
    // Gravel and dirt tracks: their crown grass and frayed edges in the biome's grass and verge
    const uk = unpavedFactors(midLook)
    ROAD_PAINT.grassK.value.set(1, 1, 1)
    ROAD_PAINT.edgeK.value.set(1, 1, 1)
    if (uk) {
      ROAD_PAINT.grassK.value.copy(uk.grass)
      ROAD_PAINT.edgeK.value.copy(uk.edge)
    }
    LIFE_UNIFORMS.lifeSeason.value = SEASON_BIT[season]
    traffic.setSeason(season)
  }
  // Keep the living world independent of the post-processing tier.
  let extrasOn = true
  const roadClosed = () => raceRoadClosed(opts.raceRoad, racerProvider, racePropsProvider, reviewMoto || reviewTTOn)
  let trafficVisible: boolean | undefined
  function syncTraffic(closed: boolean) {
    const visible = extrasOn && !closed
    if (visible !== trafficVisible) {
      trafficVisible = visible
      traffic.setVisible(visible)
    }
    traffic.setCyclists(visible && !racerProvider)
  }
  syncTraffic(roadClosed())
  const setExtras = (on: boolean) => {
    extrasOn = on
    for (const c of lifeList) c.off = !on
    syncTraffic(roadClosed())
    trains.setVisible(on)
  }
  // Review A/B (?w3dlife=0): the world without its living extras
  if (new URLSearchParams(window.location.search).get('w3dlife') === '0') setExtras(false)
  /** A light (time of day crossed with the season) into the sun, sky light, fog, haze, rim, sky dome and grade */
  const applyLight = (l: Light) => {
    hemi.color.copy(l.hemiSky)
    hemi.groundColor.copy(l.hemiGround)
    hemi.intensity = l.hemiI * Math.PI
    sun.color.copy(l.sun)
    sun.intensity = l.sunI * Math.PI
    aimSun(l)
    FX.hFog.value.x = l.haze
    FX.rimColor.value.copy(l.rim)
    FX.rimAmt.value = l.rimAmt
    setFxLightTints(l)
    renderer.setClearColor(l.fog)
    ;(scene.fog as THREE.Fog).color.copy(l.fog)
    const su = (sky.material as THREE.ShaderMaterial).uniforms
    su.top.value.copy(l.top)
    su.mid.value.copy(l.mid)
    su.bot.value.copy(l.bot)
    su.ramp.value.set(...skyRamp(l.el))
    // Crisp sunlit cast shadows by day, soft at dawn and dusk; never black
    sun.shadow.intensity = 0.76 + 0.14 * smoothstep(15, 35, l.el)
    su.sunCol.value.copy(new THREE.Color('#fff1d0').lerp(l.sun, 0.3))
    glow.material.color.copy(l.sun).multiplyScalar(0.55)
    setWaterLight(waterMat, l)
    post.setLight(l)
    glowFor(l)
    atmoFor(l)
  }
  // The air (atmosphere.ts): valley fog on humid autumn and winter mornings, filling the route's
  // valleys 160 m deep from its lowest road; heat shimmer over hot deserts by day on Epic
  const airInfo = skyInfo ?? biomeAt(skyAt[0], skyAt[1], track.baseAlt)
  // The fog deck now (atmoFor), for the sea of cloud drawn on its top (Medium and up)
  let deckAmt = 0
  let deckTop = -1e6
  const inv = inversionDeck(skyAt[0], skyAt[1])
  const cloudSea = makeCloudSea(!!inv)
  scene.add(cloudSea.mesh)
  let roadTarget = roadWetness(weather, true)
  ROAD_UNIFORMS.wet.value = roadTarget
  const atmoFor = (l: Light) => {
    const part = typeof lightSpec === 'string' ? lightSpec : lightSpec.from
    const fog = weather && weather.sky !== 'partly' ? 0 : valleyFogAmount(season, part, l.el, airInfo.dryness, airInfo.biome)
    // The deck: autumn valley fog, or the Canaries' standing trade-wind sea of cloud (fair skies)
    const fair = !weather || weather.sky === 'clear' || weather.sky === 'partly'
    deckAmt = inv && fair ? Math.max(fog * 0.92, inv.amt) : fog * 0.92
    deckTop = inv && fair && inv.amt >= fog * 0.92 ? (opts.openWorld?.world.def.id === 'canaries' ? ISLAND_CLOUD_M : inv.topAbsM) - track.baseAlt : minY + 40 + 160
    post.setValleyFog(deckAmt, deckTop)
    // Its top as a billowing sea from above (cloud-sea.ts), lit by this light
    CLOUD_SEA.csLit.value.setRGB(0.95, 0.95, 0.97).lerp(l.sun, 0.25)
    CLOUD_SEA.csShade.value.copy(l.hemiSky).lerp(l.fog, 0.4).multiplyScalar(0.92)
    CLOUD_SEA.csSun.value.copy(sunDir)
    // Low cloud on oceanic and boreal hills under a grey sky (the tops in cloud)
    const mist = mistDeck(airInfo.biome, weather?.sky ?? null, maxY - minY)
    post.setMistDeck(mist.amt, minY + mist.baseAboveM)
    post.setHeat(det.tier === 'epic' ? heatShimmer(airInfo.biome, l.el, season) : 0)
    // Wet roads after live rain: darker asphalt mirroring the sky (road-material.ts)
    roadTarget = roadWetness(weather, true)
    // Snow falls when it snows (a live or picked Snow, any season), else in the winter look
    SNOWFALL.snowing.value = snowFalling(weather, opts.scenic === 'outback' ? 'summer' : season) ? 1 : 0
    ROAD_UNIFORMS.wetSky.value.copy(l.mid).lerp(l.bot, 0.5)
    // Water mirrors the world from High up (post.ts); Low and Medium keep the sky reflection only
    post.setReflections(det.tier === 'high' || det.tier === 'ultra' || det.tier === 'epic')
  }
  atmoFor(L)
  const paintAll = () => {
    paintGlobal()
    for (const c of live.values()) for (const r of c.repaints) r()
    farLayer?.repaint()
    landscape?.repaint(season)
  }
  paintGlobal()
  // The satellite answer lands (usually before the first chunk): the ground repaints once with it
  let gone = false
  // Corridor answers still to land and repaint (review shots wait for them: settled())
  let gridsPending = 0
  const whenLanded = (ready: Promise<boolean>, then: (ok: boolean) => void) => {
    gridsPending++
    void ready.then((ok) => { if (!gone) then(ok) }).finally(() => { gridsPending-- })
  }
  // The distant cities' data came after the far layer was built: build it again, the blocks rising
  // out of the ground if the world is already on screen
  if (env.city && opts.builtUp) {
    whenLanded(opts.builtUp.ready, (ok) => {
      if (!ok) return
      if (readyOnce && !reducedMotion) {
        cityRise.value = 0
        cityRising = true
      }
      stream.refreshFar()
    })
  }
  // The crop answer lands after the first chunks: their farmland repaints with it
  if (cropsOn && opts.crops) whenLanded(opts.crops.ready, (ok) => { if (ok) paintAll() })
  if (tintSrc) {
    whenLanded(tintSrc.ready, (ok) => {
      const grid = ok ? tintSrc.grid() : null
      if (!grid) return
      satRef = satReference(grid)
      if (satRef) paintAll()
    })
  }
  // A new season or time of day re-grades over 1.2 s from wherever the light is now
  const lightName = () => `${season} ${typeof lightSpec === 'string' ? lightSpec : 'auto'}`
  let lightFrom = L
  let lightTo = L
  let lightNow = L
  let lightK = 1
  canvas.dataset.light = lightName()
  const retarget = () => {
    lightFrom = lightNow
    lightTo = lightOf(lightSpec, season)
    lightK = 0
  }
  const stepLight = (sec: number) => {
    if (lightK >= 1) return
    lightK = Math.min(1, lightK + sec / 1.2)
    lightNow = mixLight(lightFrom, lightTo, smoothstep(0, 1, lightK))
    applyLight(lightNow)
    if (lightK >= 1) canvas.dataset.light = lightName()
  }
  const sunDirView = new THREE.Vector3()
  const camFwd = new THREE.Vector3()

  // ---------- fly loop ----------
  let fly: FlyoverRoute | null = prepareFlyoverRoute(points.filter((p) => p.distance - points[0].distance <= track.total + 50) as RoutePoint[])
  const state = { s: startS, v: 4, power: DEFAULT_POWER_W, rider: DEFAULT_SPEED_RIDER, k: 1, cam: 'chase' as CameraMode, paused: !!opts.paused, crank: 0, wheel: 0, standK: 0, lean: 0, finished: false }
  const camPos = new THREE.Vector3()
  const camLook = new THREE.Vector3()
  const want = new THREE.Vector3()
  const wantLook = new THREE.Vector3()
  let camInit = false
  const previousSubject = new THREE.Vector3()
  let closeLastFrame = false
  // Free look (lib/world3d/camera-look.ts): an offset on top of the normal view
  let look = idleLook()
  const lookPos = new THREE.Vector3()
  const lookTarget = new THREE.Vector3()
  const shadowLook = new THREE.Vector3()
  const shadowCentre = new THREE.Vector3()
  const lastShadow = new THREE.Vector3(Infinity,0,0)
  const lastSun = new THREE.Vector3()
  let reuseShadow = false
  let dawnSeconds = 0
  /** Review aid: a fixed camera (world3d-review.ts) */
  const review = { cam: null as { pos: THREE.Vector3; look: THREE.Vector3 } | null }
  // TV cameras while riding (tv-camera.ts): the helicopter, drone, roadside and moto shots
  let galleryS: Array<{ s0: number; s1: number }> | null = null
  /** The terrain anywhere the world has heights: a live chunk, the near DEM, the far layer's, the horizon ring's */
  const tvTerrainY = (x: number, z: number): number | null => {
    const o = route.owners.ownerAt(x, z)
    const h = (o >= 0 ? live.get(o)?.grid?.heightAt(x, z) : null) ?? null
    return h ?? tiles.demAt(x, z) ?? tiles.farDemAt(x, z) ?? tiles.horizonDemAt(x, z)
  }
  /**
   * The far layer's mesh height at (x, z) as drawn (world-stream.ts buildFarLayer: the z10 DEM on a
   * grid of farStep, two triangles a cell split b-c), not sunk: its coarse triangles stand well over
   * the DEM on concave ground, and a long lens notices. Null off its tiles
   */
  const farGridM = farStep(gd.terrainDensity)
  const farMeshY = (x: number, z: number): number | null => {
    const i = Math.floor(x / farGridM)
    const j = Math.floor(z / farGridM)
    const fx = x / farGridM - i
    const fz = z / farGridM - j
    const at = (di: number, dj: number) => tiles.farDemAt((i + di) * farGridM, (j + dj) * farGridM)
    const hb = at(1, 0)
    const hc = at(0, 1)
    if (hb === null || hc === null) return null
    if (fx + fz <= 1) {
      const ha = at(0, 0)
      return ha === null ? null : ha + (hb - ha) * fx + (hc - ha) * fz
    }
    const hd = at(1, 1)
    return hd === null ? null : hd + (hc - hd) * (1 - fx) + (hb - hd) * (1 - fz)
  }
  /**
   * The highest drawn ground at (x, z), for the helicopters' clearance and sight lines: every live
   * chunk's mesh (grown ground overlaps), and off them the far layer, whose coarse triangles can
   * stand over the fine DEM (the higher of the two)
   */
  const tvSightY = (x: number, z: number): number => {
    let h: number | null = null
    for (const q of live.values()) {
      const g = q.grid?.heightAt(x, z) ?? null
      if (g !== null && (h === null || g > h)) h = g
    }
    if (h !== null) return h
    const a = tiles.demAt(x, z)
    const b = farMeshY(x, z)
    if (a !== null || b !== null) return Math.max(a ?? -Infinity, b ?? -Infinity)
    return groundY(x, z)
  }
  const drawDuel = createDuelView(track, renderer, scene, direct.draw)
  const tv = createTvCamera({
    track,
    fly,
    summits: route.summits,
    stretches,
    townS: () => entries.map((e) => e.s),
    // Avalanche galleries over our road (OSM extras): their ends matched to the route once the extras are in
    galleries: () => {
      if (galleryS) return galleryS
      if (!opts.extras || !extrasCame) return []
      galleryS = []
      for (const g of opts.extras.ofKind('avalanche_gallery')) {
        const ss = (g.line ?? (g.point ? [g.point] : [])).map(([x, z]) => route.index.nearest(x, z, 25)).filter((n) => n.i >= 0).map((n) => track.s[n.i])
        if (ss.length) galleryS.push({ s0: Math.min(...ss) - 20, s1: Math.max(...ss) + 20 })
      }
      return galleryS
    },
    // Off the corridor (a helicopter over the far layer) the ground is the far layer's, not the road's height
    groundY: tvSightY,
    liveHeight: (x, z) => {
      const o = route.owners.ownerAt(x, z)
      return (o >= 0 ? live.get(o)?.grid?.heightAt(x, z) : null) ?? null
    },
    terrainY: tvTerrainY,
    // The far layer is drawn wherever its z10 DEM is in (world-stream.ts buildFarLayer, 15 km round the live chunks)
    shownAt: (x, z) => {
      const o = route.owners.ownerAt(x, z)
      return ((o >= 0 ? live.get(o)?.grid?.heightAt(x, z) : null) ?? null) !== null || tiles.farDemAt(x, z) !== null
    },
    clearFraction,
    waterAt: (x, z) => water.levelAt(x, z) !== null,
    laneSide,
    canvas,
  }, opts.tv ?? DEFAULT_TV_PICK, opts.tvAlways)
  let tvOn = false
  const peloton = new PelotonSight()
  let playerLane = RIDER_LANE_M
  let tvRacers: readonly RacerPosition[] | null = null

  // The side traffic keeps to (biomeAt's country), checked every few seconds as the rider goes
  // (the climate window lands after the world opens). Review: ?w3dside=left|right
  const sideParam = new URLSearchParams(window.location.search).get('w3dside')
  let sideCheck = 0
  const checkSide = () => {
    if (sideParam === 'left' || sideParam === 'right') return setDrivingSide(sideParam)
    const [lng, lat] = route.proj.toLngLat(rider.group.position.x, rider.group.position.z)
    setDrivingSide(opts.openWorld ? (['japan', 'dales', 'outback', 'bali', 'newzealand', 'scotland', 'nepal', 'cape', 'marches'].includes(opts.openWorld.world.def.id) ? 'left' : 'right') : opts.scenic ? (opts.scenic === 'outback' || scenicRegion === 'dales' ? 'left' : 'right')
      : biomeAt(lng, lat, track.baseAlt + rider.group.position.y).drivingSide)
  }
  // At a chunk seam one wheel can be on the next mesh. Reject other
  // levels of a crossing and retain the profile fallback on merged legs.
  const riddenDeck = (x: number, z: number, y: number) => {
    const k = chunkAt(route.ranges, state.s)
    const here = live.get(k)?.pavement?.(x, z, y)
    if (here !== undefined && Math.abs(here - y) < .24) return here
    for (const adjacent of [k - 1, k + 1]) {
      const h = live.get(adjacent)?.pavement?.(x, z, y)
      if (h !== undefined && Math.abs(h - y) < .24) return h
    }
  }
  const finishContact = landscape?.pavement && wheelContact.bind(null, landscape.pavement)
  function coastOnRoad(travel: number) {
    const lane = bendLane(track, state.s, RIDER_LANE_M * laneSide())
    const at = racerPose(track, state.s + travel, lane * laneSide(), finishContact, finishRoad)
    rider.group.position.set(at.x, at.y, at.z)
    rider.group.rotation.set(rider.group.rotation.x, at.yaw, at.pitch, 'YZX')
  }

  function placeRider(dt = 0) {
    const p = trackAt(track, state.s)
    const [tx, tz] = tangentAt(track, state.s, 4)
    // Ride on the right of the road (the left where traffic keeps left)
    const lane = bendLane(track, state.s, RIDER_LANE_M * laneSide())
    playerLane = lane * laneSide()
    // A time trial: up on the start ramp's deck, then down its slope
    const lift = ttNow ? rampLift(state.s, ttNow.rampM) : 0
    const slope = ttNow ? rampSlope(state.s, ttNow.rampM) : 0
    rider.setTT(!!ttNow)
    let wantLean = 0
    if (!state.paused && state.v > 1) {
      const [ax, az] = tangentAt(track, state.s - 6, 4)
      const [bx, bz] = tangentAt(track, state.s + 6, 4)
      const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / 12
      wantLean = Math.max(-0.42, Math.min(0.42, Math.atan((state.v * state.v * turn) / 9.81)))
    }
    if (dt > 0) state.lean += (wantLean - state.lean) * Math.min(1, dt * 6)
    else state.lean = wantLean
    stroke.lean = state.lean
    const sway = !reducedMotion && !ttNow ? stroke.rock(state.crank) : 0
    const pitch = slope !== 0 ? Math.atan(gradeAt(track, state.s) + slope) : visualPitchAt(track, state.s)
    const x = p.x - tz * lane
    const z = p.z + tx * lane
    const pavement = landscape ? landscape.pavement : riddenDeck
    const tyres = pavement && !lift && !slope ? wheelContact(pavement, x, z, tx, tz, p.y, pitch) : undefined
    const riderY = tyres?.y ?? riderSurfaceY(track, state.s, pitch) + lift
    rider.group.position.set(x, riderY, z)
    rider.group.rotation.set(state.lean + sway, Math.atan2(-tz, tx), tyres?.pitch ?? pitch, 'YZX')
    rider.pose(state.crank, state.wheel, state.standK, gestures, state.v, reducedMotion ? undefined : stroke, reducedMotion ? undefined : raceProps.coast, finishRoad ? coastOnRoad : undefined)
    if (landscape && 'aimLamp' in landscape) landscape.aimLamp(aimLamp)
  }

  /**
   * A time trial's racers: up the ramp's deck and down its slope at their start, and the next
   * few riders waiting (the next one off on the deck behind the line, then on the verge beside it)
   */
  function ttRacersOf(list: readonly RacerPosition[] | null, tt: TTProp): RacerPosition[] {
    ttRacers.length = 0
    for (const r of list ?? []) {
      const lift = onRampLane(r.lane) ? rampLift(r.distanceM, tt.rampM) : 0
      ttRacers.push(lift > 0 ? { ...r, lift, pitch: Math.atan(gradeAt(track, Math.max(0, Math.min(track.total, r.distanceM))) + rampSlope(r.distanceM, tt.rampM)) } : r)
    }
    tt.waiting.slice(0, 4).forEach((id, i) => {
      const colour = tt.waitingKits?.[i] ?? '#888888'
      if (i === 0) ttRacers.push({ ...tt.waitingAppearance?.[i], id, distanceM: tt.rampM - 2.6, lane: RIDER_LANE_M, colour, lift: RAMP.h, still: true })
      else ttRacers.push({ ...tt.waitingAppearance?.[i], id, distanceM: tt.rampM - 1.2 - 1.9 * i, lane: RIDER_LANE_M + RAMP.half + 0.9, colour, still: true })
    })
    return ttRacers
  }

  function clearFraction(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    let f = 1
    for (const c of live.values()) f = Math.min(f, c.occluders.clearFraction(ax, ay, az, bx, by, bz))
    return f
  }

  function updateCamera(dt: number) {
    const R = rider.group.position
    const chaseSlope = racePropsProvider && tvRacers && !ttNow && !state.finished
      ? reducedMotion ? .34 : peloton.step(tvRacers, state.s, playerLane, dt)
      : 0
    const inTunnel = stretchAt(stretches, state.s, 'tunnel', 8) !== null
    const framing = state.cam === 'chase' && !inTunnel && landscape && 'chaseFrame' in landscape
      ? landscape.chaseFrame(state.s) : undefined
    const close = broadcast && state.cam === 'chase' && !inTunnel && !ttNow && camera.aspect > 1.2
    const grade = gradeAt(track, state.s)
    if (state.cam === 'chase' || inTunnel) {
      const [tx, tz] = tangentAt(track, state.s + (reducedMotion || inTunnel ? 4 : previewDistance(state.v, state.lean)), 10)
      const gr = Math.max(0, grade)
      const boom = close ? CLOSE_CHASE.back : opts.openWorld ? CHASE_BACK_M + .71 : CHASE_BACK_M + (framing?.back ?? 0)
      want.set(R.x - tx * boom, R.y + CHASE_UP_M + (opts.openWorld ? .46 : 0) + (stageSky ? -grade * boom : gr * 6) + (reducedMotion || inTunnel ? 0 : surfaceMotion(surface.idAt(state.s), state.s, state.v)), R.z - tz * boom)
      if (framing) {
        want.x -= tz * framing.side
        want.z += tx * framing.side
        want.y += framing.up
      }
      if (close) {
        // Offset the chase slightly to the right so the riders ahead remain visible.
        want.x -= tz * CLOSE_CHASE.right
        want.z += tx * CLOSE_CHASE.right
        want.y = R.y + (coastal ? 1.94 : sakura ? CLOSE_CHASE.up : fjord ? 1.78 : vignoble ? 1.67 : redCentre ? 1.59 : gardena ? 1.47 : opts.openWorld ? 1.66 : 1.20) - gr * boom
      }
    } else {
      // Drone: the flyover's smoothed bearing (1.5 km window), high behind the rider
      let dx: number
      let dz: number
      if (fly) {
        const b = (bearingAt(fly, state.s) * Math.PI) / 180
        dx = Math.sin(b)
        dz = -Math.cos(b)
      } else [dx, dz] = tangentAt(track, state.s, 60)
      want.set(R.x - dx * 120 - dz * 30, R.y + 75, R.z - dz * 120 + dx * 30)
      wantLook.set(R.x + dx * 60, R.y, R.z + dz * 60)
    }
    if (inTunnel) {
      // Inside the tube: under its vault, never up through the hill
      want.y = Math.min(want.y, R.y + 3.6)
    } else {
      const gy = groundY(want.x, want.z) + (close ? CLOSE_CHASE.clearance : 1.8)
      if (want.y < gy) want.y = gy
    }
    const k = camInit ? 1 - Math.exp(-dt * 3.2) : 1
    // Damp the boom's change of direction, not forward travel. Smoothing
    // world positions alone adds speed-dependent distance to the chase.
    if (close && closeLastFrame && camInit) camPos.sub(previousSubject).add(R)
    if (close) previousSubject.copy(R)
    closeLastFrame = close
    camInit = true
    camPos.lerp(want, k)
    // Never inside a house or a tree crown: the boom shortens to the first occluder between
    // the rider and the camera (after the smoothing, so the camera never drifts through one).
    // Chase only: the drone flies high over roofs and crowns
    if (!inTunnel && state.cam === 'chase') {
      if (chaseSlope) {
        const reach = Math.min(10, Math.hypot(camPos.x - R.x, camPos.z - R.z))
        camPos.y = Math.max(camPos.y, R.y + 1.34 + (chaseSlope - grade) * reach)
      }
      const hy = R.y + 1.2
      const f = clearFraction(R.x, hy, R.z, camPos.x, camPos.y, camPos.z)
      if (f < 1) camPos.set(R.x + (camPos.x - R.x) * f, hy + (camPos.y - hy) * f, R.z + (camPos.z - R.z) * f)
    }
    const extra = reducedMotion || inTunnel ? 0 : descentFov(state.v, grade)
    let fov = close ? CLOSE_CHASE.fov : state.cam === 'chase' || inTunnel ? chaseFov(state.v) + extra : 58 + Math.max(0, Math.min(1, (state.v * 3.6 - 20) / 25)) * 8
    if (close) {
      // Keep the rear tyre in frame even as the spring stretches at speed.
      const distance = Math.hypot(R.x - camPos.x, R.z - camPos.z)
      camLook.set(R.x, R.y + chaseAimHeight(distance), R.z)
    } else if (state.cam === 'chase' || inTunnel) aimChase(camPos, R, fov, camLook)
    else camLook.lerp(wantLook, k)
    if (framing) {
      // Pan relative to the damped rider direction, before the free-look orbit.
      const dx = camLook.x - camPos.x, dz = camLook.z - camPos.z
      const yaw = framing.yaw * Math.min(1, camera.aspect / 1.55)
      camLook.x = camPos.x + dx * Math.cos(yaw) - dz * Math.sin(yaw)
      camLook.z = camPos.z + dz * Math.cos(yaw) + dx * Math.sin(yaw)
      camLook.y += Math.hypot(dx, dz) * framing.pitch
    }
    // Free look: orbit the normal view around the rider, kept apart from camPos so the normal
    // view's smoothing carries on underneath and the way back has nothing to undo. The ground
    // and the occluders are the live chunks' (groundY, clearFraction): the look reaches no further
    look = lookTick(look, performance.now(), reducedMotion)
    if (!reducedMotion && !inTunnel && state.cam === 'chase') fov += stroke.surge
    let outPos = camPos
    let outLook = camLook
    if (isLooking(look)) {
      const hy = R.y + 1.2
      const o = orbit({ x: R.x, y: hy, z: R.z }, camPos, camLook, look)
      lookPos.set(o.pos.x, o.pos.y, o.pos.z)
      lookTarget.set(o.look.x, o.look.y, o.look.z)
      if (inTunnel) lookPos.y = Math.min(lookPos.y, R.y + 3.6)
      else lookPos.y = Math.max(lookPos.y, groundY(lookPos.x, lookPos.z) + 1.2)
      // The same pull-in as the chase boom: never inside a house or a crown
      let f = clearFraction(R.x, hy, R.z, lookPos.x, lookPos.y, lookPos.z)
      if (coastal && opts.scenic === 'maresme' && state.cam === 'chase') {
        // The procedural shops and palms are outside the streamed occluder grid.
        // Pull the orbit inside the kerbs and widen the lens to keep the rider in frame.
        const centre = trackAt(track, state.s)
        const [tx, tz] = tangentAt(track, state.s, 4)
        const lane = tx * (R.z - centre.z) - tz * (R.x - centre.x)
        const lateral = tx * (lookPos.z - R.z) - tz * (lookPos.x - R.x)
        const clearance = 3.95 - Math.sign(lateral) * lane
        if (Math.abs(lateral) > clearance && clearance > 0) {
          f = Math.min(f, clearance / Math.abs(lateral))
          fov = Math.min(80, 360 / Math.PI * Math.atan(Math.tan(fov * Math.PI / 360) / f))
          lookTarget.set(R.x + (lookTarget.x - R.x) * f, hy + (lookTarget.y - hy) * f, R.z + (lookTarget.z - R.z) * f)
        }
      }
      if (f < 1) lookPos.set(R.x + (lookPos.x - R.x) * f, hy + (lookPos.y - hy) * f, R.z + (lookPos.z - R.z) * f)
      outPos = lookPos
      outLook = lookTarget
    }
    // Race over: the camera goes round the podium; a drag orbits it like the free look
    const pf = raceProps.podiumFocus()
    const podiumTag = pf ? 'view' : raceProps.hasPodium() ? 'on' : ''
    if (canvas.dataset.podium !== podiumTag) canvas.dataset.podium = podiumTag
    if (review.cam) {
      camPos.copy(review.cam.pos)
      camLook.copy(review.cam.look)
      outPos = camPos
      outLook = camLook
    }
    // The opening's swoop ends on this very camera: one continuous move, no cut
    if (swoopT0 !== null && ribbon) {
      const k = (performance.now() - swoopT0) / SWOOP_MS
      if (k >= 1) {
        swoopT0 = null
        ribbon.setOpacity(0)
        veil?.setOpacity(0)
        dropRelief()
        weatherFog()
        introAir = 1
        deckBack = 1
        post.setValleyFog(deckAmt, deckTop)
        canvas.dataset.intro = 'done'
        opts.onIntroDone?.()
      } else {
        swoopPose(k, swoopFrom.pos, swoopFrom.look, outPos, outLook, swoopPos, swoopLook)
        outPos = swoopPos
        outLook = swoopLook
        ribbon.setOpacity(1 - Math.min(1, k * 1.4))
        veil?.setOpacity(1 - Math.min(1, k * 1.6))
        relief?.setOpacity(1 - Math.min(1, k * 1.3))
        introFog(Math.min(1, k * 1.2), swoopFrom.pos.distanceTo(swoopFrom.look))
        introAir = INTRO_AIR + (1 - INTRO_AIR) * Math.min(1, k * 1.2)
        // The valley fog deck comes back in the second half of the dive, the landmarks shrink to life size
        const back = Math.min(1, Math.max(0, (k - 0.4) / 0.6))
        deckBack = back
        post.setValleyFog(deckAmt * back, deckTop)
        skyline.update(camera, 1 + (SKYLINE_AERIAL_BOOST - 1) * (1 - Math.min(1, k * 1.2)), SKYLINE_AERIAL_NEAR_M * (1 - Math.min(1, k * 1.2)) + SKYLINE_FROM_M * Math.min(1, k * 1.2))
      }
    }
    if (rising.length) tickRise(performance.now())
    // A TV shot (tv-camera.ts) takes the camera: cut in, a short blend back, a tap cuts back at once
    const shot = raceProps.camera(state.s, R, outPos, outLook, look, camera.aspect, reducedMotion, fov)
    if (shot) {
      outPos = lookPos.set(shot.pos.x, shot.pos.y, shot.pos.z)
      outLook = lookTarget.set(shot.look.x, shot.look.y, shot.look.z)
    }
    const tvPose = tv.frame({
      dt, s: state.s, v: state.v, rider: R, riding: !state.paused && !state.finished && !waiting, held: isLooking(look) || !!shot || !!review.cam || swoopT0 !== null,
      low: det.tier === 'low', still: reducedMotion, aspect: camera.aspect, racers: tvRacers, chaseSlope, timeTrial: !!ttNow, timeChecks: ttNow?.checkpoints, powerW: state.power, riderPos: outPos, riderLook: outLook, riderFov: fov,
    })
    if (tvPose && !shot) {
      camera.position.set(tvPose.pos.x, tvPose.pos.y, tvPose.pos.z)
      camera.lookAt(tvPose.look.x, tvPose.look.y, tvPose.look.z)
      if (camera.fov !== tvPose.fov || camera.near !== tvPose.near) {
        camera.fov = tvPose.fov
        camera.near = tvPose.near
        camera.updateProjectionMatrix()
      }
      tvOn = true
    } else {
      camera.position.copy(outPos)
      camera.lookAt(outLook)
      if (!reducedMotion && state.cam === 'chase' && !shot && !isLooking(look) && !inTunnel && !review.cam && swoopT0 === null) {
        camera.rotateZ(stroke.bank(state.s, state.v))
      }
      if (tvOn) {
        // Back on the rider: its own lens at once
        tvOn = false
        camera.fov = fov
        camera.near = 0.3
        camera.updateProjectionMatrix()
      } else if (Math.abs(camera.fov - fov) > 0.05) {
        camera.fov += (fov - camera.fov) * (close ? 1 : 0.05)
        camera.updateProjectionMatrix()
      }
    }
    sky.position.copy(camera.position)
    glow.position.copy(camera.position).addScaledVector(sunDir, 25000)
    // A race helicopter can be hundreds of metres away at the break.
    // Keep the existing shadow resolution around the riders in the shot.
    if (tvPose && tvRacers) shadowLook.set(tvPose.look.x, tvPose.look.y, tvPose.look.z)
    else shadowLook.copy(outLook)
  }

  function cull() {
    const cx = camera.position.x
    const cz = camera.position.z
    for (const c of cullList) {
      const d = Math.hypot(c.cx - cx, c.cz - cz)
      c.obj.visible = !c.off && d < c.far
      if (c.lod && c.obj.visible) c.lod(d, cx, cz)
    }
  }

  let clock = 0
  let townName: string | null = null
  let townUntil = 0
  /** The ground just ahead of the rider is built (else the ride holds until it is) */
  const groundAhead = () => stream.has(chunkAt(route.ranges, state.s)) && stream.has(chunkAt(route.ranges, Math.min(track.total - 1, state.s + AHEAD_NEEDED_M)))
  let waiting = false
  function step(dt: number) {
    clock += dt
    lastSdt = 0
    if (state.paused || state.finished || waiting) return
    const sdt = dt * state.k
    lastSdt = sdt
    const gr = gradeAt(track, state.s)
    // The rider's Crr is for asphalt: gravel, cobbles and dirt roll harder by their ratio
    const crrK = surface.crrAt(state.s) / ASPHALT_CRR
    const baseRider = crrK === 1 ? state.rider : { ...state.rider, crr: state.rider.crr * crrK }
    const cornerCap = cornerCapAt(corners, state.s, false, 1, MAX_RIDE_SPEED_MS)
    const vmax = baseRider.vmax !== undefined
      ? Math.min(baseRider.vmax, cornerCap)
      : cornerCap < MAX_RIDE_SPEED_MS - 0.05 ? cornerCap : undefined
    const rider = vmax !== baseRider.vmax ? { ...baseRider, vmax } : baseRider
    state.v = stepSpeed(state.v, state.power, gr, sdt, rider)
    const before = state.s
    state.s += state.v * sdt
    // Passing a town's entry sign shows its name for 4 s
    for (const e of entries) {
      if (before < e.s && state.s >= e.s) {
        townName = e.name
        townUntil = clock + 4
      }
    }
    state.wheel -= (state.v * sdt) / 0.335
    if (!ttNow) gestures?.step(dt, state.v > 4 && Math.abs(state.lean) < .07 && Math.abs(gr) < .035 && state.standK < .02)
    state.crank -= stroke.advance(sdt, state.v, gr, state.power, !!ttNow || gestures?.drinking)
    if (!reducedMotion && !ttNow) state.crank = stroke.coastTurn(state.crank, sdt, state.v)
    state.standK = ttNow ? 0 : stroke.standing
    if (state.s >= track.total) {
      state.s = track.total
      state.finished = true
    }
  }

  let hudT = 1
  let hudCamera: string | undefined
  function hud(dt: number) {
    hudT += dt
    // Deliver shot changes on the cut, even when slow frames stretch
    // the regular telemetry interval over several rendered frames.
    const activeCamera = canvas.dataset.camera
    if (hudT < 0.125 && hudCamera === activeCamera) return
    hudCamera = activeCamera
    hudT = 0
    // Tests and review: chunks still drawn from the road before a swap, and the longest wait for their rebuild
    const stale = String(stream.staleCount)
    if (canvas.dataset.stale !== stale) {
      canvas.dataset.stale = stale
      canvas.dataset.swapRebuildMs = String(Math.round(stream.stats.maxSwapMs))
    }
    const p = trackAt(track, state.s)
    const [htx, htz] = tangentAt(track, state.s, 6)
    if (townUntil > 0 && clock > townUntil) {
      townName = null
      townUntil = 0
    }
    const caller = raceProps.callerAt(state.s) ?? (landscape?.callerAt?.(state.s))
    let region: string = opts.openWorld?.world.def.id ?? scenicRegion ?? ''
    if (caller && !region) {
      const [lng, lat] = route.proj.toLngLat(caller.x, caller.z)
      region = biomeAt(lng, lat, track.baseAlt + caller.y).country ?? ''
    }
    const supporter = caller && !state.paused && !state.finished
      ? relativeCall(caller, region, state.s, rider.group.position, htx, htz) : undefined
    opts.onHud({
      ...(supporter && { supporter }),
      ...(landscape && 'stageAudience' in landscape && landscape.stageAudience && {
        stageAudience: landscape.stageAudience(state.s),
      }),
      town: townName,
      ...(broadcast && landscape?.roadsideCrowd && { roadsideCrowd: state.paused ? 0 : landscape.roadsideCrowd(state.s) }),
      scape: landscape && 'sound' in landscape ? landscape.sound : scapeAtS(live.get(chunkAt(route.ranges, state.s))?.soundscape, state.s),
      tunnel: stretchAt(stretches, state.s, 'tunnel') !== null || !!(landscape && 'shelter' in landscape && landscape.shelter > .2),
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
      speedKmh: state.paused || state.finished || waiting ? 0 : state.v * 3.6,
      toGoM: Math.max(0, track.total - state.s),
      finished: state.finished,
      ghosts: !roadClosed() && ghostProvider ? ghosts.markers(camera, canvas.clientWidth, canvas.clientHeight, state.s) : [],
      tv: tv.hud(),
    })
  }

  const sceneBuffer = () => post.sceneTarget() ?? canvas
  const screen = new RidePresentation(renderer)
  function resize() {
    screen.reset()
    const parent = canvas.parentElement
    const w = parent?.clientWidth || canvas.clientWidth
    const h = parent?.clientHeight || canvas.clientHeight
    if (!w || !h) return
    display.resize(w, h, Math.min(window.devicePixelRatio || 1, det.pixelRatio), governor.auto, theme === RIDE_THEME, post)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  const ro = new ResizeObserver(resize)
  if (canvas.parentElement) ro.observe(canvas.parentElement)
  resize()

  let last = performance.now()
  let raf = 0
  // The standalone review harness measures uncapped throughput by default.
  const limit = new URLSearchParams(location.search).get('w3dfps') === '30'
  const pacer = new RideFramePacer(opts.frameRate ?? (() => limit ? '30' : 'uncapped'))
  let visible = !document.hidden
  const frames = new RideFrameWindow()
  const onVis = () => {
    frames.reset()
    sampledDraw = lastDrawStalled = false
    pacer.reset()
    screen.reset()
    visible = !document.hidden
    last = performance.now()
  }
  document.addEventListener('visibilitychange', onVis)
  let readyOnce = false
  let sampledDraw = false
  let lastDrawStalled = false
  let lastDrawn = 0
  // ---------- the opening (intro-scene.ts) ----------
  // A still opening (one pose, no rise, no swoop) for reduced motion and Low detail
  const introStill = (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) || det.tier === 'low'
  const rising: Array<{ g: THREE.Object3D; t0: number }> = []
  const introPos = new THREE.Vector3()
  const introLook = new THREE.Vector3()
  const swoopFrom = { pos: new THREE.Vector3(), look: new THREE.Vector3() }
  const swoopPos = new THREE.Vector3()
  const swoopLook = new THREE.Vector3()
  let swoopT0: number | null = null
  let introT0 = 0
  let lastIntro = 0
  /** The last aerial frame's cost: the next one waits at least 3 times as long (the build keeps 3/4 of the time on a slow GPU) */
  let introCostMs = 0
  /** The post haze stretched for the aerial view (clearer air), eased back to 1 by the swoop */
  const INTRO_AIR = 4
  let introAir = 1
  /** The aerial phase holds at least this long (a fast load must not skip it), ms */
  const INTRO_HOLD_MS = 3200
  /** Landmarks in the aerial view: drawn from 1.5 km and 4 times bigger, easing to the ride's rule over the swoop */
  const SKYLINE_AERIAL_BOOST = 4
  const SKYLINE_AERIAL_NEAR_M = 1500
  /** The deck's share in the opening: 0 aerial, easing to 1 over the swoop */
  let deckBack = 1
  /** A tap on the opening skips the aerial hold: the swoop starts as soon as the ground is built */
  let introSkip = false
  const onIntroTap = (e: PointerEvent) => {
    if (e.target instanceof Element && e.target.closest('button, a')) return
    introSkip = true
  }
  if (introOn) window.addEventListener('pointerdown', onIntroTap, { passive: true })
  if (introOn) canvas.dataset.intro = 'aerial'
  /** Chunks rising out of the ground: eased height, done ones dropped */
  const tickRise = (now: number) => {
    for (let i = rising.length - 1; i >= 0; i--) {
      const r = rising[i]
      const k = Math.min(1, (now - r.t0) / RISE_MS)
      r.g.scale.y = Math.max(0.001, 1 - Math.pow(1 - k, 3))
      if (k >= 1) rising.splice(i, 1)
    }
  }
  /** The aerial view sees far: the fog pushed out (the weather's own fog kept as the floor), eased back by the swoop */
  const introFog = (k: number, dist: number) => {
    weatherFog()
    const f = scene.fog as THREE.Fog
    // A clear morning, not a fog: the haze starts past the framed climb and closes far behind it
    const near = Math.max(f.near, 1800, dist * 0.7)
    const far = Math.max(f.far * 2.5, 18000, dist * 5.5)
    f.near = near + (f.near - near) * k
    f.far = far + (f.far - far) * k
  }
  /** One aerial frame while the world builds (about 25 a second, 4 when still: the build keeps the time) */
  function drawIntro(now: number) {
    if (!ribbon) return
    if (now - lastIntro < Math.max(introStill ? 250 : 40, introCostMs * 3)) return
    if (!introT0) introT0 = now
    lastIntro = now
    const t = (now - introT0) / 1000
    const p = stream.progress()
    const closer = p.phase === 'build' && p.total > 0 ? p.done / p.total : 0
    stepLight(0.05)
    tickRise(now)
    rider.group.visible = false
    introPose(track, introFr ?? introFrame(track, state.s), state.s, t, closer, introStill, introPos, introLook)
    if (relief) relief.setOpacity(introStill ? 1 : Math.min(1, (now - reliefIn) / 900))
    camera.position.copy(introPos)
    camera.lookAt(introLook)
    sky.position.copy(camera.position)
    glow.position.copy(camera.position).addScaledVector(sunDir, 25000)
    ribbon.reveal(introStill ? 1 : t / RIBBON_REVEAL_S)
    ribbon.setOpacity(1)
    introFog(0, introPos.distanceTo(introLook))
    introAir = INTRO_AIR
    post.setAir(airStretch(camera.position.y + track.baseAlt) * introAir)
    // The cumulus sit at the aerial camera's height around the start: out of the opening's view,
    // back for the swoop (small and far from up there)
    clouds.visible = false
    // Its valley fog deck would be a white wall beside the aerial camera: out of the opening's view, back during the swoop
    deckBack = 0
    post.setValleyFog(0, deckTop)
    skyline.update(camera, SKYLINE_AERIAL_BOOST, SKYLINE_AERIAL_NEAR_M)
    renderer.info.reset()
    const r0 = performance.now()
    if (!post.render(scene, camera, sunDir, camera.position.distanceTo(introLook), 0.04)) {
      direct.draw(camera)
    }
    introCostMs = performance.now() - r0
    if (canvas.style.opacity !== '1') canvas.style.opacity = '1'
  }
  /** Review tool: stream at the loading budget while it waits for the world (software GPUs draw a frame a second) */
  let boost = false
  /** Longest frame-to-frame gap since the world was ready, and the stream work of that frame */
  const bodyMeter = new BodyMeter()
  const frameStats = { maxGapMs: 0, frames: 0, maxStreamMs: 0 }
  if (!landscape) stream.setRider(state.s, true)
  let preparedAt = 0
  const onPresent = rideCounter(canvas, new URLSearchParams(location.search).get('w3dmeasure') === '1', opts.onRidePresent)
  // The results camera can orbit for several seconds after the last
  // simulation step. Keep the ride deadline and GPU queue across that cut.
  function finishView() {
    return state.finished || (!!racePropsProvider && (!!raceProps.coast || !!raceProps.podiumFocus()))
  }
  function canPrepare() {
    return !!landscape && resolution.integrated && det.tier === 'ultra' && quality === 'full'
      && !gone && visible && readyOnce && !waiting && (!state.paused || finishView())
      && pacer.limited && (opts.frameRate?.() ?? '30') === '30' && !captures.pending && !tv.duelActive()
  }
  function prepareNext() {
    if (canPrepare()) draw(performance.now(), true)
  }
  function frame() {
    raf = requestAnimationFrame(frame)
    // performance.now(), not the rAF timestamp: some engines hand rAF a different clock,
    // and a negative step froze the HUD. Clamped to [0, 50 ms]
    const now = performance.now()
    const riding = visible && readyOnce && !state.paused && !waiting && !state.finished
    // The race countdown holds the simulation while the grid is visible.
    // Uncapped draws here can leave the first pedal strokes behind a
    // second of work. Keep the pre-race detail probe and captures free.
    const grid = state.paused && !!racePropsProvider && visible && readyOnce && !state.finished
      && !!landscape && resolution.integrated && det.tier === 'ultra' && quality === 'full'
      && !captures.pending && swoopT0 === null
    // Keep the 30 Hz deadline intact while the GPU drains older scenes.
    const queued = !screen.waiting && canPrepare() && screen.backlogged(now)
    const finished = visible && readyOnce && !captures.pending && finishView()
    if (queued || !pacer.due(now, riding || grid || finished)) {
      screen.skipped(now, queued)
      opts.onRideSkip?.(now)
      return
    }
    const prepare = canPrepare()
    if (!prepare) screen.reset()
    // A late slot can open on the presentation refresh itself. Track
    // that draw too, then submit it immediately with the same final pass.
    if (!screen.waiting) draw(now, prepare)
    if (screen.present()) onPresent?.(preparedAt, last)
    if (canPrepare()) screen.schedule(performance.now(), pacer.nextFrame, prepareNext, last, bodyMeter.last)
  }
  function drawScene(dt: number) {
    if (!post.render(scene, camera, sunDir, camera.position.distanceTo(rider.group.position), dt)) {
      direct.draw(camera)
    } else direct.release()
  }
  function draw(now: number, early = false) {
    const rawMs = now - last
    const dt = Math.max(0, Math.min(0.05, rawMs / 1000))
    last = now
    if (!visible) return
    // The stream follows the rider; nothing is drawn until the ground around the start is built
    if (landscape) {
      // The key light is the moon at night. Lamps and animals follow the sun.
      const night = opts.openWorld ? nightOfSpec(lightSpec) : 0
      landscape.update(state.s, reducedMotion || !extrasOn || state.paused || state.finished ? 0 : dt, lightNow.el*(1-night)-10*night, !weather || weather.sky === 'clear' || weather.sky === 'partly')
    }
    else stream.setRider(state.s)
    if (!readyOnce) {
      if (!landscape) stream.tick(LOAD_BUDGET_MS)
      if ((!landscape && !stream.ready()) || (ribbon && introOn && !introStill && !introSkip && (!introT0 || now - introT0 < INTRO_HOLD_MS))) {
        drawIntro(now)
        return
      }
      readyOnce = true
      window.removeEventListener('pointerdown', onIntroTap)
      camInit = false
      // The swoop from the aerial view to the ride camera (still: the ride camera at once)
      rider.group.visible = true
      clouds.visible = true
      canvas.style.opacity = '1'
      if (ribbon && !introStill && introT0) {
        swoopT0 = now
        swoopFrom.pos.copy(introPos)
        swoopFrom.look.copy(introLook)
        canvas.dataset.intro = 'swoop'
      } else if (ribbon) {
        ribbon.setOpacity(0)
        veil?.setOpacity(0)
        dropRelief()
        weatherFog()
        canvas.dataset.intro = 'done'
      }
      if (swoopT0 === null) opts.onIntroDone?.()
      opts.onReady?.(landscape ? { osmOk: true, demShare: 1 } : tiles.health(firstTiles()))
    }
    const wasWaiting = waiting
    waiting = !landscape && !state.finished && !groundAhead()
    if (waiting !== wasWaiting) opts.onWaiting?.(waiting)
    // Waiting for the ground (after a jump): the frame goes to the stream, a picture 4 times a second
    if (waiting) {
      sampledDraw = false
      if (!landscape) stream.tick(LOAD_BUDGET_MS)
      if (now - lastDrawn < 250) return
    }
    lastDrawn = now
    if (readyOnce && rawMs < 1000) {
      frameStats.frames++
      frameStats.maxGapMs = Math.max(frameStats.maxGapMs, rawMs)
    }
    sideCheck -= rawMs / 1000
    if (sideCheck <= 0) {
      sideCheck = 3
      checkSide()
    }
    stepLight(Math.min(0.1, Math.max(0, rawMs / 1000)))
    step(dt)
    // The provider advances the race. Read the classification afterwards so
    // the rider, pack, podium and camera all use the same race tick.
    let racersNow = racerProvider ? racerProvider(state.s, lastSdt) : null
    const propsNow = racePropsProvider ? racePropsProvider() : reviewMoto ? (reviewLinesAt !== null ? reviewProps(reviewLinesAt, undefined, false, true, reviewJersey) : reviewProps(state.s, reviewFinishM, reviewPropsParam === 'podium', false, reviewJersey, reviewPropsParam === 'moto-stopped')) : reviewTTOn ? reviewTTProps(state.s) : null
    ttNow = propsNow?.tt ?? null
    if (ttNow) racersNow = ttRacersOf(racersNow, ttNow)
    tvRacers = racersNow
    raceProps.prepareShot(propsNow)
    placeRider(dt)
    updateCamera(dt)
    if (polar) clouds.visible = nightOfSpec(lightSpec) < .25 || (!!weather && weather.sky !== 'clear')
    clouds.setWindow(state.s)
    // The clouds drift with the wind, their shadows with them over the ground (cloud-shadow.ts)
    cloudX += WIND_UNIFORMS.windDir.value.x * dt * waterTimeScale(reducedMotion) * CLOUD_DRIFT_MS * WIND_UNIFORMS.windK.value
    cloudZ += WIND_UNIFORMS.windDir.value.y * dt * waterTimeScale(reducedMotion) * CLOUD_DRIFT_MS * WIND_UNIFORMS.windK.value
    clouds.position.set(cloudX, 0, cloudZ)
    const banks = clouds.setBanks?.({
      // Two TV lenses can look in opposite directions. Keep the union
      // for that pass, and trim only the draw list for single cameras.
      camera: tv.duelActive() ? undefined : camera,
      dt,
      rider: rider.group.position,
      sunAz: Math.atan2(sunDir.x, sunDir.z),
      sunElDeg: (Math.asin(Math.max(-1, Math.min(1, sunDir.y))) * 180) / Math.PI,
      want: 14,
      size: 1.0,
      drift: cloudX * 0.0001,
      offX: cloudX,
      offZ: cloudZ,
    })
    layerBanks?.(banks ?? 0)
    updateCloudShadows(clouds.active, clouds.activeCount, sunDir, rider.group.position.y, rider.group.position.x, rider.group.position.z, CLOUD_SHADOW_K, clouds.position.x, clouds.position.z)
    skyline.update(camera)
    const range = visibilityScale(weather?.sky)
    if (visibility !== range) {
      visibility = approach(visibility, range, dt, 8, 6)
      weatherFog()
    }
    const wet = ROAD_UNIFORMS.wet
    wet.value = approach(wet.value, roadTarget, dt, WET_IN_S, WET_DRY_S)
    const shelter = landscape && 'shelter' in landscape ? landscape.shelter : 0
    const inside = stretchAt(stretches, state.s, 'tunnel') !== null || shelter > .18
    air.update(dt, season, weather?.sky, opts.openWorld ? nightOfSpec(lightSpec) : 0, inside,
      rider.group.position, wet.value, weather?.haze, weather?.cloud, landscape && 'eclipse' in landscape ? landscape.eclipse : 0)
    const fair = (!weather || weather.sky === 'clear' || weather.sky === 'partly') && lightNow.el > 8 && nightOfSpec(lightSpec) < .1
    if(shafts && landscape && 'eclipse' in landscape) {
      const night=nightOfSpec(lightSpec)
      shafts.update(reducedMotion || state.paused ? 0 : dt, rider.group.position, landscape.sound, fair && !inside)
      landscape.setStormGlow(air.stormLight)
      const eclipse=landscape.eclipse*(1-night)
      adaptation = reducedMotion ? shelter : THREE.MathUtils.damp(adaptation, shelter, shelter > adaptation ? 1.15 : 3.4, dt)
      const exposure = Math.PI * (1 + .26 * adaptation)
      sun.intensity = lightNow.sunI * exposure * (1 - .79*eclipse + .17*air.stormLight) * (1 - .88*shelter)
      hemi.intensity = lightNow.hemiI * exposure * (1 - .32*eclipse + .28*air.stormLight) * (1 - .39*shelter)
    }
    meadow.update(rider.group.position.x, rider.group.position.z, reducedMotion ? 0 : dt, season, fair, extrasOn && !inside)
    if (cityRising && farLayer?.city?.count) {
      cityRise.value = Math.min(1, cityRise.value + dt / 2.5)
      cityRising = cityRise.value < 1
    }
    let deck = deckAmt
    if (opts.openWorld && !inv && deckAmt > 0) {
      // As morning warms up, thin the layer at its top and within it together.
      if (!reducedMotion && !state.paused) dawnSeconds += dt
      deck *= 1 - .86 * smoothstep(25, 270, dawnSeconds)
      post.setValleyFog(deck, deckTop)
    }
    cloudSea.update(camera, deckTop, det.tier === 'low' ? 0 : deck * deckBack, dt)
    // Thinner air up high: the far ranges stay clearer from a col than from the valley
    post.setAir(airStretch(camera.position.y + track.baseAlt) * introAir)
    CLOUD_SHADOW.csDrift.value.set(-clouds.position.x, -clouds.position.z)
    cloudCoverage.update(rider.group.position.x, rider.group.position.z, rider.group.position.y, sunDir)
    if (Math.abs(state.s - trafficAt) > 200) trafficRoads()
    cull()
    // Shadow camera on the rider in chase, or on the drone look target across towns/marinas
    const R = rider.group.position
    const chaseReach = broadcast ? 19 : opts.openWorld && (det.tier === 'low' || det.tier === 'medium') ? 32 : Math.max(det.shadowReachM, 48)
    const wantReach = state.cam === 'drone' ? Math.max(det.shadowReachM, 195) : chaseReach
    if (wantReach !== activeShadowReach) {
      activeShadowReach = wantReach
      Object.assign(sun.shadow.camera, { left: -wantReach, right: wantReach, top: wantReach, bottom: -wantReach })
      sun.shadow.camera.updateProjectionMatrix()
    }
    const shTarget = state.cam === 'drone' || (tvOn && tvRacers) ? shadowLook : R
    snapShadowCentre(shTarget, sunDir, wantReach, sun.shadow.mapSize.x, shadowCentre)
    sun.position.copy(shadowCentre).addScaledVector(sunDir, 400)
    sun.target.position.copy(shadowCentre)
    // Under sustained GPU pressure reuse at most one map. The next draw
    // refreshes both the rider and the trees, even at a standstill.
    if (opts.openWorld) {
      const adaptive = governor.auto && (resolution.underPressure || detailBudget?.underPressure || (resolution.integrated && governor.frameMs > 27))
      reuseShadow = adaptive && !coverage.cropped && !reuseShadow && !!sun.shadow.map && state.cam === 'chase' &&
        lastShadow.distanceToSquared(shTarget) < .34 ** 2 && lastSun.distanceToSquared(sunDir) < .000001
      sun.shadow.autoUpdate = !reuseShadow
      if (!reuseShadow) {
        lastShadow.copy(shTarget)
        lastSun.copy(sunDir)
      }
    }
    sunDirView.copy(sunDir).transformDirection(camera.matrixWorldInverse)
    ROAD_UNIFORMS.sunDirView.value.copy(sunDirView)
    // Warmup, shader links and a resumed tab are not representative of
    // steady pressure. Feed resolution and effects the same frame clock.
    // Keep unmodified intervals in the HUD and performance recording.
    const loadMs = pacer.pressure(rawMs, bodyMeter.last)
    const pacingMs = sampledDraw ? pacingSample(loadMs, resolution.integrated, lastDrawStalled) : 0
    lastDrawStalled = sampledDraw && rawMs >= 250
    sampledDraw = !waiting
    if (governor.auto && pacingMs) {
      const wasScaled = resolution.underPressure
      if (resolution.step(pacingMs, !!opts.openWorld)) {
        resize()
        // The two controllers can both react to the same slow frames.
        // On the first step down, give the new buffer its own timing
        // window before reducing effects. Sustained pressure still wins.
        if (!wasScaled && resolution.underPressure) governor.setTop(topQuality)
      }
    }
    const next = pacingMs ? governor.step(Math.min(100, pacingMs), quality) : quality
    if (next !== quality) {
      quality = next
      post.quality = quality
      applyShadows()
    }
    // Still water under reduced motion (and so in review shots, which compare pixel for pixel)
    WATER_UNIFORMS.time.value = (WATER_UNIFORMS.time.value + dt * waterTimeScale(reducedMotion)) % 1000
    // Epic grass sway (epic-scene.ts); the wind itself is GRASS_UNIFORMS.grassWind (Lucía's weather)
    GRASS_UNIFORMS.grassTime.value = (GRASS_UNIFORMS.grassTime.value + dt * waterTimeScale(reducedMotion)) % 1000
    const closed = roadClosed()
    syncTraffic(closed)
    if (extrasOn) {
      // Reduced motion: the living world holds still (traffic placed, not moving)
      if (!reducedMotion) LIFE_UNIFORMS.lifeTime.value = (LIFE_UNIFORMS.lifeTime.value + dt) % 3600
      traffic.update(reducedMotion ? 1e-4 : dt, state.s, state.paused || state.finished || waiting ? 0 : state.v, camera.position, state.lean)
      trains.update(reducedMotion ? 1e-4 : dt, camera.position, camera.getWorldDirection(camFwd), reducedMotion, state.s)
    }
    ghosts.update(!closed && ghostProvider ? ghostProvider(state.s) : null, state.s, dt, reducedMotion || state.paused || state.finished)
    if (canvas.dataset.ghosts !== ghosts.kinds()) canvas.dataset.ghosts = ghosts.kinds()
    racers.setTT(!!ttNow)
    if (stageSky) racers.setNumberPalette(propsNow?.jerseyPalette)
    racers.update(racersNow, state.s, dt, reducedMotion || state.paused || state.finished, !reducedMotion)
    if (canvas.dataset.racers !== String(racers.count())) canvas.dataset.racers = String(racers.count())
    const cyclists = traffic.cyclistsOn() ? 'on' : 'off'
    if (canvas.dataset.cyclists !== cyclists) canvas.dataset.cyclists = cyclists
    // After crossing, physics pauses while the ceremony continues.
    raceProps.updateRoad(propsNow, dt, camera.position, reducedMotion || (state.paused && !propsNow?.podium), racePropsProvider ? state.s : undefined)
    ttScene.update(ttNow, dt, camera.position)
    // Race mode: the leader's jersey we wear (none outside a race)
    rider.setJersey(propsNow?.userJersey ?? null, propsNow?.userKit, propsNow)
    dossard?.update(!!propsNow && !propsNow.tt, propsNow?.jerseyPalette === 'giro')
    renderer.info.reset()
    const measuring = governor.auto && readyOnce && !state.paused && (!!opts.openWorld || pacer.limited)
    const drawMs = measuring ? timer?.begin() : undefined
    const dual = tv.duelActive() && drawDuel(racersNow, state.s)
    if (!dual) {
      if (early && canPrepare()) screen.prepare(() => drawScene(dt))
      else drawScene(dt)
    }
    if (measuring) {
      timer?.end()
      pacer.noteGpu(drawMs)
    }
    if (landscape && 'setPressure' in landscape && detailBudget) {
      if (!governor.auto) landscape.setPressure(0)
      else if (measuring) landscape.setPressure(detailBudget.step(loadMs, drawMs))
    }
    if (captures.pending) captures.flush(canvas, opts.openWorld ? landmarkJpeg : undefined)
    hud(dt)
    // Streaming after the frame: a few ms, more while the rider waits for the ground
    // Use the same CPU headroom policy as the cell renderer. Never starve
    // an approaching chunk or spend a second loading slice while waiting.
    bodyMeter.note(performance.now() - now)
    const budget = Math.max(BUDGET_FLOOR_MS, Math.min(STREAM_BUDGET_MS, FRAME_TARGET_MS - bodyMeter.ms))
    const ms = landscape || waiting ? 0 : stream.tick(boost ? LOAD_BUDGET_MS : budget)
    frameStats.maxStreamMs = Math.max(frameStats.maxStreamMs, ms)
    display.submit(pacer.limited)
    if (onPresent) {
      preparedAt = performance.now()
      if (!screen.waiting) onPresent(preparedAt, now)
    }
    opts.onRideDraw?.(now)
    const sample = frames.draw(now)
    if (sample) {
      opts.onStats?.({ ...sample, buffer: sceneBuffer().width + '×' + sceneBuffer().height, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, trees: landscape?.trees ?? sum((c) => c.trees), houses: landscape?.houses ?? sum((c) => c.houses), styles: styles(), extras: `${opts.scenic ?? stream.describe()} · ${(memory().gpuBytes / 1048576).toFixed(0)} MB GPU · ${traffic.stats()} · ${trains.stats()} · ${ttScene.stats()}${raceProps.stats()}`, quality, auto: governor.auto, frameMs: Math.round(governor.frameMs) })
    }
  }
  const sum = (f: (c: ChunkContent) => number) => {
    let n = 0
    for (const c of live.values()) n += f(c)
    return n
  }
  const styles = () => {
    const m = new Map<HouseZone, number>()
    for (const c of live.values()) for (const [k, v] of c.zoneCount) m.set(k, (m.get(k) ?? 0) + v)
    return [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')
  }
  /** Tiles of the first chunks (the view's notes about missing terrain or map data) */
  const firstTiles = () => {
    const first = [...live.values()].sort((a, b) => Math.abs(a.range.s0 - state.s) - Math.abs(b.range.s0 - state.s))[0]
    return first ? first.tiles : { demNear: [], demFar: [], mvt: [], capped: false }
  }
  /** GPU bytes held by the world (chunks, far layer, shared parts) and decoded tiles held */
  const shared = new Set<unknown>()
  const memory = () => {
    let gpuBytes = 0
    for (const c of live.values()) gpuBytes += c.gpuBytes
    if (farLayer) gpuBytes += gpuBytesOf(farLayer.group, shared)
    return { chunks: live.size, gpuBytes, tiles: tiles.held(), geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }
  }
  placeRider()
  updateCamera(0)
  raf = requestAnimationFrame(frame)

  const reviewApi = reviewOn ? installReview({ track, route, signDrops: () => signClearance?.count ?? 0, live: () => [...live.values()], stretches, scene, traffic, trains, state, rider: rider.group, review, groundY, moto: () => raceProps.where(), finish: () => raceProps.finishWhere(), lines: () => raceProps.linesWhere(), camera }) : null

  // ---------- the road swapped ahead (free ride turns) ----------
  let swapQueue: Promise<unknown> = Promise.resolve()
  /** Bumped by setClimbs: a swap's deferred sign rebuild is not needed once the view sent the new road's climbs */
  let climbsVersion = 0
  let routeVersion = 0
  /** The road the world rides, on the canvas for tests: how many swaps, and where it ends */
  const markRoute = () => {
    const [lng, lat] = route.proj.toLngLat(track.x[track.n - 1], track.z[track.n - 1])
    canvas.dataset.routeVersion = String(routeVersion)
    canvas.dataset.routeEnd = `${lng.toFixed(5)},${lat.toFixed(5)}`
    canvas.dataset.routeKm = (track.total / 1000).toFixed(2)
  }
  markRoute()
  async function applySwap(pts: readonly RoutePoint[], junctionIdx: number, sources?: SwapSources): Promise<SwapResult | null> {
    if (gone || pts.length < 2) return null
    const b0 = performance.now()
    const base: SpliceBase = { track: { ...track }, legs: route.legs, ranges: route.ranges, owners: route.owners.toData() }
    // A small test world (?w3dmaxkm) stays as short
    const maxM = track.truncated ? track.total : undefined
    const job = tiles.splice(base, pts, junctionIdx, maxM)
    // The main thread's share of handing the job over (copies and the message's clone)
    const postMs = +(performance.now() - b0).toFixed(1)
    const onMain = () => spliceRoute(base, pts, route.proj, junctionIdx, { maxM })
    const sp = job ? await job.catch(() => null) : onMain()
    if (gone || !sp) return null
    if (state.s > sp.keepS - SWAP_MIN_AHEAD_M) {
      // Too late: the rider rode on past the junction meanwhile. The paint bakes go back to the road as it is
      if (job) tiles.paintWorld(track, route.legs, route.field.toData())
      return null
    }
    const a0 = performance.now()
    let lapT = a0
    const laps: string[] = []
    const lap = (l: string) => {
      const t = performance.now()
      laps.push(`${l} ${(t - lapT).toFixed(1)}`)
      lapT = t
    }
    // The live handles change in place: every holder of the track or the route reads the new road
    applySplicedRoute(route, env, sp)
    corners = buildCornerTable(track.total, curvatureFromTrack(track, 0, track.total), MAX_RIDE_SPEED_MS)
    lap('handles')
    if (!job) tiles.paintWorld(track, route.legs, route.field.toData())
    // Bridges and tunnels found past the kept road are the old road's
    for (let i = stretches.length - 1; i >= 0; i--) if (stretches[i].s1 > sp.keepS) stretches.splice(i, 1)
    for (const [key, p] of roadPeaks) if (p.s >= sp.keepS) roadPeaks.delete(key)
    // Climbs topping past the kept road were the old road's (the view sends the new road's next)
    climbMarksNow = climbMarksNow.filter((m) => m.endS < sp.keepS)
    const plannerTotal2 = pts[pts.length - 1].distance - pts[0].distance
    surfaceScale = track.total > 0 ? plannerTotal2 / track.total : 1
    // The new road's corridor: read first where it has data
    const tail = pts.slice(Math.max(0, junctionIdx - 1))
    if (sources) {
      opts.landcover = topUpLandcover(opts.landcover, sources.landcover)
      opts.tint = topUpTint(opts.tint, sources.tint)
      opts.crops = topUpCrops(opts.crops, sources.crops)
      opts.forest = topUpForest(opts.forest, sources.forest)
      if (sources.extras) {
        opts.extras = topUpExtras(opts.extras, sources.extras)
        env.extras = opts.extras
        const ex = opts.extras
        extrasCame = false
        const timer = setInterval(lateExtrasPass, 2000)
        void ex?.ready.then(() => {
          clearInterval(timer)
          if (opts.extras !== ex) return
          extrasCame = true
          lateExtrasPass()
        }, () => clearInterval(timer))
      }
    }
    if (state.s < track.total) state.finished = false
    lap('sources')
    stream.swap(route, sp.stale)
    trafficKey = ''
    routeVersion++
    markRoute()
    lap('stream')
    const applyMs = +(performance.now() - a0).toFixed(1)
    // What can wait goes to later tasks (frames): the flyover's camera line, the crossings asked
    // along the new road, the signs (unless the view sends the new road's climbs first)
    const climbsAt = climbsVersion
    setTimeout(() => {
      if (gone) return
      const f0 = performance.now()
      fly = prepareFlyoverRoute(pts.filter((p) => p.distance - pts[0].distance <= track.total + 50) as RoutePoint[])
      if (env.crossings) env.crossings = topUpCrossings(env.crossings, crossingsAlong(opts.endpoints.api, tail))
      laps.push(`later ${(performance.now() - f0).toFixed(1)}`)
      setTimeout(() => {
        if (gone) return
        const g0 = performance.now()
        if (climbsVersion === climbsAt) rebuildSigns()
        laps.push(`signs ${(performance.now() - g0).toFixed(1)}`)
        canvas.dataset.swapLaps = laps.join(', ')
      }, 0)
    }, 0)
    // Review and tests: the last swap's cost (the splice off the frame in the worker, the apply on it)
    canvas.dataset.swapMs = `${Math.round(sp.ms)}/${postMs}/${applyMs}${job ? '' : ' main'}`
    canvas.dataset.swapLaps = laps.join(', ')
    return { route, keepS: sp.keepS, stale: sp.stale, spliceMs: Math.round(sp.ms), applyMs, onMain: !job }
  }

  return {
    setPower: (w) => { state.power = w },
    setCadence: (rpm) => { stroke.cadence = rpm },
    setRider: (r) => { state.rider = r },
    crrAt: (s) => surface.crrAt(s),
    setGhosts: (p) => { ghostProvider = p },
    setRacers: (p) => {
      racerProvider = p
      syncTraffic(roadClosed())
    },
    setPodiumView: (on) => raceProps.setPodiumView(on),
    setClimbs: (marks) => {
      climbMarksNow = marks
      climbsVersion++
      rebuildSigns()
    },
    setWorldPath: (pts) => {
      if (!opts.openWorld || gone) return null
      const next = prepareRoute(pts, { network: true })
      if (!next || next.track.total <= state.s) return null
      // The bike and landscape both retain this Track reference.
      Object.assign(track, next.track)
      Object.assign(route, next, { track })
      markRoute()
      return route
    },
    swapAhead: (pts, junctionIdx, sources) => {
      const run = () => applySwap(pts, junctionIdx, sources)
      const p = swapQueue.then(run, run)
      swapQueue = p.catch(() => null)
      return p
    },
    setRaceProps: (p, words) => {
      racePropsProvider = p
      syncTraffic(roadClosed())
      if (words) raceProps.setWords(words)
    },
    setWind: (toX, toZ, strength) => {
      const l = Math.hypot(toX, toZ)
      if (l > 1e-6) {
        WIND_UNIFORMS.windDir.value.set(toX / l, toZ / l)
        WATER_UNIFORMS.flow.value.copy(WIND_UNIFORMS.windDir.value)
      }
      WIND_UNIFORMS.windK.value = Math.max(0, Math.min(3, strength))
    },
    setWeather: (mood) => {
      // The review override (?w3dweather=) wins over the live weather
      if (weatherParam) return
      weather = mood
      canvas.dataset.weather = mood?.sky ?? 'fair'
      applyWeatherShade()
      weatherFog()
      if (mood) {
        // The wind blows from windFromDeg (north = -z): toward the opposite bearing; 15 km/h is today's breeze
        const a = ((mood.windFromDeg + 180) * Math.PI) / 180
        WIND_UNIFORMS.windDir.value.set(Math.sin(a), -Math.cos(a))
        WATER_UNIFORMS.flow.value.copy(WIND_UNIFORMS.windDir.value)
        WIND_UNIFORMS.windK.value = Math.max(0.15, Math.min(3, mood.windKmh / 15))
      }
      retarget()
    },
    setSeason: (se) => {
      if (se === season) return
      season = se
      paintAll()
      retarget()
    },
    setLight: (l) => {
      if (JSON.stringify(l) === JSON.stringify(lightSpec)) return
      lightSpec = l
      retarget()
    },
    setTheme: (th) => {
      FX.facet.value = facetShareOf(th)
      setFxStyle(styleModeOf(th))
      lighting.setActive(th === RIDE_THEME)
      post.setTheme(th)
      refreshGrade?.()
      canvas.dataset.theme = th
      if (th === theme) return
      theme = th
      resize()
      lightNow = lightOf(lightSpec, season)
      lightFrom = lightNow
      lightTo = lightNow
      lightK = 1
      applyLight(lightNow)
    },
    setTimeScale: (k) => { state.k = k },
    setSurface: (st) => { surface = routeSurface(st, surfaceScale, reviewSurface()) },
    setCamera: (m) => {
      screen.reset()
      tv.interrupt()
      state.cam = m
      camInit = false
    },
    setTv: (p) => tv.setPick(p),
    setTvBusy: (b) => tv.setBusy(b),
    tvInterrupt: () => tv.interrupt(),
    tvNow: () => tv.now(),
    // Any camera input takes the camera back from a TV shot
    look: (dx, dy) => {
      screen.reset()
      tv.interrupt()
      look = lookDrag(look, dx, dy, performance.now())
    },
    lookZoom: (f) => {
      screen.reset()
      tv.interrupt()
      look = lookZoom(look, f, performance.now())
    },
    setPaused: (p) => {
      if (p !== state.paused) {
        screen.reset()
        pacer.reset()
      }
      state.paused = p
    },
    setQuality: (q) => {
      governor.auto = q === 'auto'
      resize()
      quality = q === 'auto' ? topQuality : q
      post.quality = quality
      applyShadows()
    },
    setDetail: (d) => {
      setSceneSampling(d.tier)
      if (d === det) return
      det = d
      atmoFor(lightNow)
      resize()
      weatherFog()
      sun.shadow.map?.dispose()
      sun.shadow.map = null
      shadowBox(d)
      topQuality = d.post
      governor.setTop(d.post)
      if (governor.auto) {
        quality = topQuality
        post.quality = quality
      }
      applyShadows()
      applyAniso()
    },
    restart: () => {
      screen.reset()
      state.s = 0
      state.v = 4
      state.finished = false
      townName = null
      townUntil = 0
      camInit = false
      if (!landscape) stream.setRider(0, true)
    },
    captureFrame: () => captures.request(),
    dispose: () => {
      gone = true
      screen.reset()
      captures.clear()
      cancelAnimationFrame(raf)
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pointerdown', onIntroTap)
      reviewApi?.dispose()
      shafts?.dispose()
      air.dispose()
      skyline.dispose()
      cloudSea.dispose()
      ribbon?.dispose()
      veil?.dispose()
      reliefCtrl.abort()
      dropRelief()
      meadow.dispose()
      landscape?.dispose()
      stream.dispose()
      farLayer?.dispose()
      tiles.dispose()
      dossard?.dispose()
      riderInk?.dispose()
      rider.dispose()
      ghosts.dispose()
      racers.dispose()
      raceProps.dispose()
      ttScene.dispose()
      if (extrasTimer) clearInterval(extrasTimer)
      climbSigns?.dispose()
      for (const d of disposables) d.dispose()
      LIFE_UNIFORMS.lifeTime.value = 0
      draws.dispose()
      restoreClear()
      sun.shadow.dispose()
      shadows.dispose()
      scene.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose()
      })
      direct.release()
      post.dispose()
      timer?.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
      FX.hFog.value.set(LIGHT.haze, 40)
      FX.facet.value = 1
      setFxStyle(0)
    },
    dev: () => ({
      seek: (m) => {
        screen.reset()
        state.s = Math.max(0, Math.min(track.total - 1, m))
        state.finished = false
        camInit = false
        if (!landscape) stream.setRider(state.s, true)
      },
      setLife: setExtras,
      tvForce: (kind: ShotKind) => tv.force(kind),
      at: () => state.s,
      sceneSize: () => sceneBuffer().width + 'x' + sceneBuffer().height,
      renderer,
      camera,
      rider: rider.group,
      track,
      stretches,
      get sideRoads() {
        // Each chunk's roads where it draws them (its own ground: dev-invariants.ts drawnAt)
        return [...live.entries()].flatMap(([k, c]) => c.sideRoads.map((r) => ({ ...r, drawnAt: (x: number, z: number) => route.owners.ownerAt(x, z) === k })))
      },
      heightAt: (x, z) => {
        const o = route.owners.ownerAt(x, z)
        const c = o >= 0 ? live.get(o) : undefined
        return c?.grid?.heightAt(x, z) ?? null
      },
      settled: () => readyOnce && stream.settled() && !waiting && gridsPending === 0 && swoopT0 === null && rising.length === 0 && (!env.city?.grid() || stream.farIdle()),
      stream: (): { stats: StreamStats; frames: typeof frameStats; memory: ReturnType<typeof memory>; tiles: typeof tiles.stats; live: number[]; doing: string } => ({ stats: stream.stats, frames: { ...frameStats }, memory: memory(), tiles: { ...tiles.stats }, live: [...live.keys()].sort((a, b) => a - b), doing: stream.describe() }),
      boost: (on: boolean) => { boost = on },
      resetFrameStats: () => {
        frameStats.maxGapMs = 0
        frameStats.frames = 0
        frameStats.maxStreamMs = 0
      },
    }),
  }
}
