import { PassingLanes } from '../../lib/race/passing-lanes'
import { finishField } from '../../lib/race/finish-field'
import { PlayerCamera } from '../../lib/race/player-camera'
import type { SprintPlan } from '../../lib/race/grand-sprints'
import { readNation } from '../../lib/race/nationality'
import { nationalChampionships } from '../../lib/race/nationals'
import { requestOrder } from '../../lib/race/team-director'
import type { Command } from '../../lib/race/team-commands'
import { readHierarchy, saveHierarchy } from '../../lib/race/team-season'
import { RadioPlan, type Instruction } from '../../lib/race/radio-plan'
import { getSound } from '../../lib/audio/sound-settings'
import type { RadioCall } from '../../lib/audio/race-radio-voice'
import { readPlayerTeam } from '../../lib/race/player-team'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { approachingRaceLine } from '../../lib/world3d/tv-director'
import { createTvDirector } from '../../lib/race/tv-director'
import { applyStage, type StageRaceState } from '../../lib/race/stage'
import { flagOn } from '../../config/flags'
import type { ElevationSample } from '../../lib/climbs'
import type { RacerPosition, RaceRacerPosition } from '../../lib/world3d/ghost-riders'
import { createRace, estimatedRaceFtp, fastForwardToUserStart, hopWheel, runToEnd, setRaceSurface, setRaceWeather, step, userPhysics, type Race, type RaceConfig } from '../../lib/race/race'
import type { RaceWeather } from '../../lib/race/wind'
import type { RaceFormat } from '../../lib/race/itt'
import { raceProps, ttProp, type RaceProps } from '../../lib/race/props'
import { raceHudDeadline, pelotonAudioAt, raceGroupInCameraRange, raceHud, racerPositions, resultLines, type RaceHud, type ResultLine } from '../../lib/race/race-view'
import type { RadioCueKind } from '../../lib/audio/ambient-synth'
import { DEFAULT_DIFFICULTY, difficultyOf, type RaceDifficulty } from '../../lib/race/difficulty'
import { MAX_FTP_W, MIN_FTP_W, scaleFieldToFtp } from '../../lib/race/adaptive-ftp'
import { currentOwner } from '../../lib/access'
import { raceSeed, rememberRace } from '../../lib/race/rating'
import { currentSeasonYear } from '../../lib/race/season-roster'
import { championships, stageKits, type WorldTitle } from '../../lib/race/championships'
import { localRaces, previousOpponents } from '../../lib/race/race-local'
import { computeUcrStandings } from '../../lib/race/ucr'
import { useRaceHistory } from './use-race-seed'
import type { FieldConfig, PersonalityMix } from '../../lib/race/riders'
import { useRouteStore } from '../../store/route-store'
import { registerRaceStrings } from './strings'

export type RideKind = 'free' | 'race'

export const FIELD_SIZES = [10, 20, 40] as const
export const MIXES: PersonalityMix[] = ['balanced', 'climbers', 'sprinters', 'chaos']
export const TEAMMATES = [0, 2, 4] as const

/** The world's rider and the trainer get a new draft factor when it moves this much */
const DRAFT_EPS = 0.02

export interface RaceUser {
  ftpW: number
  kg: number
  cda: number
  isDefault: boolean
  profileFtpW: number | null
}

export interface RaceSetupState {
  kind: RideKind
  size: (typeof FIELD_SIZES)[number]
  difficulty: RaceDifficulty
  mix: PersonalityMix
  teammates: (typeof TEAMMATES)[number]
  /** A road race or an individual time trial */
  format: RaceFormat
  /** Trainer control mode at race start: SIM road grades or tactical ERG effort modes */
  controlMode: 'sim' | 'erg'
  /** Blank selects automatic racing. */
  ftpOverride: string
}

type StartSignal = 'grid' | number | null

/**
 * A stage of a stage race (the ride app's race page, Ride stage N): the field and the jerseys
 * carried over, the stage's seed, and what to do at the end
 */
export interface RaceStageContext {
  /** 1-based */
  n: number
  total: number
  raceName: string
  standingsState?: StageRaceState
  /** nextStageRef(...).config: the race's field with today's form and the jerseys worn */
  config: RaceConfig
  seed: number
  /** The stage is over (the whole field in): the race page records it */
  onFinish(race: Race): void
  saveState?: 'saving' | 'saved' | 'failed'
  retrySave?(): void
  /** The results sheet closed: back to the race page */
  onDone(): void
}

/** What the world knows that the race needs: the road's headings, curvature and the weather */
export interface RaceWorld {
  raceRoad?: boolean
  grandSprint?: SprintPlan
  headingDeg?: number[]
  curvature?: number[]
  weather?: RaceWeather
  /** The road's rolling resistance at a race distance, × asphalt's: the AI riders roll on the user's surface */
  surfaceK?: (d: number) => number
}

export interface RaceMode {
  /** ?ff=world3d,race */
  enabled: boolean
  /** A stage of a stage race (null for a one-day race or a free ride) */
  stage: RaceStageContext | null
  setup: RaceSetupState
  setSetup(p: Partial<RaceSetupState>): void
  user: RaceUser
  ftpText: string
  ftpOk: boolean
  resolvedFtpW: number | null
  /** A race is running */
  active: boolean
  fullCourse: boolean
  countdown: StartSignal
  launch(): void
  hud: RaceHud | null
  /** The broadcast row whose group the helicopter should frame, null for automatic framing. */
  focusedGroup: number | null
  finishCamera: { armed: boolean; toggle: () => void }
  focusGroup(id: number | null): void
  standings: StageRaceState | null
  results: ResultLine[] | null
  /** The difficulty of this race: the stage race's, else the setup's */
  difficulty: RaceDifficulty
  closeResults(continueRide?: boolean): void
  /**
   * Start a race on `profile` (from 0), which starts `offsetM` along the world's road; `world`: the
   * road's headings (wind.ts WIND_STEP_M) and the weather now, so wind and rain act on the race
   */
  start(profile: ElevationSample[], offsetM: number, world?: RaceWorld): void
  stop(): void
  /** For the world (WorldHandle.setRacers): steps the race and returns the racers; null without a race */
  provider: ((usS: number, simDt: number) => readonly RacerPosition[] | null) | null
  /** Share the world telemetry update without advancing the simulation. */
  sampleHud(distanceM: number): RaceHud | null
  /** The user's watts now (the power the world rides on) */
  setPower(w: number): void
  /** Hop onto the wheel on the left (-1) or right (1) */
  order(cmd: Command): void
  hopWheel(dir: -1 | 1): void
  /** The world's weather changed (live update or a new pick): the running race eases into it */
  setWeather(weather: RaceWeather | undefined): void
  /** The 3D props now (moto and slate, finish arch, flamme rouge, banners, podium), null without a race */
  props(): RaceProps | null
  /** Nearby bunch density & coasting share for Web Audio */
  pelotonAudio(): ReturnType<typeof pelotonAudioAt> | null
}

/**
 * Race mode for the 3D view: the setup choices, the running race (stepped by the world each
 * frame through `provider`), the HUD race panel, race-radio calls and the results sheet.
 * `onDraft` gets the user's draft factor as it changes (the world's CdA, the trainer's Cw)
 */
/**
 * `onOneDayFinish`: a one-day race (not a stage) is over, with the field config and seed it was
 * built from (the ride app saves it to the Races list)
 */
export function useRace(
  user: RaceUser,
  onDraft: (factor: number, racing: boolean, vmax?: number) => void,
  stage: RaceStageContext | null = null,
  onOneDayFinish?: (race: Race, config: FieldConfig, seed: number) => void,
  onRadio?: (kind: RadioCueKind, call: RadioCall) => void,
  broadcastOn = false,
  initialRace = false,
): RaceMode {
  const tv = useRef(broadcastOn)
  tv.current = broadcastOn
  registerRaceStrings()
  const { t, i18n } = useTranslation()
  const enabled = !!stage || (flagOn('world3d') && flagOn('race'))
  // A stage of a stage race is always a race
  const [setup, setSetupState] = useState<RaceSetupState>({ kind: stage || (initialRace && enabled) ? 'race' : 'free', size: 20, difficulty: DEFAULT_DIFFICULTY, mix: 'balanced', teammates: 2, format: 'road', controlMode: 'sim', ftpOverride: '' })
  const history = useRaceHistory(enabled && setup.kind === 'race')
  const national = useRef<WorldTitle[]>([])
  const titles = useRef<WorldTitle[]>([])
  const previousRef = useRef<string[]>([])
  const [ucrRanks, setUcrRanks] = useState<Record<string, number>>({})
  useEffect(() => {
    if (!enabled) return
    let live = true
    void localRaces().then(races => {
      if (!live) return
      titles.current = championships(races).titles
      national.current = nationalChampionships(races).allTitles
      previousRef.current = previousOpponents(races)
      setUcrRanks(computeUcrStandings(races, { userName: t('raceMode.you') }).rankByRosterId)
    }).catch(() => {})
    return () => { live = false }
  }, [enabled, t])
  const raceOwner = useRef(currentOwner())
  const stageRef = useRef(stage)
  useEffect(() => { stageRef.current = stage })
  const oneDayRef = useRef(onOneDayFinish)
  useEffect(() => { oneDayRef.current = onOneDayFinish })
  // What the running one-day race was built from
  const builtRef = useRef<{ config: FieldConfig; seed: number } | null>(null)
  const [race, setRace] = useState<Race | null>(null)
  const cameraCue = useRef<RaceRacerPosition['cameraCue']>(undefined)
  const director = useRef<ReturnType<typeof createTvDirector> | null>(null)
  const [hud, setHud] = useState<RaceHud | null>(null)
  const [standings, setStandings] = useState<StageRaceState | null>(null)
  const [results, setResults] = useState<ResultLine[] | null>(null)
  const raceRef = useRef<Race | null>(null)
  const [focusedGroup, setFocusedGroup] = useState<number | null>(null)
  const [armed, setArmed] = useState(false)
  const cameraControl = useMemo(() => ({ armed, toggle: () => setArmed(v => !v) }), [armed])
  const finishCamera = useRef(false)
  finishCamera.current = armed
  const focusGroupRef = useRef<number | null>(null)
  // The finished race, for the podium props and the results
  const doneRef = useRef<ReturnType<typeof raceProps> | null>(null)
  const offsetRef = useRef(0)
  const powerRef = useRef(0)
  const draftRef = useRef(1)
  // The world has been told a race is on (its speed cap), since the race started
  const racingSentRef = useRef(false)
  const vmaxRef = useRef(0)
  const nextHudAt = useRef(0)
  const radio = useRef<RadioPlan | null>(null)
  // The headless finish changes every rider's distance. Keep the last visible
  // bunch for the roll through the arch, independent of the final standings.
  const roll = useRef<{ at: number; sample: ReturnType<typeof finishField>; won: boolean; teamWin: boolean } | null>(null)
  const positions = useRef<RaceRacerPosition[]>([])
  const [countdown, setCountdown] = useState<StartSignal>(null)
  const countdownRef = useRef<StartSignal>(null)
  useEffect(() => { countdownRef.current = countdown })
  const onDraftRef = useRef(onDraft)
  useEffect(() => { onDraftRef.current = onDraft })
  const onRadioRef = useRef(onRadio)
  useEffect(() => { onRadioRef.current = onRadio })
  const userRef = useRef(user)
  useEffect(() => { userRef.current = user })
  const setupRef = useRef(setup)
  useEffect(() => { setupRef.current = setup })

  const transmit = useCallback((call?: Instruction) => {
    if (!call) return
    const { kind, key, variant } = call
    onRadioRef.current?.(kind, { key, variant, language: i18n.language })
  }, [i18n])

  const finish = useCallback((r: Race) => {
    // The user is over the line: the rest of the field rides in at once (headless, 1 s steps)
    const field = positions.current.slice()
    runToEnd(r, 0)
    // The classification is final. Audio, TV and the podium can sample
    // this same result without sorting the entire field every frame.
    doneRef.current = raceProps(r, offsetRef.current)
    const lines = resultLines(r)
    const me = lines.find(line => line.isUser)
    const winner = lines.find(line => line.finished && line.position === 1)?.id ?? -1
    const team = r.data.tt || winner < 0 ? -1 : r.data.field.riders[winner].team
    const teamWin = team >= 0 && team === r.data.field.riders[r.data.userId].team
    const sample = finishField(field, offsetRef.current + r.course.length, winner, team, r.data.field.riders)
    roll.current = { at: performance.now(), sample, won: winner === r.data.userId, teamWin }
    // A provisional first across the line can change in a time trial or photo finish.
    if (me?.finished && getSound().director !== 'off') onRadioRef.current?.('urgent', {
      key: me.position === 1 ? 'victory' : teamWin ? 'teamWin' : 'finish', variant: 0, language: i18n.language,
    })
    const calc = r.data.adaptive ? estimatedRaceFtp(r) : null
    if (me?.finished && raceOwner.current === currentOwner()) {
      rememberRace(r, me.position, calc ?? 0)
      if (me.report) saveHierarchy(r.data.config.seasonYear ?? currentSeasonYear(), me.report.hierarchy)
    }
    if (stageRef.current) stageRef.current.onFinish(r)
    else if (builtRef.current) oneDayRef.current?.(r, builtRef.current.config, builtRef.current.seed)
    const stage = stageRef.current
    setStandings(stage && stage.total > 1 && stage.standingsState ? applyStage(stage.standingsState, r) : null)
    setResults(lines)
    setHud(raceHud(r))
    director.current = null
    raceRef.current = null
    setRace(null)
    focusGroupRef.current = null
    setFocusedGroup(null)
    draftRef.current = 1
    racingSentRef.current = false
    onDraftRef.current(1, false)
  }, [i18n])

  const provider = useMemo(() => {
    if (!race && !results) return null
    const playerCamera = new PlayerCamera()
    const passing = new PassingLanes()
    return (usS: number, simDt: number): readonly RacerPosition[] | null => {
      const r = raceRef.current
      if (!r) {
        const finish = roll.current
        if (!finish) return null
        return finish.sample((performance.now() - finish.at) / 1000)
      }
      // On the start ramp: nobody moves until the go
      if (simDt > 0 && !countdownRef.current) {
        const rider = r.data.riders[r.data.userId]
        const before = r.course.length - rider.d
        const f = step(r, simDt, powerRef.current, usS - offsetRef.current)
        playerCamera.update(r, f.events, before)
        if (tv.current && f.events.length) director.current?.push(f.events)
        transmit(radio.current?.update(r, f.events, before, getSound().director))
        // The user's air (draft × wind) and speed cap (a wet descent), for the world's physics
        const phys = userPhysics(r)
        const draft = phys.cdaK
        if (Math.abs(draft - draftRef.current) >= DRAFT_EPS || (draft === 1 && draftRef.current !== 1) || !racingSentRef.current || phys.vmax !== vmaxRef.current) {
          draftRef.current = draft
          vmaxRef.current = phys.vmax
          racingSentRef.current = true
          onDraftRef.current(draft, true, phys.vmax)
        }
        if (r.data.riders[r.data.userId]?.finished) {
          finish(r)
          return positions.current
        }
      }
      const focused = focusGroupRef.current
      if (focused !== null) {
        const exists = r.views.some((v) => v.id === focused)
        if (!exists || !raceGroupInCameraRange(r, focused, usS, offsetRef.current)) {
          focusGroupRef.current = null
          setFocusedGroup(null)
          if (exists) useRouteStore.getState().addToast(t('raceMode.broadcastOutOfRange'), 'info')
        }
      }
      const stream = racerPositions(r, offsetRef.current, positions.current, focusGroupRef.current)
      if (!r.data.tt) passing.place(stream, usS, simDt)
      if (stream.length && !r.data.tt && countdownRef.current) stream[0].onGrid = true
      if (finishCamera.current && stream.length && !r.data.tt) stream[0].finishCameraM = offsetRef.current + r.course.length
      // Leave an explicit group selection alone. During a personal
      // effort keep the broadcast card but suppress its remote camera.
      if (stream.length && focusGroupRef.current === null) {
        if (playerCamera.active) stream[0].playerMoment = true
        if (tv.current) {
          stream[0].cameraCue = approachingRaceLine(r.course.lines, usS - offsetRef.current)
            ? { title: 'lineApproach' }
            : playerCamera.active ? { title: 'playerAction' } : cameraCue.current
        }
      }
      return stream
    }
  }, [race, results, finish, t, transmit])

  const start = useCallback((profile: ElevationSample[], offsetM: number, world?: RaceWorld) => {
    setArmed(false)
    const s = setupRef.current
    const u = userRef.current
    const query = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
    // ?raceseed=7 (tests and reviews): the same field and race every time
    const seed = Number(query?.get('raceseed')) || (Date.now() & 0x7fffffff)
    const st = stageRef.current
    const ftpTextNow = s.ftpOverride
    const ftpNNow = Number(ftpTextNow)
    const ftpOkNow = ftpTextNow !== '' && Number.isInteger(ftpNNow) && ftpNNow >= MIN_FTP_W && ftpNNow <= MAX_FTP_W
    const adaptive = !ftpOkNow
    raceOwner.current = currentOwner()
    const seedPower = raceSeed(u.kg, history ?? u.profileFtpW)
    const seedFtpW = ftpOkNow ? ftpNNow : seedPower.ftpW
    const config: RaceConfig = {
      size: s.size,
      difficulty: 'amateur',
      tier: s.difficulty,
      mix: s.mix,
      teammates: s.teammates,
      nationality: readNation(),
      playerTeam: readPlayerTeam(),
      adaptive,
      learned: adaptive && seedPower.learned,
      seasonYear: currentSeasonYear(),
      previousOpponents: query?.has('raceseed') ? undefined : previousRef.current,
      raceDateMs: Date.now(),
      user: { ftpW: seedFtpW, weightKg: u.kg, cda: u.cda, name: t('raceMode.you') },
      ...(s.format === 'itt' ? { format: 'itt' as const } : {}),
    }
    let stageConfig = st?.config
    if (stageConfig?.adaptive && stageConfig.field && seedPower.learned) {
      stageConfig = {
        ...stageConfig,
        learned: true,
        field: scaleFieldToFtp(stageConfig.field, seedPower.ftpW),
        user: stageConfig.user ? { ...stageConfig.user, ftpW: seedPower.ftpW } : null,
      }
    }
    builtRef.current = st ? null : { config, seed }
    // The road's headings, curvature, weather and live UCR ranks ride with this race only (the saved config stays small)
    const withWorld = (c: RaceConfig): RaceConfig => {
      const sprint = world?.grandSprint
      const ranks = ucrRanks
      const hasRanks = Object.keys(ranks).length > 0
      return {
        ...c,
        hierarchy: readHierarchy(c.seasonYear ?? currentSeasonYear()),
        worldKits: stageKits(titles.current, c.format ?? 'road', national.current),
        ...(sprint ? { jerseyPalette: sprint.palette } : {}),
        ...(world?.headingDeg || world?.curvature || world?.grandSprint || world?.raceRoad
          ? { course: { ...c.course, ...(world.raceRoad ? { raceRoad: true } : {}), ...(sprint ? { sprintsAt: sprint.sprintsAt } : {}), ...(world.headingDeg ? { headingDeg: world.headingDeg } : {}), ...(world.curvature ? { curvature: world.curvature } : {}) } }
          : {}),
        ...(world?.weather ? { weather: world.weather } : {}),
        ...(hasRanks ? { ucrRanks: ranks } : {}),
      }
    }
    const r = stageConfig ? createRace(withWorld(stageConfig), profile, st!.seed) : createRace(withWorld(config), profile, seed)
    director.current = null
    cameraCue.current = undefined
    if (!stageConfig) {
      previousRef.current = r.data.field.riders.flatMap(p => p.rosterId && p.team !== 0 ? [p.rosterId] : [])
    }
    setRaceSurface(r, world?.surfaceK ?? null)
    if (r.data.tt) {
      // A time trial: the riders who start before the user are already on the road; then the ramp
      fastForwardToUserStart(r)
    }
    roll.current = null
    countdownRef.current = 'grid'
    setCountdown('grid')
    offsetRef.current = offsetM
    radio.current = new RadioPlan()
    transmit(radio.current?.order(r, getSound().director))
    raceRef.current = r
    nextHudAt.current = 0
    doneRef.current = null
    focusGroupRef.current = null
    setFocusedGroup(null)
    draftRef.current = 1
    setResults(null)
    const initial = raceHud(r)
    if (tv.current && initial?.broadcast) {
      director.current = createTvDirector(r, st?.standingsState)
      initial.card = director.current.frame(initial.broadcast, Date.now() / 1000)
    }
    setHud(initial)
    setRace(r)
  }, [t, history, transmit, ucrRanks])

  // The ramp countdown: one a second, then the go shown for a moment
  useEffect(() => {
    if (typeof countdown !== 'number') return
    const id = window.setTimeout(() => setCountdown(countdown > 0 ? countdown - 1 : null), countdown > 0 ? 1000 : 600)
    return () => window.clearTimeout(id)
  }, [countdown])

  const stop = useCallback(() => {
    setCountdown(null)
    director.current = null
    raceRef.current = null
    setRace(null)
    focusGroupRef.current = null
    setFocusedGroup(null)
    setHud(null)
    if (draftRef.current !== 1 || racingSentRef.current) {
      draftRef.current = 1
      racingSentRef.current = false
      onDraftRef.current(1, false)
    }
  }, [])

  const ftpText = setup.ftpOverride
  const changeWheel = useCallback((dir: -1 | 1) => {
    const r = raceRef.current
    if (r && hopWheel(r, dir)) setHud(raceHud(r))
  }, [])

  const ftpN = Number(ftpText)
  const ftpOk = ftpText === '' || (Number.isInteger(ftpN) && ftpN >= MIN_FTP_W && ftpN <= MAX_FTP_W)
  const resolvedFtpW = ftpText === '' ? null : ftpOk ? ftpN : null

  return {
    enabled,
    stage: stage?.total === 1 && stage.config.format === 'itt'
      ? { ...stage, config: { ...stage.config, ucrRanks } } : stage,
    setup,
    setSetup: (p) => setSetupState((s) => ({ ...s, ...p })),
    user,
    ftpText,
    ftpOk,
    resolvedFtpW,
    active: !!race,
    fullCourse: offsetRef.current < 1,
    countdown,
    launch: () => setCountdown(c => c === 'grid' ? 3 : c),
    hud,
    finishCamera: cameraControl,
    focusedGroup,
    focusGroup: (id) => {
      focusGroupRef.current = id
      setFocusedGroup(id)
    },
    standings,
    results,
    difficulty: stage ? difficultyOf(stage.config.tier) : setup.difficulty,
    closeResults: (continueRide) => {
      roll.current = null
      setStandings(null)
      setResults(null)
      setHud(null)
      if (!continueRide) stageRef.current?.onDone()
    },
    start,
    stop,
    provider,
    // React can publish both panels in one commit. Keep radio, camera
    // events and the race simulation on the per-frame provider above.
    sampleHud: (usS) => {
      const r = raceRef.current
      if (!r) return null
      const next = raceHudDeadline(nextHudAt.current, performance.now())
      if (next === null) return null
      nextHudAt.current = next
      const nextHud = raceHud(r)
      cameraCue.current = undefined
      if (!tv.current) director.current = null
      if (tv.current && nextHud?.broadcast) {
        director.current ??= createTvDirector(r, stageRef.current?.standingsState)
        nextHud.card = director.current.frame(nextHud.broadcast, Date.now() / 1000)
        if (nextHud.card?.focus != null && !raceGroupInCameraRange(r, nextHud.card.focus, usS, offsetRef.current)) {
          nextHud.card = { ...nextHud.card, focus: undefined }
        }
        if (nextHud.card) cameraCue.current = { title: nextHud.card.title, group: nextHud.card.focus, duel: nextHud.card.duel }
      }
      setHud(nextHud)
      return nextHud
    },
    setPower: (w) => { powerRef.current = w },
    setWeather: (weather) => {
      // (no weather known, a failed live fetch: the race keeps the weather it has)
      const r = raceRef.current
      if (r && weather) setRaceWeather(r, weather)
    },
    order: (cmd) => {
      const r = raceRef.current
      if (!r || countdownRef.current || !r.data.director) return
      requestOrder(r, cmd)
      transmit(radio.current?.order(r, getSound().director))
      setHud(raceHud(r))
    },
    hopWheel: changeWheel,
    props: () => {
      const r = raceRef.current
      if (r) {
        const p = raceProps(r, offsetRef.current)
        const signal = countdownRef.current
        if (r.data.tt && typeof signal === 'number') p.tt = ttProp(r, offsetRef.current, signal)
        return p
      }
      // The view sets shot and may hide the podium during the roll-out.
      // Keep those changes local to the individual read.
      const saved = doneRef.current
      if (!saved) return null
      const p = { ...saved }
      const finish = roll.current
      if (finish && !results) p.podium = null
      if (finish && results) {
        p.coast = { seconds: (performance.now() - finish.at) / 1000, won: finish.won, teamWin: finish.teamWin, podium: saved.podium }
      }
      return p
    },
    pelotonAudio: () => (raceRef.current ? pelotonAudioAt(raceRef.current) : null),
  }
}
