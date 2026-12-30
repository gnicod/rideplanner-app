// The race: a seeded, deterministic peloton simulation. Physics every step (frame rate in
// the world, 1 s in balance runs), decisions once a second.
//
// Every rider, the user included, moves by the planner's physics (steadySpeed with the
// rider's CdA times the draft factor, and the world's speed lag). AI riders choose a
// power: the pullers, attackers and soloists ride a power; the others hold their place in
// the group's formation, and the power that costs comes from the physics. A rider who
// can't pay it (battery, blown) falls off the back. The user rides their real watts.
//
// All race state is plain data (RaceData): JSON.stringify it to save, restoreRace to resume.

import type { SlateGroup } from '../../../packages/terrae-cycling'
import { BIKE_MASS, CRR } from '../ride-time'
import { MAX_RIDE_SPEED_MS, WHEEL_INERTIA_FACTOR, steadyPower, steadySpeed, stepSpeed, type SpeedRider } from '../../../packages/terrae-cycling/riding'
import { passingLane } from './passing'
import { batteryShare, drainBattery, makeBattery, powerCap, type Battery } from './battery'
import { buildCourse, climbNear, dayKindOf, gradeAhead, gradeAt, lastClimb, type Course, type CourseOptions, type DayKind, type LineKind } from './course'
import { BIKE_LENGTH_M, DRAFT_FADE_GAP_M, DRAFT_LATERAL_M, draftFactor } from './draft'
import { FINISH_BONUS_S, FINISH_POINTS, KOM_POINTS, SPRINT_BONUS_S, SPRINT_POINTS, placesPaid } from './points'
import { presetOf, type DifficultyPreset } from './difficulty'
import { chance, gauss, makeRng, range, weighted, type Rng } from './rng'
import { stepMoto, type MotoBike } from './moto'
import { buildWindTable, leeShift, windCdaK, windCell, type RaceWeather, type WindTable } from './wind'
import { buildCornerTable, cornerCapAt, cornerSeverityAt, descentTuckCdaK, type CornerTable } from './corners'
import { HILLY_GAIN_SHARE, pacingOf, splitAt, startTimes, ttStartOrder, ttPower, ttTargetPower, type RaceFormat, type Split, type TTPacing } from './itt'
import { estimateFtpFromPower, makeAdaptiveState, nextAdaptiveFtp, recordAdaptiveStep, type AdaptiveState } from './adaptive-ftp'
import { brief, direct, type Director, type Hierarchy } from './team-director'
import { trackEffort, type RaceEffort } from './objectives'
import { buildField, TRAITS, type Field, type FieldConfig, type Personality, type RiderProfile } from './riders'
import { buildSeasonField } from './season-roster'
import type { ElevationSample } from '../climbs'
import type { Jersey, JerseyPalette } from './jerseys'

export type { GroupLabel, SlateGroup } from '../../../packages/terrae-cycling'

// ---- Tuning ---------------------------------------------------------------------------

/** One group while the gap to the rider ahead is under this many seconds */
export const GROUP_GAP_S = 2
/** Formation: row spacing (bike plus a 0.4 m gap) and column spacing, m */
const ROW_M = BIKE_LENGTH_M + 0.4
const COL_M = 0.75
/** Formation hold: speed correction per metre of position error (critically damped with the 2.5 s lag) */
const HOLD_K = 0.2
const HOLD_MAX_UP = 2.5
const HOLD_MAX_DOWN = 2
/** Lateral moves, m/s */
const LAT_SPEED = 1
/** Per-second attack probability scale */
const BASE_ATTACK = 1 / 900
/** Peloton paces, share of the puller's CP */
const PACE_CALM = 0.66
const PACE_CHASE_MAX = 1.25
const PACE_CHASE_SMALL = 1.06
/** The most the bunch rides on a day it leaves the break */
const PACE_LEAVE_MAX = 0.92
/** Stage races: a GC man (rides quietly on flat stages), within this of the yellow jersey, s */
const GC_MAN_S = 300
/** A rider this close on GC up the road is chased down */
const DANGER_GC_S = 240
/** A team leader further back on GC than this is no threat */
const GC_THREAT_S = 600
/** How much more the yellow jersey's team pulls while a break is away */
const YELLOW_DEFENDS = 6
/** A failed attack: the rider still in a bunch, or less than this many s clear, when it ends */
const ATTACK_STUCK_S = 8
/** What it costs: fatigue as from this many extra seconds at CP */
const FAILED_ATTACK_COST_S = 120
/** Riders whose CP has worn down under this share of the morning's stop attacking */
const TIRED_CP = 0.9
/** Lead-out trains: from this far out, in groups this big, riders with this much battery left */
const TRAIN_FROM_M = 3000
const TRAIN_MIN_GROUP = 8
const TRAIN_MIN_SHARE = 0.08
/** Intents a rider leaves for a lead-out train */
const TRAIN_FREE = new Set<Intent>(['sit', 'moveUp', 'pull', 'swing', 'train', 'leadout'])
/** The train's head rides this share of CP 3 km out, rising to the second by the launch */
const LEADOUT_CP: [number, number] = [1.12, 1.45]
/** A sprinter launches his sprint this far out, m */
const SPRINT_LAUNCH_M: [number, number] = [200, 250]
/** Hopping wheels: riders this far ahead at most, at least this far to the side, m; the hopped wheel is held while within HOP_HOLD_M */
const HOP_REACH_M = 25
const HOP_MIN_SIDE_M = 0.5
const HOP_HOLD_M = 25
/** A weather change mid-race eases in over this long, s */
export const WEATHER_RAMP_S = 30
/** A wet road: riders leave this much more room to the wheel ahead, m */
const WET_ROW_EXTRA_M = 1.2
/** A wet road: the speed cap on descents (3 % and steeper), m/s (49 km/h: cautious through the bends) */
const WET_DESCENT_MAX_MS = 13.5
const WET_DESCENT_GRADE = -0.03
/** A wet road: riders fight harder for the front (a nervous bunch) */
const WET_NERVES = 1.6
/** An echelon forms in a group of this size or more, with the air's yaw at least this (side / along), on an open road under 2.5 % */
const ECHELON_MIN_GROUP = 6
const ECHELON_YAW = 0.28
const ECHELON_MAX_GRADE = 0.025
/** The road an echelon spreads across: half its width, m; riders in an echelon sit this far behind each other */
const ECHELON_HALF_ROAD_M = 2.6
const ECHELON_ROW_M = BIKE_LENGTH_M + 0.3
/** A team of rouleurs forces the echelon: its pace, and how long, s */
const ECHELON_PACE = 1.1
const ECHELON_FORCE_S: [number, number] = [60, 180]
/** A head wind shortens the rope the bunch gives a break, a tail wind lengthens it: share per m/s of mean head wind */
const WIND_ROPE_PER_MS = 0.075
/** A head wind at the line: sprints go later; a tail wind: earlier (share per m/s) */
const WIND_LAUNCH_PER_MS = 0.06
/** From this length up a race keeps its absolute km thresholds; shorter ones scale them down */
const PHASE_REF_M = 60_000
/** A race shorter than this is raced flat out: no sitting up, no gruppetto */
const SHORT_RACE_M = 30_000
/** A hill climb: the last climb takes up this share of the course or more */
const HILL_CLIMB_SHARE = 0.6
/** A gap the bunch no longer chases, s (or 15 s a km to go, if more) */
const HOPELESS_GAP_S = 240
/** Dropped riders sit up for a bigger group this close behind, s */
const GRUPPETTO_WAIT_S = 45
/** A summit finish: the favourites wait for the last few km of the final climb, then attack */
const GC_ATTACK_KM: [number, number] = [1.2, 4.5]
/** A lone early attacker sits up after this long without company (unless well clear) */
const SOLO_WAIT_S = 300
/** A small chase that hasn't made it after this long sits up */
const CHASE_GIVE_UP_S = 240
const PACE_CLIMB = 0.88
const PACE_CLIMB_LEAVE = 0.85
/** A chase on a climb that is not the last: threshold, no harder */
const PACE_CLIMB_CHASE = 1.0
/** How much rope the bunch gives a break with the user in it (× the allowed gap) */
const USER_DANGER = 0.35
/** The last climb of the day (inside 12 km to go): the favourites race it */
const PACE_DECISIVE_CLIMB = 1.01
const PACE_DECISIVE_LEAVE = 1.01
/** On the last climb the favourites' team-mates ride this share of their best climbing leader's W/kg */
const LEADER_TEMPO = 0.9
const PACE_BREAK = 0.92
const PACE_GRUPPETTO = 0.82
/** A short race's bunch never rides easier than this (a criterium: fast from the gun) */
const PACE_CRIT = 0.85
/** In a short race, a group behind the bunch rides its own race at this */
const PACE_OWN = 0.98
/**
 * The chase: the peloton lets a break have about a minute per 10 km left before the km where
 * it plans the catch (seeded per race), times the day's laziness, and rides harder the more
 * the gap runs over that
 */
const ALLOWED_S_PER_KM = 5
/** The most rope the bunch gives an early break, s (× the day's laziness): a few minutes on a sprinters' day, more when the climbs make the chase hard */
const MAX_GAP_S: Record<DayKind, number> = { flat: 230, hilly: 340, summit: 480 }
/**
 * Which teams ride on the front of the bunch, by the kind of day and their leader: the
 * sprinters' teams on the flat, the puncheurs' on hilly days, the climbers' on a summit finish
 */
const DAY_INTEREST: Record<DayKind, Partial<Record<Personality, number>>> = {
  flat: { sprinter: 3, rouleur: 1.2, climber: 0.4 },
  hilly: { puncheur: 2.5, climber: 1.2, sprinter: 0.5 },
  summit: { climber: 3, puncheur: 1, sprinter: 0.15, rouleur: 0.6 },
}
/** The rope a break of non-threats gets on a summit finish, s (× the day's laziness) */
const SUMMIT_LET_GO_S = 420
/** A break bigger than this worries the bunch */
const BREAK_MAX = 6
/** Moto slate: every 2–5 km of the leader's progress (seeded), every 1–1.5 km in the last 10 km, while the leading groups are 15 s apart or more */
const MOTO_EVERY_M: [number, number] = [2000, 5000]
/** In the last 10 km, a time check every 1–1.5 km of the leader's progress */
const MOTO_FINAL_EVERY_M: [number, number] = [1000, 1500]
const MOTO_MIN_GAP_S = 15
/**
 * A race's speed cap, m/s (68 km/h): above the planner's 54 km/h descent cap, so a sprint off a
 * fast lead-out can still be won from the wheel. The world rides the user with the same cap in a race
 */
export const RACE_MAX_SPEED_MS = MAX_RIDE_SPEED_MS
/** Same finish time while the gap to the rider ahead is under this, or in the same group at the line */
const SAME_TIME_S = 1
const MIN_POWER_W = 5

// ---- Types ----------------------------------------------------------------------------

export interface RaceConfig extends FieldConfig {
  hierarchy?: Hierarchy
  tour?: { stage: number; total: number; wins: number }
  worldKits?: Record<string, import('./jerseys').ChampionKit>
  course?: CourseOptions
  /** A field carried over from earlier stages (stage races); built from the config otherwise */
  field?: Field
  /** Jerseys worn on the road (stage races, from stage 2): rider id to jersey */
  jerseys?: Record<number, Jersey>
  jerseyPalette?: JerseyPalette
  /** 'itt': an individual time trial (itt.ts): staggered starts, no drafting, time checks */
  format?: RaceFormat
  /** ITT start order, first starter first (a stage race: reverse GC); reverse strength otherwise */
  startOrder?: number[]
  /** ITT: finish time bonuses as on a road stage (off by default, as in a real time trial) */
  ttBonuses?: boolean
  /** A stage race from stage 2: where everyone stands, so the jersey contests shape the racing */
  standing?: StageStanding
  /** The weather (wind, wet road); with course.headingDeg the wind acts along and across the road */
  weather?: RaceWeather
  /** Live UCR season ranks by rosterId, for in-race HUD badges only (not persisted) */
  ucrRanks?: Record<string, number>
}

/** The standings a stage starts from (stage.ts nextStageConfig) */
export interface StageStanding {
  /** Sum of prior stage placings for virtual GC tie-breaks in time trials. */
  placeSum?: Record<number, number>
  /** Seconds behind the GC leader, by rider id */
  gcGapS: Record<number, number>
  /** The yellow jersey */
  yellow: number
  /** The KOM and points top 3 (with points) */
  komTop: number[]
  pointsTop: number[]
}

/** A time trial's own state (format 'itt'), saved with the race */
export interface TTState {
  /** First starter first */
  order: number[]
  /** Seconds after the first start, by rider id */
  startT: Record<number, number>
  /** The power each AI rider aims to hold, W */
  target: Record<number, number>
  pacing: Record<number, TTPacing>
}

export type Intent = 'escort' | 'sit' | 'moveUp' | 'pull' | 'swing' | 'follow' | 'attack' | 'bridge' | 'recover' | 'sprint' | 'leadout' | 'train'

export type GroupMode = 'break' | 'chase' | 'wait' | 'peloton' | 'gruppetto'

export interface RiderState {
  id: number
  /** Metres from the start */
  d: number
  /** Lateral offset from the road centre line, m (positive to the right) */
  lat: number
  latTarget: number
  /** m/s */
  v: number
  /** Watts this step */
  power: number
  bat: Battery
  /** CP at the start of the day (bat.cp wears down with fatigue) */
  cp0: number
  /** Work done, J */
  work: number
  draft: number
  draftSource?: number
  /** Riders in the sheltered chain ahead */
  depth: number
  group: number
  intent: Intent
  intentT: number
  intentEnd: number
  escortUntil?: number
  /** Rider (follow or escort) or group (bridge) aimed at */
  target: number
  attackW: number
  cooldownUntil: number
  nextLine: number
  finished: boolean
  finishT: number
  /** Group the rider finished in: one group, one time */
  finishGroup: number
  /** Seconds the user has been surging (attack detection) */
  surgeS: number
}

/** A crosswind echelon: the lee offset between riders (m, signed), 0 or absent: none */
export type Echelon = number

export interface GroupState {
  id: number
  /** Rider ids, front first, as of the last regroup */
  members: number[]
  mode: GroupMode
  /** Share of the puller's CP */
  pace: number
  /** Speed the puller's pace gives on the current grade, m/s */
  paceV: number
  pullerId: number
  pullUntil: number
  lastAttackT: number
  lastAttackerId: number
  /** Time of the last catch in this group (counter-attacks) */
  caughtT: number
  /** When the group started chasing (-1 when it isn't) */
  chaseSince: number
  /** When the group formed (absent in old saves) */
  bornT?: number
  /** In a crosswind on an open road: the echelon's step across the road (lat m per rider, signed) */
  echelon?: Echelon
}

export interface LineState {
  id: string
  kind: LineKind
  at: number
  category?: string
  crossed: Array<{ id: number; t: number }>
  reported: boolean
}

export interface RaceData {
  director?: Director
  version: 1
  seed: number
  t: number
  config: RaceConfig
  field: Field
  riders: RiderState[]
  groups: GroupState[]
  nextGroupId: number
  rng: Rng
  /** How long the peloton lets a break dangle today (×) */
  laziness: number
  /** Km to go where the peloton plans to catch the break */
  catchKm: number
  lines: LineState[]
  userId: number
  decideAcc: number
  lastMotoT: number
  lastMotoD: number
  flammeRouge: boolean
  over: boolean
  /** Riders blown at least once (balance stats) */
  blownIds: number[]
  attacks: number
  /** The leader's distance for the next moto slate */
  nextMotoD: number
  /** The last moto slate (null before the first) */
  slate: Slate | null
  /** The moto ardoisier itself (moto.ts): where it is and what it is doing; absent in old saves */
  bike?: MotoBike
  /** Time trials only */
  tt?: TTState
  /** The wheel the user hopped onto (hopWheel), held while it is close ahead; absent or -1: the nearest wheel */
  userWheel?: number
  /** A weather change being eased in (setRaceWeather): from, to, its start and length, s */
  weatherRamp?: { from: RaceWeather; to: RaceWeather; t0: number; dur: number }
  /** A team forcing an echelon in the crosswind, until this time (absent: none) */
  echelonTeam?: number
  echelonUntil?: number
  /** Adaptive calibration when started without a known FTP */
  adaptive?: AdaptiveState
  effort?: RaceEffort
  /** Leader passing-time trail for terrain-aware time gaps: interleaved [d0, t0, d1, t1, ...] (strictly increasing d, m; race time, s). Absent in old saves. */
  leadTrail?: number[]
}

/** The moto ardoisier's slate: the leading groups and their gaps */
export interface Slate {
  t: number
  /** The leader's distance when it was written */
  d: number
  groups: SlateGroup[]
}

export type RaceEvent =
  | { type: 'attack'; t: number; rider: number; group: number }
  | { type: 'caught'; t: number; group: number; by: number; riders: number[] }
  | { type: 'dropped'; t: number; rider: number; from: number }
  | { type: 'blown'; t: number; rider: number }
  | { type: 'split'; t: number; group: number; from: number; riders: number[] }
  | { type: 'gap'; t: number; groups: SlateGroup[] }
  | { type: 'mark'; t: number; rider: number; target: number }
  | { type: 'line'; t: number; kind: LineKind; line: string; top: number[] }
  | { type: 'flammeRouge'; t: number }
  | { type: 'finish'; t: number; rider: number; position: number }
  | { type: 'ttStart'; t: number; rider: number }
  | { type: 'ttSplit'; t: number; rider: number; check: number; split: Split }
  | { type: 'ttCatch'; t: number; rider: number; caught: number }
  | { type: 'raceOver'; t: number }

export interface GroupView {
  id: number
  mode: GroupMode
  riders: number[]
  headD: number
  /** Seconds behind the front group */
  gapS: number
  pullerId: number
}

export interface RaceFrame {
  t: number
  riders: readonly RiderState[]
  groups: GroupView[]
  events: RaceEvent[]
  over: boolean
}

/**
 * The formation of a group hangs off its anchor: the rider pulling on the front (the head
 * when nobody pulls). Riders ahead of the anchor who are not attacking ease back behind it.
 */
interface GroupScratch {
  n: number
  size: number
  anchor: number
  anchorRank: number
  anchorD: number
  anchorV: number
}

export interface Race {
  data: RaceData
  course: Course
  /** Rider indices sorted by distance, front first (scratch, rebuilt on restore) */
  order: number[]
  groupById: Map<number, GroupState>
  /** Scratch per group this step: size and the formation anchor */
  rank: Map<number, GroupScratch>
  /** Rank of each rider in its group this step (front = 0) */
  rankOf: number[]
  speedRider: SpeedRider
  /** Frame cache of the group views */
  views: GroupView[]
  /** The kind of day the course makes (from the course, not saved) */
  day: DayKind
  /**
   * The race's phases scaled to its length: 1 from PHASE_REF_M up (a long race keeps its km
   * thresholds), less on a shorter course (a 10 km race's finale starts 10/60 as far out)
   */
  k: number
  /** Under SHORT_RACE_M: no sitting up, no gruppetto, everyone races to the line (a criterium, a hill climb) */
  short: boolean
  /** A hill climb: uphill most of the way, the climbing race starts at the gun */
  hillClimb: boolean
  /** The wind along the course (null: still air, or no headings) */
  wind: WindTable | null
  /** Road curvature & corner speed envelopes (null: straight / unknown curvature) */
  corners: CornerTable | null
  /** Formation row spacing, m (a wet road: riders leave bigger gaps) */
  rowM: number
  /** How the field races at this race's difficulty (difficulty.ts; Normal: every multiplier 1) */
  tune: DifficultyPreset
  /**
   * The road's rolling resistance at a race distance, as a multiple of asphalt's (the world's
   * surface: gravel, cobbles and dirt roll harder), for every rider alike; none: asphalt all along
   */
  surfaceK?: (d: number) => number
}

// ---- Setup ----------------------------------------------------------------------------

export function createRace(config: RaceConfig, profile: ElevationSample[], seed: number): Race {
  const itt = config.format === 'itt'
  const course = buildCourse(profile, itt ? { ...config.course, timeTrial: true } : config.course)
  // Live calibration must never mutate the stage roster or a retry's seed.
  const field = config.field
    ? { ...config.field, teams: config.field.teams.map(team => ({ ...team })), riders: config.field.riders.map(p => ({ ...p })) }
    : config.field ?? (config.seasonYear ? buildSeasonField(config, seed, config.seasonYear) : buildField(config, seed))
  const rng = makeRng(seed)
  const day = dayKindOf(course)
  const k = phaseK(course.length)
  // The day's plan from its own scrambled generator (adjacent seeds give adjacent mulberry states)
  const plan = makeRng(Math.imul(seed, 0x2c1b3c6d) ^ 0x297a2d39)
  const cols = 4
  const riders: RiderState[] = field.riders.map((p, i) => {
    const row = Math.floor(i / cols)
    const col = i % cols
    const cp = p.cp * (1 + p.form)
    return {
      id: p.id, d: -row * ROW_M, lat: (col - (cols - 1) / 2) * COL_M, latTarget: 0, v: 8, power: 0,
      bat: makeBattery(cp, p.wPrimeJ, p.refill), cp0: cp, work: 0, draft: 1, depth: 0, group: 0,
      intent: 'sit', intentT: 0, intentEnd: 0, target: -1, attackW: 0, cooldownUntil: range(rng, 60, 600) * k, nextLine: 0,
      finished: false, finishT: 0, finishGroup: -1, surgeS: 0,
    }
  })
  const data: RaceData = {
    version: 1, seed, t: 0, config: { ...config, field: undefined }, field, riders,
    groups: [newGroup(0, riders.map((r) => r.id))], nextGroupId: 1, rng,
    laziness: range(plan, 0.55, 1.1),
    catchKm: planCatch(plan, day) * k,
    lines: course.lines.map((l) => ({ id: l.id, kind: l.kind, at: l.at, category: l.category, crossed: [], reported: false })),
    userId: field.riders.findIndex((r) => r.isUser), decideAcc: 0, lastMotoT: 0, lastMotoD: 0,
    flammeRouge: false, over: false, blownIds: [], attacks: 0,
    nextMotoD: range(rng, MOTO_EVERY_M[0], MOTO_EVERY_M[1]), slate: null,
    leadTrail: [0, 0],
  }
  if (config.adaptive && data.userId >= 0) data.adaptive = makeAdaptiveState(field.riders[data.userId].cp, config.learned)
  if (itt) data.tt = setUpTimeTrial(data, course, config)
  const race = attach(data, course)
  brief(race)
  return race
}

/** The start list, start times and each rider's planned power, and everyone at the start ramp */
function setUpTimeTrial(data: RaceData, course: Course, config: RaceConfig): TTState {
  const riders = data.field.riders
  const L = course.length
  const meanGrade = (course.elev[course.elev.length - 1] - course.elev[0]) / Math.max(1, L)
  let gain = 0
  for (let i = 1; i < course.elev.length; i++) gain += Math.max(0, course.elev[i] - course.elev[i - 1])
  const hilly = gain / Math.max(1, L) > HILLY_GAIN_SHARE
  const order = ttStartOrder(riders, config, hilly)
  const target: Record<number, number> = {}
  const pacing: Record<number, TTPacing> = {}
  const sr: SpeedRider = { weightKg: 70, cda: 0.32, crr: CRR }
  const sigma = presetOf(config.tier).ttSigma
  const pacingRng = makeRng(Math.imul(data.seed, 0x6f4f2d11) ^ 0x1b873593)
  for (const r of data.riders) {
    const p = riders[r.id]
    sr.weightKg = p.weightKg
    sr.cda = p.cda
    const v = steadySpeed(r.bat.cp * 1.05, Math.max(-0.02, Math.min(0.06, meanGrade)), sr)
    target[r.id] = ttTargetPower(r.bat.cp, r.bat.wPrimeJ, L / Math.max(3, v))
    // A sloppy field (Easy) paces badly: its own seeded draw, so the other difficulties keep their stream
    if (sigma > 0 && !p.isUser) target[r.id] *= 1 + Math.max(-2.5 * sigma, Math.min(2.5 * sigma, gauss(pacingRng) * sigma))
    pacing[r.id] = pacingOf(p.personality)
    r.d = 0
    r.lat = 0
    r.latTarget = 0
    r.v = 0
  }
  return { order, startT: startTimes(order), target, pacing }
}

/** Time trial: when the user goes off, seconds of race time (0 without a user or outside an ITT) */
export function ttUserStart(race: Race): number {
  const tt = race.data.tt
  return tt && race.data.userId >= 0 ? tt.startT[race.data.userId] ?? 0 : 0
}

/**
 * Time trial: run the riders who start before the user (headless, 1 s steps) up to the user's
 * start, so the user goes off with the race already on the road ahead
 */
export function fastForwardToUserStart(race: Race): RaceEvent[] {
  const start = ttUserStart(race)
  const all: RaceEvent[] = []
  while (race.data.t + 1 <= start && !race.data.over) for (const e of step(race, 1, 0).events) all.push(e)
  const rest = start - race.data.t
  if (rest > 1e-6 && !race.data.over) for (const e of step(race, rest, 0).events) all.push(e)
  return all
}

/** The phase scale for a course length (see Race.k), never under a tenth */
export function phaseK(lengthM: number): number {
  return Math.max(0.08, Math.min(1, lengthM / PHASE_REF_M))
}

function isHillClimb(course: Course): boolean {
  const c = lastClimb(course)
  return !!c && c.length >= course.length * HILL_CLIMB_SHARE && c.end >= course.length - 1500
}

/**
 * Where the bunch plans to have the break back, km to go, by the kind of day: in the last 5–20 km
 * of a sprinters' day; on hilly days and summit finishes it often leaves the break too much rope
 * (a negative plan: a late, desperate chase that may not make it)
 */
function planCatch(rng: Rng, day: DayKind): number {
  if (day === 'flat') return chance(rng, 0.08) ? range(rng, -3, 0) : range(rng, 6, 16)
  if (day === 'hilly') return chance(rng, 0.5) ? range(rng, -8, 0) : range(rng, 3, 14)
  return chance(rng, 0.5) ? range(rng, -6, 0) : range(rng, 2, 8)
}

function newGroup(id: number, members: number[]): GroupState {
  return { id, members, mode: 'peloton', pace: PACE_CALM, paceV: 10, pullerId: -1, pullUntil: 0, lastAttackT: -99, lastAttackerId: -1, caughtT: -99, chaseSince: -1 }
}

function attach(data: RaceData, course: Course): Race {
  const race: Race = {
    data, course, order: data.riders.map((_, i) => i), groupById: new Map(), rank: new Map(), rankOf: data.riders.map(() => 0),
    speedRider: { weightKg: 70, cda: 0.32, crr: CRR }, views: [], day: dayKindOf(course),
    k: phaseK(course.length), short: course.length < SHORT_RACE_M, hillClimb: isHillClimb(course),
    wind: buildWindTable(course.length, data.config.course?.headingDeg, data.config.weather, data.seed),
    corners: buildCornerTable(course.length, course.curvature ?? data.config.course?.curvature, RACE_MAX_SPEED_MS),
    rowM: ROW_M + (data.config.weather?.wet ? WET_ROW_EXTRA_M : 0),
    tune: presetOf(data.config.tier),
  }
  for (const g of data.groups) race.groupById.set(g.id, g)
  sortOrder(race)
  race.views = buildViews(race)
  return race
}

/** The saved race, JSON */
export function serializeRace(race: Race): string {
  return JSON.stringify(race.data)
}

/** Resume a saved race on the same profile */
export function restoreRace(json: string, profile: ElevationSample[]): Race {
  const data = JSON.parse(json) as RaceData
  if (data.version !== 1) throw new Error('unknown race save version')
  // Saves from before the slate
  data.nextMotoD ??= MOTO_EVERY_M[0]
  data.slate ??= null
  const ds = data.director
  if (ds) ds.home = ds.plans.find(p => p.team === ds.home.team)!
  return attach(data, buildCourse(profile, data.config.course))
}

// ---- Helpers --------------------------------------------------------------------------

function profileOf(race: Race, id: number): RiderProfile {
  return race.data.field.riders[id]
}

/** Seconds behind the GC leader before this stage (0 outside stage races: everyone is a contender) */
function gcGapOf(race: Race, id: number): number {
  const st = race.data.config.standing
  return st ? st.gcGapS[id] ?? Infinity : 0
}

function sortOrder(race: Race): void {
  const o = race.order
  const rs = race.data.riders
  for (let i = 1; i < o.length; i++) {
    const x = o[i]
    const dx = rs[x].d
    let j = i - 1
    // Ties (riders level in a row) by id, so a restored race sorts exactly like the live one
    while (j >= 0 && (rs[o[j]].d < dx || (rs[o[j]].d === dx && o[j] > x))) {
      o[j + 1] = o[j]
      j--
    }
    o[j + 1] = x
  }
}

/**
 * Columns of a group's formation: wider the bigger it is, and strung out when the pace is on,
 * the road climbs, or the road enters a tight corner (single file at full gas, on steep climbs,
 * or through sharp bends)
 */
function columnsFor(size: number, pace = 0, grade = 0, cornerK = 0): number {
  const c = size <= 7 ? 1 : size <= 16 ? 2 : size <= 30 ? 3 : 4
  let cols = c
  if (pace >= 1.05 || (grade >= 0.05 && pace >= 0.85)) cols = 1
  else if (pace >= 0.9 || grade >= 0.04) cols = Math.ceil(c / 2)
  if (cornerK >= 0.75) return 1
  if (cornerK >= 0.4) return Math.min(cols, 2)
  return cols
}

/** The place (rank behind the anchor) a rider moving in the bunch aims for: the front when none is set */
function slotRel(r: RiderState, k: GroupScratch | undefined): number {
  return Math.max(1, (r.target >= 0 ? r.target : 1) - (k ? k.anchorRank : 0))
}

function speedRiderFor(race: Race, p: RiderProfile, draft: number, windK = 1, grade = 0, d = 0, v = 0): SpeedRider {
  const s = race.speedRider
  const descentSkill = p.descent ?? 1
  s.weightKg = p.weightKg
  s.cda = p.cda * draft * windK * descentTuckCdaK(grade, v, descentSkill)
  s.crr = CRR * (race.surfaceK ? race.surfaceK(Math.max(0, d)) : 1)
  s.vmax = speedCap(race, grade, d, descentSkill)
  return s
}

/** The road's surface for the race (the world's rolling resistance, as a multiple of asphalt's); null: asphalt */
export function setRaceSurface(race: Race, surfaceK: ((d: number) => number) | null): void {
  race.surfaceK = surfaceK ?? undefined
}

/** The speed cap here: wet descents, tight corners, or the race's top speed */
function speedCap(race: Race, grade: number, d = 0, descentSkill = 1): number {
  const wet = !!race.data.config.weather?.wet
  const wetMax = wet && grade < WET_DESCENT_GRADE ? WET_DESCENT_MAX_MS : RACE_MAX_SPEED_MS
  const cornerMax = cornerCapAt(race.corners, d, wet, descentSkill, RACE_MAX_SPEED_MS)
  return Math.min(wetMax, cornerMax)
}

/**
 * The user's physics now, for the world (it rides the user with the same model): the CdA factor
 * (draft × the head or tail wind at the user's speed) and the speed cap (wet descents & corners)
 */
export function userPhysics(race: Race): { cdaK: number; vmax: number } {
  const u = race.data.userId >= 0 ? race.data.riders[race.data.userId] : null
  if (!u) return { cdaK: 1, vmax: RACE_MAX_SPEED_MS }
  const w = race.wind
  const head = w ? w.head[windCell(w, u.d)] : 0
  const d = Math.max(0, u.d)
  return { cdaK: u.draft * windCdaK(u.v, head), vmax: speedCap(race, gradeAt(race.course, d), d, 1) }
}

/** Change the weather mid-race (a live weather update) */
/**
 * A new weather mid-race (a live update, or the rider changing the pick): the wind turns and
 * builds or eases to it over `rampS` seconds (WEATHER_RAMP_S), no jump; a wet road comes at once.
 * 0 s, or a race with no weather yet, takes it at once
 */
export function setRaceWeather(race: Race, weather: RaceWeather | undefined, rampS = WEATHER_RAMP_S): void {
  const data = race.data
  const from = data.config.weather
  if (!weather || !from || rampS <= 0) {
    data.weatherRamp = undefined
    applyWeather(race, weather)
    return
  }
  if (from.windKmh === weather.windKmh && from.windFromDeg === weather.windFromDeg && from.wet === weather.wet) return
  data.weatherRamp = { from: { ...from }, to: { ...weather }, t0: data.t, dur: rampS }
  // The road is wet (or dries) at once; the wind follows the ramp
  applyWeather(race, { ...from, wet: weather.wet })
}

/** The weather the race rides in now, and what follows from it (wind table, row spacing) */
function applyWeather(race: Race, weather: RaceWeather | undefined): void {
  race.data.config.weather = weather
  race.wind = buildWindTable(race.course.length, race.data.config.course?.headingDeg, weather, race.data.seed)
  race.rowM = ROW_M + (weather?.wet ? WET_ROW_EXTRA_M : 0)
}

/** One step of a weather ramp (once a second): the wind's strength and direction eased toward the new weather */
function rampWeather(race: Race): void {
  const ramp = race.data.weatherRamp
  if (!ramp) return
  const f = Math.max(0, Math.min(1, (race.data.t - ramp.t0) / ramp.dur))
  // Smooth in and out; the direction turns the short way (from calm, it is the new one at once)
  const e = f * f * (3 - 2 * f)
  let turn = ((ramp.to.windFromDeg - ramp.from.windFromDeg + 540) % 360) - 180
  if (ramp.from.windKmh < 1) turn = 0
  const fromDeg = ramp.from.windKmh < 1 ? ramp.to.windFromDeg : ramp.from.windFromDeg
  applyWeather(race, {
    windKmh: ramp.from.windKmh + (ramp.to.windKmh - ramp.from.windKmh) * e,
    windFromDeg: (fromDeg + turn * e + 360) % 360,
    wet: ramp.to.wet,
  })
  if (f >= 1) race.data.weatherRamp = undefined
}

/** Current draft factor of a rider (the user by default): for the trainer's Cw in SIM mode */
export function draftFactorFor(race: Race, riderId = race.data.userId): number {
  const r = race.data.riders[riderId]
  return r ? r.draft : 1
}

function kmToGo(race: Race, d: number): number {
  return Math.max(0, race.course.length - d) / 1000
}

// ---- Step -----------------------------------------------------------------------------

function applyAdaptiveFtp(race: Race, nextFtpW: number): void {
  const ad = race.data.adaptive
  if (!ad || ad.currentFtpW <= 0) return
  const ratio = nextFtpW / ad.currentFtpW
  if (Math.abs(ratio - 1) < 0.004) return
  ad.currentFtpW = nextFtpW
  for (const p of race.data.field.riders) {
    p.ftpWkg *= ratio
    p.cp *= ratio
    p.sprintW *= ratio
    if (!p.isUser) p.wPrimeJ *= ratio
  }
  if (race.data.config.user) race.data.config.user = { ...race.data.config.user, ftpW: Math.round(nextFtpW) }
  for (const r of race.data.riders) {
    const wear = r.cp0 > 0 ? r.bat.cp / r.cp0 : 1
    r.cp0 *= ratio
    r.bat.cp = r.cp0 * wear
    r.work *= ratio
    if (r.intent === 'attack') r.attackW *= ratio
    if (r.id !== race.data.userId) {
      r.bat.wPrimeJ *= ratio
      r.bat.wbal *= ratio
    }
  }
  if (race.data.tt) {
    const L = race.course.length
    const meanGrade = (race.course.elev[race.course.elev.length - 1] - race.course.elev[0]) / Math.max(1, L)
    const sr: SpeedRider = { weightKg: 70, cda: 0.32, crr: CRR }
    for (const r of race.data.riders) {
      if (r.finished) continue
      const oldTarget = race.data.tt.target[r.id]
      if (oldTarget === undefined) continue
      const p = race.data.field.riders[r.id]
      sr.weightKg = p.weightKg
      sr.cda = p.cda
      const oldCp = r.bat.cp / ratio
      const oldV = steadySpeed(oldCp * 1.05, Math.max(-0.02, Math.min(0.06, meanGrade)), sr)
      const oldBase = ttTargetPower(oldCp, r.id === race.data.userId ? r.bat.wPrimeJ : r.bat.wPrimeJ / ratio, L / Math.max(3, oldV))
      const noise = oldBase > 0 ? oldTarget / oldBase : 1
      const newV = steadySpeed(r.bat.cp * 1.05, Math.max(-0.02, Math.min(0.06, meanGrade)), sr)
      race.data.tt.target[r.id] = ttTargetPower(r.bat.cp, r.bat.wPrimeJ, L / Math.max(3, newV)) * noise
    }
  }
}

/** Auto-calculated user FTP (W) from the race's 1 s power samples, or null when not adaptive / too short */
export function estimatedRaceFtp(race: Race): number | null {
  const ad = race.data.adaptive
  return ad && ad.activeS >= 90 ? estimateFtpFromPower(ad.samplesW) : null
}

/** Current adapted reference FTP (W) of an adaptive race, or null for fixed-FTP races */
export function adaptedRaceFtp(race: Race): number | null {
  return race.data.adaptive ? Math.round(race.data.adaptive.currentFtpW) : null
}

/**
 * Advance the race `dt` seconds with the user riding `userPowerW` watts. `userDistanceM`: the
 * user's distance from the 3D world (the world moves the user with the draft factor this race
 * gives, draftFactorFor); without it the race moves the user by the same physics
 */
export function step(race: Race, dt: number, userPowerW = 0, userDistanceM?: number): RaceFrame {
  const data = race.data
  const events: RaceEvent[] = []
  if (data.over || dt <= 0) return frame(race, events)
  sortOrder(race)

  if (data.adaptive && data.userId >= 0) {
    const u = data.riders[data.userId]
    const started = !data.tt || data.t >= (data.tt.startT[u.id] ?? 0)
    if (u && !u.finished && started) recordAdaptiveStep(data.adaptive, dt, userPowerW, gradeAt(race.course, Math.max(0, u.d)))
  }

  data.decideAcc += dt
  if (data.decideAcc >= 1 || data.t === 0) {
    data.decideAcc = data.decideAcc >= 1 ? data.decideAcc - Math.floor(data.decideAcc) : data.decideAcc
    rampWeather(race)
    regroup(race, events)
    trackEffort(race, userPowerW)
    if (data.adaptive && data.userId >= 0) {
      const u = data.riders[data.userId]
      const started = !data.tt || data.t >= (data.tt.startT[u.id] ?? 0)
      if (u && !u.finished && started) {
        let dropped = false
        if (!data.tt) {
          const ug = race.groupById.get(u.group)
          const mainGroup = data.groups.reduce<GroupState | null>((best, g) => (!best || g.members.length > best.members.length ? g : best), null)
          if (mainGroup && mainGroup.id !== u.group) {
            const mh = data.riders[mainGroup.members[0]]
            if (mh && mh.d > u.d + 8) dropped = true
          }
          if (!dropped && ug) {
            const k = race.rank.get(ug.id)
            const anchor = k && k.anchor >= 0 ? data.riders[k.anchor] : data.riders[ug.members[0]]
            if (anchor && anchor.d - u.d > (Math.ceil(ug.members.length / 2) + 2) * race.rowM && u.draft > 0.85) dropped = true
          }
        }
        const nextFtp = nextAdaptiveFtp({
          state: data.adaptive,
          isItt: !!data.tt,
          easyRoad: !data.tt && data.config.tier === 'easy',
          grade: gradeAt(race.course, Math.max(0, u.d)),
          draft: u.draft,
          dropped,
          progress: Math.max(0, Math.min(1, u.d / Math.max(1, race.course.length))),
          courseLengthM: race.course.length,
        })
        applyAdaptiveFtp(race, nextFtp)
      }
    }
    if (!data.tt) {
      rotate(race)
      coordinateTeams(race)
      direct(race, events)
      trains(race)
      for (const r of data.riders) if (!r.finished && r.id !== data.userId) decide(race, r, events)
    }
  }

  if (data.tt) physicsTT(race, data.tt, dt, userPowerW, events, userDistanceM)
  else {
    physics(race, dt, userPowerW, events, userDistanceM)
    moto(race, dt, events)
  }
  data.t += dt
  recordLeadTrail(race)

  if (!data.over && data.riders.every((r) => r.finished)) {
    data.over = true
    events.push({ type: 'raceOver', t: data.t })
  }
  return frame(race, events)
}

function frame(race: Race, events: RaceEvent[]): RaceFrame {
  return { t: race.data.t, riders: race.data.riders, groups: race.views, events, over: race.data.over }
}

function physics(race: Race, dt: number, userPowerW: number, events: RaceEvent[], userDistanceM?: number): void {
  const data = race.data
  const rs = data.riders
  const o = race.order
  const t = data.t
  let sprintCrossed = false
  race.rank.clear()
  for (const g of data.groups) {
    const pu = g.pullerId >= 0 ? rs[g.pullerId] : null
    const anchor = pu && !pu.finished && pu.group === g.id && (pu.intent === 'pull' || pu.intent === 'leadout' || pu.id === data.userId) ? pu.id : -1
    race.rank.set(g.id, { n: 0, size: g.members.length, anchor, anchorRank: 0, anchorD: 0, anchorV: 0 })
  }
  // Ranks this step, and where each anchor is (the head when the group has no puller)
  for (let i = 0; i < o.length; i++) {
    const r = rs[o[i]]
    if (r.finished) continue
    const k = race.rank.get(r.group)
    if (!k) continue
    const rank = k.n++
    race.rankOf[r.id] = rank
    if (rank === 0 && k.anchor < 0) k.anchor = r.id
    if (r.id === k.anchor) {
      k.anchorRank = rank
      k.anchorD = r.d
      k.anchorV = r.v
    }
  }

  const wind = race.wind
  const rowM = race.rowM
  // Pass 1: draft, power, speed (from the positions at the start of the step)
  for (let i = 0; i < o.length; i++) {
    const r = rs[o[i]]
    if (r.finished) continue
    const p = profileOf(race, r.id)

    // The wind here: along (head) and across, and where the shelter behind a rider sits
    const wc = wind ? windCell(wind, r.d) : 0
    const head = wind ? wind.head[wc] : 0
    const lee = wind ? leeShift(r.v, head, wind.cross[wc]) : 0
    // Shelter: the best wheel among the riders just ahead (the spot on his lee side)
    let best = 1
    if (data.director) r.draftSource = -1
    let depth = 0
    for (let j = i - 1; j >= 0; j--) {
      const a = rs[o[j]]
      const gap = a.d - r.d - BIKE_LENGTH_M
      if (gap > DRAFT_FADE_GAP_M) break
      if (a.finished) continue
      const dl = a.lat + lee - r.lat
      if (dl > DRAFT_LATERAL_M || dl < -DRAFT_LATERAL_M) continue
      const f = draftFactor(gap, dl, a.depth + 1)
      if (f < best) {
        best = f
        if (data.director) r.draftSource = a.id
        depth = a.depth + 1
      }
    }
    // Moving through a big bunch: sheltered by the riders alongside, if not on a wheel
    if (r.intent === 'moveUp' && (race.rank.get(r.group)?.size ?? 0) >= 8) best = Math.min(best, MOVE_DRAFT)
    r.draft = best
    r.depth = depth

    const g = race.groupById.get(r.group)
    const k = race.rank.get(r.group)
    const rank = k ? race.rankOf[r.id] : 0
    const size = k ? k.size : 1
    const isAnchor = !k || k.anchor === r.id
    const rel = k ? rank - k.anchorRank : 0
    const grade = gradeAt(race.course, Math.max(0, r.d))
    const sr = speedRiderFor(race, p, r.draft, windCdaK(r.v, head), grade, r.d, r.v)
    const cornerK = cornerSeverityAt(race.corners, r.d)
    const cols = columnsFor(size, g ? g.pace : 0, grade, cornerK)
    const ech = g?.echelon ?? 0
    const outer = ((cols - 1) / 2) * COL_M + 1
    const side = r.id % 2 === 0 ? 1 : -1

    let want = 0 // power the rider aims at
    let holdV = -1 // target speed when holding a place (speed-driven)
    let lat = isAnchor ? (ech ? -Math.sign(ech) * ECHELON_HALF_ROAD_M : 0) : ((Math.abs(rel) + cols - 1) % cols - (cols - 1) / 2) * COL_M
    const anchorD = k ? k.anchorD : r.d
    const anchorV = k ? k.anchorV : r.v
    const hold = (dTarget: number, minV: number, maxV: number) => {
      const s = anchorV + HOLD_K * (dTarget - r.d)
      holdV = Math.max(minV, Math.min(maxV, s))
    }

    if (r.id === data.userId) {
      want = userPowerW
      // The wheel the user hopped onto, while it is close ahead; else auto-steer onto the nearest
      // wheel ahead (within 12 m)
      lat = r.latTarget
      const hopped = data.userWheel !== undefined && data.userWheel >= 0 ? rs[data.userWheel] : null
      if (hopped && (hopped.finished || hopped.d - r.d > HOP_HOLD_M || hopped.d < r.d - 1)) data.userWheel = -1
      const wheel = data.director?.wheel === undefined ? undefined : rs[data.director.wheel]
      if (hopped && data.userWheel === hopped.id) lat = hopped.lat + lee
      else if (wheel && !wheel.finished && wheel.d > r.d && wheel.d - r.d <= 12) lat = wheel.lat + lee
      else for (let j = i - 1; j >= 0; j--) {
        const a = rs[o[j]]
        if (a.d - r.d > 12) break
        if (!a.finished) {
          lat = a.lat + lee
          break
        }
      }
      if (userPowerW > r.bat.cp * 1.25) r.surgeS += dt
      else r.surgeS = 0
      if (r.surgeS >= 3 && r.surgeS - dt < 3 && g && size > 2 && rank < Math.max(3, size / 4)) {
        g.lastAttackT = t
        g.lastAttackerId = r.id
        data.attacks++
        events.push({ type: 'attack', t, rider: r.id, group: g.id })
      }
    } else {
      switch (r.intent) {
        case 'attack':
          // A sharper initial jump for punchy riders, then settle into the attack.
          want = r.attackW * (1 + .05 * Math.min(1, TRAITS[p.personality].attack) * Math.max(0, 1 - (t - r.intentT) / 4))
          lat = outer * side
          break
        case 'sprint':
          want = r.bat.cp + (p.sprintW * (1 + p.form) - r.bat.cp) * Math.exp(-(t - r.intentT) / 15)
          lat = r.lat
          break
        case 'escort': {
          // Wait for the captain, then offer a wheel just ahead. The helper
          // pays for the effort and the captain only benefits inside the draft.
          const leader = rs[r.target]
          const error = leader.d + rowM - r.d
          holdV = Math.max(0, leader.v + Math.max(-3, Math.min(1.2, 0.3 * error + 0.18)))
          lat = leader.lat - lee
          break
        }
        case 'bridge':
          want = r.bat.cp * 1.18
          lat = outer * side
          break
        case 'leadout':
          // The head of a lead-out train: harder and harder to the line, in the team's lane
          want = r.bat.cp * (1 + (LEADOUT_CP[0] + (LEADOUT_CP[1] - LEADOUT_CP[0]) * (1 - Math.min(1, Math.max(0, race.course.length - r.d) / trainFrom(race))) - 1) * race.tune.leadout)
          lat = trainLane(race, p.team)
          break
        case 'train':
        case 'follow': {
          const a = rs[r.target]
          if (a && !a.finished) {
            const s = a.v + HOLD_K * 1.5 * (a.d - rowM - r.d)
            holdV = Math.max(a.v - 1, Math.min(a.v + 4, s))
            // Less reactive riders hesitate briefly when a move goes.
            if (r.intent === 'follow' && !p.rival && t - r.intentT < 1 - TRAITS[p.personality].follow) {
              holdV = Math.min(holdV, r.v)
            }
            lat = a.lat + lee
          } else want = r.bat.cp
          break
        }
        case 'swing':
          // Drift back to the last row of the formation (never further: that is being dropped)
          hold(anchorD - (Math.ceil((size - 1) / cols) + 1) * rowM, anchorV - 1.2, anchorV)
          lat = -outer * side
          break
        case 'pull':
          if (rank === 0) want = (g ? g.pace : PACE_GRUPPETTO) * r.bat.cp
          else {
            // Coming through to the front: the riders ahead ease and let the puller by
            want = (g ? g.pace : PACE_GRUPPETTO) * r.bat.cp * 1.12
            lat = outer * side
          }
          break
        default: {
          // sit, moveUp, recover: hold the formation place behind the anchor
          if (isAnchor) want = (g ? g.pace : PACE_GRUPPETTO) * r.bat.cp
          else if (rel < 0) {
            // Ahead of the puller without attacking: ease and slot in on his wheel
            hold(anchorD - rowM, anchorV - HOLD_MAX_DOWN, anchorV)
          } else if (ech && rel > 0) {
            // An echelon: each rider a step to the lee of the one ahead, across the road from the
            // windward edge; who finds no room rides in the gutter on the lee edge, half sheltered
            const room = Math.max(1, Math.floor((2 * ECHELON_HALF_ROAD_M) / Math.max(0.3, Math.abs(ech))))
            const edge = -Math.sign(ech) * ECHELON_HALF_ROAD_M
            if (rel <= room) {
              lat = edge + rel * ech
              hold(anchorD - rel * ECHELON_ROW_M, anchorV - HOLD_MAX_DOWN, anchorV + HOLD_MAX_UP)
            } else {
              lat = edge + room * ech
              hold(anchorD - room * ECHELON_ROW_M - (rel - room) * rowM, anchorV - HOLD_MAX_DOWN, anchorV + HOLD_MAX_UP)
            }
          } else if (r.intent === 'moveUp' && Math.abs(rel - slotRel(r, k)) > 1) {
            // Moving to the place the rider wants in the bunch: up the outside past the row he
            // wants, or easing back behind it (so he passes the riders holding it)
            const up = rel > slotRel(r, k)
            const row = Math.max(0.6, Math.ceil(slotRel(r, k) / cols) + (up ? -0.6 : 0.6))
            if (up) hold(anchorD - row * rowM, anchorV - 1, anchorV + HOLD_MAX_UP)
            else hold(anchorD - row * rowM, anchorV - HOLD_MAX_DOWN, anchorV)
            lat = outer * side * (up ? 1 : -1)
          } else {
            const row = Math.ceil(rel / cols)
            hold(anchorD - row * rowM, anchorV - HOLD_MAX_DOWN, anchorV + HOLD_MAX_UP)
          }
        }
      }
    }

    // A sheltered rider losing contact follows the last available wheel
    // instead of waiting for the whole formation to regroup. Stay within
    // the battery cap, and never close down a team-mate's break.
    if (r.id !== data.userId && r.intent === 'sit' && !r.bat.blown && holdV >= 0 &&
        !ech && batteryShare(r.bat) > .3 && i > 0) {
      const wheel = rs[o[i - 1]]
      const gap = wheel.d - r.d
      if (!wheel.finished && wheel.group === r.group && gap > 4 && gap < 12 &&
          wheel.v > r.v && profileOf(race, wheel.id).team !== p.team) {
        lat = wheel.lat + lee
        holdV = Math.max(holdV, wheel.v + Math.min(1.3, (gap - rowM) * .2))
      }
    }

    // Power: from the target speed, or the aimed power, within what the battery allows
    let cap = powerCap(r.bat, r.intent === 'sprint' ? p.sprintW * (1 + p.form) : Math.min(p.sprintW, r.bat.cp * 1.9))
    if (r.id !== data.userId) {
      const share = r.bat.wbal / r.bat.wPrimeJ
      const tr = TRAITS[p.personality]
      if (p.personality === 'sprinter' && grade >= 0.04 && r.intent === 'sit') cap = Math.min(cap, r.bat.cp * 1.06)
      if (p.personality === 'climber' && grade < 0.02 && r.intent === 'bridge') cap = Math.min(cap, r.bat.cp * 1.08)
      if (r.intent === 'recover' || (share < tr.letGo && r.intent !== 'sprint' && r.intent !== 'leadout')) cap = Math.min(cap, r.bat.cp * 0.98)
      // Moving up costs, but nobody burns his matches for a place in the bunch
      else if (r.intent === 'moveUp') cap = Math.min(cap, r.bat.cp * MOVE_MAX_CP)
    }
    if (holdV >= 0) {
      const wantV = Math.min(holdV, sr.vmax ?? RACE_MAX_SPEED_MS)
      const mEff = (sr.weightKg + BIKE_MASS) * WHEEL_INERTIA_FACTOR
      const acc = Math.max(-0.5, Math.min(0.3, (wantV - r.v) / 5))
      const need = steadyPower(Math.max(0.5, r.v), grade, sr) + mEff * acc * Math.max(r.v, 1)
      if (need <= 0) {
        want = 0
        const prevVmax = sr.vmax
        sr.vmax = Math.min(prevVmax ?? RACE_MAX_SPEED_MS, Math.max(0, wantV))
        r.v = stepSpeed(r.v, 0, grade, dt, sr)
        sr.vmax = prevVmax
      } else {
        want = Math.min(need, cap)
        r.v = stepSpeed(r.v, want, grade, dt, sr)
      }
    } else {
      if (r.id !== data.userId) want = Math.min(want, cap)
      want = Math.max(0, want)
      r.v = stepSpeed(r.v, want, grade, dt, sr)
    }
    r.power = Math.max(0, want)
    const passing = r.intent === 'attack' || r.intent === 'sprint' || r.intent === 'bridge' || r.intent === 'moveUp'
    r.latTarget = r.id !== data.userId && passing ? passingLane(rs, o, i, lat) : lat
    const ev = drainBattery(r.bat, r.power, dt)
    if (ev === 'blown') {
      events.push({ type: 'blown', t, rider: r.id })
      if (!data.blownIds.includes(r.id)) data.blownIds.push(r.id)
      if (r.id !== data.userId) {
        r.intent = 'recover'
        r.intentT = t
      }
    }
    // Fatigue: CP wears down with the work done (hours at CP equivalent)
    r.work += r.power * dt
    r.bat.cp = r.cp0 * (1 - p.fatigue * (r.work / (r.cp0 * 3600)))
  }

  // Pass 2: move, lines, finish
  const L = race.course.length
  for (const r of rs) {
    if (r.finished) continue
    const d0 = r.d
    if (r.id === data.userId && userDistanceM !== undefined && Number.isFinite(userDistanceM)) {
      r.v = Math.max(0, (userDistanceM - d0) / dt)
      r.d = Math.max(d0, userDistanceM)
    } else r.d += r.v * dt
    const dl = r.latTarget - r.lat
    const ml = LAT_SPEED * dt
    r.lat += dl > ml ? ml : dl < -ml ? -ml : dl
    while (r.nextLine < data.lines.length && r.d >= data.lines[r.nextLine].at) {
      const line = data.lines[r.nextLine]
      const tc = t + (r.v > 0 ? Math.max(0, Math.min(dt, (line.at - d0) / r.v)) : dt)
      line.crossed.push({ id: r.id, t: tc })
      if (line.kind === 'finish') {
        r.finished = true
        r.finishT = tc
        r.finishGroup = r.group
        r.d = L
        r.power = 0
        events.push({ type: 'finish', t: tc, rider: r.id, position: line.crossed.length })
      }
      const paid = Math.min(placesPaid(line.kind, line.category as never), rs.length)
      if (line.kind === 'sprint') sprintCrossed = true
      else if (!line.reported && line.crossed.length >= Math.min(3, paid)) {
        line.reported = true
        events.push({ type: 'line', t: tc, kind: line.kind, line: line.id, top: line.crossed.slice(0, 3).map((c) => c.id) })
      }
      r.nextLine++
    }
    if (!data.flammeRouge && r.d >= L - 1000) {
      data.flammeRouge = true
      events.push({ type: 'flammeRouge', t })
    }
  }
  // Several wheels can reach the line in the same physics tick. Rank
  // interpolated crossing times before announcing the top three.
  if (sprintCrossed) {
    for (const line of data.lines) {
      if (line.kind !== 'sprint' || !line.crossed.length) continue
      line.crossed.sort((a,b) => a.t - b.t || a.id - b.id)
      const count = Math.min(3, rs.length)
      if (!line.reported && line.crossed.length >= count) {
        line.reported = true
        events.push({ type: 'line', t: line.crossed[count - 1].t, kind: 'sprint', line: line.id, top: line.crossed.slice(0, count).map(c => c.id) })
      }
    }
  }
}

// ---- Time trial -----------------------------------------------------------------------

/** Metres to the top of the climb at `d`, 0 off climbs */
function climbLeft(race: Race, d: number): number {
  const c = climbNear(race.course, d, 0)
  return c && c.start <= d ? Math.max(0, c.end - d) : 0
}

/** Lateral offset to pass a slower rider ahead (left of travel), m */
const TT_PASS_LAT_M = -1.4
/** A rider this close ahead (m) and slower is passed */
const TT_PASS_M = 15

/**
 * A time trial step: riders go off at their start times, ride alone (no draft) at their own
 * pacing (itt.ts), the user on real watts; time checks, catches and the finish
 */
function physicsTT(race: Race, tt: TTState, dt: number, userPowerW: number, events: RaceEvent[], userDistanceM?: number): void {
  const data = race.data
  const rs = data.riders
  const t = data.t
  const L = race.course.length
  const o = race.order
  const u = data.userId >= 0 ? rs[data.userId] : null
  const prevD = rs.map((r) => r.d)
  const wasOff = rs.map((r) => t > (tt.startT[r.id] ?? 0))
  const started = (id: number) => t + dt > (tt.startT[id] ?? 0)

  for (let i = 0; i < o.length; i++) {
    const r = rs[o[i]]
    if (r.finished) continue
    r.draft = 1
    r.depth = 0
    if (!started(r.id)) {
      r.d = 0
      r.v = 0
      r.power = 0
      continue
    }
    if (r.v === 0 && r.d === 0) events.push({ type: 'ttStart', t: Math.max(t, tt.startT[r.id] ?? 0), rider: r.id })
    const p = profileOf(race, r.id)
    const grade = gradeAt(race.course, r.d)
    const sr = speedRiderFor(race, p, 1, race.wind ? windCdaK(r.v, race.wind.head[windCell(race.wind, r.d)]) : 1, grade, r.d, r.v)
    let want: number
    if (r.id === data.userId) want = userPowerW
    else {
      want = ttPower({
        target: tt.target[r.id] ?? r.bat.cp, pacing: tt.pacing[r.id] ?? 'even', progress: r.d / L,
        grade: gradeAhead(race.course, r.d, 200), toGoM: L - r.d, v: r.v, cp: r.bat.cp, wbal: r.bat.wbal, wPrimeJ: r.bat.wPrimeJ,
        climbLeftM: climbLeft(race, r.d),
      })
      want = Math.min(want, powerCap(r.bat, Math.min(p.sprintW, r.bat.cp * 1.6)))
    }
    r.power = Math.max(0, want)
    r.v = stepSpeed(r.v, r.power, grade, dt, sr)
    // Pass a slower rider just ahead on the left, else ride the middle of the road
    let lat = 0
    for (let j = i - 1; j >= 0; j--) {
      const a = rs[o[j]]
      if (a.d - r.d > TT_PASS_M) break
      if (!a.finished && started(a.id) && a.v < r.v) lat = TT_PASS_LAT_M
    }
    r.latTarget = r.id === data.userId ? 0 : lat
    const ev = drainBattery(r.bat, r.power, dt)
    if (ev === 'blown') {
      events.push({ type: 'blown', t, rider: r.id })
      if (!data.blownIds.includes(r.id)) data.blownIds.push(r.id)
    }
    r.work += r.power * dt
    r.bat.cp = r.cp0 * (1 - p.fatigue * (r.work / (r.cp0 * 3600)))
  }

  // Move, time checks, finish
  for (const r of rs) {
    if (r.finished || !started(r.id)) continue
    const d0 = r.d
    if (r.id === data.userId && userDistanceM !== undefined && Number.isFinite(userDistanceM)) {
      r.v = Math.max(0, (userDistanceM - d0) / dt)
      r.d = Math.max(d0, userDistanceM)
    } else r.d += r.v * dt
    const dl = r.latTarget - r.lat
    const ml = LAT_SPEED * dt
    r.lat += dl > ml ? ml : dl < -ml ? -ml : dl
    const start = tt.startT[r.id] ?? 0
    while (r.nextLine < data.lines.length && r.d >= data.lines[r.nextLine].at) {
      const line = data.lines[r.nextLine]
      const tc = t + (r.v > 0 ? Math.max(0, Math.min(dt, (line.at - d0) / r.v)) : dt)
      if (line.kind === 'checkpoint') {
        const before = line.crossed.map((c) => ({ id: c.id, timeS: c.t - (tt.startT[c.id] ?? 0) }))
        const at = tt.order.indexOf(r.id)
        const split = splitAt(tc - start, before, at > 0 ? tt.order[at - 1] : null)
        line.crossed.push({ id: r.id, t: tc })
        events.push({ type: 'ttSplit', t: tc, rider: r.id, check: Number(line.id.split('-')[1]) || 1, split })
      } else if (line.kind === 'finish') {
        line.crossed.push({ id: r.id, t: tc })
        r.finished = true
        r.finishT = tc
        r.d = L
        r.power = 0
        const time = tc - start
        const place = 1 + line.crossed.filter((c) => c.id !== r.id && c.t - (tt.startT[c.id] ?? 0) < time).length
        events.push({ type: 'finish', t: tc, rider: r.id, position: place })
      } else line.crossed.push({ id: r.id, t: tc })
      r.nextLine++
    }
    if (!data.flammeRouge && r.id === data.userId && r.d >= L - 1000) {
      data.flammeRouge = true
      events.push({ type: 'flammeRouge', t })
    }
  }

  // Catches: the user passing a rider who started earlier, or caught by a later starter
  if (u && wasOff[u.id] && !u.finished) {
    for (const r of rs) {
      if (r.id === u.id || !wasOff[r.id] || r.finished) continue
      if (prevD[u.id] < prevD[r.id] && u.d >= r.d) events.push({ type: 'ttCatch', t, rider: u.id, caught: r.id })
      else if (prevD[u.id] >= prevD[r.id] && u.d < r.d) events.push({ type: 'ttCatch', t, rider: r.id, caught: u.id })
    }
  }
}

// ---- Groups ---------------------------------------------------------------------------

function regroup(race: Race, events: RaceEvent[]): void {
  const data = race.data
  const rs = data.riders
  const o = race.order
  const t = data.t
  const fresh: number[][] = []
  let cur: number[] = []
  let prevD = Infinity
  for (const i of o) {
    const r = rs[i]
    if (r.finished) continue
    if (cur.length > 0 && prevD - r.d > GROUP_GAP_S * Math.max(4, r.v)) {
      fresh.push(cur)
      cur = []
    }
    cur.push(r.id)
    prevD = r.d
  }
  if (cur.length) fresh.push(cur)

  // Keep ids: each old id goes to the new group holding most of its riders (biggest first)
  const claims: Array<{ gi: number; id: number; n: number }> = []
  fresh.forEach((m, gi) => {
    const count = new Map<number, number>()
    for (const id of m) count.set(rs[id].group, (count.get(rs[id].group) ?? 0) + 1)
    for (const [id, n] of count) claims.push({ gi, id, n })
  })
  claims.sort((a, b) => b.n - a.n || a.gi - b.gi || a.id - b.id)
  const idOf = new Array<number>(fresh.length).fill(-1)
  const taken = new Set<number>()
  for (const c of claims) {
    if (idOf[c.gi] >= 0 || taken.has(c.id)) continue
    idOf[c.gi] = c.id
    taken.add(c.id)
  }
  const old = race.groupById
  const groups: GroupState[] = fresh.map((m, gi) => {
    let id = idOf[gi]
    if (id < 0) id = data.nextGroupId++
    const prev = old.get(id)
    const g = prev ?? { ...newGroup(id, m), bornT: t }
    g.members = m
    return g
  })

  // Events: catches, drops and splits
  const newById = new Map<number, GroupState>()
  for (const g of groups) newById.set(g.id, g)
  for (const og of data.groups) {
    if (newById.has(og.id)) continue
    // The old group vanished: where did its riders go?
    const alive = og.members.filter((id) => !rs[id].finished)
    if (alive.length === 0) continue
    const into = new Map<number, number>()
    for (const id of alive) {
      const gi = fresh.findIndex((m) => m.includes(id))
      if (gi >= 0) into.set(groups[gi].id, (into.get(groups[gi].id) ?? 0) + 1)
    }
    let by = -1
    let n = 0
    for (const [id, c] of into) if (c > n) { by = id; n = c }
    if (by >= 0) {
      events.push({ type: 'caught', t, group: og.id, by, riders: alive })
      const bg = newById.get(by)
      if (bg) bg.caughtT = t
    }
  }
  for (const g of groups) {
    if (old.has(g.id)) continue
    // A new group: riders who lost contact with a group still on the road ahead
    const from = new Map<number, number[]>()
    for (const id of g.members) {
      const was = rs[id].group
      const wg = newById.get(was)
      if (wg && wg !== g && rs[wg.members[0]].d > rs[g.members[0]].d) {
        const list = from.get(was) ?? []
        list.push(id)
        from.set(was, list)
      }
    }
    for (const [was, ids] of from) {
      if (ids.length <= 3) for (const id of ids) {
        if (rs[id].intent !== 'swing') events.push({ type: 'dropped', t, rider: id, from: was })
      }
      else events.push({ type: 'split', t, group: g.id, from: was, riders: ids })
    }
  }

  for (const g of groups) for (const id of g.members) rs[id].group = g.id
  data.groups = groups
  race.groupById = newById
  race.views = buildViews(race)
}

const LEAD_TRAIL_STEP_M = 25
const LEAD_TRAIL_PRUNE_MARGIN_M = 100

function winnerFinishT(race: Race): number | null {
  const line = race.data.lines[race.data.lines.length - 1]
  if (!line || line.kind !== 'finish' || line.crossed.length === 0) return null
  let minT = line.crossed[0].t
  for (let i = 1; i < line.crossed.length; i++) if (line.crossed[i].t < minT) minT = line.crossed[i].t
  return minT
}

function recordLeadTrail(race: Race): void {
  const data = race.data
  const trail = (data.leadTrail ??= [])
  const L = race.course.length
  const winT = winnerFinishT(race)
  if (winT !== null) {
    if (trail.length === 0) trail.push(L, winT)
    else if (trail[trail.length - 2] < L) trail.push(L, Math.max(trail[trail.length - 1], winT))
  } else {
    let leadD = -Infinity
    for (const r of data.riders) if (r.d > leadD) leadD = r.d
    if (leadD >= 0) {
      if (trail.length === 0) trail.push(leadD, data.t)
      else if (leadD >= trail[trail.length - 2] + LEAD_TRAIL_STEP_M) trail.push(leadD, data.t)
    }
  }
  if (trail.length >= 6) {
    let tailD = Infinity
    for (const r of data.riders) if (!r.finished && r.d < tailD) tailD = r.d
    if (Number.isFinite(tailD)) {
      const cutoff = tailD - LEAD_TRAIL_PRUNE_MARGIN_M
      let drop = 0
      while (drop + 2 < trail.length && trail[drop + 2] <= cutoff) drop += 2
      if (drop > 0) data.leadTrail = trail.slice(drop)
    }
  }
}

/** Race time when the leader passed distance `d` (m), interpolated from `leadTrail`, or null if unavailable */
export function leaderTimeAt(race: Race, d: number): number | null {
  const data = race.data
  const trail = data.leadTrail
  if (!trail || trail.length < 2 || d < trail[0]) return null
  const lastIdx = trail.length - 2
  const lastD = trail[lastIdx]
  const lastT = trail[lastIdx + 1]
  const winT = winnerFinishT(race)
  if (winT !== null) {
    const L = race.course.length
    if (d >= L) return winT
    if (d >= lastD) {
      if (L <= lastD) return winT
      const endT = Math.max(lastT, winT)
      return lastT + ((d - lastD) / (L - lastD)) * (endT - lastT)
    }
  } else {
    let frontD = lastD
    for (const r of data.riders) if (r.d > frontD) frontD = r.d
    if (frontD > lastD && data.t <= lastT) return null
    if (d >= frontD) return data.t
    if (d >= lastD) {
      if (frontD <= lastD) return data.t
      return lastT + ((d - lastD) / (frontD - lastD)) * (data.t - lastT)
    }
  }
  let lo = 0
  let hi = lastIdx >> 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (trail[mid * 2] <= d) lo = mid
    else hi = mid
  }
  const d0 = trail[lo * 2]
  const t0 = trail[lo * 2 + 1]
  const d1 = trail[hi * 2]
  const t1 = trail[hi * 2 + 1]
  if (d1 <= d0) return t0
  return t0 + ((d - d0) / (d1 - d0)) * (t1 - t0)
}

/** Seconds behind the race leader at distance `d`, using passing-time interpolation with speed fallback */
export function timeGapToFront(race: Race, d: number, fallbackV: number, fallbackFrontD?: number): number {
  const tPass = leaderTimeAt(race, d)
  if (tPass !== null) return Math.max(0, race.data.t - tPass)
  const frontD = fallbackFrontD ?? race.data.riders[race.order[0]]?.d ?? 0
  return Math.max(0, (frontD - d) / Math.max(3, fallbackV))
}

/** Seconds between `aheadD` and `behindD` along the leader's passing-time trail, with speed fallback */
export function timeGapBetween(race: Race, aheadD: number, behindD: number, fallbackV: number): number {
  if (aheadD <= behindD) return 0
  const tAhead = leaderTimeAt(race, aheadD)
  const tBehind = leaderTimeAt(race, behindD)
  if (tAhead !== null && tBehind !== null) return Math.max(0, tAhead - tBehind)
  return Math.max(0, (aheadD - behindD) / Math.max(3, fallbackV))
}

function buildViews(race: Race): GroupView[] {
  const rs = race.data.riders
  const groups = race.data.groups
  if (groups.length === 0) return []
  const front = rs[groups[0].members[0]]
  return groups.map((g) => {
    const head = rs[g.members[0]]
    return {
      id: g.id, mode: g.mode, riders: g.members, headD: head.d,
      gapS: timeGapToFront(race, head.d, head.v, front.d), pullerId: g.pullerId,
    }
  })
}

function teamInGroup(race: Race, team: number, g: GroupState): boolean {
  for (const id of g.members) if (profileOf(race, id).team === team) return true
  return false
}

/** Modes, paces and turns on the front, once a second */
function rotate(race: Race): void {
  const data = race.data
  const rs = data.riders
  const groups = data.groups
  if (groups.length === 0) return
  const t = data.t
  const r = data.rng

  // The peloton: the biggest group (the front-most on a tie)
  let pel = groups[0]
  for (const g of groups) if (g.members.length > pel.members.length) pel = g
  const pelIdx = groups.indexOf(pel)
  const front = groups[0]
  // The biggest group late on with nobody left in it to race for (a summit finish shattered the
  // bunch), or too far behind to close the gap (about 15 s a km at best): it is the gruppetto
  // now, and rides home together instead of chasing
  let pelBeaten = false
  if (pelIdx > 0 && !race.short) {
    const ph = rs[pel.members[0]]
    const km = kmToGo(race, ph.d)
    const gapFront = timeGapToFront(race, ph.d, ph.v, rs[front.members[0]].d)
    if (gapFront > 60 && km < 30) {
      pelBeaten = true
      for (const id of pel.members) {
        const p = profileOf(race, id)
        if (id === data.userId || (p.role === 'leader' && (race.day === 'flat' || p.personality !== 'sprinter'))) pelBeaten = false
      }
    }
    if (gapFront > Math.max(HOPELESS_GAP_S, km * 15)) pelBeaten = true
  }

  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi]
    const head = rs[g.members[0]]
    const km = kmToGo(race, head.d)
    const grade = gradeAhead(race.course, Math.max(0, head.d), 400)

    // Mode and pace
    if (gi < pelIdx) {
      const behind = groups[gi + 1]
      const gapBehind = timeGapBetween(race, head.d, rs[behind.members[0]].d, rs[behind.members[0]].v)
      const ahead = gi > 0 ? groups[gi - 1] : null
      const gapAhead = ahead ? timeGapBetween(race, rs[ahead.members[0]].d, head.d, head.v) : Infinity
      const chasing = ahead && gapAhead < 40 && ahead.members.length <= 8
      if (chasing && g.chaseSince < 0) g.chaseSince = t
      if (!chasing) g.chaseSince = -1
      const gaveUp = !race.short && chasing && g.members.length <= 3 && t - g.chaseSince > CHASE_GIVE_UP_S && gapAhead > 8
      // A lone early attacker wants company: he waits for riders coming across, and sits up
      // after five minutes alone with the bunch close (a baroudeur keeps going)
      const solo = !race.short && g.members.length === 1 && gi === 0 && km > 25 * race.k && head.id !== data.userId
      const sitUp = solo && ((behind !== pel && gapBehind < 60) ||
        (t - (g.bornT ?? t) > SOLO_WAIT_S && gapBehind < 100 && profileOf(race, head.id).personality !== 'baroudeur'))
      if (gaveUp || sitUp || (!race.short && g.members.length === 1 && behind !== pel && gapBehind < 25 && km > 20 * race.k)) {
        g.mode = 'wait'
        g.pace = gaveUp ? 0.62 : 0.72
      } else if (chasing) {
        g.mode = 'chase'
        g.pace = PACE_CHASE_SMALL
      } else {
        g.mode = 'break'
        g.pace = g.members.length === 1 ? 0.95 : PACE_BREAK
        if (km < 5 * race.k) g.pace += 0.04
        if (grade >= 0.04 && (km < 12 || race.hillClimb)) g.pace = Math.max(g.pace, PACE_DECISIVE_CLIMB)
      }
    } else if (g === pel && !pelBeaten) {
      g.mode = 'peloton'
      let pace = PACE_CALM
      let leaving = false
      if (pelIdx > 0) {
        const gap = timeGapToFront(race, head.d, head.v, rs[front.members[0]].d)
        let upRoad = 0
        let danger = 1
        for (let k = 0; k < pelIdx; k++) {
          upRoad += groups[k].members.length
          for (const id of groups[k].members) {
            if (profileOf(race, id).role === 'leader' && gcGapOf(race, id) <= GC_THREAT_S) danger = Math.min(danger, 0.6)
            // A stage race: a man close on GC up the road is chased down by the yellow jersey's team
            if (data.config.standing && gcGapOf(race, id) <= DANGER_GC_S) danger = Math.min(danger, 0.4)
            // The bunch marks the player: a user up the road is chased like a favourite
            if (id === data.userId) danger = Math.min(danger, USER_DANGER / race.tune.mark)
          }
        }
        if (upRoad > BREAK_MAX) danger *= 0.6
        // A hilly day or a summit finish where the bunch means to leave the break (a negative plan):
        // the break gets its few minutes and races for the stage; the bunch races for the GC behind.
        // On a summit finish the favourites' teams let any break of non-threats go (no leader in it)
        const letGo = race.day === 'summit' && danger >= 1
        const leave = letGo || (data.catchKm < 0 && race.day !== 'flat')
        leaving = leave
        const rope = race.k * (letGo ? SUMMIT_LET_GO_S : leave ? MAX_GAP_S[race.day] : Math.min(MAX_GAP_S[race.day], Math.max(0, km - data.catchKm) * ALLOWED_S_PER_KM / race.k))
        // (a head wind makes the chase easier, so the bunch gives less rope; a tail wind, more)
        const windRope = race.wind ? Math.max(0.6, Math.min(1.4, 1 - WIND_ROPE_PER_MS * race.wind.meanHead)) : 1
        const allowed = data.laziness * danger * rope * windRope * race.tune.chase
        const x = Math.max(0, Math.min(1, (gap - allowed) / (allowed * 0.3 + 20)))
        // Leaving the break, the bunch only rides tempo to keep it within reach
        pace = PACE_CALM + ((leave && danger >= 1 ? PACE_LEAVE_MAX : PACE_CHASE_MAX) - PACE_CALM) * x
        // Past the planned catch: full gas until the break is back
        if (km < Math.max(0, data.catchKm) + 4 * race.k && (!leave || danger < 1)) pace = PACE_CHASE_MAX
      }
      // A short race is ridden hard from the gun, like a criterium
      pace = Math.max(pace, PACE_CALM + (PACE_CRIT - PACE_CALM) * (1 - race.k))
      // The global phase floor would put a 500 m race at full tempo
      // almost halfway through. Let the Easy bunch build up near the line.
      const finale = data.config.tier === 'easy' ? Math.min(race.k, race.course.length / PHASE_REF_M) : race.k
      if (km < 15 * finale) pace = Math.max(pace, 0.8)
      if (km < 5 * finale) pace = Math.max(pace, 0.92)
      if (km < 3 * finale) pace = Math.max(pace, 1.02)
      // On a climb the bunch rides tempo, and a chase holds threshold (no 116 % turns uphill); the last climb is raced
      // (an easier tempo on a day the bunch leaves the break)
      const climbTempo = leaving ? PACE_CLIMB_LEAVE : PACE_CLIMB
      // (leaving the break, the favourites' group climbs the last one on a team-mate's tempo and
      // races only with its attacks)
      const decisive = leaving ? PACE_DECISIVE_LEAVE : PACE_DECISIVE_CLIMB
      if (grade >= 0.04) pace = km < 12 || race.hillClimb ? Math.max(pace, decisive) : Math.max(climbTempo, Math.min(pace, PACE_CLIMB_CHASE))
      g.pace = pace
    } else if (race.short) {
      // A short race: everyone behind races to the line on his own threshold, no gruppetto
      g.mode = 'chase'
      g.pace = PACE_OWN
    } else {
      g.mode = 'gruppetto'
      g.pace = grade >= 0.04 ? 0.78 : PACE_GRUPPETTO
      // A handful dropped with the gruppetto just behind: sit up and join it
      const behind = groups[gi + 1]
      if (behind && g.members.length <= 3 && km > 2) {
        const bh = rs[behind.members[0]]
        if (timeGapBetween(race, head.d, bh.d, bh.v) < GRUPPETTO_WAIT_S && behind.members.length > g.members.length) g.pace = 0.6
      }
    }

    // Crosswind: an echelon on an open road, and a team of rouleurs may force the pace to split the bunch
    g.echelon = echelonFor(race, g, head, grade)
    if (g.echelon && g === pel && !race.short) forceEchelon(race, g, km)
    if (g.echelon && g === pel && data.echelonTeam !== undefined && (data.echelonUntil ?? 0) > t) g.pace = Math.max(g.pace, ECHELON_PACE)

    // Turns on the front
    const puller = g.pullerId >= 0 ? rs[g.pullerId] : null
    const blocking = data.director && puller && puller.id !== data.userId && g.members.length > 1 &&
      groups.slice(0, gi).some(a => teamInGroup(race, profileOf(race, puller.id).team, a))
    const pullerOk = !blocking && puller && !puller.finished && puller.group === g.id && !puller.bat.blown && (batteryShare(puller.bat) > 0.12 || puller.intent === 'leadout')
    const userFellBack = puller && puller.id === data.userId && g.members[0] !== data.userId
    if (!pullerOk || t >= g.pullUntil || userFellBack) {
      if (puller && puller.intent === 'pull') {
        puller.intent = g.members.length > 1 ? 'swing' : 'sit'
        puller.intentT = t
      }
      choosePuller(race, g, r, km)
    }
    // The last climb of the day: the favourites' team-mates set a tempo for their leader (a share
    // of the best climbing leader's W/kg), however hard that is for the man on the front
    if (g.mode === 'peloton' && g.pullerId >= 0 && g.pullerId !== data.userId && (km < 12 || race.hillClimb) && grade >= 0.04) {
      let best = 0
      for (const id of g.members) {
        const p = profileOf(race, id)
        if (p.role === 'leader' && p.personality !== 'sprinter') best = Math.max(best, rs[id].bat.cp / p.weightKg)
      }
      const pp = profileOf(race, g.pullerId)
      if (best > 0) g.pace = Math.max(g.pace, Math.min(1.15, (LEADER_TEMPO * best * pp.weightKg) / rs[g.pullerId].bat.cp))
    }
    // The gruppetto rides for its weakest rider (W/kg: on a climb the speed is the same for all):
    // everyone gets home together
    if (g.mode === 'gruppetto' && g.pullerId >= 0 && g.pace > 0.6) {
      let weakest = Infinity
      for (const id of g.members) weakest = Math.min(weakest, rs[id].bat.cp / profileOf(race, id).weightKg)
      const pw = rs[g.pullerId].bat.cp / profileOf(race, g.pullerId).weightKg
      g.pace *= Math.max(0.6, Math.min(1, weakest / pw))
    }
    // Easy bunches climb at a sustainable tempo. On short roads the
    // planned catch can otherwise force a 125% chase almost from the gun.
    if (g.mode === 'peloton' && data.config.tier === 'easy' && race.short) {
      g.pace = Math.min(g.pace, grade >= 0.03 ? 0.97 : 1.04)
    }
    // A rolling start, then a short lull after a catch or crest away from the finish.
    if (g.mode === 'peloton' && head.d < race.course.length * 0.8) {
      const rollOut = data.config.tier === 'easy' && data.adaptive ? 12 : 0
      if (t < Math.max(rollOut, Math.min(30, race.course.length / 100))) {
        const ad = data.adaptive
        const starting = ad && t < 12 && (ad.samplesW.at(-1) ?? 0) < ad.currentFtpW * 0.6
        g.pace = Math.min(g.pace, starting ? 0.24 : 0.72)
      }
      else if (grade < 0.02 && (t - g.caughtT < 12 ||
        (head.d > 200 && gradeAt(race.course, head.d - 200) > 0.045))) g.pace = Math.min(g.pace, 0.78)
      else if (pelIdx > 0 && data.laziness > 0.86 && t - (front.bornT ?? 0) < 18) g.pace = Math.min(g.pace, 0.82)
    }
    // The speed the puller's pace gives here (for the HUD and the renderer)
    if (g.pullerId >= 0) {
      const pp = profileOf(race, g.pullerId)
      const pr = rs[g.pullerId]
      const sr = speedRiderFor(race, pp, 1, 1, 0, head.d)
      const pw = g.pullerId === data.userId ? Math.max(MIN_POWER_W, pr.power) : g.pace * pr.bat.cp
      g.paceV = steadySpeed(pw, gradeAt(race.course, Math.max(0, head.d)), sr)
    }
    // Swingers settle back in at the back
    for (let k = 0; k < g.members.length; k++) {
      const m = rs[g.members[k]]
      if (m.intent === 'swing' && (k >= g.members.length - 2 || t - m.intentT > 60)) m.intent = 'sit'
    }
  }
}

function choosePuller(race: Race, g: GroupState, r: Rng, km: number): void {
  const data = race.data
  const rs = data.riders
  const t = data.t
  const old = g.pullerId
  g.pullerId = -1
  if (g.members.length === 1) {
    const only = g.members[0]
    g.pullerId = only
    g.pullUntil = t + 30
    if (only !== data.userId && (rs[only].intent === 'sit' || rs[only].intent === 'swing' || rs[only].intent === 'moveUp')) rs[only].intent = 'pull'
    return
  }
  const groups = data.groups
  const pelBehind = (team: number) => {
    // A team-mate's leader in a group behind: this rider sits on (a blocker)
    const idx = groups.indexOf(g)
    for (let k = idx + 1; k < groups.length; k++) {
      for (const id of groups[k].members) {
        const p = profileOf(race, id)
        if (p.team === team && p.role === 'leader') return true
      }
    }
    return false
  }

  let chosen = -1
  let turn = 30
  if (g.mode === 'peloton' || g.mode === 'gruppetto') {
    // Teams with an interest set the pace: their leader is here and nobody of theirs is up the road
    const idx = groups.indexOf(g)
    // On a climb a climber's team-mate sets the tempo for him
    const climbing = gradeAhead(race.course, Math.max(0, rs[g.members[0]].d), 400) >= 0.04
    const weights = g.members.map((id, rank) => {
      if (id === data.userId || id === old) return 0
      // Pullers come from near the front: a rider deep in the bunch would hold everyone up
      const near = rank < 8 ? 1 : 0.03
      const p = profileOf(race, id)
      const m = rs[id]
      if (p.role === 'leader' || m.intent !== 'sit' && m.intent !== 'swing' && m.intent !== 'pull' && m.intent !== 'moveUp') return 0
      const share = batteryShare(m.bat)
      if (share < 0.4) return 0
      if (data.director && groups.slice(0, idx).some(a => teamInGroup(race, p.team, a))) return 0
      let interest = 1
      const leader = data.field.teams.find((x) => x.id === p.team)?.leaderId ?? -1
      if (leader >= 0 && rs[leader].group === g.id) {
        for (let k = 0; k < idx; k++) if (teamInGroup(race, p.team, groups[k])) interest = 0.05
        const lp = profileOf(race, leader).personality
        interest *= DAY_INTEREST[race.day][lp] ?? 1
        if (km < 4 * race.k && lp === 'sprinter') interest *= 3
        if (climbing && lp === 'climber') interest *= 2.5
      } else interest = 0.25
      if (climbing && p.personality === 'climber') interest *= 1.5
      if (p.team === 0 && data.userId === 0 && rs[0].group === g.id && idx > 0) interest *= 2
      // A stage race: the yellow jersey's team defends it, and the green jersey contenders' teams ride for the sprints
      const st = data.config.standing
      if (st && st.yellow >= 0 && rs[st.yellow].group === g.id && profileOf(race, st.yellow).team === p.team) interest *= idx > 0 ? YELLOW_DEFENDS : 2
      // The team forcing the echelon rides the front
      if (data.echelonTeam === p.team && (data.echelonUntil ?? 0) > t && g.echelon) interest *= 5
      if (st && race.day === 'flat' && st.pointsTop.some((id) => id !== p.id && profileOf(race, id).team === p.team && rs[id].group === g.id)) interest *= 2
      return TRAITS[p.personality].pull * (p.role === 'domestique' ? 2 : 1) * interest * share * near
    })
    const k = weighted(r, weights)
    chosen = k >= 0 ? g.members[k] : -1
    turn = g.pace > 1 ? range(r, 15, 40) : climbing ? range(r, 60, 150) : g.pace > 0.85 ? range(r, 40, 90) : range(r, 60, 240)
  } else {
    // Break and chase: the next willing rider behind the puller, in order
    let maxCp = 0
    for (const id of g.members) maxCp = Math.max(maxCp, rs[id].bat.cp)
    const start = Math.max(0, g.members.indexOf(old))
    for (let k = 1; k <= g.members.length; k++) {
      const id = g.members[(start + k) % g.members.length]
      if (id === old && g.members.length > 1) continue
      const m = rs[id]
      if (id === data.userId) {
        // Only lead voluntarily, by riding to the front.
        if (g.members[0] !== id) continue
        chosen = id
        break
      }
      const p = profileOf(race, id)
      if (data.director && groups.slice(0, groups.indexOf(g)).some(a => teamInGroup(race, p.team, a))) continue
      const tr = TRAITS[p.personality]
      if (m.bat.blown || batteryShare(m.bat) < 0.25 || tr.pull < 0.2) continue
      if (km < 30 * race.k && pelBehind(p.team)) continue
      if (p.personality === 'opportunist' && chance(r, 0.45)) continue
      if (km < 8 * race.k && p.personality === 'sprinter') continue
      if (m.intent !== 'sit' && m.intent !== 'swing' && m.intent !== 'pull') continue
      chosen = id
      const rel = Math.min(1, m.bat.cp / maxCp)
      turn = 20 + 40 * rel * rel * rel + range(r, -4, 4)
      break
    }
    if (chosen < 0) {
      // Nobody works: the riders watch each other and the pace drops
      g.pace = Math.min(g.pace, 0.8)
    }
  }
  g.pullerId = chosen
  g.pullUntil = t + turn
  if (chosen >= 0 && chosen !== data.userId) {
    const m = rs[chosen]
    if (m.intent === 'sit' || m.intent === 'swing' || m.intent === 'moveUp') {
      m.intent = 'pull'
      m.intentT = t
    }
  }
}

// ---- Decisions ------------------------------------------------------------------------

/** The odds a second that the rival jumps on the user's attack: half his battery share, × the difficulty's marking */
export function rivalMarkChance(batteryShareLeft: number, mark: number): number {
  return Math.min(0.95, 0.5 * batteryShareLeft * mark)
}

/** Send one fresh domestique back for a dropped captain. Rotate the job
 * between helpers and leave the last kilometre to the lead-out trains. */
export function coordinateTeams(race: Race): void {
  const { groups, riders, field, t } = race.data
  if (!groups.length || t < 45 || race.data.tt) return
  const bunch = groups.reduce((a, b) => a.members.length >= b.members.length ? a : b)
  if (bunch.members.length < 5) return
  const tail = riders[bunch.members[bunch.members.length - 1]]
  for (const team of field.teams) {
    const leader = riders[team.leaderId]
    if (!leader || leader.finished || leader.v < 3 || race.course.length - leader.d < 1000) continue
    // A tired captain losing shelter near the tail gets a short turn
    // from a fresh team-mate before a split, not only after being dropped.
    const exposed = leader.group === bunch.id && leader.draft > .9 &&
      leader.d - tail.d < 5 && batteryShare(leader.bat) < .35 && leader.power > leader.bat.cp * .8
    if (!exposed && (leader.group === bunch.id ||
        tail.d - leader.d < 12 || tail.d - leader.d > 85)) continue
    if (riders.some(r => r.intent === 'escort' && r.target === leader.id)) continue
    let best: RiderState | undefined
    for (const id of bunch.members) {
      const p = field.riders[id]
      const r = riders[id]
      if (id === race.data.userId || p.team !== team.id || p.role !== 'domestique' || id === bunch.pullerId ||
          (exposed && Math.abs(r.d - leader.d) > 15) || r.intent !== 'sit' || r.bat.blown || batteryShare(r.bat) < 0.45 || (r.escortUntil ?? 0) > t) continue
      if (!best || batteryShare(r.bat) > batteryShare(best.bat)) best = r
    }
    if (!best) continue
    setIntent(best, 'escort', t)
    best.target = leader.id
    best.intentEnd = t + (exposed ? 15 : 60)
    best.escortUntil = t + 150
  }
}

function decide(race: Race, r: RiderState, events: RaceEvent[]): void {
  const data = race.data
  const t = data.t
  const rng = data.rng
  const p = profileOf(race, r.id)
  const tr = TRAITS[p.personality]
  const share = batteryShare(r.bat)
  const g = race.groupById.get(r.group)
  if (!g) return
  const rank = g.members.indexOf(r.id)
  const km = kmToGo(race, r.d)
  const toGoM = race.course.length - r.d
  const groupIdx = data.groups.indexOf(g)

  if (r.bat.blown) {
    if (r.intent !== 'recover') {
      r.intent = 'recover'
      r.intentT = t
    }
    return
  }

  // Committed moves run until they end
  switch (r.intent) {
    case 'attack': {
      if (t < r.intentEnd) return
      // An attack that didn't stick (still in a bunch, or about to be swallowed) costs the rider:
      // tired legs for the rest of the day and a long wait before he tries again
      const gi = data.groups.indexOf(g)
      const behind = gi >= 0 ? data.groups[gi + 1] : undefined
      const lead = behind ? timeGapBetween(race, data.riders[g.members[0]].d, data.riders[behind.members[0]].d, r.v) : Infinity
      if (g.members.length > 3 || lead < ATTACK_STUCK_S) {
        r.work += r.cp0 * FAILED_ATTACK_COST_S
        r.cooldownUntil = Math.max(r.cooldownUntil, t + range(rng, 300, 600))
        setIntent(r, share < 0.5 ? 'recover' : 'sit', t)
      } else setIntent(r, 'sit', t)
      break
    }
    case 'sprint': {
      // Until the line aimed at is crossed (the finish: to the end)
      if (r.nextLine > r.target || t > r.intentEnd) setIntent(r, 'sit', t)
      else return
      break
    }
    case 'escort': {
      const leader = data.riders[r.target]
      if (!leader.finished && leader.id !== r.id && leader.v >= 3 && t < r.intentEnd && share > 0.22 && toGoM > 800 &&
          (!!data.director || !(leader.group === g.id && g.mode === 'peloton') || t - r.intentT < 12)) return
      setIntent(r, 'sit', t)
      break
    }
    case 'follow': {
      const a = data.riders[r.target]
      const onDuty = data.director && (r.target === data.userId && data.director.workUntil > t ||
        a?.intent === 'attack' || (r.target === data.userId && a?.surgeS >= 3))
      if (!a || a.finished || t > r.intentEnd || share < 0.15 || (!onDuty && a.group === r.group && a.d - r.d < 4)) setIntent(r, 'sit', t)
      else return
      break
    }
    case 'bridge': {
      const tg = race.groupById.get(r.target)
      if (!tg || r.group === r.target || t > r.intentEnd || share < 0.3) setIntent(r, 'sit', t)
      else return
      break
    }
    case 'recover':
      if (share < Math.max(0.3, tr.letGo + 0.15)) return
      setIntent(r, 'sit', t)
      break
    case 'moveUp':
      if (t < r.intentEnd && Math.abs(rank - Math.max(1, r.target)) > 1 && share > 0.45 && g.pace < MOVE_PACE_MAX) return
      setIntent(r, 'sit', t)
      break
    case 'pull':
    case 'swing':
      if (g.pullerId === r.id || r.intent === 'swing') return
      setIntent(r, 'sit', t)
      break
    case 'leadout':
    case 'train': {
      // A lead-out (trains() sets it up each second): the sprinter goes at his distance, his
      // team-mates sit up as he goes
      const ids: number[] = []
      for (const id of g.members) if (profileOf(race, id).team === p.team) ids.push(id)
      const sp = trainSprinter(race, ids)
      if (sp === r.id) {
        if (toGoM > launchAt(race, r.id)) return
        break
      }
      if (sp >= 0 && race.course.length - data.riders[sp].d <= launchAt(race, sp)) {
        // Job done: the lead-out man sits up
        setIntent(r, 'recover', t)
        return
      }
      return
    }
    default:
      break
  }

  // The front of the group launches first. Riders further back wait longer.
  if (toGoM <= launchAt(race, r.id, rank >= 12)) {
    setIntent(r, 'sprint', t)
    r.target = data.lines.length - 1
    r.intentEnd = 1e9 // to the line (finite: the state goes through JSON)
    return
  }

  // Intermediate sprints and KOM summits: the riders who want the points go for them
  const line = data.lines[r.nextLine]
  // (a stage race: the jersey hunters go for every point, from deeper in the group)
  const st = data.config.standing
  const hunter = !!st && !!line && (line.kind === 'sprint' ? st.pointsTop : st.komTop).includes(r.id)
  // A KOM at the finish pays points in finish order. Avoid a second,
  // earlier sprint trigger overriding the Easy uphill launch distance.
  const summitFinish = data.config.tier === 'easy' && line?.kind === 'kom' && line.at >= race.course.length - 1
  if (line && !summitFinish && line.kind !== 'finish' && share > (hunter ? 0.3 : 0.5) && rank < (hunter ? 15 : 6) && rank >= 0) {
    const dist = line.at - r.d
    const paid = placesPaid(line.kind, line.category as never)
    // A jersey contender can jump past the last paying wheel. Limiting
    // eligibility to riders already in the points prevents a real contest.
    const reach = hunter ? 10 : 0
    if (line.crossed.length < paid && race.order.indexOf(r.id) < paid + reach) {
      const keen = hunter ? 1 : line.kind === 'sprint' ? tr.sprint : (tr.climb + tr.punch) / 4
      if (dist > 0 && dist < (line.kind === 'sprint' ? 220 : 300) * (hunter ? 1.4 : 1) && chance(rng, Math.min(1, keen))) {
        setIntent(r, 'sprint', t)
        r.target = r.nextLine
        r.intentEnd = t + 40
        return
      }
    }
  }

  // Follow a move in this group
  if (g.lastAttackT >= t - 3 && g.lastAttackerId !== r.id) {
    const a = data.riders[g.lastAttackerId]
    const ap = profileOf(race, a.id)
    if (a && !a.finished && a.d - r.d < 60 && ap.team !== p.team && share > 0.35) {
      const strong = ap.ftpWkg >= p.ftpWkg ? 1.5 : 1
      const rivalry = p.rival && a.id === data.userId ? 8 : 1
      // The rival marks the player, whatever his own taste for following
      const pChance = rivalry > 1 ? rivalMarkChance(share, race.tune.mark) : 0.03 * tr.follow * share * strong * (rank < 12 ? 1 : 0.3)
      if (chance(rng, Math.min(0.95, pChance))) {
        setIntent(r, 'follow', t)
        r.target = a.id
        r.intentEnd = t + 40
        if (rivalry > 1) events.push({ type: 'mark', t, rider: r.id, target: a.id })
        return
      }
    }
  }

  if (share < tr.letGo + 0.1) {
    setIntent(r, 'recover', t)
    return
  }

  // Attack
  // (a rider worn down by the day, CP well under his morning's, no longer attacks)
  if (t >= Math.min(30, race.course.length / 100) && t >= r.cooldownUntil && share > 0.6 && r.bat.cp > r.cp0 * TIRED_CP && km > 0.4 && (t - g.lastAttackT > 10 || (p.personality === 'opportunist' && t - g.caughtT < 8))) {
    const d = Math.max(0, r.d)
    const grade = gradeAhead(race.course, d, 500)
    const climb = climbNear(race.course, d, 0)
    let terrain: number
    if (climb && grade >= 0.06 && climb.length > 2500) terrain = tr.climb
    else if (climb && climb.length <= 2500 && climb.end - d < 600) terrain = tr.punch
    else if (grade < 0.03) terrain = tr.flat
    else terrain = 0.5 * (tr.climb + tr.flat)
    const progress = d / race.course.length
    let moment = progress < 0.4 && km > 15 * race.k ? tr.early : km < 10 * race.k ? tr.finale : 0.5
    const last = lastClimb(race.course)
    if (last && climb && climb.id === last.id && p.personality === 'climber') moment *= 2
    // A summit finish: the favourites (leaders and climbers) wait on the final climb, then go in the last few km
    const gc = p.role === 'leader' || p.personality === 'climber'
    // (a hill climb is a climbing race from the gun: nobody waits)
    if (race.day === 'summit' && !race.hillClimb && gc && last && climb && climb.id === last.id) moment *= km <= GC_ATTACK_KM[1] && km >= GC_ATTACK_KM[0] ? 4 : km > GC_ATTACK_KM[1] ? 0.15 : 1
    // On a hilly day or a summit finish, the climbers and puncheurs without a leader's role go for the break
    if (moment === tr.early && race.day !== 'flat' && p.role !== 'leader' && (p.personality === 'climber' || p.personality === 'puncheur')) moment *= race.day === 'summit' && p.personality === 'climber' ? 6 : 3
    // A rouleur's long-range flyer on the flat in the last 10 km, before the sprinters' teams organise
    if (p.personality === 'rouleur' && km > 2 * race.k && km < 10 * race.k && grade < 0.02) moment *= 2
    // ...and on a summit finish the flat-road breakaway men know the break is not for them
    if (moment === tr.early && race.day === 'summit' && (p.personality === 'rouleur' || p.personality === 'baroudeur' || p.personality === 'diesel')) moment *= 0.3
    // Bold descenders press on technical descents in the second half of the race
    if ((p.descent ?? 1) >= 1.04 && progress > 0.45 && rank < 6 && gradeAt(race.course, d) < -0.045 && cornerSeverityAt(race.corners, d + 80) > 0.3) moment *= 2.2
    let situation = 1
    if (g.mode === 'peloton') {
      for (let k = 0; k < groupIdx; k++) if (teamInGroup(race, p.team, data.groups[k])) situation *= 0.1
      // Once a break is away (20 s and more), the bunch calms down until the finale
      if (groupIdx > 0) {
        const gapS = timeGapBetween(race, data.riders[data.groups[0].members[0]].d, r.d, r.v)
        if (gapS > 20) situation *= km > 25 * race.k ? 0.06 : 0.5
      }
      if (p.role === 'leader' && progress < 0.5 && grade < 0.04) situation *= 0.2
      // On a summit finish the leaders keep it for the final climb: none of them goes in the early break
      if (p.role === 'leader' && race.day === 'summit' && progress < 0.5) situation *= 0.1
    } else if (g.mode === 'break' || g.mode === 'chase' || g.mode === 'wait') {
      situation *= km < 15 * race.k && g.members.length > 1 ? 1.5 : race.short ? 0.5 : 0.03
    } else situation *= 0.1
    if (p.team === 0 && data.userId === 0 && p.role !== 'leader') situation = 0
    // A stage race: the GC men ride quietly on a flat stage; the KOM men go for the break on a climbing day
    const stg = data.config.standing
    if (stg && gcGapOf(race, r.id) <= GC_MAN_S && race.day === 'flat') situation *= 0.05
    if (stg && stg.komTop.includes(r.id) && race.day !== 'flat' && progress < 0.4) situation *= 4
    const pAttack = BASE_ATTACK * race.tune.aggression * tr.attack * terrain * moment * situation * ((share - 0.6) / 0.4)
    if (chance(rng, pAttack)) {
      setIntent(r, 'attack', t)
      const hot = p.personality === 'puncheur' || p.personality === 'climber' || p.personality === 'opportunist'
      r.attackW = r.bat.cp * (hot ? range(rng, 1.45, 1.8) : range(rng, 1.25, 1.5))
      r.intentEnd = t + (hot ? range(rng, 8, 18) : range(rng, 15, 30))
      r.cooldownUntil = t + range(rng, 90, 300)
      g.lastAttackT = t
      g.lastAttackerId = r.id
      data.attacks++
      events.push({ type: 'attack', t, rider: r.id, group: g.id })
      return
    }
  }

  // Bridge to a small group up the road
  if (g.mode === 'peloton' && groupIdx > 0 && km > 3 * race.k && share > 0.6) {
    const ahead = data.groups[groupIdx - 1]
    const head = data.riders[ahead.members[0]]
    const gapS = timeGapBetween(race, head.d, r.d, r.v)
    if (gapS > 4 && gapS < 45 && ahead.members.length <= 8 && !teamInGroup(race, p.team, ahead) && !(p.team === 0 && data.userId === 0 && p.role !== 'leader')) {
      const quiet = !!data.config.standing && race.day === 'flat' && gcGapOf(race, r.id) <= GC_MAN_S ? 0.05 : 1
      if (t - g.lastAttackT > 10 && t >= r.cooldownUntil && r.bat.cp > r.cp0 * TIRED_CP && chance(rng, 0.0006 * race.tune.aggression * tr.bridge * quiet)) {
        setIntent(r, 'bridge', t)
        r.target = ahead.id
        r.intentEnd = t + 150
        r.cooldownUntil = t + range(rng, 90, 300)
        g.lastAttackT = t
        g.lastAttackerId = r.id
        data.attacks++
        events.push({ type: 'attack', t, rider: r.id, group: g.id })
        return
      }
    }
  }

  // Positioning: each rider has a place he wants in the bunch, and moves to it
  const size = g.members.length
  if (r.intent === 'sit' && size >= 8 && g.mode !== 'gruppetto' && g.pullerId !== r.id && share > 0.5 && g.pace < MOVE_PACE_MAX) {
    const want = hunter && line.at - r.d < 1500 ? 0.05 : slotShare(race, r, p, km)
    // (on a wet road the bunch is nervous: everyone fights for the front)
    const nerves = data.config.weather?.wet ? WET_NERVES : 1
    if (want >= 0 && Math.abs(rank / (size - 1) - want) > SLOT_SLACK && chance(rng, Math.min(1, (0.1 + 0.15 * tr.positioning) * nerves))) {
      setIntent(r, 'moveUp', t)
      r.target = Math.max(1, Math.round(want * (size - 1)))
      r.intentEnd = t + 40
    }
  }
}

/** How far from the place he wants (share of the bunch) a rider sits before he moves */
const SLOT_SLACK = 0.12
/** Moving through a big bunch: the shelter of the riders alongside (CdA factor), and the most it costs (× CP) */
const MOVE_DRAFT = 0.78
const MOVE_MAX_CP = 1.05
/** No moving through a bunch strung out at this pace (share of CP) */
const MOVE_PACE_MAX = 1

/**
 * Where in the bunch a rider wants to be, 0 front to 1 back (-1: anywhere). The leaders ride
 * sheltered mid-pack early on and move to the front, their team-mates ahead of them, before the
 * climbs and in the finale; that is when everyone with a taste for it fights for the front
 */
function slotShare(race: Race, r: RiderState, p: RiderProfile, km: number): number {
  const tr = TRAITS[p.personality]
  const d = Math.max(0, r.d)
  const climb = climbNear(race.course, d, 2000)
  const climbSoon = !!climb && !!climb.category && d < climb.start + climb.length * 0.3
  const cornerFight = !!race.corners && (cornerSeverityAt(race.corners, d + 200) > 0.45 || gradeAhead(race.course, d, 600) < -0.04)
  const fight = climbSoon || cornerFight || km < (race.day === 'flat' ? 5 : 8) * race.k
  const early = d < race.course.length / 3
  // Each team has its own spot (they can't all ride on the same wheel): spread over the band
  const teams = race.data.field.teams
  const spot = teams.length > 1 ? Math.max(0, teams.findIndex((x) => x.id === p.team)) / (teams.length - 1) : 0.5
  const leaderSlot = fight ? 0.04 + 0.22 * spot : early ? 0.18 + 0.3 * spot : 0.14 + 0.25 * spot
  if (p.role === 'leader') return leaderSlot
  const leader = teams.find((x) => x.id === p.team)?.leaderId ?? -1
  // (the yellow jersey's team rides at the very front: it controls the race)
  const st = race.data.config.standing
  if (st && st.yellow >= 0 && st.yellow !== r.id && profileOf(race, st.yellow).team === p.team && race.data.riders[st.yellow].group === r.group) return 0.03
  if (p.role === 'domestique' && leader >= 0 && race.data.riders[leader].group === r.group) return Math.max(0.02, leaderSlot - 0.05)
  if (p.personality === 'sprinter' && km < 8 * race.k) return 0.15
  return fight ? 0.25 + 0.5 * (1 - tr.positioning) : -1
}

/** Lead-out trains form this far out: 3 km, a quarter of a short course at most (a quick lead-out) */
function trainFrom(race: Race): number {
  return Math.min(TRAIN_FROM_M * race.tune.leadout, race.course.length * 0.25)
}

/**
 * Where a rider launches his sprint, m to go: a sprinter at 200–250 m, the others 150–250 m by
 * their taste for it; later into a head wind at the line, earlier with a tail wind
 */
function launchAt(race: Race, id: number, rear = false): number {
  const p = profileOf(race, id)
  const base = p.personality === 'sprinter' ? SPRINT_LAUNCH_M[0] + ((id * 37) % 51) * (SPRINT_LAUNCH_M[1] - SPRINT_LAUNCH_M[0]) / 50 : 150 + 100 * TRAITS[p.personality].sprint
  const w = race.wind
  const head = w ? w.head[w.head.length - 1] : 0
  const distance = rear ? 150 : base * Math.max(0.7, Math.min(1.35, 1 - WIND_LAUNCH_PER_MS * head))
  if (race.data.config.tier !== 'easy') return distance
  // On a short circuit or a steep finish, 250 m can last half the race.
  // Easy riders save their kick for the last few seconds at approach speed.
  // Captains and the matched rival contest the finish. Helpers leave their
  // kick until the line instead of launching a whole bunch past the rider.
  const speed = Math.max(2, race.data.riders[id].v)
  if (p.rival) return Math.min(distance, race.course.length * 0.2, 30 * speed)
  if (p.role === 'leader') return Math.min(distance, race.course.length * 0.1, (12 + 6 * TRAITS[p.personality].sprint) * speed)
  return Math.min(distance, race.course.length * 0.02, (rear ? 1.5 : 2) * speed)
}

/** The echelon a group rides in here: its lee step across the road, or 0 (no crosswind, sheltered, climbing, too small) */
function echelonFor(race: Race, g: GroupState, head: RiderState, grade: number): Echelon {
  const w = race.wind
  if (!w || g.members.length < ECHELON_MIN_GROUP || Math.abs(grade) > ECHELON_MAX_GRADE) return 0
  const c = windCell(w, head.d)
  if (!w.exposed[c]) return 0
  const air = Math.max(3, head.v + w.head[c])
  if (Math.abs(w.cross[c]) / air < ECHELON_YAW) return 0
  return leeShift(head.v, w.head[c], w.cross[c])
}

/**
 * A team with rouleurs (and diesels) near the front of the bunch puts it in the gutter: for a
 * minute or three it rides the front at ECHELON_PACE in the crosswind, and the riders without room
 * in the echelon pay for it
 */
function forceEchelon(race: Race, g: GroupState, km: number): void {
  const data = race.data
  const t = data.t
  if ((data.echelonUntil ?? 0) > t || km < 2) return
  const strength = new Map<number, number>()
  for (let k = 0; k < Math.min(12, g.members.length); k++) {
    const p = profileOf(race, g.members[k])
    if (p.personality === 'rouleur' || p.personality === 'diesel') strength.set(p.team, (strength.get(p.team) ?? 0) + 1)
  }
  let team = -1
  let n = 0
  for (const [tm, c] of strength) if (c > n) { team = tm; n = c }
  if (team < 0 || n < 2 || !chance(data.rng, 0.004 * n)) return
  data.echelonTeam = team
  data.echelonUntil = t + range(data.rng, ECHELON_FORCE_S[0], ECHELON_FORCE_S[1])
}

/**
 * Lead out the designated captain on the home team, or the fastest available sprinter elsewhere.
 */
function trainSprinter(race: Race, ids: readonly number[]): number {
  const data = race.data
  const home = data.director?.home
  if (home && ids.length && profileOf(race, ids[0]).team === home.team)
    return ids.includes(home.leader) && !data.riders[home.leader].bat.blown ? home.leader : -1
  let best = -1
  for (const id of ids) {
    if (id === data.userId && data.userId >= 0) return id
    const p = profileOf(race, id)
    if (p.personality !== 'sprinter' || data.riders[id].bat.blown) continue
    if (best < 0 || p.sprintW > profileOf(race, best).sprintW) best = id
  }
  return best
}

/** A team's lane for its lead-out train, m off the centre line (three lanes, side by side) */
function trainLane(race: Race, team: number): number {
  const k = Math.max(0, race.data.field.teams.findIndex((x) => x.id === team))
  return ((k % 3) - 1) * 1.4
}

/**
 * Lead-out trains, once a second in the last 3 km: in a group of 8 or more, each team with a
 * sprinter (or the user) and team-mates around lines them up, front first, the sprinter last on
 * the wheel; the train at the front sets the group's pace. Riders who drop out of a train (blown,
 * battery spent) go back to sitting in
 */
function trains(race: Race): void {
  const data = race.data
  const rs = data.riders
  const t = data.t
  const L = race.course.length
  for (const g of data.groups) {
    const toGo = L - rs[g.members[0]].d
    // Inside the sprint itself the trains run as they are (each rider's decide ends his part)
    if (toGo <= SPRINT_LAUNCH_M[1] + 20) continue
    const active = g.mode !== 'gruppetto' && g.members.length >= TRAIN_MIN_GROUP
    const byTeam = new Map<number, number[]>()
    for (const id of g.members) {
      const m = rs[id]
      if (m.finished || id === data.userId) continue
      const early = data.director?.home.sprint && data.director.home.team === profileOf(race,id).team
      if (!active || toGo > (early ? 4000 : trainFrom(race)) || m.bat.blown || batteryShare(m.bat) < TRAIN_MIN_SHARE || !TRAIN_FREE.has(m.intent)) {
        if (m.intent === 'train' || m.intent === 'leadout') setIntent(m, 'sit', t)
        continue
      }
      const team = profileOf(race, id).team
      const list = byTeam.get(team)
      if (list) list.push(id)
      else byTeam.set(team, [id])
    }
    if (!active) continue
    let front = -1
    for (const [team, ids] of byTeam) {
      // A sprint train would drag rivals back to our own break.
      if (data.director && data.groups.slice(0, data.groups.indexOf(g)).some(a => teamInGroup(race, team, a))) {
        for (const id of ids) if (rs[id].intent === 'train' || rs[id].intent === 'leadout') setIntent(rs[id], 'sit', t)
        continue
      }
      const all = data.userId >= 0 && rs[data.userId].group === g.id && profileOf(race, data.userId).team === team ? [...ids, data.userId] : ids
      const sp = trainSprinter(race, all)
      const crew = ids.filter((id) => id !== sp)
      if (sp < 0 || crew.length === 0) {
        for (const id of ids) if (rs[id].intent === 'train' || rs[id].intent === 'leadout') setIntent(rs[id], 'sit', t)
        continue
      }
      crew.forEach((id, k) => {
        const m = rs[id]
        if (k === 0) {
          if (m.intent !== 'leadout') setIntent(m, 'leadout', t)
        } else {
          if (m.intent !== 'train') setIntent(m, 'train', t)
          m.target = crew[k - 1]
        }
      })
      if (sp !== data.userId) {
        if (rs[sp].intent !== 'train') setIntent(rs[sp], 'train', t)
        rs[sp].target = crew[crew.length - 1]
      }
      if (front < 0 || rs[crew[0]].d > rs[front].d) front = crew[0]
    }
    if (front >= 0 && g.pullerId !== data.userId) {
      g.pullerId = front
      g.pullUntil = t + 10
    }
  }
}

/**
 * The user hops onto the next wheel to the left (-1) or right (1): the nearest rider within 25 m
 * ahead in another lane on that side. False when there is none
 */
export function hopWheel(race: Race, dir: -1 | 1): boolean {
  const best = hopTarget(race, dir)
  if (!best) return false
  race.data.userWheel = best.id
  return true
}

/** The wheel hopWheel would take on that side, or null (the HUD shows the buttons while there is one) */
export function hopTarget(race: Race, dir: -1 | 1): RiderState | null {
  const data = race.data
  const u = data.userId >= 0 ? data.riders[data.userId] : null
  if (!u || u.finished || data.tt) return null
  let best: RiderState | null = null
  for (const r of data.riders) {
    if (r.id === u.id || r.finished) continue
    const ahead = r.d - u.d
    const side = (r.lat - u.lat) * dir
    if (ahead < 0.5 || ahead > HOP_REACH_M || side < HOP_MIN_SIDE_M) continue
    if (!best || ahead + side < best.d - u.d + (best.lat - u.lat) * dir) best = r
  }
  return best
}

function setIntent(r: RiderState, intent: Intent, t: number): void {
  r.intent = intent
  r.intentT = t
}

// ---- Moto ardoisier -------------------------------------------------------------------

function moto(race: Race, dt: number, events: RaceEvent[]): void {
  const data = race.data
  const groups = data.groups
  const views = race.views
  if (!groups.length || !views.length) return
  const leadD = data.riders[groups[0].members[0]].d
  const km = kmToGo(race, leadD)
  // A check every 2–5 km, every 1–1.5 km in the last 10 km (nextMotoD is pulled in on entering them)
  if (km < 10 && data.nextMotoD - leadD > MOTO_FINAL_EVERY_M[1]) data.nextMotoD = leadD + MOTO_FINAL_EVERY_M[0]
  const due = leadD >= data.nextMotoD
  // The leading groups: only worth a time check once they are 15 s apart
  const split = groups.length >= 2 && views.length >= 2 && views[1].gapS - views[0].gapS > MOTO_MIN_GAP_S
  stepMoto(race, dt, {
    due,
    split,
    written(slate) {
      data.lastMotoT = data.t
      data.lastMotoD = leadD
      const span = kmToGo(race, leadD) < 10 ? MOTO_FINAL_EVERY_M : MOTO_EVERY_M
      data.nextMotoD = leadD + range(data.rng, span[0], span[1])
      data.slate = { t: data.t, d: leadD, groups: slate }
    },
  }, events)
}

// ---- Results --------------------------------------------------------------------------

export interface ResultRow {
  id: number
  position: number
  /** Group time, s (same time within SAME_TIME_S of the rider ahead) */
  time: number
  /** Own line-crossing time, s */
  rawTime: number
  /** Behind the winner, s */
  gap: number
  finished: boolean
  /** Distance when not finished, m */
  d: number
}

export interface LineResult {
  id: string
  kind: LineKind
  at: number
  category?: string
  order: number[]
}

export interface RaceResults {
  rows: ResultRow[]
  lines: LineResult[]
  /** Points (sprints and finish), KOM points and time bonuses by rider id */
  points: Record<number, number>
  kom: Record<number, number>
  bonusS: Record<number, number>
}

export function results(race: Race): RaceResults {
  const data = race.data
  if (data.tt) return ttResults(race, data.tt)
  const finishLine = data.lines.find((l) => l.kind === 'finish')
  const crossed = finishLine ? finishLine.crossed.slice().sort((a, b) => a.t - b.t || a.id - b.id) : []
  const rows: ResultRow[] = []
  let groupTime = 0
  let prevT = -Infinity
  let prevGroup = -2
  for (const c of crossed) {
    const fg = data.riders[c.id].finishGroup
    if (c.t - prevT >= SAME_TIME_S && fg !== prevGroup) groupTime = c.t
    prevT = c.t
    prevGroup = fg
    rows.push({ id: c.id, position: rows.length + 1, time: groupTime, rawTime: c.t, gap: 0, finished: true, d: race.course.length })
  }
  const rest = data.riders.filter((r) => !r.finished).sort((a, b) => b.d - a.d)
  for (const r of rest) rows.push({ id: r.id, position: rows.length + 1, time: NaN, rawTime: NaN, gap: NaN, finished: false, d: r.d })
  const win = rows.length && rows[0].finished ? rows[0].time : 0
  for (const row of rows) if (row.finished) row.gap = row.time - win

  const points: Record<number, number> = {}
  const kom: Record<number, number> = {}
  const bonusS: Record<number, number> = {}
  const add = (m: Record<number, number>, id: number, v: number) => { m[id] = (m[id] ?? 0) + v }
  const lines: LineResult[] = []
  for (const l of data.lines) {
    const order = l.kind === 'finish' ? rows.filter((x) => x.finished).map((x) => x.id) : l.crossed.map((c) => c.id)
    lines.push({ id: l.id, kind: l.kind, at: l.at, category: l.category, order })
    if (l.kind === 'sprint') {
      order.slice(0, SPRINT_POINTS.length).forEach((id, i) => add(points, id, SPRINT_POINTS[i]))
      order.slice(0, SPRINT_BONUS_S.length).forEach((id, i) => add(bonusS, id, SPRINT_BONUS_S[i]))
    } else if (l.kind === 'kom') {
      const scale = KOM_POINTS[(l.category ?? '4') as keyof typeof KOM_POINTS]
      order.slice(0, scale.length).forEach((id, i) => add(kom, id, scale[i]))
    } else if (l.kind === 'finish') {
      order.slice(0, FINISH_POINTS.length).forEach((id, i) => add(points, id, FINISH_POINTS[i]))
      order.slice(0, FINISH_BONUS_S.length).forEach((id, i) => add(bonusS, id, FINISH_BONUS_S[i]))
    }
  }
  return { rows, lines, points, kom, bonusS }
}

/**
 * A time trial's results: each rider's own time (finish crossing minus their start), no
 * same-time groups; the time checks ordered by split time; points on the intermediate-sprint
 * scale (as a grand tour pays a time trial), finish bonuses only when configured
 */
function ttResults(race: Race, tt: TTState): RaceResults {
  const data = race.data
  const own = (c: { id: number; t: number }) => c.t - (tt.startT[c.id] ?? 0)
  const finishLine = data.lines.find((l) => l.kind === 'finish')
  const done = (finishLine?.crossed ?? []).map((c) => ({ id: c.id, time: own(c), t: c.t })).sort((a, b) => a.time - b.time || a.id - b.id)
  const rows: ResultRow[] = done.map((c, i) => ({ id: c.id, position: i + 1, time: c.time, rawTime: c.time, gap: c.time - done[0].time, finished: true, d: race.course.length }))
  const rest = data.riders.filter((r) => !r.finished).sort((a, b) => b.d - a.d)
  for (const r of rest) rows.push({ id: r.id, position: rows.length + 1, time: NaN, rawTime: NaN, gap: NaN, finished: false, d: r.d })
  const points: Record<number, number> = {}
  const bonusS: Record<number, number> = {}
  done.slice(0, SPRINT_POINTS.length).forEach((c, i) => { points[c.id] = SPRINT_POINTS[i] })
  if (data.config.ttBonuses) done.slice(0, FINISH_BONUS_S.length).forEach((c, i) => { bonusS[c.id] = FINISH_BONUS_S[i] })
  const lines: LineResult[] = data.lines.map((l) => ({
    id: l.id, kind: l.kind, at: l.at, category: l.category,
    order: l.kind === 'finish' ? done.map((c) => c.id) : l.crossed.slice().sort((a, b) => own(a) - own(b)).map((c) => c.id),
  }))
  return { rows, lines, points, kom: {}, bonusS }
}

/** A rider's time at each check of a time trial, seconds since their start (null: not through yet) */
export function ttSplitTimes(race: Race, riderId: number): Array<number | null> {
  const tt = race.data.tt
  if (!tt) return []
  return race.data.lines.filter((l) => l.kind === 'checkpoint').map((l) => {
    const c = l.crossed.find((x) => x.id === riderId)
    return c ? c.t - (tt.startT[riderId] ?? 0) : null
  })
}

/** Run the race to the end (after the user finished, or headless), at 1 s steps */
export function runToEnd(race: Race, userPowerW = 0, maxS = 12 * 3600): RaceEvent[] {
  const all: RaceEvent[] = []
  while (!race.data.over && race.data.t < maxS) {
    const f = step(race, 1, userPowerW)
    for (const e of f.events) all.push(e)
  }
  return all
}
