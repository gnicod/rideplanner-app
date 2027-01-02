import { readRideSize, rideViewport, writeRideSize, type RideSize } from '../../lib/world3d/ride-viewport'
import { TvGrade } from './TvGrade'
import './tv-display.css'
import { readRideFrameRate, writeRideFrameRate, type RideFrameRate } from '../../lib/world3d/frame-pacer'
import { RIDE_THEME } from './ride-theme'
import { nationalChampionships } from '../../lib/race/nationals'
import type { SendRadio } from '../../companion/radio'
import type { RadioCall } from '../../lib/audio/race-radio-voice'
import { useRideAnalytics } from './use-ride-analytics'
import { DEVICE } from '../../lib/access'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useId, useMemo, useRef, useState } from 'react'
import type { AroundLeg, Direction, Journal } from '../../lib/free-ride/around-world'
import { AroundSign, CrossingView } from './AroundSign'
import { extendThreshold } from '../../lib/free-ride/turns'
import { ghostEnabled } from '../../lib/free-ride/expeditions'
import { type Heading, type LandmarkStamp, compiledWorld, routeOrigin } from '../../../packages/terrae-worlds'
import { LandmarkSeal } from './LandmarkSeal'
import { LiveNotices } from '../../lib/indoor/live-notices'
import { ClimbClock } from './ClimbClock'
import { WorldMapButton } from './OpenWorldMap'
import { championships, hasRainbowPaint } from '../../lib/race/championships'
import { localRaces } from '../../lib/race/race-local'
import { challenge, nameClimbs, savedKit } from '../../lib/free-ride/passport'
import { chosenFinish } from '../../lib/indoor/career'
import { regionProgress } from '../../lib/free-ride/region-progress'
import { roadReplay, replayEnabled } from '../../lib/free-ride/road-replay'
import { LandmarkCamera } from '../../lib/free-ride/landmark-photos'
import { encounter } from '../../lib/free-ride/encounter'
import { WorldExploration } from '../../lib/free-ride/world-exploration'
import { WorldRide } from '../../lib/free-ride/world-ride'
import { Smartphone, Bike, Check, Eye, EyeOff, Map as MapIcon, Pause, Play, RotateCcw, Volume2, Wind, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ElevationPoint } from '../../types'
import { DEFAULT_POWER_W, MAX_POWER_W, MIN_POWER_W, type SpeedRider, climbMarks, type ClimbMark } from '../../../packages/terrae-cycling/riding'
import { type LoadProgress, type MapLines, focusSourcesLink, createWorldExtrasSource } from '@terrae/engine/sources'
import { prepareRoute, type RouteWorld } from './world-stream'
import { readMinimapShown, writeMinimapShown } from '../../lib/world3d/minimap'
import {
  ASPHALT_CRR, resolveLocalSeason, SEASON_PICKS, type SeasonPick, type SkyKind, type WeatherMood,
  bboxOfPoints, loadBiomeField, MOON_EL, sunLight, sunLightV2, sunPosition, TIME_PICKS, TIME_PICKS_V2,
  type TimePickV2, DETAIL_LEVELS, WARMUP_SAMPLES, WARMUP_SKIP, autoTierFor, detailFor, probeGpu,
  readDetailPick, warmupVerdict, writeAutoTier, writeDetailPick, type DetailPick, type DetailTier,
} from '@terrae/engine/environment'
import { Minimap } from './Minimap'
import { prepareModels } from '../../../packages/terrae-worlds/content'
import type { CameraMode, HudState, RenderStats, WorldHandle, WorldOptions } from './world-scene'
import {
  DistanceField, RouteIndex, CORRIDOR_HALF_WIDTH_M, mergeRepeatedPasses, ChunkOwners, chunkRanges,
  type StreamPlan, gradeAt,
} from '@terrae/engine/routes'
import { climbSummits, routeLoops } from '@terrae/engine/landscape'
import { grandSprintPlan } from '../../lib/race/grand-sprints'
import type { ScenicRideSpec } from '../../ride/scenic-rides'
import { WorkoutPacer } from '../../lib/indoor/workout-pacer'
import type { WorkoutPick } from '../../lib/indoor/erg-selection'
import { useIndoorRide } from '../indoor/use-indoor-ride'
import { IndoorBarControls, IndoorOverlay, MorePanel } from '../indoor/IndoorOverlay'
import { useHudData, useHudLayout } from '../indoor/use-hud'
import { TrainerKeys, TrainerSecondary } from '../indoor/IndoorHud'
import { WorldNotes } from '../indoor/WorldNotes'
import { ControlsToggle, KeyFig, RideStrip, RideTray, SecItem, TraySection } from './RideStrip'
import { RideProfile } from './RideProfile'
import { HUD_CARD, KEY_SIZE, ROUND_BTN, SEC_UNIT, STRIP_BTN, UNIT } from './strip-style'
import { useFreeLook } from './use-free-look'
import { controllerLook } from '../../lib/world3d/controller-look'
import type { ControllerAction } from '../../lib/indoor/controller-map'
import { lookStorage, readLookInvert, writeLookInvert, type LookInvert } from '../../lib/world3d/look-invert'
import { lightFor, type LightSpec } from '@terrae/engine/scene'
import { LightButton, LightSheet } from './LightPicker'
import { CreditLine, DataSourcesSheet } from './DataSources'
import { selectSurface, useRouteStore } from '../../store/route-store'
import { readVegetation, writeVegetation, SEASON_KEY, TIME_KEY, readRaceViewMode, readTvPick, readWeatherPick, writeRaceViewMode, writeTvPick, writeWeatherPick, type RaceViewMode } from '../../lib/world3d/view-prefs'
import { engineTvPick, type ShotKind, type TvPick } from '../../lib/world3d/tv-director'
import { mountainFronts, passingShowers, pickedMood, weatherKey, type WeatherPick } from '../../lib/world3d/weather-pick'
import { createLandcoverSource } from './landcover-source'
import { createTintSource } from './tint-source'
import { createCropsSource } from './crops-source'
import { createForestSource } from './forest-source'
import { createBuiltUpSource } from './built-up-source'
import { createWeatherSource } from './weather-source'
import type { V2LightSpec } from '@terrae/engine/graphics'
import { readW3dQuery } from '../world-v2/ride-debug'
import { climbsFor } from '../../lib/climbs'
import { totalGain } from '../../lib/elevation-gain'
import { WorldLoader, type LoaderFacts } from './WorldLoader'
import { loadRouteClimbs } from '../../hooks/use-climb-names'
import { devHookEnabled } from './world3d-dev'
import { useWorld3dDev } from './use-world3d-dev'
import { useAmbientSound } from './use-ambient-sound'
import { useSoundSettings } from './use-sound-settings'
import type { RadioCueKind } from '../../lib/audio/ambient-synth'
import type { GhostKind } from '../../lib/world3d/ghost-riders'
import { useRace, type RaceStageContext } from '../race-mode/use-race'
import { RACE_MAX_SPEED_MS, type Race } from '../../lib/race/race'
import type { FieldConfig } from '../../lib/race/riders'
import { RaceSetup } from '../race-mode/RaceSetup'
import { allowTvProfile } from './tv-race-profile'
import { TvRaceProfile } from './TvRaceProfile'
import { TTBoard } from '../race-mode/CheckTimes'
import { RaceHud } from '../race-mode/RaceHud'
import { RaceErgBar } from '../race-mode/RaceErgBar'
import { useRaceErg } from '../race-mode/use-race-erg'
import { RaceBroadcastOverlay } from '../race-mode/RaceBroadcast'
import { RaceSequence, useRaceSequence } from '../race-mode/RaceSequence'
import { RaceResults } from '../race-mode/RaceResults'
import { racePanelPlace, roomyView, useViewSize } from '../race-mode/panel-place'
import { PACK_DRAFT } from '../../lib/race/draft'
import { profileFromTrack } from '../../lib/race/race-view'
import { headingsFromTrack, type RaceWeather } from '../../lib/race/wind'
import { curvatureFromTrack } from '../../lib/race/corners'
import { setPresenceDetail } from '../../lib/presence'
import type { Side, TurnSource } from '../../lib/free-ride/turns'
import { PlannedRideTurns } from '../../lib/free-ride/deviate'
import { roadsFetcher } from '../../lib/free-ride/roads-source'
import { flagOn, flagRequested, realRoadV2Enabled } from '../../config/flags'
import { routeKey } from '../../lib/indoor/recorder'
import { readTelemetryOn } from '../../lib/ride-telemetry'
import { RideMark } from './RideMark'
import { useRideTelemetry } from './use-ride-telemetry'
import { TurnButtons } from './TurnButtons'
import { joinSurface, joinTail, walkFrom } from '../../lib/free-ride/swap-points'
import { walkSurface } from '../../lib/free-ride/free-ride'
import { rideDem, rideEndpoints } from '../../config/world-endpoints'
import type { SurfaceSegment } from '../../types'

/** ?w3dfly=<m>: fly a plane at that height over the ground instead of riding (v2 only, dev hooks only; null = the ride) */
function rideFlight(): { altitudeM: number } | null {
  if (!devHookEnabled()) return null
  const v = Number(new URLSearchParams(window.location.search).get('w3dfly'))
  return Number.isFinite(v) && v > 0 ? { altitudeM: v } : null
}

const TIME_SCALES = [1, 4, 16] as const
/** Terrain heights for a road swapped ahead (the free ride's own source) */
/** Where the world reads its data (E8a): the build's API base, the map's Terrarium tiles, OpenFreeMap, this site's root */
const ENDPOINTS = rideEndpoints()
/** A free ride walks on when its end is this close (metres; the world builds 15 km ahead) ... */
const FREE_EXTEND_WHEN_M = 10_000
/** ... by this much */
const FREE_EXTEND_BY_M = 15_000
const HUD_HIDDEN_KEY = 'rideplanner:world3d-hud-hidden'
/** The TV shot's name on screen, by kind */
const SHOT_LABEL: Record<ShotKind, string> = { 'heli-track': 'world3d.tvHeli', 'heli-orbit': 'world3d.tvHeli', 'drone-reveal': 'world3d.tvDrone', roadside: 'world3d.tvRoadside', moto: 'world3d.tvMoto' }
// The small floating chips (town, notices, review stats): dark enough to read on a bright sky, a soft shadow, no blur
const PANEL = HUD_CARD
const TRAY_BTN = 'min-h-11 px-3 inline-flex items-center gap-2 rounded-lg border border-white/20 text-[14px] font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white'
const SEG_BTN = 'min-h-11 min-w-11 px-3 text-[14px] font-semibold border-r border-white/15 last:border-r-0 aria-pressed:bg-accent aria-pressed:text-accent-foreground focus-visible:outline-2 focus-visible:outline-white'

type Status = { kind: 'loading'; progress: LoadProgress | null } | { kind: 'ready' } | { kind: 'error'; message: string }

/** localStorage, or null where reading it throws (blocked storage) */
/** The key light's height of a picked part (the night's is the moon's) */
const elOfPick = (p: Exclude<TimePickV2, 'auto'>): number => (p === 'night' ? MOON_EL : lightFor(p).el)
/** The sun's height as the ambient sound reads it (a picked night is under the horizon) */
const soundElOfPick = (p: Exclude<TimePickV2, 'auto'>): number => (p === 'night' ? -10 : lightFor(p).el)

function safeStorage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** ?w3dghosts=previous:8,estimated:-4 (review): ghost kinds at metres ahead of us */
function parseReviewGhosts(v: string | null): Array<{ kind: GhostKind; aheadM: number }> | null {
  if (!v) return null
  const out: Array<{ kind: GhostKind; aheadM: number }> = []
  for (const part of v.split(',')) {
    const [kind, m] = part.split(':')
    if ((kind === 'previous' || kind === 'estimated') && Number.isFinite(Number(m))) out.push({ kind, aheadM: Number(m) })
  }
  return out.length ? out : null
}

/** WebGL2 is there (asked once per page: a throwaway context is slow to make, seconds in software) */
let webgl: boolean | null = null
function webglOk(): boolean {
  if (webgl !== null) return webgl
  try {
    const c = document.createElement('canvas')
    const gl = c.getContext('webgl2')
    webgl = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    webgl = false
  }
  return webgl
}

/** Full-screen 3D world for the route: loads tiles with progress, then flies (lazy chunk with three.js) */
/**
 * `raceStage`: ride a stage of a stage race (the ride app's race page): Get ready starts that
 * stage's race, and the results sheet goes back to the race page
 */
/** The world's weather as the race reads it (wind and a wet road) */
function raceWeatherOf(m: WeatherMood | null): RaceWeather | undefined {
  return m ? { windKmh: m.windKmh, windFromDeg: m.windFromDeg, wet: m.wet } : undefined
}

const CompanionRideStart = lazy(() => import('../../companion/RaceLauncher').then(m => ({ default: m.RideStart })))
const CompanionHost = lazy(() => import('../../companion/Host'))

export default function World3dView({ initialRace, points, around, onCross, initialWorkout, scenic, openWorld, worldStart, scenicWorld = null, onClose, raceStage = null, onOneDayRace, routeName, freeRide = null }: {
  points: ElevationPoint[]
  around?: AroundLeg
  onCross?: (next:Journal)=>void
  initialWorkout?: WorkoutPick | null
  scenic?: WorldOptions['scenic']
  /** The open world this route rides through (scenic-tours.ts world stages) */
  worldStart?: Heading
  openWorld?: { id: string; route: string; free?: boolean; raceRoad?: boolean }
  /**
   * Free ride turns (the Ride app's #/free): Left / Right before a
   * junction re-walk the road ahead. Optional, never waits: no press is straight on
   */
  freeRide?: TurnSource | null
  /** Handcrafted procedural 3D world spec (#/scenic/<id>): bypasses backend tiles for an instant bespoke ride */
  scenicWorld?: ScenicRideSpec | null
  /** The route's name, for the loading screen (the Ride app's route screen) */
  routeName?: string
  onClose: () => void
  initialRace?: boolean
  raceStage?: RaceStageContext | null
  /** A one-day race is over (the ride app keeps it in its Races list) */
  onOneDayRace?: (race: Race, config: FieldConfig, seed: number) => void
}) {
  const { t, i18n } = useTranslation()
  const stageRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<WorldHandle | null>(null)
  const [status, setStatus] = useState<Status>(() => (webglOk() ? { kind: 'loading', progress: null } : { kind: 'error', message: t('world3d.noWebgl') }))
  const [notes, setNotes] = useState<string[]>([])
  // The loading screen (WorldLoader.tsx): the corridor data's share in, the biggest climb's col
  // name once /cols answers, and whether it has faded out over the built world
  const [prep, setPrep] = useState(0)
  const [loaderGone, setLoaderGone] = useState(false)
  // The opening's swoop (intro-scene.ts): the HUD and controls wait for the ride camera
  const [opening, setOpening] = useState(true)
  const hideLoader = useCallback(() => setLoaderGone(true), [])
  const biggestClimb = useMemo(() => {
    const all = climbsFor(points)
    return all.length ? all.reduce((a, c) => (c.gain > a.gain ? c : a)) : null
  }, [points])
  const [climbName, setClimbName] = useState<string | null>(null)
  const loaderGain = useMemo(() => totalGain(points.map((p) => p.elevation)), [points])
  const [hud, setHud] = useState<(HudState & { draft: number }) | null>(null)
  const [stats, setStats] = useState<RenderStats | null>(null)
  // Indoor S2-B1: the world waits paused until a ride starts from "Ride indoors"
  const [paused, setPaused] = useState(true)
  const [power, setPower] = useState(DEFAULT_POWER_W)
  // The ambient sound's inputs that change faster than the HUD: the rider's power, the climbs' marks
  const powerWRef = useRef(DEFAULT_POWER_W)
  const climbsRef = useRef<ClimbMark[]>([])
  const [timingMarks, setTimingMarks] = useState<ClimbMark[]>([])
  const publishClimbs = useCallback((marks: ClimbMark[]) => {
    climbsRef.current = marks
    setTimingMarks(marks)
  }, [])
  // Preview rides can run without an activity recorder. Count only unpaused
  // time so a scheduled sunset does not advance while the rider is stopped.
  const previewTime = useRef({ ms: 0, since: 0 })
  useEffect(() => {
    if (paused || status.kind !== 'ready') return
    const time = previewTime.current
    time.since = performance.now()
    return () => {
      time.ms += performance.now() - time.since
      time.since = 0
    }
  }, [paused, status.kind])
  const restart = useCallback(() => {
    const time = previewTime.current
    time.ms = 0
    if (time.since) time.since = performance.now()
    worldRef.current?.restart()
  }, [])
  // Zwift controller buttons mapped in the Garage (controller-map.ts): looks turn the free-look
  // camera (back to the view after its quiet 3 s, a second press turns back), the HUD hides
  // Hide display (the eye button, or a Zwift button mapped to toggleHud): only the world and a
  // faint handle stay; a tap anywhere brings the display back (on the click, not the press: the
  // Close button reappears under the handle, and a press that revealed it would then click it).
  // A tap in a TV shot also ends the shot (the press, below). Kept for the session
  const w3dSearch = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const cleanMode = w3dSearch?.get('w3dclean') === '1'
  const camParam = w3dSearch?.get('w3dcam')
  const startMRaw = w3dSearch?.get('w3dstartM')
  const startMParam = around ? NaN : startMRaw !== null && startMRaw !== '' ? Number(startMRaw) : NaN
  const [hudHidden, setHudHidden] = useState(() => {
    if (cleanMode) return true
    try {
      return typeof window !== 'undefined' && window.sessionStorage.getItem(HUD_HIDDEN_KEY) === '1'
    } catch {
      return false
    }
  })
  useEffect(() => {
    if (cleanMode) return
    try {
      window.sessionStorage.setItem(HUD_HIDDEN_KEY, hudHidden ? '1' : '0')
    } catch {
      // Blocked storage: the choice holds for this view only
    }
  }, [hudHidden, cleanMode])
  // Free ride turns: a press (button, arrow key, a controller button mapped in the Garage) asks
  // for the turn at the next junction; the road ahead is walked again from it, nothing waits
  // A planned ride (not a race stage, the free ride brings its own): Left / Right leave the route
  // at a junction and ride on free from there (deviate.ts); dark behind ?ff=freeturns
  const useV2 = realRoadV2Enabled(!!(scenic || scenicWorld || openWorld), !!freeRide)
  const plannedTurns = useMemo(() => (!freeRide && !raceStage && !scenic && !scenicWorld && flagOn('freeturns') && points.length > 1 ? new PlannedRideTurns(points, roadsFetcher()) : null), [freeRide, raceStage, scenic, scenicWorld, points])
  const navigation = useMemo(() => openWorld?.free && !raceStage ? new WorldRide(compiledWorld(openWorld.id, openWorld.route), undefined, worldStart) : null, [openWorld, raceStage, worldStart])
  const worldPath = useMemo(() => !openWorld || raceStage ? null
    : around?.path ?? navigation ?? new WorldRide(compiledWorld(openWorld.id, openWorld.route), openWorld.route), [around,navigation,openWorld,raceStage])
  const rare = useMemo(() => worldPath && encounter(worldPath.graph.w, i18n.language), [worldPath, i18n.language])
  const discovery = useMemo(() => worldPath && new WorldExploration(worldPath, safeStorage()), [worldPath])
  const [notices] = useState(() => new LiveNotices())
  const [discovered, setDiscovered] = useState<{ text: string; seal?: LandmarkStamp } | null>(null)
  useEffect(() => {
    if (!discovered) return
    const timeout = window.setTimeout(() => setDiscovered(null), 3500)
    return () => window.clearTimeout(timeout)
  }, [discovered])
  useEffect(() => {
    if (!discovery) return
    const save = () => {
      discovery.save()
      around?.checkpoint()
    }
    const timer = window.setInterval(save, 5000)
    window.addEventListener('pagehide', save)
    document.addEventListener('visibilitychange', save)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pagehide', save)
      document.removeEventListener('visibilitychange', save)
      save()
    }
  }, [discovery,around])
  const turnSource: TurnSource | null = navigation ?? freeRide ?? plannedTurns
  const freeRideRef = useRef(turnSource)
  useEffect(() => { freeRideRef.current = turnSource }, [turnSource])
  const riderMRef = useRef(0)
  const [turnVersion, setTurnVersion] = useState(0)
  const turnsAllowedRef = useRef(true)
  // The world follows: a press that changed the road ahead swaps the world's road from the junction
  const followRef = useRef<(src: TurnSource, atM: number) => void>(() => {})
  const aroundTurn = useRef<((dir:Direction)=>void) | null>(null)
  const turn = useCallback((side: Side) => {
    if (aroundTurn.current) {
      aroundTurn.current(side==='left' ? -1 : 1)
      return
    }
    const p = freeRideRef.current
    if (!p || !turnsAllowedRef.current) return
    const before = p.ridePath()?.path.walk ?? null
    void p.turn(side, riderMRef.current).then((r) => {
      setTurnVersion(p.version)
      if (r && (p instanceof WorldRide || (p.ridePath()?.path.walk ?? null) !== before)) followRef.current(p, r.atM)
    }, () => {})
  }, [])
  const onControllerAction = useCallback((a: ControllerAction) => {
    if (a === 'turnLeft' || a === 'turnRight') turn(a === 'turnLeft' ? 'left' : 'right')
    if (a === 'toggleHud') setHudHidden((h) => !h)
    const dx = controllerLook(a)
    if (dx !== undefined) worldRef.current?.look(dx, 0)
  }, [turn])
  const racing = useRef(!!raceStage)
  const raceRoad = useRef(!!raceStage)
  const ergShiftRef = useRef<((delta: number) => boolean) | null>(null)
  const ergTrimRef = useRef<((deltaW: number) => boolean) | null>(null)
  const ride = useIndoorRide(power, points, {
    routeName, initialWorkout, ready: status.kind === 'ready', isRace: () => racing.current, setPaused, restart, onControllerAction,
    onErgShift: (d) => ergShiftRef.current?.(d) ?? false,
    onErgTrim: (w) => ergTrimRef.current?.(w) ?? false,
    worldId: around ? undefined : openWorld?.id,
    journeyKey: around ? 'around-world-v1' : undefined,
    paused: paused || (!!around && status.kind!=='ready'),
    figures: around && hud ? {...hud, journeyM:around.offset+hud.distanceM} : hud,
  })
  const pendingReady = ride.pendingReady
  // Race mode (?ff=world3d,race): AI riders on our road. The draft factor lowers the world's CdA
  // (slider and trainer rides) and the trainer's Cw in SIM (IndoorSession.setDraft)
  const baseRiderRef = useRef<SpeedRider | null>(null)
  const draftRef = useRef(1)
  const est = ride.ghosts.estimate
  // In a race the world rides with the race's speed cap (a sprint can go past 54 km/h)
  const vmaxRef = useRef<number | undefined>(undefined)
  // The weather the world draws now (fixed pick or live): the race reads its wind and wet road
  const moodRef = useRef<WeatherMood | null>(null)
  const phoneRadio = useRef<SendRadio | null>(null)
  const radioCueRef = useRef<((kind: RadioCueKind, call: RadioCall) => void) | null>(null)
  const [raceViewMode, setRaceViewMode] = useState<RaceViewMode>(() => readRaceViewMode(typeof window !== 'undefined' ? safeStorage() : null))
  const race = useRace({ ftpW: est.ftpW, kg: est.kg, cda: est.cda, isDefault: est.isDefault, profileFtpW: est.profileFtpW }, (f, racing, vmax) => {
    draftRef.current = f
    vmaxRef.current = racing ? vmax ?? RACE_MAX_SPEED_MS : undefined
    const base = baseRiderRef.current
    if (base) worldRef.current?.setRider({ ...base, cda: base.cda * f, vmax: vmaxRef.current })
    ride.session.setDraft(f)
  }, raceStage, onOneDayRace, (kind, call) => radioCueRef.current?.(kind, call), raceViewMode === 'tv' && !hudHidden, initialRace)
  const raceRef = useRef(race)
  useEffect(() => { raceRef.current = race })
  const sampleHud = useCallback((frame: HudState) => {
    // Race physics combines wind and drafting. Only the latter should soften the wind sound.
    const race = raceRef.current
    const sample = race.sampleHud(frame.distanceM)
    const draft = race.active ? (sample ?? race.hud)?.draft ?? 1 : draftRef.current
    setHud({ ...frame, draft })
  }, [])
  const viewSize = useViewSize()
  const [companion, setCompanion] = useState<'off' | 'open' | 'paired' | 'disabled'>('off')
  const riding = ride.mode !== 'preview'
  if ((!riding || ride.done) && companion !== 'off') setCompanion('off')
  const trainerRide = ride.mode === 'trainer'
  const [timeScale, setTimeScale] = useState<number>(1)
  const [cam, setCam] = useState<CameraMode>(() => (camParam === 'drone' ? 'drone' : 'chase'))
  const [route, setRoute] = useState<RouteWorld | null>(null)
  const [mapLines, setMapLines] = useState<MapLines[]>([])
  // The rider's ground is not built yet (after Start again, or a ×16 ride outran the stream)
  const [waitingGround, setWaitingGround] = useState(false)
  const [waitingWhy, setWaitingWhy] = useState('')
  // The minimap: the rider's choice, else shown on a laptop and hidden on a phone (the compact HUD
  // keeps the world clear; Controls > Show map brings it back)
  const [mapShown, setMapShown] = useState(() => readMinimapShown(typeof window !== 'undefined' ? safeStorage() : null, typeof window !== 'undefined' && window.innerWidth >= 640 && window.innerHeight >= 500))
  const layout = useHudLayout()
  // ---------- the road swapped ahead (free ride turns, leaving a planned route) ----------
  // The route as ridden: the world's first points until a turn, then the ridden part and the new
  // road (lib/free-ride/swap-points.ts). The world is not rebuilt: it swaps its road from the
  // junction on (world-scene swapAhead); the recorder reads positions from these points
  const [ridePoints, setRidePoints] = useState(points)
  const ridePointsRef = useRef(points)
  useEffect(() => {
    ridePointsRef.current = points
    setRidePoints(points)
  }, [points])
  const [swapSurface, setSwapSurface] = useState<SurfaceSegment[] | null>(null)
  const [routeVersion, setRouteVersion] = useState(0)
  /** Left the planned route: no to-go, no ETA, no ghosts (they ride the plan) */
  const [offPlan, setOffPlan] = useState(false)
  const swapCtrlRef = useRef<AbortController | null>(null)
  useEffect(() => {
    const c = new AbortController()
    swapCtrlRef.current = c
    return () => c.abort()
  }, [points])
  const syncNetwork = useCallback((nav: WorldRide) => {
    const next = nav.points()
    const changed = worldRef.current?.setWorldPath?.(next)
    if (!changed) {
      nav.revert()
      return false
    }
    ridePointsRef.current = next
    setRidePoints(next)
    ride.session.setRoute(next)
    setRoute({ ...changed })
    setRouteVersion(v => v + 1)
    setTurnVersion(nav.version)
    publishClimbs(nameClimbs(nav,climbMarks(climbsFor(next), new Map(), Infinity)))
    worldRef.current?.setClimbs(climbsRef.current)
    return true
  }, [ride.session, publishClimbs])
  const chooseExit = useCallback((dir:Direction) => {
    if (around?.choose(dir,riderMRef.current,syncNetwork)) setTurnVersion(v=>v+1)
  }, [around,syncNetwork])
  useEffect(() => {
    aroundTurn.current=around ? chooseExit : null
  }, [around,chooseExit])
  const followQueueRef = useRef<Promise<unknown>>(Promise.resolve())
  const follow = useCallback((src: TurnSource, atM: number) => {
    if (src instanceof WorldRide) { syncNetwork(src); return }
    const run = async () => {
      const w = worldRef.current
      const rp = src.ridePath()
      const signal = swapCtrlRef.current?.signal
      const proj = routeRef.current?.proj
      if (!w || !rp || !proj || signal?.aborted) return
      const undo = () => {
        src.revert()
        setTurnVersion(src.version)
      }
      const joined = await joinTail(ridePointsRef.current, atM, walkFrom(rp.path.walk, atM - rp.atM), { dem: rideDem, signal }).catch(() => null)
      if (!joined || worldRef.current !== w || signal?.aborted) return undo()
      // The new road's corridor data, asked for its points only (the world reads it first there)
      const tailPts = joined.points.slice(joined.junctionIdx)
      const sources = useV2 ? undefined : {
        landcover: createLandcoverSource(ENDPOINTS.api, tailPts, proj, signal),
        extras: createWorldExtrasSource(ENDPOINTS.api, tailPts.map((p) => ({ lng: p.lng, lat: p.lat, distance: p.distance })), proj, signal),
        tint: createTintSource(ENDPOINTS.api, tailPts, proj, signal),
        crops: createCropsSource(ENDPOINTS.api, tailPts, proj, signal),
        forest: createForestSource(ENDPOINTS.api, tailPts, proj, signal),
      }
      const r = await w.swapAhead(joined.points, joined.junctionIdx, sources).catch(() => null)
      if (!r || worldRef.current !== w) return undo()
      ridePointsRef.current = joined.points
      setRidePoints(joined.points)
      ride.session.setRoute(joined.points)
      setRoute({ ...r.route })
      setRouteVersion((v) => v + 1)
      const planned = src !== freeRideRef0.current
      setSwapSurface(joinSurface(planned ? surfaceBaseRef.current : null, rp.atM, walkSurface(rp.path.graph, rp.path.walk)))
      if (planned) setOffPlan(true)
      const routeEnd = r.route.track.truncated ? r.route.track.total : Infinity
      publishClimbs(climbMarks(climbsFor(joined.points), new Map(), routeEnd))
      w.setClimbs(climbsRef.current)
    }
    const p = followQueueRef.current.then(run, run)
    followQueueRef.current = p.catch(() => null)
  }, [ride.session, syncNetwork, publishClimbs, useV2])
  useEffect(() => { followRef.current = follow }, [follow])
  const freeRideRef0 = useRef(freeRide)
  useEffect(() => { freeRideRef0.current = freeRide }, [freeRide])
  const routeRef = useRef<RouteWorld | null>(null)
  useEffect(() => { routeRef.current = route }, [route])
  const hudData = useHudData(ride, hud, ridePoints)
  // The Controls tray above the bottom strip: open before the ride (Ride indoors, camera, light,
  // time live there), closed while riding; the rider's last tap holds until the ride starts or ends.
  // "End ride?" opens it: the inline confirm lives there
  const [trayPick, setTrayPick] = useState<{ riding: boolean; open: boolean } | null>(null)
  // Review aid: ?w3dtray=closed|open pins the tray's default (shots of the riding strip before a ride)
  const trayParam = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('w3dtray') : null
  const trayDefault = trayParam === 'closed' ? false : trayParam === 'open' ? true : !riding
  const trayOpen = ride.endAsk || (trayPick && trayPick.riding === riding ? trayPick.open : trayDefault)
  const trayId = useId()
  const bottomRef = useRef<HTMLDivElement>(null)
  const toggleMap = () => {
    setMapShown((v) => {
      writeMinimapShown(safeStorage(), !v)
      return !v
    })
  }
  const mapSize = typeof window !== 'undefined' && (window.innerWidth < 640 || window.innerHeight < 500) ? 104 : layout === 'tv' ? 176 : 148
  // Review aids: ?stats shows the frame budget, ?w3dkm=12 starts at km 12
  const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const showStats = !!query?.has('stats')
  // During a ride only a post-quality change feeds telemetry. Preserve
  // every sample in the review panel and during the Auto preview probe.
  const reportFrames = useRef(true)
  useEffect(() => { reportFrames.current = showStats || !riding }, [showStats, riding])
  const reportStats = useCallback((next: RenderStats) => {
    const all = reportFrames.current
    setStats(prev => all || next.quality !== prev?.quality ? next : prev)
  }, [])
  const startKm = Number(query?.get('w3dkm') ?? 0)
  // ?w3dmaxkm=3 rides only the first 3 km (tests and reviews: a small world builds in seconds)
  const maxKm = around ? 0 : Number(query?.get('w3dmaxkm') ?? 0)
  // ?w3dlight=auto|dawn|morning|midday|golden|dusk, ?w3dseason=auto|spring|summer|autumn|winter, ?w3dq=full|light|off|auto
  const lightParam = query?.get('w3dlight')
  const seasonParam = query?.get('w3dseason')
  // The season: Auto (the ride's departure date, today when none) or the rider's pick, remembered.
  // A change repaints the world live (nothing is rebuilt)
  // A dated ride follows the calendar. Undated first rides open in the study light.
  const rideDate = useRouteStore((s) => around ? null : s.departureTime)
  const [seasonPick, setSeasonPick] = useState<SeasonPick>(() => {
    const fromUrl = (SEASON_PICKS as string[]).includes(seasonParam ?? '') ? (seasonParam as SeasonPick) : null
    if (scenicWorld) return fromUrl ?? scenicWorld.defaultSeason
    const stored = typeof window !== 'undefined' ? safeStorage()?.getItem(SEASON_KEY) ?? null : null
    return fromUrl ?? ((SEASON_PICKS as string[]).includes(stored ?? '') ? (stored as SeasonPick) : rideDate ? 'auto' : 'summer')
  })
  // The route's real surface (BRouter way tags, or the tile lookup): the ribbon's look and the rolling resistance
  const plannerSurface = useRouteStore(selectSurface)
  // WorldRide changes its itinerary in place on turns. Fixed races have no navigation.
  const worldSurface = useMemo(() => {
    if (!openWorld) return null
    if (worldPath) return worldPath.surfaces()
    const world = compiledWorld(openWorld.id, openWorld.route)
    return world.def.roads.some(r => r.cobblesFromM !== undefined) ? new WorldRide(world, openWorld.route).surfaces() : []
  }, [openWorld, worldPath, routeVersion])
  // Review tool only: stretches from a BRouter route's way tags (w3d-shots --surface; the review build has no backend)
  const surfaceStretches = (devHookEnabled() ? (window as unknown as { __w3dSurface?: typeof plannerSurface }).__w3dSurface : null) ?? worldSurface ?? swapSurface ?? plannerSurface
  // The planned route's own surface: the part before a junction left by keeps it
  const surfaceBaseRef = useRef(plannerSurface)
  useEffect(() => { surfaceBaseRef.current = plannerSurface }, [plannerSurface])
  const surfaceRef = useRef(surfaceStretches)
  // The local season: Auto reads the ride date where the ride is (January is summer in Cape Town)
  const routeLat = points[0]?.lat ?? 45
  const autoSeason = resolveLocalSeason('auto', rideDate, routeLat).season
  const season = resolveLocalSeason(seasonPick, rideDate, routeLat).season
  const seasonRef = useRef(season)
  const pickSeason = (p: SeasonPick) => {
    setSeasonPick(p)
    try {
      safeStorage()?.setItem(SEASON_KEY, p)
    } catch {
      // Blocked storage: the pick holds for this view only
    }
  }
  // The time of day: Auto (now, the real sun over the middle of the route) or a painted light,
  // remembered. Auto follows the clock every minute; a change re-grades live
  // Both the streamed sky and open worlds can follow the sun below the horizon.
  const nightWorld = (useV2 || !!openWorld) && !readW3dQuery().nightOff
  const timePicks = nightWorld ? TIME_PICKS_V2 : TIME_PICKS
  const [timePick, setTimePick] = useState<TimePickV2>(() => {
    const fromUrl = (timePicks as string[]).includes(lightParam ?? '') ? (lightParam as TimePickV2) : null
    if (scenicWorld) return fromUrl ?? scenicWorld.defaultLight
    let stored: string | null = null
    try {
      stored = typeof window !== 'undefined' ? safeStorage()?.getItem(TIME_KEY) ?? null : null
    } catch {
      stored = null
    }
    return fromUrl ?? ((timePicks as string[]).includes(stored ?? '') ? (stored as TimePickV2) : rideDate ? 'auto' : 'midday')
  })
  // Local mean solar time, independent of the computer's time zone.
  // Manual changes only affect illumination for this ride.
  const [solarMinutes, setSolarMinutes] = useState<number | null>(null)
  // A ride-only option. Advancing local solar time never changes the
  // simulation rate, activity timestamps or the saved light preset.
  const [daylight,setDaylight]=useState(false)
  const [solarShift,setSolarShift]=useState(0)
  useEffect(()=>{
    if(!daylight||paused||status.kind!=='ready')return
    let at=performance.now()
    const timer=window.setInterval(()=>{
      const now=performance.now()
      const delta=Math.min(6000,now-at)
      at=now
      setSolarShift(m=>(m+delta/10000)%1440)
    },5000)
    return ()=>window.clearInterval(timer)
  },[daylight,paused,status.kind])
  const pickSolar=(minutes:number|null)=>{
    setSolarShift(0)
    setSolarMinutes(minutes)
    if(minutes===null)setDaylight(false)
  }
  const pickTime = (p: TimePickV2) => {
    setDaylight(false)
    setSolarShift(0)
    setSolarMinutes(null)
    setTimePick(p)
    try {
      safeStorage()?.setItem(TIME_KEY, p)
    } catch {
      // Blocked storage: the pick holds for this view only
    }
  }
  // The weather: Live (today's real weather at the route) or a fixed weather, remembered
  // (lib/world3d/weather-pick.ts). Any time of day; in a race everyone rides in it
  const [weatherPick, setWeatherPick] = useState<WeatherPick>(() => (scenicWorld ? scenicWorld.defaultWeather : readWeatherPick(typeof window !== 'undefined' ? safeStorage() : null, around ? 'fronts' : scenic ? 'clear' : 'live')))
  const pickWeather = (p: WeatherPick) => {
    setWeatherPick(p)
    writeWeatherPick(safeStorage(), p)
  }
  // TV cameras while riding (tv-camera.ts): frequency remembered per device
  const [tvPick, setTvPick] = useState<TvPick>(() => readTvPick(typeof window !== 'undefined' ? safeStorage() : null))
  const tvRef = useRef(tvPick)
  const [frameRate, setFrameRate] = useState(() => readRideFrameRate(safeStorage(), query?.get('w3dfps')))
  const [rideSize, setRideSize] = useState(() => readRideSize(safeStorage()))
  const sizeRef = useRef(rideSize)
  const [viewport] = useState(() => rideViewport(() => stageRef.current, () => sizeRef.current))
  const frameRateRef = useRef(frameRate)
  const pickFrameRate = (rate: RideFrameRate) => {
    frameRateRef.current = rate
    setFrameRate(rate)
    writeRideFrameRate(safeStorage(), rate)
  }
  const raceFocusRef = useRef<number | null>(null)
  raceFocusRef.current = race.focusedGroup
  const pickTv = (p: TvPick) => {
    setTvPick(p)
    writeTvPick(safeStorage(), p)
    if (p === 'off') {
      raceFocusRef.current = null
      race.focusGroup(null)
    }
  }
  // Road-race display: TV graphics or the previous data HUD, remembered per device.
  const pickRaceViewMode = useCallback((mode: RaceViewMode) => {
    setRaceViewMode(mode)
    writeRaceViewMode(safeStorage(), mode)
    if (mode === 'data') {
      raceFocusRef.current = null
      raceRef.current.focusGroup(null)
    }
  }, [])
  const closeBroadcast = useCallback(() => pickRaceViewMode('data'), [pickRaceViewMode])
  const focusRaceGroup = useCallback((id: number | null) => {
    raceFocusRef.current = id
    raceRef.current.focusGroup(id)
    if (id === null || tvPick === 'off') return
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      if (raceFocusRef.current !== id) return
      const world = worldRef.current
      if (!world) return
      if (!world.tvNow()) {
        raceFocusRef.current = null
        raceRef.current.focusGroup(null)
        useRouteStore.getState().addToast(t('raceMode.broadcastCameraBusy'), 'info')
      }
    }))
  }, [t, tvPick])
  // The live sky now (the Live choice's icon and label), null until known
  const [liveSky, setLiveSky] = useState<SkyKind | null>(null)
  const [sunSample, setSunSample] = useState(() => ({ clock: Date.now(), m: 0, elapsed: 0 }))
  const { clock } = sunSample
  useEffect(() => {
    if (timePick !== 'auto' || solarMinutes !== null) return
    const sample = () => {
      const { ms, since } = previewTime.current
      const elapsed = ride.session.elapsedS() || (ms + (since ? performance.now() - since : 0)) / 1000
      setSunSample({ clock: Date.now(), m: riderMRef.current, elapsed })
    }
    const initial = window.setTimeout(sample, 0)
    const id = window.setInterval(sample, 60_000)
    return () => {
      window.clearTimeout(initial)
      window.clearInterval(id)
    }
  }, [timePick, solarMinutes, ride.session])
  const realSun = useMemo(() => {
    const here = ridePoints.find(p => p.distance >= sunSample.m) ?? ridePoints.at(-1)
    const when = rideDate && !Number.isNaN(rideDate.getTime())
      ? new Date(rideDate.getTime() + sunSample.elapsed * 1000)
      : new Date(sunSample.clock)
    return here ? sunPosition(when, here.lat, here.lng) : { el: 42, az: 180 }
  }, [ridePoints, sunSample, rideDate])
  const autoSun = useMemo(() => nightWorld ? sunLightV2(realSun) : sunLight(realSun), [realSun, nightWorld])
  // Review aid: ?w3dsunahead=20 turns a painted light's sun to the route's opening heading (+20°),
  // so halo and god-ray reviews look into the light
  const sunAheadParam = query?.get('w3dsunahead')
  const [sunAheadAz, setSunAheadAz] = useState<number | null>(null)
  const [sunAheadOn, setSunAheadOn] = useState(true)
  // Set once, from the first HUD (state adjusted during render, not in an effect)
  if (sunAheadParam != null && sunAheadAz == null && hud) setSunAheadAz((hud.heading * 180) / Math.PI + (Number(sunAheadParam) || 0))
  const manualSun = useMemo(() => {
    if (solarMinutes === null) return null
    const mid = points[Math.floor(points.length / 2)]
    const month = { spring: 3, summer: 6, autumn: 9, winter: 0 }[season]
    const date = new Date(Date.UTC(new Date(clock).getUTCFullYear(), (month + (mid.lat < 0 ? 6 : 0)) % 12, 15)
      + (solarMinutes + solarShift - mid.lng * 4) * 60_000)
    const sun = sunPosition(date, mid.lat, mid.lng)
    return { light: nightWorld ? sunLightV2(sun) : sunLight(sun), elevation: sun.el }
  }, [solarMinutes, solarShift, points, season, clock, nightWorld])
  const lightSpec: V2LightSpec = useMemo(() => {
    if (manualSun) return manualSun.light
    if (timePick === 'auto') return autoSun
    if (sunAheadAz == null || !sunAheadOn) return timePick
    return { from: timePick, to: timePick, t: 0, el: elOfPick(timePick), az: sunAheadAz, nearest: timePick }
  }, [timePick, autoSun, sunAheadAz, sunAheadOn, manualSun])
  const timeShown = typeof lightSpec === 'string' ? lightSpec : lightSpec.nearest
  const lightRef = useRef(lightSpec)
  const [lightOpen, setLightOpen] = useState(false)
  const lightOpenRef = useRef(false)
  useEffect(() => { lightOpenRef.current = lightOpen }, [lightOpen])
  // The Data sources sheet (DataSources.tsx); closing it puts the focus back on its link
  const [sourcesOpen, setSourcesOpen] = useState(false)
  const sourcesOpenRef = useRef(false)
  useEffect(() => { sourcesOpenRef.current = sourcesOpen }, [sourcesOpen])
  const closeSources = () => {
    setSourcesOpen(false)
    focusSourcesLink()
  }
  // Detail level: Auto (by the GPU) or the rider's pick, remembered; ?w3ddetail=low|medium|high|ultra|epic for reviews.
  // A change applies live (pixel ratio, shadows, view distance, post tier)
  const detailParam = query?.get('w3ddetail')
  const [detailPick, setDetailPick] = useState<DetailPick>(() => {
    if (detailParam === 'auto' || detailParam === 'low' || detailParam === 'medium' || detailParam === 'high' || detailParam === 'ultra' || detailParam === 'epic') return detailParam
    return readDetailPick(typeof window !== 'undefined' ? safeStorage() : null)
  })
  // Review aid: ?w3dgpu=Adreno (TM) 740 stands in for the renderer string (the auto tier and its warm-up)
  const [gpu] = useState(() => {
    const caps = typeof window !== 'undefined' ? probeGpu() : { renderer: '', maxTextureSize: 4096, mobile: false }
    const gpuParam = query?.get('w3dgpu')
    return gpuParam ? { ...caps, renderer: gpuParam } : caps
  })
  // Auto starts from the GPU's tier (or the warm-up's remembered step-down for this GPU)
  const [autoDetail, setAutoDetail] = useState<DetailTier>(() => autoTierFor(gpu, typeof window !== 'undefined' ? safeStorage() : null, Date.now()))
  const detail = detailFor(detailPick, gpu, autoDetail)
  const pickDetail = (p: DetailPick) => {
    setDetailPick(p)
    writeDetailPick(safeStorage(), p)
  }
  // The geometry half of the level comes with a build: a new tier rebuilds the world where it
  // stands in preview; during a ride the rendering half applies live and the geometry waits
  const [vegetation, setVegetation] = useState(() => readVegetation(safeStorage()))
  const [builtVegetation, setBuiltVegetation] = useState(vegetation)
  if (!riding && builtVegetation !== vegetation) setBuiltVegetation(vegetation)
  const [geoTier, setGeoTier] = useState(detail.tier)
  if (!riding && detail.tier !== geoTier) setGeoTier(detail.tier)
  const enhancedVegetation = useV2 && geoTier === 'epic' && builtVegetation
  const telemetryOn = useMemo(() => readTelemetryOn(useV2 && flagRequested('worldv2')), [useV2])
  // RT1: ride telemetry (samples every 5 s, events, the Mark button), logged-in riders who have it on
  const hudRef = useRef<HudState | null>(null)
  hudRef.current = hud
  const telemetry = useRideTelemetry({
    worldRef,
    stageRef,
    enabled: telemetryOn,
    rideKey: useMemo(() => routeKey(points), [points]),
    world: useV2 ? 'v2' : 'v1',
    ready: status.kind === 'ready',
    load: status.kind === 'loading' ? status.progress : null,
    tier: geoTier,
    post: stats?.quality ?? null,
    getHud: () => (hudRef.current ? { distanceM: hudRef.current.distanceM, speedKmh: hudRef.current.speedKmh, finished: hudRef.current.finished } : null),
  })
  // Live presence (hooks/use-presence): the ride's phase, mode and detail tier, at the route
  // start's ~20 km cell. A module value, no render; cleared when the 3D view closes
  useRideAnalytics({
    status: status.kind, mode: ride.mode,
    course: around ? 'journey' : scenic || scenicWorld || openWorld ? 'world' : 'roads',
    activity: race.stage || race.setup.kind === 'race' ? 'race' : ride.workout.active ? 'workout' : 'ride',
    finished: !!race.results || (!around && !!hud?.finished),
  })
  const presenceScreen = race.results ? 'results' : riding ? 'riding' : 'get-ready'
  const presenceMode = race.stage ? 'stage-race' : race.setup.kind === 'race' ? 'race' : 'free-ride'
  const start = points[0]
  useEffect(() => {
    setPresenceDetail({ screen: presenceScreen, mode: presenceMode, tier: detail.tier, lat: start?.lat, lng: start?.lng })
  }, [presenceScreen, presenceMode, detail.tier, start?.lat, start?.lng])
  useEffect(() => () => setPresenceDetail(null), [])
  // Warm-up probe on Auto (lib/world3d/detail.ts): in preview, once the world stands, a few fps
  // readings decide; too slow steps the tier down one (a rebuild) and probes again, remembered for
  // this GPU. Never during a ride, while the ground streams in, or on a picked tier.
  // Review aid: ?w3dwarmfps=30 stands in for the measured fps
  const warmFpsParam = Number(query?.get('w3dwarmfps') ?? NaN)
  const warmRef = useRef<{ tier: DetailTier | null; n: number; fps: number[]; done: boolean; seen: RenderStats | null; started: boolean }>({ started: false, tier: null, n: 0, fps: [], done: false, seen: null })
  useEffect(() => {
    const w = warmRef.current
    // Warm up only before the first pedal stroke. Rebuilding on a later
    // pause would reset a custom start position and discard climb splits.
    if (!paused || riding) w.started = true
    if (w.started) return
    if (detailPick !== 'auto' || riding || !paused || status.kind !== 'ready' || !stats || geoTier !== autoDetail) return
    // A new tier: the readings of the world it replaces do not count
    if (w.tier !== autoDetail) Object.assign(w, { tier: autoDetail, n: 0, fps: [], done: false, seen: stats })
    if (w.done || stats === w.seen) return
    w.seen = stats
    if (waitingGround) {
      w.n = 0
      w.fps = []
      return
    }
    if (++w.n <= WARMUP_SKIP) return
    w.fps.push(Number.isFinite(warmFpsParam) ? warmFpsParam : stats.fps)
    if (w.fps.length < WARMUP_SAMPLES) return
    w.done = true
    // Preserve shadows and traffic at a stable 30 fps on integrated Intel GPUs.
    const next = warmupVerdict(w.fps, autoDetail, /intel.*hd graphics/i.test(gpu.renderer) ? 30 : undefined)
    if (next === autoDetail) return
    writeAutoTier(safeStorage(), gpu.renderer, next, Date.now())
    setAutoDetail(next)
  }, [stats, detailPick, riding, paused, status.kind, geoTier, autoDetail, waitingGround, gpu, warmFpsParam])
  const lastDistRef = useRef<number | null>(null)
  useEffect(() => {
    if (!hud) return
    lastDistRef.current = hud.distanceM
    riderMRef.current = hud.distanceM
  }, [hud])
  // A planned ride offers turns only where its course is free: never in a race or a time trial
  // (fixed course), nor against a previous ride's ghost on this route ("Estimated you", on in
  // every ride, is a pacer and does not hold the rider to the route)
  // A free ride (and a planned ride after leaving the route) goes on as long as the rider likes: no to-go
  const openEnded = !!freeRide || !!navigation || offPlan
  const trainerData = hudData && openEnded ? { ...hudData, openEnded } : hudData
  const turnsAllowed = !!freeRide || !!navigation || (race.setup.kind !== 'race' && !race.active && !(hud?.ghosts ?? []).some((g) => g.kind === 'previous'))
  useEffect(() => { turnsAllowedRef.current = turnsAllowed }, [turnsAllowed])
  // The roads ahead of the rider load as the ride goes (a planned ride's junctions, a free ride's path)
  const preparedAtRef = useRef(-Infinity)
  const hudM = hud ? Math.floor(hud.distanceM / 50) * 50 : null
  useEffect(() => {
    if (hudM !== null && navigation?.extend(hudM)) syncNetwork(navigation)
  }, [navigation, hudM, syncNetwork])
  useEffect(() => {
    const src = turnSource
    if (!src?.prepare || hudM === null || !turnsAllowed || Math.abs(hudM - preparedAtRef.current) < 50) return
    preparedAtRef.current = hudM
    void src.prepare(hudM).then((changed) => { if (changed) setTurnVersion(src.version) }, () => {})
  }, [turnSource, hudM, turnsAllowed])
  // A free ride walks on before its end comes into the world's view: always FREE_EXTEND_WHEN_M decided ahead
  const extendingRef = useRef(false)
  const speedBand = Math.floor((hud?.speedKmh ?? 0) / 5) * 5
  useEffect(() => {
    const src = turnSource
    const rp = src?.ridePath()
    if (!src || !rp || hudM === null || extendingRef.current) return
    const endM = rp.atM + rp.path.lengthM
    if (freeRide && endM - hudM > 2500) return
    const threshold = freeRide ? extendThreshold(speedBand, !!src.ahead(hudM)) : FREE_EXTEND_WHEN_M
    if (endM - hudM > threshold) return
    extendingRef.current = true
    void rp.path.extendFrom(Math.max(0, riderMRef.current - rp.atM), freeRide ? 3500 : FREE_EXTEND_BY_M)
      .then((join) => { if (join !== null) followRef.current(src, rp.atM + join) }, () => {})
      .finally(() => { extendingRef.current = false })
  }, [turnSource, hudM, freeRide, speedBand])
  const qParam = query?.get('w3dq')
  const qualityParam = qParam === 'full' || qParam === 'light' || qParam === 'off' || qParam === 'auto' ? qParam : undefined

  useEffect(() => {
    if (!webglOk()) return
    const ctrl = new AbortController()
    let world: WorldHandle | null = null
    let releaseModels: (() => void) | undefined
    ;(async () => {
      try {
        // Let the loading screen paint before the route is prepared (the whole route, once)
        await new Promise((r) => setTimeout(r, 30))
        if (ctrl.signal.aborted) return
        setLoaderGone(false)
        setOpening(true)
        setPrep(0)
        const base = climbsFor(points)
        const renderer = scenicWorld
          ? import('./scenic-world')
          : useV2 ? import('../world-v2/ride-world-v2') : import('./world-scene')
        const modelsReady = prepareModels(typeof scenic === 'object' ? 'grand-2027' : openWorld?.id, !!scenic).then(release => {
          if (ctrl.signal.aborted) release()
          else releaseModels = release
        })
        const [pending, scene] = await Promise.all([pendingReady, renderer, modelsReady])
        if (ctrl.signal.aborted) return
        const storage = safeStorage()
        const results = await localRaces().catch(() => [])
        const kit = savedKit(storage, hasRainbowPaint(championships(results)), nationalChampionships(results).paint)
        if (ctrl.signal.aborted) return
        const riderKit = { ...chosenFinish(ride.coachOwner), ...(kit ?? { body: '#ec372a', band: '#f2f1ec' }) }
        if (scenicWorld && 'createScenicWorld' in scene) {
          const { createScenicWorld } = scene
          const { buildAtelierWorldData } = await import('../../../packages/atelier/src')
          if (ctrl.signal.aborted) return
          const scenicData = buildAtelierWorldData(scenicWorld.worldId)
          const { track, proj } = scenicData
          const step = track.s[1] - track.s[0]
          const ranges = chunkRanges(track.total)
          const owners = new ChunkOwners(track, ranges)
          const plan: StreamPlan = {
            ranges,
            owners,
            at: (s) => {
              const i = Math.max(0, Math.min(track.n - 1, Math.round(s / step)))
              return { x: track.x[i], z: track.z[i] }
            },
          }
          const scenicRoute: RouteWorld = {
            proj,
            track,
            legs: mergeRepeatedPasses(track),
            index: new RouteIndex(track),
            field: new DistanceField(track, CORRIDOR_HALF_WIDTH_M + 300),
            owners,
            ranges,
            plan,
            summits: climbSummits(track.s, track.y, track.n),
            loops: routeLoops(track),
            prepMs: 0,
          }
          setPrep(1)
          const resumeM = around ? around.journal.at : pending ? pending.samples[pending.samples.length - 1].dist : null
          if (ctrl.signal.aborted || !stageRef.current) return
          setRoute(scenicRoute)
          setMapLines([scenicData.minimapLines])
          const startM = Number.isFinite(startMParam) && startMParam >= 0
            ? startMParam
            : (resumeM ?? lastDistRef.current ?? (Number.isFinite(startKm) ? startKm * 1000 : 0))
          const worldOpts: WorldOptions = {
            raceRoad: () => raceRoad.current,
            frameRate: () => frameRateRef.current,
            riderKit,
            endpoints: ENDPOINTS,
            gpuRenderer: gpu.renderer,
            debug: readW3dQuery(),
            onHud: sampleHud,
            onStats: reportStats,
            onLoad: (p) => { if (!ctrl.signal.aborted) setStatus({ kind: 'loading', progress: p }) },
            onIntroDone: () => { if (!ctrl.signal.aborted) setOpening(false) },
            onReady: (h) => {
              if (ctrl.signal.aborted) return
              setNotes([])
              setStatus({ kind: 'ready' })
              void h
            },
            onWaiting: (w, why) => { setWaitingGround(w); setWaitingWhy(w ? why ?? '' : '') },
            onMap: setMapLines,
            paused: true,
            startM,
            light: lightRef.current as LightSpec,
            theme: RIDE_THEME,
            season: seasonRef.current,
            ...viewport.options(DETAIL_LEVELS[geoTier], qualityParam),
            surface: surfaceRef.current,
            tv: engineTvPick(tvRef.current), tvAlways: () => tvRef.current === 'always',
          }
          world = createScenicWorld(stageRef.current, scenicRoute, points, scenicData, worldOpts)
          worldRef.current = world
          const routeEnd = maxKm > 0 ? maxKm * 1000 : Infinity
          publishClimbs(climbMarks(base, new Map(), routeEnd))
          world.setClimbs(climbsRef.current)
          return
        }
        // The climbs and their col names (one /cols request): the loading screen names the
        // biggest climb, the world puts up its signs
        const named = scenic || openWorld ? Promise.resolve({ climbs: base, names: new Map<number, { name: string; ele: number | null }>() }) : loadRouteClimbs(points, base)
        named.then((rc) => {
          const top = biggestClimb ? rc.climbs.find((c) => Math.abs(c.endDist - biggestClimb.endDist) < 300) : null
          const n = top ? rc.names.get(top.peakIdx) : null
          if (!ctrl.signal.aborted && n) setClimbName(n.name)
        }).catch(() => { /* no /cols: the climb stays unnamed */ })
        // The route's climate window (biomeAt): the ground's look per biome reads it, so the world
        // waits for it a little (a few small static files); past that it reads the fallback grid
        const climate = scenic ? Promise.resolve(null) : loadBiomeField(bboxOfPoints(points), ENDPOINTS.staticBase).catch(() => null)
        const prepared = prepareRoute(navigation || around ? ridePointsRef.current : points, { network: !!openWorld, maxM: maxKm > 0 ? maxKm * 1000 : undefined })
        // World v2 asks its own ground grids per z10 cell (world-v2/ground-sources.ts): no corridor sources for it
        const v2 = useV2
        // ESA WorldCover along the corridor (our backend): fills the ground OSM left untagged. The
        // world waits a little for it; chunks built before it lands (or when it fails) stay as today
        const landcover = prepared && !v2 && !scenic ? createLandcoverSource(ENDPOINTS.api, points, prepared.proj, ctrl.signal) : null
        // OSM extras along the corridor (walls, hedges, power lines, turbines...): the world waits a little for them too
        const extras = prepared && !scenic ? createWorldExtrasSource(ENDPOINTS.api, points.map((p) => ({ lng: p.lng, lat: p.lat, distance: p.distance })), prepared.proj, ctrl.signal) : null
        // Sentinel-2 ground colour along the corridor (our backend, cached 30 days): the real patchwork
        const tint = prepared && !v2 && !scenic ? createTintSource(ENDPOINTS.api, points, prepared.proj, ctrl.signal) : null
        // EUCROPMAP along the corridor (our backend; EU only): each field's real crop by month
        const crops = prepared && !v2 && !scenic ? createCropsSource(ENDPOINTS.api, points, prepared.proj, ctrl.signal) : null
        // Copernicus LC100 forest type along the corridor (our backend): needle or broadleaf woods
        const forest = prepared && !v2 && !scenic ? createForestSource(ENDPOINTS.api, points, prepared.proj, ctrl.signal) : null
        // WSF 3D built-up land out to 15 km (our backend): the distant cities (they rise in if it comes late)
        const builtUp = prepared && !scenic ? createBuiltUpSource(ENDPOINTS.api, points, ctrl.signal) : null
        // An unfinished indoor ride on this route: the world starts where it stopped
        // The loading screen's first stage: how many of the corridor answers are in
        const parts = [climate, landcover?.ready, extras?.ready, tint?.ready, crops?.ready, forest?.ready, builtUp?.ready].filter((p) => p !== undefined) as Promise<unknown>[]
        let inCount = 0
        for (const p of parts) void Promise.resolve(p).catch(() => null).then(() => { if (!ctrl.signal.aborted) setPrep(++inCount / parts.length) })
        await Promise.race([Promise.all([climate, landcover?.ready, extras?.ready, tint?.ready, crops?.ready, forest?.ready, builtUp?.ready]), new Promise((r) => setTimeout(r, 2500))])
        if (!ctrl.signal.aborted) setPrep(1)
        const resumeM = around ? around.journal.at : pending ? pending.samples[pending.samples.length - 1].dist : null
        if (ctrl.signal.aborted) return
        if ((!prepared && !v2) || !stageRef.current) {
          setStatus({ kind: 'error', message: t('world3d.failed') })
          return
        }
        if (prepared) setRoute(prepared)
        setMapLines([])
        const startM = Number.isFinite(startMParam) && startMParam >= 0
          ? startMParam
          : (resumeM ?? lastDistRef.current ?? (Number.isFinite(startKm) ? startKm * 1000 : 0))
        // The world streams in around the start; the view shows it once that ground is built
        const worldOpts: WorldOptions = {
          raceRoad: () => raceRoad.current,
          frameRate: () => frameRateRef.current,
          riderKit,
          endpoints: ENDPOINTS,
          gpuRenderer: gpu.renderer,
          scenic,
          openWorld: openWorld ? { world: compiledWorld(openWorld.id, openWorld.route), origin: worldPath?.origin ?? routeOrigin(compiledWorld(openWorld.id, openWorld.route), openWorld.route) } : undefined,
          debug: readW3dQuery(),
          landcover,
          extras,
          tint,
          crops,
          forest,
          builtUp,
          onHud: sampleHud,
          onStats: reportStats,
          onLoad: (p) => { if (!ctrl.signal.aborted) setStatus({ kind: 'loading', progress: p }) },
          onIntroDone: () => { if (!ctrl.signal.aborted) setOpening(false) },
          onReady: (h) => {
            if (ctrl.signal.aborted) return
            const n: string[] = []
            if (!h.osmOk) n.push(t('world3d.noOsm'))
            if (h.demShare < 0.999) n.push(t('world3d.noDem'))
            setNotes(n)
            setStatus({ kind: 'ready' })
          },
          onWaiting: (w, why) => { setWaitingGround(w); setWaitingWhy(w ? why ?? '' : '') },
          onMap: setMapLines,
          paused: true,
          startM,
          light: lightRef.current as LightSpec,
          theme: RIDE_THEME,
          season: seasonRef.current,
          ...viewport.options(enhancedVegetation ? { ...DETAIL_LEVELS.epic, enhancedVegetation: true } : DETAIL_LEVELS[geoTier], qualityParam),
          surface: surfaceRef.current,
          tv: engineTvPick(tvRef.current), tvAlways: () => tvRef.current === 'always',
        }
        // World v2 (world-v2-plan.md): built from the roads around the rider, not from the prepared route
        // The optional development camera lives entirely in the standalone demo.
        if ('createWorldV2' in scene) {
          let controller
          if (import.meta.env.DEV) {
            const flight = rideFlight()
            if (flight) controller = (await import('../../../game-starter/flight')).flightController(flight.altitudeM)
          }
          if (ctrl.signal.aborted || !stageRef.current) return
          world = scene.createWorldV2(stageRef.current, points, { ...worldOpts, ...(freeRide ? { bake: null, courseArches: false } : {}), controller })
        } else if ('createWorld' in scene && prepared) {
          world = scene.createWorld(stageRef.current, prepared, points, worldOpts)
        } else {
          throw new Error('Missing world renderer or prepared route')
        }
        worldRef.current = world
        // The climbs' landmarks: col signs, km bornes, cheers on the road (the planner's climb
        // table; col names from /cols when they come, the signs without names until then)
        const built = world
        const routeEnd = maxKm > 0 ? maxKm * 1000 : Infinity
        publishClimbs(nameClimbs(worldPath,climbMarks(base, new Map(), routeEnd)))
        built.setClimbs(climbsRef.current)
        named.then((rc) => {
          if (ctrl.signal.aborted) return
          publishClimbs(nameClimbs(worldPath,climbMarks(rc.climbs, rc.names, routeEnd)))
          built.setClimbs(climbsRef.current)
        }).catch(() => { /* no /cols: the unnamed signs stay */ })
      } catch (e) {
        if (ctrl.signal.aborted || (e as Error).name === 'AbortError') return
        console.error('world3d', e)
        setStatus({ kind: 'error', message: t('world3d.failed') })
      }
    })()
    return () => {
      ctrl.abort()
      world?.dispose()
      releaseModels?.()
      worldRef.current = null
    }
  }, [around, points, t, startKm, maxKm, pendingReady, qualityParam, viewport, geoTier, enhancedVegetation, biggestClimb, scenicWorld, startMParam, scenic, openWorld, navigation, worldPath, gpu.renderer, useV2, freeRide, publishClimbs, sampleHud, reportStats, ride.coachOwner])
  useEffect(() => {
    surfaceRef.current = surfaceStretches
    worldRef.current?.setSurface(surfaceStretches)
  }, [surfaceStretches, status.kind])
  useEffect(() => {
    seasonRef.current = season
    worldRef.current?.setSeason(season)
  }, [season, status.kind])
  useEffect(() => {
    lightRef.current = lightSpec
    // Older live scenes without a night sky keep their dusk fallback.
    worldRef.current?.setLight((lightSpec === 'night' && !nightWorld ? 'dusk' : lightSpec) as LightSpec)
  }, [lightSpec, status.kind, nightWorld])
  // The weather the world draws: a fixed pick, or Live, the real weather at the ride's time (or now,
  // refreshed every 30 minutes), whatever the time-of-day pick
  useEffect(() => {
    if (status.kind !== 'ready') return
    if (weatherPick === 'showers' || weatherPick === 'fronts') {
      let last = -1
      const update = () => {
        const station = Math.floor(riderMRef.current / 25)
        if (last === station) return
        last = station
        const distance = riderMRef.current
        let lo=0, hi=ridePoints.length-1
        while (lo<hi) {
          const mid=(lo+hi)>>1
          if (ridePoints[mid].distance<distance) lo=mid+1
          else hi=mid
        }
        const here=ridePoints[lo]
        const mood = weatherPick === 'fronts'
          ? mountainFronts(distance,here?.elevation ?? 0,season,here?.lat ?? 45)
          : passingShowers(distance)
        moodRef.current = mood
        worldRef.current?.setWeather(mood)
        raceRef.current.setWeather(raceWeatherOf(mood))
      }
      update()
      const id = window.setInterval(update, 1000)
      return () => {
        window.clearInterval(id)
        worldRef.current?.setWeather(null)
      }
    }
    if (weatherPick !== 'live') {
      moodRef.current = pickedMood(weatherPick)
      raceRef.current.setWeather(raceWeatherOf(moodRef.current))
      worldRef.current?.setWeather(moodRef.current)
      return () => worldRef.current?.setWeather(null)
    }
    if (scenicWorld) return
    const ctrl = new AbortController()
    const src = createWeatherSource(ENDPOINTS.api, ridePoints, { time: rideDate && !Number.isNaN(rideDate.getTime()) ? rideDate : undefined, signal: ctrl.signal })
    let previous: WeatherMood | null | undefined
    const push = () => {
      if (ctrl.signal.aborted) return
      const mood = src.at(riderMRef.current)?.mood ?? null
      if (JSON.stringify(previous) === JSON.stringify(mood)) return
      previous = mood
      moodRef.current = mood
      // A running race eases into the new weather (the wind builds or turns over half a minute)
      raceRef.current.setWeather(raceWeatherOf(mood))
      setLiveSky(mood?.sky ?? null)
      worldRef.current?.setWeather(mood)
    }
    void src.ready.then(push)
    // Read the cached corridor as the rider moves. WeatherSource alone
    // refreshes the network forecast, once every 30 minutes in Auto.
    const id = window.setInterval(push, 4000)
    return () => {
      ctrl.abort()
      window.clearInterval(id)
      src.dispose()
    }
  }, [weatherPick, rideDate, ridePoints, status.kind, scenicWorld, season])

  // Review aid (?stats or ?w3dq=): A/B the post-processing tiers on one built world, window.__w3dQuality('off')
  const qualityHook = showStats || !!qParam
  useEffect(() => {
    if (!qualityHook) return
    const w = window as unknown as { __w3dQuality?: (q: 'full' | 'light' | 'off' | 'auto') => void; __w3dSunAhead?: (on: boolean) => void }
    w.__w3dQuality = (q) => worldRef.current?.setQuality(q)
    w.__w3dSunAhead = setSunAheadOn
    return () => {
      delete w.__w3dQuality
      delete w.__w3dSunAhead
    }
  }, [qualityHook])
  const pickRideSize = (size: RideSize) => {
    if (size === sizeRef.current) return
    sizeRef.current = size
    setRideSize(size)
    writeRideSize(safeStorage(), size)
    // All three renderers remeasure the stage on a quality change.
    worldRef.current?.setQuality(viewport.quality(detail, qualityParam))
  }
  useEffect(() => {
    const world = worldRef.current
    if (!world) return
    world.setDetail(viewport.detail(detail))
    if (sizeRef.current === '1080p') world.setQuality(viewport.quality(detail, qualityParam))
  }, [detail, status.kind, viewport, qualityParam])
  useEffect(() => {
    tvRef.current = tvPick
    worldRef.current?.setTv(engineTvPick(tvPick))
  }, [tvPick, status.kind])
  const sequence = useRaceSequence(race, ride, paused, status.kind === 'ready' && !opening && !waitingGround, points)
  const counting = sequence.holding
  const onAir = (counting || !!race.results) && !ride.endAsk && !ride.setupOpen
  useEffect(() => { worldRef.current?.setPaused(paused || counting) }, [paused, counting, status.kind])
  // No TV shot while the race needs the rider: the ramp countdown, the last 5 km, a turn to pull,
  // an intermediate sprint or KOM line within 400 m (the scene adds the rider's own attacks)
  const rh = race.active ? race.hud : null
  const tvBusy = counting || !!race.results || (!!rh && !rh.finished && (rh.kmToGo < (rh.tt ? 0.4 : 5) || (!!rh.nextLine && rh.nextLine.km < 0.4)))
  useEffect(() => { worldRef.current?.setTvBusy(tvBusy) }, [tvBusy, status.kind])
  // Match the HUD's selected sensor. A real zero is different from a
  // missing cadence reading. Neither changes resistance or race physics.
  const rpm = trainerRide ? ride.snap.cadenceRpm : undefined
  useEffect(() => { worldRef.current?.setCadence?.(rpm) }, [rpm, status.kind])
  // The one power hook point: the fly loop reads the active PowerSource (slider or trainer),
  // and moves with the rider's own weight, CdA and Crr (every reading carries the profile)
  useEffect(() => ride.session.mux.subscribe((r) => {
    worldRef.current?.setPower(r.watts)
    powerWRef.current = r.watts
    baseRiderRef.current = r.rider
    const vmax = vmaxRef.current
    worldRef.current?.setRider(draftRef.current === 1 && !vmax ? r.rider : { ...r.rider, cda: r.rider.cda * draftRef.current, vmax })
    raceRef.current.setPower(r.watts)
  }, Date.now()), [ride.session, status.kind])
  // Race mode: a ride started with Race chosen starts the race where we stand; ending the ride ends it
  const raceWanted = !around && race.enabled && race.setup.kind === 'race'
  const raceActive = race.active
  useEffect(() => { racing.current = raceWanted || raceActive }, [raceWanted, raceActive])
  useEffect(() => {
    const r = raceRef.current
    if (!riding) {
      if (r.active) r.stop()
      return
    }
    if (!raceWanted || r.active || !route) return
    const startM = Math.max(0, Math.min(route.track.total - 1, lastDistRef.current ?? 0))
    // The race rides in the world's weather: its wind along the road's headings, its wet road
    const profile = profileFromTrack(route.track, startM, openWorld?.raceRoad ? 0 : undefined)
    const m = moodRef.current
    const length = profile[profile.length - 1]?.distance ?? 0
    // Every rider rolls on the world's surface (gravel and cobbles roll harder for the AI too)
    const surfaceK = (d: number) => (worldRef.current?.crrAt(startM + d) ?? ASPHALT_CRR) / ASPHALT_CRR
    const grandSprint = typeof scenic === 'object' ? grandSprintPlan(scenic.landmark, route.track.total, startM) : undefined
    r.start(profile, startM, { grandSprint, raceRoad: openWorld?.raceRoad, headingDeg: headingsFromTrack(route.track, startM, length), curvature: curvatureFromTrack(route.track, startM, length), weather: raceWeatherOf(m), surfaceK })
    // A race replaces the ghosts: the field is the race (and the trainer HUD's chip row goes to the race panel)
    ride.session.setGhosts([])
  }, [riding, raceWanted, route, ride.session, scenic, openWorld?.raceRoad])
  const showField = raceActive || (!!race.results && !sequence.podium)
  // Use the shared peloton provider in both renderers, including scenic
  // stages. Read the current track each frame so a turn keeps our pacer.
  const workout = ride.workout.active
  const pacing = !raceWanted && !raceActive && workout?.mode !== 'erg' ? workout?.mode : undefined
  const paceTarget = useRef<number | null>(null)
  useEffect(() => { paceTarget.current = workout?.pos.targetW ?? null }, [workout])
  useEffect(() => {
    const world = worldRef.current
    if (!world) return
    if (!pacing || !route) {
      world.setRacers(showField ? race.provider : null)
      return
    }
    const pacer = new WorkoutPacer(pacing === 'group')
    const session = ride.session
    const applyDraft = (factor: number) => {
      if (draftRef.current === factor) return
      draftRef.current = factor
      const base = baseRiderRef.current
      if (base) world.setRider({ ...base, cda: base.cda * factor })
      session.setDraft(factor)
    }
    world.setRacers((s, dt) => {
      const rider = baseRiderRef.current
      if (!rider) return null
      const { track } = route
      const crr = rider.crr * (world.crrAt(s) ?? ASPHALT_CRR) / ASPHALT_CRR
      const group = pacer.update(s, dt, track.total, paceTarget.current ?? 0, gradeAt(track, s), { ...rider, crr })
      applyDraft(pacer.draft)
      return group
    })
    return () => {
      world.setRacers(null)
      applyDraft(1)
    }
  }, [showField, race.provider, status.kind, ride.session, pacing, route])
  // The race's props (moto and slate, finish, banners, podium): during the race and after it (the podium)
  const raceWords = useMemo(() => ({ break: t('raceMode.breakGroup'), chase: t('raceMode.chaseGroup'), peloton: t('raceMode.pelotonGroup'), gruppetto: t('raceMode.gruppettoGroup') }), [t])
  const raceProps = () => {
    const props = race.props()
    if (!props) return null
    if (counting) props.shot = 'grid'
    if (race.results) {
      props.shot = sequence.podium ? (sequence.phase === 'results' ? 'results' : 'podium') : 'coast'
      if (!sequence.podium) props.podium = null
    }
    return props
  }
  // The podium stays once the race is over, until the 3D view closes or a new race starts; the
  // camera goes round it until "Back to the ride" (and again on "View podium")
  const [podiumHold, setPodiumHold] = useState(false)
  const [podiumView, setPodiumView] = useState(true)
  const raceDone = !!race.results
  const raceErg = useRaceErg({
    raceActive: raceActive && !counting,
    raceFinished: raceDone,
    baseFtpW: race.resolvedFtpW ?? race.user.ftpW,
    format: race.stage?.config.format ?? race.setup.format,
    startInErg: race.setup.controlMode === 'erg',
    mode: ride.mode,
    trainerControlled: ride.snap.trainer.link.status === 'connected' && ride.snap.trainer.control === 'ok',
    paused,
    setupOpen: ride.setupOpen,
    done: !!ride.done,
    setErg: ride.setErg,
    holdWattsKeepalive: (w) => ride.session.holdWatts(w),
    setSimPower: setPower,
  })
  useEffect(() => {
    if (raceErg.available && raceErg.active) {
      ergShiftRef.current = (d) => { raceErg.step(d); return true }
      ergTrimRef.current = (w) => { raceErg.nudge(w); return true }
    } else {
      ergShiftRef.current = null
      ergTrimRef.current = null
    }
    return () => {
      ergShiftRef.current = null
      ergTrimRef.current = null
    }
  }, [raceErg.available, raceErg.active, raceErg.step, raceErg.nudge])
  if (raceDone && !podiumHold) {
    setPodiumHold(true)
    setPodiumView(true)
  }
  if (raceActive && podiumHold) setPodiumHold(false)
  const raceOn = race.enabled && (raceActive || raceDone || podiumHold)
  const closedRoad = !!raceStage || raceWanted || raceOn
  useLayoutEffect(() => { raceRoad.current = closedRoad }, [closedRoad])
  // Ambient sound (lib/audio): wakes on the first tap, follows the HUD. Night is the real sun on Auto
  // (the painted sun never sets), the moto and car are the race props, the crowd waits at the finish
  const soundRace = () => {
    if (!race.enabled || !(raceActive || raceDone)) return null
    const rp = race.props()
    if (!rp) return null
    const us = hud?.distanceM ?? 0
    let carM: number | null = rp.tt?.car?.distanceM ?? null
    if (carM === null && rp.cars?.length) {
      let best = Infinity
      for (const c of rp.cars) {
        const d = Math.abs(c.distanceM - us)
        if (d < best) {
          best = d
          carM = c.distanceM
        }
      }
    }
    const komM = rp.lines.filter((l) => l.kind === 'kom').map((l) => l.atM)
    const pa = race.pelotonAudio()
    return {
      finishM: rp.finishM,
      motoM: rp.moto?.distanceM ?? null,
      carM,
      done: raceDone,
      grid: counting,
      komM,
      reaction: pa?.reaction,
      peloton: pa?.density ?? 0,
      pelotonCoasting: pa?.coasting ?? 0,
    }
  }
  const shelter = hud && !paused && !hud.finished && hud.speedKmh > 1 ? Math.min(1, (1 - hud.draft) / (1 - PACK_DRAFT)) : 0
  const draftCue = (raceActive || pacing) && <Wind size={14} aria-hidden="true" className="text-sky-200 motion-safe:transition-opacity duration-500" style={{ opacity: shelter }} />
  const sound = useAmbientSound({
    hud,
    riding,
    powerRef: powerWRef,
    moodRef,
    liveNight: manualSun ? nightWorld : timePick === 'auto',
    sunElDeg: manualSun?.elevation ?? (timePick === 'auto' ? realSun.el : soundElOfPick(timePick)),
    season,
    points,
    // Training climbs keep their signs and timing. Crowd audio follows the race.
    climbsRef: openWorld && !raceOn ? { current: [] } : climbsRef,
    race: soundRace,
  })
  radioCueRef.current = (kind, call) => {
    if (!phoneRadio.current?.(kind, call)) sound.playRadio(kind, call)
  }
  useEffect(() => {
    if (typeof race.countdown === 'number') sound.playSignal(race.countdown === 0)
  }, [race.countdown, sound.playSignal])
  const soundSettings = useSoundSettings()
  useEffect(() => {
    worldRef.current?.setRaceProps(raceOn ? raceProps : null, raceWords)
  }, [raceOn, raceProps, raceWords, status.kind])
  useEffect(() => {
    worldRef.current?.setPodiumView(podiumView)
  }, [podiumView, status.kind])
  // The ghost riders: the session's ghosts at my moving time, eased between its 1 Hz ticks.
  // Review aid: ?w3dghosts=previous:8,estimated:-4 rides them at fixed offsets from us
  const pausedRef = useRef(paused)
  useEffect(() => { pausedRef.current = paused }, [paused])
  const personalBest = useRef<number | undefined>(undefined)
  const [chaseBest] = useState(() => ghostEnabled(safeStorage()))
  const replay=useMemo(()=>{
    const device=safeStorage()
    if(!device || !navigation || !replayEnabled(device) || raceWanted || raceActive || raceDone || workout || around)return
    return roadReplay(navigation,device,ride.coachOwner??'guest',trainerRide)
  },[navigation,raceWanted,raceActive,raceDone,workout,around,ride.coachOwner,trainerRide])
  useEffect(()=>{
    if(replay&&hud)replay.sample(hud.distanceM,performance.now()/1000,paused||waitingGround||status.kind!=='ready'||(!trainerRide&&timeScale!==1))
  },[replay,hud,paused,waitingGround,status.kind,trainerRide,timeScale])
  const ghostsParam = query?.get('w3dghosts') ?? null
  const reviewGhosts = useMemo(() => parseReviewGhosts(ghostsParam), [ghostsParam])
  useEffect(() => {
    const w = worldRef.current
    if (!w) return
    if (closedRoad) {
      w.setGhosts(null)
      return
    }
    if (reviewGhosts) {
      w.setGhosts((s) => reviewGhosts.map((g) => ({ kind: g.kind, distanceM: s + g.aheadM })))
      return
    }
    const previous=()=>{
      const distanceM=chaseBest && !offPlan && personalBest.current!=null?personalBest.current:replay?.position()
      return distanceM==null?null:[{kind:'previous' as const,distanceM}]
    }
    if (!riding || offPlan || around) {
      // Off the planned route the ghosts (who ride the plan) are gone
      w.setGhosts(replay || (!offPlan && chaseBest) ? previous : null)
      if (offPlan || around) ride.session.setGhosts([])
      return
    }
    const session = ride.session
    w.setGhosts(() => {
      const rec = session.recorder
      const last = rec?.ride.samples[rec.ride.samples.length - 1]
      if (!rec || !last) return null
      const since = pausedRef.current ? 0 : Math.min(1.5, Math.max(0, (Date.now() - last.ts) / 1000))
      const chosen = session.ghostPositions(rec.movingS + since)
      return chosen?.length ? chosen : previous()
    })
  }, [closedRoad, around, ride.session, riding, reviewGhosts, status.kind, offPlan, chaseBest, replay])
  const camera = useMemo(() => worldPath && new LandmarkCamera(worldPath.graph.w, ride.coachOwner ?? 'guest'),
    [worldPath, ride.coachOwner])
  useEffect(() => { void camera?.load() }, [camera])
  const realTime = !!around || trainerRide || !!workout
  useEffect(() => {
    if (!discovery || !hud || status.kind !== 'ready') return
    const blocked = paused || waitingGround || raceWanted || raceActive || raceDone || (!realTime && timeScale !== 1)
    const before = discovery.snapshot()
    const place = discovery.sample(hud.distanceM, blocked, leg => {
      const current = worldRef.current
      if (current) camera?.onRide(leg, () => current.captureFrame())
    })
    const after = discovery.snapshot()
    const unlocked = !challenge(before).earned && challenge(after).earned
    const medal = worldPath && (place || after.roads !== before.roads) &&
      regionProgress(worldPath.graph.w, after).earned && !regionProgress(worldPath.graph.w, before).earned
    const found = rare && after.roads !== before.roads && rare.earned(after) && !rare.earned(before) ? rare : null
    if (place || unlocked || medal || found || paused) discovery.save()
    if (place || unlocked || medal || found) {
      const name = [place, found?.label].filter(Boolean).join(' · ')
      const stamp = name ? t('rideApp.newStamp', { name }) : ''
      const seal = found?.seal ?? worldPath?.graph.w.def.stops.find(stop => stop.name === place)?.stamp
      const text = [stamp, unlocked ? t('rideApp.unlocked') : '', medal ? t('rideApp.regionEarned') : ''].filter(Boolean).join(' · ')
      setDiscovered({ text, seal })
      notices.announce({ title: text })
    }
  }, [discovery,camera,rare,worldPath,hud,status.kind,paused,waitingGround,raceWanted,raceActive,raceDone,realTime,timeScale,t,notices])
  useEffect(() => {
    if (!around || !onCross || !hud || status.kind!=='ready') return
    const next=around.sample(hud.distanceM,paused || waitingGround,hud.finished)
    if (paused) around.checkpoint()
    if (!next) return
    // Keep devices, recording and workout alive while the local scene changes.
    // Clear the old HUD before sampling the incoming map.
    ride.session.setPaused(true)
    lastDistRef.current=null
    riderMRef.current=0
    setHud(null)
    setDiscovered(null)
    setStatus({kind:'loading',progress:null})
    setMapLines([])
    setRoute(null)
    setLoaderGone(false)
    setRouteVersion(v=>v+1)
    onCross(next)
  }, [around,onCross,hud,status.kind,paused,waitingGround,ride.session])
  useEffect(() => { worldRef.current?.setTimeScale(realTime ? 1 : timeScale) }, [timeScale, realTime, status.kind])
  useEffect(() => { worldRef.current?.setCamera(cam) }, [cam, status.kind])
  // Free look: drag the canvas to look around, back to the view after a quiet 3 s
  // Axis inversion, one setting per axis, kept on this device (lib/world3d/look-invert.ts)
  const [lookInvert, setLookInvert] = useState<LookInvert>(() => readLookInvert(lookStorage()))
  const invertRef = useRef(lookInvert)
  useEffect(() => { invertRef.current = lookInvert }, [lookInvert])
  const pickInvert = (inv: LookInvert) => {
    setLookInvert(inv)
    writeLookInvert(lookStorage(), inv)
  }
  useFreeLook(stageRef, worldRef, status.kind === 'ready', invertRef)
  useWorld3dDev(worldRef, status.kind === 'ready', { setCam, setSeason: setSeasonPick, setTime: setTimePick })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Esc closes the Light or Data sources sheet first, then the world
      if (e.key === 'Escape' && sourcesOpenRef.current) { setSourcesOpen(false); focusSourcesLink() }
      else if (e.key === 'Escape' && lightOpenRef.current) setLightOpen(false)
      else if (e.key === 'Escape') onClose()
      else if (e.key === ' ' && !raceRef.current.countdown && !raceRef.current.results && (e.target as HTMLElement | null)?.tagName !== 'INPUT') {
        e.preventDefault()
        setPaused((p) => !p)
      } else if ((freeRideRef.current || aroundTurn.current) && !e.altKey && !e.ctrlKey && !e.metaKey && !/^(INPUT|SELECT|TEXTAREA)$/.test((e.target as HTMLElement | null)?.tagName ?? '')) {
        // Free ride turns: ← / A left, → / D right (the next junction with that side road)
        const side = e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A' ? 'left' : e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D' ? 'right' : null
        if (side) {
          e.preventDefault()
          turn(side)
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, turn])

  const km = (m: number) => (m / 1000).toFixed(1)
  const tvShot = status.kind === 'ready' ? hud?.tv ?? null : null
  const progress = status.kind === 'loading' ? status.progress : null
  // What the loading screen says about the ride: the route, its distance and climbing (the
  // planner's dead-band gain), the biggest climb, the season and time picked
  const loaderFacts: LoaderFacts = {
    title: routeName || raceStage?.raceName || t('world3d.loaderRoute'),
    eyebrow: raceStage ? `${raceStage.raceName} · ${t('raceMode.stageOf', { n: raceStage.n, total: raceStage.total })}` : null,
    km: (points[points.length - 1]?.distance ?? 0) / 1000,
    gainM: loaderGain,
    climb: biggestClimb && biggestClimb.gain >= 50 ? { name: climbName, km: biggestClimb.climbDist / 1000, pct: biggestClimb.avgGrad, topM: biggestClimb.peakElev } : null,
    // The light and the weather picked (Live names the real sky once it is known)
    light: `${t('world3d.lightSummary', { season: t(`world3d.${season}`), time: t(`world3d.${timeShown}`) })} · ${weatherPick === 'live' && liveSky ? t('world3d.weatherLiveNow', { sky: t(weatherKey(liveSky)) }) : t(weatherKey(weatherPick))}`,
  }

  // Toasts sit above the bottom column (strip and tray), not over the numbers: the planner's
  // --map-bottom-inset on phones, --ride-bottom-inset on a laptop (Toast.tsx)
  const ready = status.kind === 'ready'
  const continueRide = () => {
    setPodiumView(false)
    race.closeResults(true)
    ride.session.setPaused(false)
    if (hud?.finished) restart()
    setPaused(false)
  }
  const broadcastRoomy = roomyView(viewSize.width, viewSize.height)
  const ttBoard = !trayOpen && !race.results && !hudHidden ? race.hud?.tt : null
  const tvProfileShown = ttBoard && tvShot && route && hud && !openEnded && allowTvProfile(ttBoard, viewSize.width, viewSize.height)
  const ttPins = tvProfileShown ? ttBoard.live.filter(r => !r.finished).sort((a, b) => a.kmToGo - b.kmToGo).map(r => ({
    id: r.id, atM: route.track.total - r.kmToGo * 1000, colour: r.colour, size: 1, hasUser: r.user,
    label: 'break' as const, soloName: r.name, jerseys: [], gapS: r.stage?.gapS ?? 0,
  })) : []
  const broadcastShown = ready && !!race.hud?.broadcast && raceViewMode === 'tv' && !race.results && !hudHidden
  // Camera shots continue in TV mode; their transient captions yield to the broadcast stack.
  const tvStatusHidden = broadcastShown
  const tvStatusTop = 'top-[4.5rem]'
  useEffect(() => {
    const el = bottomRef.current
    if (!ready || !el) return
    const root = document.documentElement.style
    const names = ['--map-bottom-inset', '--ride-bottom-inset']
    const saved = names.map((n) => root.getPropertyValue(n))
    const set = () => {
      const px = `${Math.round(el.getBoundingClientRect().height)}px`
      for (const n of names) root.setProperty(n, px)
    }
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => {
      ro.disconnect()
      names.forEach((n, i) => (saved[i] ? root.setProperty(n, saved[i]) : root.removeProperty(n)))
    }
  }, [ready, broadcastShown])

  return (
    <div role="dialog" aria-modal="true" aria-label={t('world3d.title')} data-testid="world3d-view" data-race-air={onAir} data-camera={hud?.looking ? 'look' : cam} data-hud={hudHidden ? 'hidden' : 'shown'} data-look-pitch={hud?.looking ? hud.lookPitch.toFixed(2) : undefined} data-tv={tvShot ? tvShot.kind : undefined} onPointerDownCapture={tvShot ? (event) => {
      if (tvPick !== 'always' || stageRef.current?.contains(event.target as Node)) worldRef.current?.tvInterrupt()
    } : undefined} onClickCapture={hudHidden ? () => setHudHidden(false) : undefined} className={`ride-viewport fixed inset-0 z-[60] bg-scrim overflow-hidden select-none [&>*:not([data-keep])]:transition-opacity [&>*:not([data-keep])]:duration-700 ${opening ? '[&>*:not([data-keep])]:opacity-0 [&>*:not([data-keep])]:pointer-events-none' : ''}`} data-opening={opening ? 'true' : 'false'} data-sound={!sound.started ? 'off' : soundSettings.muted ? 'muted' : 'on'} data-sound-layers={sound.started ? sound.layers : undefined}>
      {ready && (raceWanted || (openWorld?.free && !around) || (around && ride.pick)) && !riding && !ride.done && !race.results && !ride.pending && (!ride.pick || (!raceWanted && ride.pick === initialWorkout)) && ride.coachOwner && ride.coachOwner !== DEVICE && (
        <Suspense fallback={null}><CompanionRideStart race={raceWanted} ride={ride} name={routeName || raceStage?.raceName || 'Race'} /></Suspense>
      )}
      {riding && !ride.done && companion !== 'disabled' && ((ride.coachOwner && ride.coachOwner !== DEVICE) || companion !== 'off') && <Suspense fallback={null}>
        <CompanionHost phoneRadio={phoneRadio} notices={notices} key={ride.coachOwner ?? 'guest'} world={openWorld?.id} scenic={!!scenic || !!scenicWorld}
          scene={{
            state: { weather: weatherPick, season: seasonPick, time: timePick, solar: solarMinutes, night: nightWorld, live: !scenicWorld, raceMode: raceActive && (race.hud?.broadcast || race.hud?.tt) ? raceViewMode : null },
            weather: pickWeather, season: pickSeason, time: pickTime, solar: pickSolar, raceMode: pickRaceViewMode,
          }}
          openEnded={openEnded} localM={hud?.distanceM ?? 0} race={race.results ? null : race.hud} onTeamOrder={race.order} raceErg={raceErg} ride={ride} name={routeName || raceStage?.raceName || 'RidePlanner Ride'}
          paused={paused} blocked={!ready || ride.endAsk || ride.setupOpen || counting || !!hud?.finished}
          hidden={hudHidden} speedKmh={hud?.speedKmh} power={trainerRide ? trainerData?.power3s ?? null : power}
          distance={(around?.offset ?? 0) + (hud?.distanceM ?? 0)} grade={hud?.grade ?? 0}
          points={ridePoints} turns={!!around || (!!turnSource && turnsAllowed && !race.hud)}
          ahead={() => turnSource?.ahead(hud?.distanceM ?? 0) ?? null}
          open={companion === 'open'} hide={() => setCompanion('paired')} stop={() => setCompanion('disabled')} idle={() => setCompanion('off')} />
      </Suspense>}
      {/* The canvas takes the free-look drags (use-free-look.ts): no browser panning on it */}
      <div ref={stageRef} className="absolute inset-0 touch-none" data-testid="world3d-stage" data-keep />
      {status.kind === 'ready' && tvShot && !tvStatusHidden && (
        // The shot's name like a broadcast bug, and the way back (a tap anywhere)
        <div className={`absolute ${tvStatusTop} inset-x-0 flex justify-center pointer-events-none`} data-testid="world3d-tv-bug">
          <p role="status" className="ride-tv-shot">
            <span>{tvShot.gap ? t('world3d.tvBreak', { gap: tvShot.gap }) : t(SHOT_LABEL[tvShot.kind])}</span>
            {hud && !tvShot.gap && <TvGrade percent={Math.round(hud.grade * 10) / 10} />}
            <small>{t('world3d.tvBack')}</small>
          </p>
        </div>
      )}
      {status.kind === 'ready' && hud?.looking && !tvStatusHidden && (
        <div className={`absolute ${tvStatusTop} inset-x-0 flex justify-center pointer-events-none`}>
          <p role="status" className="rounded-full bg-[rgba(14,17,23,0.78)] shadow-[0_1px_6px_rgba(0,0,0,0.35)] text-[#f6f7fa] px-3 py-1 text-[13px] font-semibold" data-testid="world3d-looking">{t('world3d.looking')}</p>
        </div>
      )}

      {status.kind === 'ready' && hud && !around && !broadcastShown && !sound.started && !soundSettings.muted && !hudHidden && (
        <div className={`absolute inset-x-0 flex justify-center pointer-events-none ${layout === 'portrait' ? 'top-[8.25rem]' : 'top-3'}`}>
          <p className={`${PANEL} rounded-full pointer-events-auto inline-flex min-h-11 items-center gap-2 px-4 text-[14px] font-semibold`} data-testid="world3d-sound-hint" role="status">
            <Volume2 size={18} aria-hidden="true" />
            {t('world3d.soundHint')}
          </p>
        </div>
      )}

      {around?.from && !loaderGone && status.kind!=='error' && (
        <CrossingView from={around.from} to={around.id} metres={around.journal.metres} ready={status.kind==='ready'} />
      )}
      {!loaderGone && (
        <div data-keep className={around?.from && status.kind !== 'error' ? 'hidden' : 'contents'}>
          <WorldLoader
            facts={loaderFacts}
            prep={prep}
            progress={progress}
            ready={status.kind === 'ready'}
            error={status.kind === 'error' ? status.message : null}
            onGone={hideLoader}
          />
        </div>
      )}

      {status.kind === 'ready' && hud && !trainerRide && !hudHidden && (
        <div className={`absolute inset-0 pointer-events-none font-display tabular-nums transition-opacity duration-500 ${tvShot ? 'opacity-[0.78]' : ''}`} data-testid="world3d-hud">
          {showStats && stats && (
            <div className={`${PANEL} absolute top-16 left-3 px-2 py-1 text-[13px]`} data-testid="world3d-stats">
              <p>{stats.fps} fps · {stats.calls} calls · {Math.round(stats.triangles / 1000)}k tris · {stats.trees} trees · {stats.houses} houses</p>
              {stats.buffer && <p>{stats.buffer} · p95 {stats.p95Ms} ms</p>}
              <p>{stats.styles}</p>
              <p>{stats.extras}</p>
              <p data-testid="world3d-gpu">GPU {gpu.renderer || 'unknown'} · auto {autoDetail}</p>
              <p className="pointer-events-auto flex items-center gap-1 pt-1" data-testid="world3d-quality">
                <span>Detail {detail.tier} (≤ {detail.budget.calls} calls / {Math.round(detail.budget.tris / 1000)}k) · Post {stats.quality}{stats.auto ? ' (auto)' : ''} · {stats.frameMs} ms</span>
                {(['auto', 'full', 'light', 'off'] as const).map((q) => (
                  <button key={q} type="button" className="min-h-8 px-2 rounded bg-white/15 hover:bg-white/25" onClick={() => worldRef.current?.setQuality(q)}>{q}</button>
                ))}
              </p>
            </div>
          )}
          {hud.town && (
            <div className="absolute inset-x-0 top-[22%] flex justify-center px-6">
              <div className={`${PANEL} flex items-stretch overflow-hidden`} data-testid="world3d-town" role="status">
                <span aria-hidden="true" className="w-1.5 shrink-0 bg-[var(--ride-accent,#e0187a)]" />
                <div className="px-4 py-1.5">
                  <div className="font-sans text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">{t('world3d.entering')}</div>
                  <div className="text-[24px] sm:text-[32px] font-bold leading-tight uppercase tracking-[0.02em]">{hud.town}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {status.kind === 'ready' && hud && hud.ghosts.length > 0 && (
        <div className="absolute inset-0 pointer-events-none font-sans" data-testid="world3d-ghost-markers">
          {hud.ghosts.filter((m) => !m.onScreen && Math.abs(m.deltaM) >= 10).map((m) => (
            <div
              key={m.kind}
              data-testid={`world3d-ghost-marker-${m.kind}`}
              className={`${PANEL} absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap px-2.5 py-1 text-[14px] font-semibold ${m.kind === 'previous' ? 'border-l-[5px] border-solid border-[#e0187a]' : 'border-l-[4px] border-dotted border-[#2dd4bf]'}`}
              style={{ left: m.x, top: m.y }}
            >
              <span className="sr-only">{t(m.kind === 'previous' ? 'indoor.previousRide' : 'indoor.estimatedYou')}: </span>
              {t(m.deltaM > 0 ? 'indoor.ghostEdgeAhead' : 'indoor.ghostEdgeBehind', { m: Math.round(Math.abs(m.deltaM)) })}
            </div>
          ))}
        </div>
      )}

      {status.kind === 'ready' && waitingGround && (
        <div className="absolute inset-x-0 top-[38%] flex justify-center px-6 pointer-events-none">
          <p className={`${PANEL} px-4 py-2 text-[16px] font-semibold`} role="status" data-testid="world3d-building-ahead">{t(waitingWhy === 'downloading' ? 'world3d.downloadingAhead' : 'world3d.buildingAhead')}</p>
        </div>
      )}

      {status.kind === 'ready' && race.hud && !race.hud.tt && !race.results && !hudHidden && !broadcastShown && !tvShot && (
        <div className={`absolute ${racePanelPlace()} pointer-events-none`} data-testid="race-hud-place">
          <RaceHud hud={race.hud} onHop={race.hopWheel} roomy={broadcastRoomy}
            finishCamera={race.hud.kmToGo <= 1 && tvPick !== 'off' ? race.finishCamera : undefined} />
        </div>
      )}
      {broadcastShown && race.hud?.broadcast && (
        <div className="absolute inset-0 pointer-events-none" data-testid="race-tv-stack">
          <RaceBroadcastOverlay stage={raceStage ?? undefined} palette={raceStage?.config.jerseyPalette} broadcast={race.hud.broadcast} raceName={routeName || raceStage?.raceName || t('raceMode.broadcastTitle')}
            focusedGroup={race.focusedGroup} onFocusGroup={tvPick === 'off' ? undefined : focusRaceGroup}
            onClose={closeBroadcast} card={race.hud.card} />
          {(race.hud.blown || (race.hud.hop && (race.hud.hop.left || race.hud.hop.right))) && (
            <div className="absolute right-3 top-28 sm:top-16">
              <RaceHud hud={race.hud} onHop={race.hopWheel} roomy={broadcastRoomy} folded onExpand={closeBroadcast} />
            </div>
          )}
        </div>
      )}

      {status.kind === 'ready' && discovered && !hudHidden && !race.hud && (
        <div role="status" data-testid="place-discovered" className="pointer-events-none absolute inset-x-0 top-[23%] flex justify-center">
          <div className="mx-3 flex max-w-[80vw] items-center gap-2 rounded-2xl bg-[#102528]/95 px-4 py-2 text-sm font-bold text-white shadow-lg lg:gap-5 lg:px-8 lg:py-5 lg:text-3xl lg:[&_svg]:size-14">
            {discovered.seal
              ? <span className="text-[#ffdb87]"><LandmarkSeal stamp={discovered.seal} size={36} /></span>
              : <Check aria-hidden="true" size={18} strokeWidth={2.6} className="shrink-0 text-[#bdfa78]" />}
            {discovered.text}
          </div>
        </div>
      )}
      {status.kind === 'ready' && hud && (
        <ClimbClock announce={notices.announce} ghostRef={personalBest} points={ridePoints} marks={timingMarks} hud={hud} storage={safeStorage()}
          scope={openWorld?.id ?? scenicWorld?.id ?? (typeof scenic === 'object' ? scenic.region : scenic) ?? 'live'} trainer={trainerRide}
          enabled={!raceWanted && !raceActive && !raceStage && !workout && (realTime || timeScale === 1)}
          paused={paused || waitingGround} hidden={hudHidden || !!discovered || !!race.hud} />
      )}
      {around && status.kind==='ready' && hud && !hudHidden && !ride.setupOpen && (
        <AroundSign key={around.id} leg={around} m={hud.distanceM} paused={paused} choose={chooseExit} rest={()=>{
          around.save()
          if (!around.saved) return
          if (trainerRide) ride.askEnd()
          else onClose()
        }}/>
      )}
      {status.kind === 'ready' && hud && navigation && !hudHidden && !race.hud && (
        <WorldMapButton discovery={discovery} nav={navigation} riderM={hud.distanceM} x={hud.x} z={hud.z} sync={syncNetwork} />
      )}
      {status.kind === 'ready' && hud && turnSource && !hudHidden && !race.hud && turnsAllowed && (() => {
        const ahead = turnSource.ahead(hud.distanceM)
        return ahead ? <TurnButtons ahead={ahead} version={turnVersion} onTurn={turn} /> : null
      })()}

      {status.kind === 'ready' && hud && route && !hudHidden && !broadcastShown && mapShown && !(trayOpen && layout === 'landscape') && (
        // Under the close button, at the edge: the road and the rider stay in the middle
        <div className="absolute right-3 top-[3.75rem] pointer-events-none" data-testid="world3d-map-column">
          <Minimap key={routeVersion} track={route.track} lines={mapLines} x={hud.x} z={hud.z} heading={hud.heading} size={mapSize} />
        </div>
      )}

      {!hudHidden && !race.results && (
        <>
          <button
            type="button"
            data-keep
            onClick={trainerRide && (ride.workout.active || ride.workout.result) && ride.session.recorder?.ride.samples.length ? ride.askEnd : onClose}
            aria-label={t('world3d.close')}
            title={t('world3d.close')}
            className={`${ROUND_BTN} absolute top-3 right-3`}
          >
            <X size={20} aria-hidden="true" />
          </button>
          {status.kind === 'ready' && !cleanMode && !counting && (
            <button
              type="button"
              data-keep
              onClick={() => setHudHidden(true)}
              aria-label={t('world3d.hideDisplay')}
              title={t('world3d.hideDisplay')}
              data-testid="world3d-hide-hud"
              className={`${ROUND_BTN} absolute top-3 right-[3.75rem]`}
            >
              <EyeOff size={20} aria-hidden="true" />
            </button>
          )}
        </>
      )}
      {hudHidden && !cleanMode && status.kind === 'ready' && (
        // Hidden: the world and this faint handle. A tap anywhere (the view's capture) shows the display again
        <button
          type="button"
          data-keep
          onClick={() => setHudHidden(false)}
          aria-label={t('world3d.showDisplay')}
          title={t('world3d.showDisplay')}
          data-testid="world3d-show-hud"
          className="absolute top-3 right-3 w-11 h-11 grid place-items-center rounded-full text-white/40 [filter:drop-shadow(0_0_3px_rgba(0,0,0,0.7))] hover:text-white/80 focus-visible:text-white focus-visible:outline-2 focus-visible:outline-white"
        >
          <Eye size={18} aria-hidden="true" />
        </button>
      )}

      {status.kind === 'ready' && !cleanMode && !broadcastShown && (
        // The bottom column: the notes before the ride, the Controls tray when open, and the strip
        // with the numbers (RideStrip.tsx). Everything above it is the world
        <div ref={bottomRef} className={`absolute inset-x-0 bottom-0 flex flex-col items-center pointer-events-none transition-opacity duration-500 ${tvShot && !ttBoard ? 'opacity-[0.78]' : ''}`} data-testid="world3d-bottom">
          {hudHidden ? (
            <div className="pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              <CreditLine open={sourcesOpen} onOpen={() => { setLightOpen(false); setSourcesOpen(true) }} />
            </div>
          ) : (<>
          {!riding && notes.length > 0 && (
            <div className="w-full px-3 pb-1.5 flex">
              <WorldNotes notes={notes} folded={false} />
            </div>
          )}
          {ttBoard && race.hud && (
            <div className="flex w-[min(100%-1.5rem,76rem)] items-end gap-2">
              <TTBoard tt={ttBoard} tv={raceViewMode === 'tv' || !!tvShot} field={race.hud.field} />
              {tvProfileShown && (
                <TvRaceProfile alongsideBoard track={route.track} atM={route.track.total - hud.toGoM}
                  toGoM={hud.toGoM} groups={ttPins} racers={ttPins.filter(r => !r.hasUser)}
                  title={routeName || raceStage?.raceName} isTimeTrial layout={layout} />
              )}
            </div>
          )}
          {/* The drawer and the bar share one column: on a TV the drawer's right edge is the bar's */}
          <div className={layout === 'tv' ? 'w-[min(100%-1.5rem,76rem)] mb-3 flex flex-col items-end' : 'w-full flex flex-col items-end'}>
          {trayOpen && (
            <RideTray id={trayId} layout={layout}>
              {riding && notes.length > 0 && <WorldNotes notes={notes} folded />}
              {trainerRide && ride.moreOpen && trainerData && <MorePanel ride={ride} d={trainerData} raceErg={raceErg} />}
                <TraySection title={t('world3d.trayRide')}>
                  <IndoorBarControls ride={ride} raceErg={raceErg} />
                  {!trainerRide && <label className="flex w-full items-center gap-3 text-[14px] font-semibold">
                    <span className="shrink-0">{ride.mode === 'sim' ? t('indoor.simulated') : t('world3d.power')}</span>
                    <input
                      type="range"
                      min={MIN_POWER_W}
                      max={MAX_POWER_W}
                      step={5}
                      value={power}
                      onChange={(e) => {
                        if (raceErg.active) raceErg.setActive(false)
                        setPower(Number(e.target.value))
                      }}
                      className="flex-1 min-w-0 accent-accent h-11"
                      data-testid="world3d-power"
                    />
                    <output className="font-display text-[18px] font-bold tabular-nums min-w-[4.5ch] text-right">{t('world3d.powerValue', { w: power })}</output>
                  </label>}
                </TraySection>
              <TraySection title={t('world3d.trayCamera')}>
                <div role="group" aria-label={t('world3d.view')} className="flex rounded-lg border border-white/20 overflow-hidden">
                  {(['chase', 'drone'] as const).map((m) => (
                    <button key={m} type="button" aria-pressed={cam === m} onClick={() => setCam(m)} className={SEG_BTN}>{t(`world3d.${m}`)}</button>
                  ))}
                </div>
                {!realTime && <div role="group" aria-label={t('world3d.speed')} className="flex rounded-lg border border-white/20 overflow-hidden">
                  {TIME_SCALES.map((k) => (
                    <button key={k} type="button" aria-pressed={timeScale === k} onClick={() => setTimeScale(k)} className={SEG_BTN}>×{k}</button>
                  ))}
                </div>}
              </TraySection>
              <TraySection title={t('world3d.trayScene')}>
                <LightButton open={lightOpen} onToggle={() => setLightOpen((o) => !o)} season={season} time={timeShown} weather={weatherPick} liveSky={liveSky} />
                {route && (
                  <button type="button" onClick={toggleMap} data-testid="world3d-map-toggle" className={TRAY_BTN}>
                    <MapIcon size={18} aria-hidden="true" />
                    {mapShown ? t('world3d.hideMap') : t('world3d.showMap')}
                  </button>
                )}
              </TraySection>
            </RideTray>
          )}
          {raceErg.available && (
            <div className="mb-1.5 w-full">
              <RaceErgBar erg={raceErg} layout={layout} />
            </div>
          )}
          <RideStrip
            layout={layout}
            cta={riding ? null : (
              <button
                type="button"
                onClick={() => { setPaused(true); ride.openSetup() }}
                className="min-h-12 px-4 shrink-0 inline-flex items-center justify-center gap-2 rounded-xl bg-accent text-accent-foreground font-sans text-[15px] font-semibold shadow-float hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-white"
              >
                <Bike size={20} aria-hidden="true" />
                {t('indoor.rideIndoors')}
              </button>
            )}
            left={riding ? (
              <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => (hud?.finished ? worldRef.current?.restart() : setPaused((p) => !p))}
                aria-label={hud?.finished ? t('world3d.restart') : paused ? t('indoor.resume') : t('indoor.pause')}
                title={hud?.finished ? t('world3d.restart') : paused ? t('indoor.resume') : t('indoor.pause')}
                className={`${STRIP_BTN} bg-white/[0.06]`}
              >
                {hud?.finished ? <RotateCcw size={22} aria-hidden="true" /> : paused ? <Play size={22} aria-hidden="true" /> : <Pause size={22} aria-hidden="true" />}
              </button>
              <button type="button" aria-label="RidePlanner Companion" title="RidePlanner Companion"
                className={STRIP_BTN + (companion === 'paired' ? ' text-accent' : '')}
                onClick={() => setCompanion('open')}>
                <Smartphone size={22} />
              </button>
              {telemetryOn && <RideMark onMark={telemetry.mark} />}
              </div>
            ) : null}
            right={<ControlsToggle open={trayOpen} onToggle={() => setTrayPick({ riding, open: !trayOpen })} controlsId={trayId} />}
            profile={!tvProfileShown && route && hud && !openEnded ? <RideProfile track={route.track} atM={route.track.total - hud.toGoM} className={layout === 'portrait' ? 'h-7' : layout === 'tv' ? 'h-11' : 'h-8'} /> : null}
            keys={trainerRide ? (trainerData && <TrainerKeys draftCue={draftCue} d={trainerData} size={KEY_SIZE[layout]} />) : hud && (
              <>
                <KeyFig label={t('world3d.speedFig')} extra={draftCue}>
                  <div className={`${KEY_SIZE[layout]} font-bold leading-none`} data-testid="world3d-speed">{hud.speedKmh.toFixed(1)}<small className={UNIT}>km/h</small></div>
                </KeyFig>
                <KeyFig label={t('world3d.grade')}>
                  <div className={`${KEY_SIZE[layout]} font-bold leading-none`} data-testid="world3d-grade">{hud.grade.toFixed(1)}<small className={UNIT}>%</small></div>
                </KeyFig>
                <KeyFig label={t('world3d.altitude')}>
                  <div className={`${KEY_SIZE[layout]} font-bold leading-none`} data-testid="world3d-altitude">{Math.round(hud.altitudeM).toLocaleString()} <small className={UNIT}>m</small></div>
                </KeyFig>
              </>
            )}
            secondary={trainerRide ? (trainerData && <TrainerSecondary d={trainerData} elapsedS={ride.session.elapsedS()} />) : hud && (
              <>
                {ride.mode === 'sim' && <SecItem testId="indoor-not-recorded" className="text-[12px] font-semibold text-[#f5b544]">{t('indoor.notRecorded')}</SecItem>}
                <SecItem><span className="sr-only">{t('world3d.distance')} </span><span data-testid="world3d-distance">{km(hud.distanceM)}<small className={SEC_UNIT}>km</small></span></SecItem>
                <SecItem><span data-testid="world3d-togo">{hud.finished ? t('world3d.finished') : openEnded ? t('world3d.freeRideOpen') : <>{t('world3d.toGo')} <b className="text-white">{km(hud.toGoM)} km</b></>}</span></SecItem>
              </>
            )}
            credit={<CreditLine open={sourcesOpen} onOpen={() => { setLightOpen(false); setSourcesOpen(true) }} onDark />}
          />
          </div>
          </>)}
        </div>
      )}
      {broadcastShown && (
        <div className="tv-ground">
          <div className="tv-credits" data-testid="race-tv-credits">
            <CreditLine open={sourcesOpen} onOpen={() => { setLightOpen(false); setSourcesOpen(true) }} onDark />
          </div>
          <div className="tv-scene" data-testid="race-tv-scene">
            <LightButton broadcast open={lightOpen} onToggle={() => setLightOpen((o) => !o)} season={season} time={timeShown} weather={weatherPick} liveSky={liveSky} />
            <button type="button" aria-label="RidePlanner Companion" title="RidePlanner Companion" data-testid="race-tv-companion"
              className="tv-companion" data-paired={companion === 'paired'} onClick={() => setCompanion('open')}>
              <Smartphone size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
      {status.kind === 'ready' && sourcesOpen && <DataSourcesSheet onClose={closeSources} />}
      {status.kind === 'ready' && lightOpen && (
        <LightSheet
          onClose={() => setLightOpen(false)}
          seasonPick={seasonPick}
          onSeason={pickSeason}
          autoSeason={autoSeason}
          timePick={timePick}
          onTime={pickTime}
          daylight={daylight}
          onDaylight={openWorld ? on=>{
            if(on && solarMinutes===null){
              const presets={dawn:390,morning:540,midday:720,golden:1010,dusk:1100,night:1320}
              setSolarMinutes(presets[timeShown])
            }
            setDaylight(on)
          } : undefined}
          solarMinutes={solarMinutes===null?null:Math.floor((solarMinutes+solarShift)%1440)}
          onSolarMinutes={pickSolar}
          timePicks={timePicks}
          autoTime={autoSun.nearest}
          weatherPick={weatherPick}
          onWeather={pickWeather}
          liveSky={liveSky}
          detailPick={detailPick}
          onDetail={pickDetail}
          frameRate={useV2 ? undefined : frameRate}
          onFrameRate={pickFrameRate}
          rideSize={rideSize}
          onRideSize={pickRideSize}
          autoDetail={autoDetail}
          vegetation={useV2 ? {
            checked: vegetation,
            pending: riding && vegetation !== builtVegetation,
            onChange: (v) => { setVegetation(v); writeVegetation(safeStorage(), v) },
          } : undefined}
          tvPick={tvPick}
          onTv={pickTv}
          raceViewMode={raceViewMode}
          onRaceViewMode={raceActive && (race.hud?.broadcast || race.hud?.tt) ? pickRaceViewMode : undefined}
          invert={lookInvert}
          onInvert={pickInvert}
        />
      )}
      {status.kind === 'ready' && !cleanMode && (
        <IndoorOverlay announce={notices.announce} ride={ride} fig={hud} points={ridePoints} hudHidden={hudHidden} openEnded={openEnded} noGhosts={!!around || offPlan || !!workout} racing={raceWanted || raceActive} simulatedPower={power} setupExtra={race.enabled && !around ? <RaceSetup race={race} /> : undefined} />
      )}
      {ready && !ride.endAsk && !ride.setupOpen && (race.countdown !== null || race.results) && (
        <RaceSequence race={race} ride={ride} title={loaderFacts.title} stage={loaderFacts.eyebrow ?? null}
          km={loaderFacts.km} gain={loaderGain} sequence={sequence} onContinue={continueRide} />
      )}
      {ready && race.results && sequence.phase === 'results' && <RaceResults eventName={raceStage?.raceName || routeName} stage={raceStage} standings={race.standings} lines={race.results} difficulty={race.difficulty} recording={ride.session.recorder?.ride} onClose={() => {
        if (!raceStage) return continueRide()
        if (trainerRide) ride.finishStage()
        race.closeResults()
      }} closeLabel={raceStage ? t('raceMode.backToRace') : t('raceMode.continueRide')} />}
      {status.kind === 'ready' && podiumHold && !race.results && (
        <div className="absolute left-3 top-[4.5rem] pointer-events-none">
          <button type="button" onClick={() => setPodiumView((v) => !v)} className={`${PANEL} pointer-events-auto px-4 py-2 text-[15px] font-semibold`} data-testid="world3d-podium-toggle">
            {podiumView ? t('world3d.backToRide') : t('world3d.viewPodium')}
          </button>
        </div>
      )}
    </div>
  )
}
