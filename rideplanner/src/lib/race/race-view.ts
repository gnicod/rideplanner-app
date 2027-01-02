import { teamView, debrief } from './team-director'
import { championBase } from './jerseys'
import { worldKit } from './championships'
// What the race shows: the HUD race panel, the riders for the 3D world, the race-radio lines
// and the results sheet. Pure (no React, no three.js), read from a Race.

import type { ElevationSample } from '../climbs'
import { RIDER_LANE_M } from '@terrae/engine/environment'
import { ROUTE_HALF_M } from '@terrae/engine/landscape'
import { RACER_DRAW_M, type RaceRacerPosition } from '../world3d/ghost-riders'
import type { Track } from '@terrae/engine/routes'
import { gradeAt as courseGradeAt } from './course'
import { raceGoals, type Goal } from './objectives'
import { batteryShare, timeToEmpty } from './battery'
import { racerAppearance, slateNow } from './props'
import { raceBroadcast, type RaceBroadcast } from './broadcast'
import { hopTarget, results, ttSplitTimes, ttUserStart, type Race, type RaceEvent, type SlateGroup } from './race'
import { normalizeRosterId, USER_ROSTER_ID } from './season-roster'
import { ttLive, type TTLiveRider } from './tt-live'
import { SPRINT_POINTS, SPRINT_BONUS_S } from './points'
import { jerseyColours, type Jersey, type JerseyPalette } from './jerseys'
import type { GroupLabel } from './race'
import { splitAt } from './itt'

/** Riders this close (metres, either way) show their battery on the HUD */
export const NEAR_M = 30
const NEAR_MAX = 4
// Road edges for the racers' lanes, metres from the centre line: kept safely inside the asphalt edge (ROUTE_HALF_M = 3.0 m)
// so echelon riders never clip roadside guardrails, stone murets, snow poles, signs or spectators standing at +-3.15 m
const LANE_MIN = -(ROUTE_HALF_M - 0.25)
const LANE_MAX = ROUTE_HALF_M - 0.25

/**
 * The race profile from the 3D world's track (the road the world rides, so the race and the
 * world agree on every metre and gradient), from `startM` to the track's end, every `stepM`
 */
export function profileFromTrack(track: Pick<Track, 'n' | 's' | 'y' | 'baseAlt' | 'total'>, startM: number, stepM = 20): ElevationSample[] {
  const out: ElevationSample[] = []
  let next = startM
  for (let i = 0; i < track.n; i++) {
    const s = track.s[i]
    if (s < next && i < track.n - 1) continue
    out.push({ distance: s - startM, elevation: track.y[i] + track.baseAlt })
    next = s + stepM
  }
  if (out.length < 2) out.push({ distance: Math.max(1, track.total - startM), elevation: out[0]?.elevation ?? track.baseAlt })
  return out
}

export interface NearRider {
  id: number
  name: string
  colour: string
  /** 0..1 */
  battery: number
  /** Metres ahead of the user (negative = behind) */
  deltaM: number
  action?: 'attacking' | 'fading' | 'closing' | 'pulling'
  rosterId?: string
  nationality?: string
  ucrRank?: number
}

export interface RaceHud {
  team?: ReturnType<typeof teamView>
  card?: import('./tv-director').TvCard | null
  goals?: Goal[]
  /** Place in the race now (1 = leading) and the field size */
  position: number
  field: number
  /** Seconds behind the front of the race (0 in the front group) */
  gapToFrontS: number
  /** Seconds ahead of the group behind (null when there is none) */
  gapBehindS: number | null
  groupSize: number
  kmToGo: number
  /** 0..1 */
  battery: number
  /** Whole seconds until empty at current power when <= 60 s and not blown, else null */
  batteryTimeS: number | null
  blown: boolean
  draft: number
  near: NearRider[]
  finished: boolean
  /** The next intermediate sprint or KOM summit ahead of the user */
  sprint?: { metres: number; points: number; bonus: number; place?: number; palette?: JerseyPalette }
  nextLine: { kind: 'sprint' | 'kom'; category?: string; km: number } | null
  /** The moto's slate while it is up */
  slate: SlateGroup[] | null
  /** Live broadcast groups and progress (null on a time trial) */
  broadcast: RaceBroadcast | null
  /** A time trial: the race panel's own figures (null on a road race) */
  tt: TTHud | null
  /** The finale (last 5 km): a wheel to hop onto on the left and on the right */
  hop: { left: boolean; right: boolean } | null
}

export interface TTHud {
  live: TTLiveRider[]
  /** Seconds since the user's start */
  elapsedS: number
  /** The next time check ahead (1-based), null after the last */
  nextCheck: { n: number; km: number } | null
  /** At the user's last time check: place and gaps (null before the first) */
  lastCheck: {
    n: number
    place: number
    timeS: number
    gapBestS: number
    gapPrevS: number | null
    rivals: { id: number; name: string; timeS: number; place: number }[]
  } | null
  checks: number
}

/** The user's time-trial figures: elapsed time, the next check, and the last check's place and gaps */
export function ttHud(race: Race): TTHud | null {
  const data = race.data
  const tt = data.tt
  const u = data.riders[data.userId]
  if (!tt || !u) return null
  const start = ttUserStart(race)
  const checks = data.lines.filter((l) => l.kind === 'checkpoint')
  const mine = ttSplitTimes(race, u.id)
  let lastCheck: TTHud['lastCheck'] = null
  let nextCheck: TTHud['nextCheck'] = null
  checks.forEach((l, i) => {
    const t = mine[i]
    if (t === null) {
      if (!nextCheck) nextCheck = { n: i + 1, km: Math.max(0, l.at - u.d) / 1000 }
      return
    }
    if (i + 1 < mine.length && mine[i + 1] !== null) return
    // Against everyone through this check now
    const others = l.crossed.filter((c) => c.id !== u.id).map((c) => ({ id: c.id, timeS: c.t - (tt.startT[c.id] ?? 0) }))
    const at = tt.order.indexOf(u.id)
    const sp = splitAt(t, others, at > 0 ? tt.order[at - 1] : null)
    others.sort((a, b) => a.timeS - b.timeS)
    let place = 1
    const rivals = others.map((row, j) => {
      if (!j || row.timeS !== others[j - 1].timeS) place = j + 1 + Number(t < row.timeS)
      return { ...row, name: data.field.riders[row.id].name, place }
    })
    lastCheck = { n: i + 1, place: sp.place, timeS: t, gapBestS: sp.gapBestS, gapPrevS: sp.gapPrevS, rivals }
  })
  const end = u.finished ? u.finishT : data.t
  return { live: ttLive(race, tt, id => kitColour(race, id)), elapsedS: Math.max(0, end - start), nextCheck, lastCheck, checks: checks.length }
}

/** The colour a rider wears: a leader's jersey, else the team kit */
function kitColour(race: Race, id: number): string {
  const j = race.data.config.jerseys?.[id]
  return j ? jerseyColours(race.data.config.jerseyPalette)[j] : championBase(worldKit(race.data.config, race.data.field.riders[id])) ?? teamColour(race, id)
}

function teamColour(race: Race, id: number): string {
  const p = race.data.field.riders[id]
  return race.data.field.teams.find((t) => t.id === p.team)?.kit.primary ?? '#888888'
}

export function raceHud(race: Race): RaceHud | null {
  const data = race.data
  const u = data.riders[data.userId]
  if (!u) return null
  let position = 1
  const finish = data.lines[data.lines.length - 1]
  if (u.finished) position = finish.crossed.findIndex((c) => c.id === u.id) + 1
  else for (const r of data.riders) if (r.id !== u.id && (r.finished || r.d > u.d)) position++
  const views = race.views
  const gi = views.findIndex((v) => v.id === u.group)
  const g = gi >= 0 ? views[gi] : null
  const behind = gi >= 0 && gi + 1 < views.length ? views[gi + 1] : null
  const near: NearRider[] = []
  for (const r of data.riders) {
    if (r.id === u.id || r.finished) continue
    const delta = r.d - u.d
    if (Math.abs(delta) > NEAR_M) continue
    const p = data.field.riders[r.id]
    const normRid = p.rosterId ? normalizeRosterId(p.rosterId) : undefined
    const ucrRank = normRid ? data.config.ucrRanks?.[normRid] : undefined
    near.push({
      id: r.id,
      name: p.name,
      colour: teamColour(race, r.id),
      battery: batteryShare(r.bat),
      deltaM: delta,
      action: r.intent === 'attack' ? 'attacking'
        : r.bat.blown || r.intent === 'recover' ? 'fading'
        : Math.abs(delta) > 3 && Math.sign(delta) * (u.v - r.v) > 0.6 ? 'closing'
        : r.intent === 'pull' ? 'pulling' : undefined,
      ...(p.rosterId ? { rosterId: p.rosterId } : {}),
      ...(p.nationality ? { nationality: p.nationality } : {}),
      ...(ucrRank !== undefined ? { ucrRank } : {}),
    })
  }
  near.sort((a, b) => Math.abs(a.deltaM) - Math.abs(b.deltaM))
  const drainS = !u.bat.blown ? timeToEmpty(u.bat, u.power) : Infinity
  const batteryTimeS = Number.isFinite(drainS) && drainS > 0 && drainS <= 60 ? Math.ceil(drainS) : null
  return {
    goals: raceGoals(race),
    position,
    team: teamView(race),
    field: data.riders.length,
    gapToFrontS: g ? Math.round(g.gapS) : 0,
    gapBehindS: g && behind ? Math.max(0, Math.round(behind.gapS - g.gapS)) : null,
    groupSize: g ? g.riders.length : 1,
    kmToGo: Math.max(0, race.course.length - u.d) / 1000,
    battery: batteryShare(u.bat),
    batteryTimeS,
    blown: u.bat.blown,
    draft: u.draft,
    near: near.slice(0, NEAR_MAX),
    finished: u.finished,
    sprint: sprintFor(race),
    nextLine: nextLineFor(race),
    slate: slateNow(race),
    broadcast: raceBroadcast(race),
    tt: ttHud(race),
    hop: !u.finished && race.course.length - u.d < HOP_FINALE_M ? { left: !!hopTarget(race, -1), right: !!hopTarget(race, 1) } : null,
  }
}

/** The hop-wheel buttons show in the last this many metres */
const HOP_FINALE_M = 5000

function sprintFor(race: Race): RaceHud['sprint'] {
  const { riders, userId, lines, t, config } = race.data
  const user = riders[userId]
  const last = lines[user.nextLine - 1]
  const crossed = last?.kind === 'sprint' ? last.crossed.find(c => c.id === userId) : undefined
  const done = crossed && t - crossed.t < 8
  const line = done ? last : lines[user.nextLine]
  if (line?.kind !== 'sprint' || line.at - user.d > 500) return
  const rank = done ? line.crossed.indexOf(crossed) : line.crossed.length
  return {
    metres: Math.max(0, Math.ceil(line.at - user.d)),
    points: SPRINT_POINTS[rank] ?? 0,
    bonus: SPRINT_BONUS_S[rank] ?? 0,
    ...(done ? { place: rank + 1 } : {}),
    palette: config.jerseyPalette,
  }
}

function nextLineFor(race: Race): RaceHud['nextLine'] {
  const data = race.data
  const u = data.riders[data.userId]
  if (!u) return null
  for (let i = u.nextLine; i < data.lines.length; i++) {
    const l = data.lines[i]
    if (l.kind === 'finish' || l.kind === 'checkpoint') return null
    return { kind: l.kind, ...(l.category ? { category: l.category } : {}), km: Math.max(0, l.at - u.d) / 1000 }
  }
  return null
}

/** Whether any member of a simulated group is inside the world's racer draw window. The player counts in their own group. */
export function raceGroupInCameraRange(race: Race, groupId: number, usS: number, offsetM: number): boolean {
  const view = race.views.find((v) => v.id === groupId)
  if (!view) return false
  if (view.riders.includes(race.data.userId)) return true
  return view.riders.some((id) => {
    const rider = race.data.riders[id]
    if (!rider) return false
    const delta = rider.d + offsetM - usS
    return delta >= -RACER_DRAW_M.behind && delta <= RACER_DRAW_M.ahead
  })
}

// A rider alongside us is relative to the camera's fixed player lane.
// Reserve room for the four-abreast start grid before fitting it against
// either kerb. Beyond a few bike lengths let the pack ride its own line.
// This projection never feeds back into wheel gaps, drafting or results.
function displayLane(lat: number, userLat: number, gap: number, tt: boolean) {
  const delta = lat - userLat
  if (tt) return Math.max(LANE_MIN, Math.min(LANE_MAX, RIDER_LANE_M + delta))
  if (Math.abs(gap) >= 4.8) return Math.max(LANE_MIN, Math.min(LANE_MAX, lat))
  const t = Math.max(0, Math.min(1, (Math.abs(gap) - 0.8) / 4))
  const away = t * t * (3 - 2 * t)
  const anchor = RIDER_LANE_M + (userLat - RIDER_LANE_M) * away
  const room = delta > 0 ? LANE_MAX - anchor : anchor - LANE_MIN
  const width = Math.min(1, Math.max(0, room) / 2.25)
  const lane = anchor + delta * (width + (1 - width) * away)
  return Math.max(LANE_MIN, Math.min(LANE_MAX, lane))
}

/** The AI riders' road positions, offset to the race start on the route. */
export function racerPositions(race: Race, offsetM: number, out: RaceRacerPosition[] = [], focusGroupId: number | null = null): RaceRacerPosition[] {
  const data = race.data
  const u = data.riders[data.userId]
  const userLat = u ? u.lat : 0
  out.length = 0
  const tt = data.tt
  const broadcast = tt ? null : raceBroadcast(race, false)
  const groups = new Map(broadcast?.groups.map((g) => [g.id, g] as const) ?? [])
  for (const r of data.riders) {
    if (r.id === data.userId) continue
    // A time trial: a rider still in the start house is not on the road yet
    if (tt && data.t < (tt.startT[r.id] ?? 0)) continue
    const lane = displayLane(r.lat, userLat, u ? r.d - u.d : 0, !!tt)
    const grade = tt || r.finished ? 0 : courseGradeAt(race.course, Math.max(0, r.d))
    const sprinting = !tt && !r.finished && r.intent === 'sprint'
    const standing = !tt && !r.finished && (
      sprinting
      || r.intent === 'attack'
      || (r.intent === 'bridge' && data.t - r.intentT < 12)
      || (grade >= 0.075 && r.power > r.bat.cp * 0.95 && Math.floor((data.t + r.id * 5) / 12) % 3 === 0)
    )
    // Check over the inside shoulder when handing off a turn, or when
    // another rider jumps out of the group. No changes to draft or physics.
    const elapsed = data.t - r.intentT
    // A front rider checks the chase periodically, staggered across
    // the break. Do not swivel under sprint load or on a fast descent.
    const peek = !tt && !r.finished && race.groupById.get(r.group)?.mode === 'break' && r.v > 3 && r.v < 15 && grade > -.03 && r.power < r.bat.cp * 1.15
      ? (data.t + r.id * 7) % 29 : -1
    const check = r.intent === 'swing' ? elapsed : r.intent === 'follow' ? elapsed - 0.25 : peek
    const glance = check > 0 && check < 1.6 && !standing
      ? Math.sign(r.lat || 1) * 1.32 * Math.sin(Math.PI * check / 1.6) ** 2 : 0
    const strain = tt || r.finished || r.power < .8 * r.bat.cp ? 0 : Math.max(0, 1 - batteryShare(r.bat) / .3)
    const jumping = standing && r.intent === 'attack' && elapsed < 4
    const freewheel = !standing && r.power < 10 && r.v > 4
    const cadence = tt || r.finished ? undefined : freewheel ? 0
      : sprinting ? 113 : r.bat.blown ? 68 : jumping ? 102 : standing ? 96 : 82 + r.id % 11 - 14 * strain
    const group = groups.get(r.group)
    // Only the visual field rolls past the timing line. Integrate a
    // four-second ease from crossing speed to a gentle freewheel.
    let distanceM = r.d + offsetM
    let speedMs = r.v
    if (r.finished && data.t > r.finishT) {
      const t = data.t - r.finishT
      const cruise = Math.min(speedMs, 3)
      const lost = (speedMs - cruise) * (1 - Math.exp(-t / 4))
      distanceM += cruise * t + 4 * lost
      speedMs -= lost
    }
    out.push({
      id: r.id,
      distanceM,
      lane,
      ...(!tt && !r.finished ? { glance, cadence, strain, jumping } : {}),
      ...racerAppearance(race, r.id),
      speedMs,
      ...(standing ? { standing: true } : {}),
      ...(sprinting ? { sprinting: true } : {}),
      ...(group ? { raceGroup: group } : {}),
      ...(focusGroupId !== null ? { focusGroupId } : {}),
    })
  }
  return out
}

const PELOTON_AUDIO_M = 25

/** Nearby bunch density (0..1) and share coasting/braking (0..1) around the user for Web Audio */
export function pelotonAudioAt(race: Race): { density: number; coasting: number; reaction: number } {
  const data = race.data
  const u = data.userId >= 0 ? data.riders[data.userId] : null
  if (!u || u.finished || data.tt) return { density: 0, coasting: 0, reaction: 0 }
  let sumW = 0
  let coastW = 0
  // Only react to moves near the listener. The mixer scales this by
  // actual spectators, so a deserted stretch remains quiet.
  let reaction = race.groupById.get(u.group)?.mode === 'break' ? .45 : 0
  if (u.power > 1.4 * u.bat.cp && u.v > 4) reaction = 1
  for (const r of data.riders) {
    if (r.id === u.id || r.finished) continue
    const delta = Math.abs(r.d - u.d)
    if (delta > PELOTON_AUDIO_M) continue
    const w = 1 - delta / PELOTON_AUDIO_M
    const age = data.t - r.intentT
    if (r.intent === 'sprint') reaction = Math.max(reaction, w)
    if (r.intent === 'attack') reaction = Math.max(reaction, w * Math.max(0, 1 - age / 8))
    sumW += w
    if (r.power < 25 && r.v > 4) coastW += w
  }
  return {
    reaction,
    density: Math.min(1, sumW / 7),
    coasting: sumW > 0 ? Math.min(1, coastW / sumW) : 0,
  }
}

export type RadioKey = 'attack' | 'caught' | 'caughtYou' | 'dropped' | 'droppedYou' | 'blown' | 'blownYou' | 'flammeRouge' | 'finish' | 'mark' | 'sprint' | 'kom' | 'sprintYou' | 'komYou' | 'ttBest' | 'ttBehind' | 'ttCatch' | 'ttCaught'

/** How many ways the radio says each line (strings raceMode.radio.<key>_0 .. _n-1, in every language) */
export const RADIO_VARIANTS: Record<RadioKey, number> = {
  attack: 4, caught: 3, caughtYou: 2, dropped: 3, droppedYou: 2, blown: 3, blownYou: 2, flammeRouge: 2, finish: 2,
  mark: 3, sprint: 2, kom: 2, sprintYou: 2, komYou: 2, ttBest: 2, ttBehind: 2, ttCatch: 2, ttCaught: 2,
}

/** A race-radio line: a key under raceMode.radio.* (plus `_variant`) and its values */
export interface RadioLine {
  key: RadioKey
  /** Which wording (0..RADIO_VARIANTS[key]-1), seeded by the event so a replay says the same */
  variant: number
  params: Record<string, string | number>
  /** About the user: always said, never dropped by the rate limit */
  you: boolean
}

function line(key: RadioKey, e: RaceEvent, params: Record<string, string | number>, you: boolean): RadioLine {
  const seed = Math.floor(e.t * 7) + ('rider' in e ? e.rider * 13 : 0)
  return { key, variant: Math.abs(seed) % RADIO_VARIANTS[key], params, you }
}

/** The race-radio line for an event, or null when it is noise for the user */
export function radioFor(race: Race, e: RaceEvent): RadioLine | null {
  const data = race.data
  const u = data.riders[data.userId]
  if (!u) return null
  const name = (id: number) => data.field.riders[id]?.name ?? ''
  const km = (Math.max(0, race.course.length - u.d) / 1000).toFixed(0)
  const front = race.views[0]?.id
  switch (e.type) {
    case 'attack':
      if (e.rider === u.id) return null
      // Moves in the user's group or at the front of the race
      if (e.group !== u.group && e.group !== front) return null
      return line('attack', e, { name: name(e.rider) }, false)
    case 'caught':
      if (e.riders.includes(u.id)) return line('caughtYou', e, { km }, true)
      if (e.by !== u.group) return null
      return line('caught', e, { km }, false)
    case 'dropped':
      if (e.rider === u.id) return line('droppedYou', e, {}, true)
      if (e.from !== u.group) return null
      return line('dropped', e, { name: name(e.rider) }, false)
    case 'blown': {
      if (e.rider === u.id) return line('blownYou', e, {}, true)
      const r = data.riders[e.rider]
      if (!r || Math.abs(r.d - u.d) > 60) return null
      return line('blown', e, { name: name(e.rider) }, false)
    }
    case 'mark':
      if (e.target !== u.id) return null
      return line('mark', e, { name: name(e.rider) }, true)
    case 'line': {
      if (e.kind === 'finish') return null
      const at = data.lines.find((l) => l.id === e.line)
      const where = { km: ((at?.at ?? 0) / 1000).toFixed(1), cat: at?.category === 'HC' ? 'HC' : at?.category ?? '' }
      const youTop = e.top.indexOf(u.id)
      if (youTop >= 0) return line(e.kind === 'sprint' ? 'sprintYou' : 'komYou', e, { ...where, position: youTop + 1 }, true)
      return line(e.kind === 'sprint' ? 'sprint' : 'kom', e, { ...where, names: e.top.map(name).join(', ') }, false)
    }
    case 'ttSplit': {
      if (e.rider !== u.id) return null
      const prev = e.split.gapPrevS
      const vsPrev = prev === null ? '' : `${prev <= 0 ? '−' : '+'}${clockText(Math.abs(prev))}`
      if (e.split.gapBestS <= 0) return line('ttBest', e, { n: e.check, ahead: clockText(Math.abs(e.split.gapBestS)), vsPrev }, true)
      return line('ttBehind', e, { n: e.check, gap: clockText(e.split.gapBestS), place: e.split.place, vsPrev }, true)
    }
    case 'ttCatch':
      if (e.rider === u.id) return line('ttCatch', e, { name: name(e.caught) }, true)
      if (e.caught === u.id) return line('ttCaught', e, { name: name(e.rider) }, true)
      return null
    case 'flammeRouge':
      return line('flammeRouge', e, {}, true)
    case 'finish':
      if (e.rider !== u.id) return null
      return line('finish', e, { position: e.position }, true)
    default:
      return null
  }
}

export interface ResultLine {
  report?: ReturnType<typeof debrief>
  elapsed?: string
  rawSeconds?: number
  goals?: Goal[]
  position: number
  id: number
  name: string
  colour: string
  /** 's.t.' (same time as the winner's group), '+m:ss', or '' for the winner and riders not finished */
  gap: string
  /** Total time for the winner, m:ss or h:mm:ss */
  time: string
  points: number
  kom: number
  isUser: boolean
  finished: boolean
  /** A time trial: the rider's time at each check ('' when not through) */
  splits?: string[]
  fasterLater?: number
  rosterId?: string
  nationality?: string
  ucrRank?: number
}

export function clockText(s: number): string {
  const t = Math.max(0, Math.round(s))
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const sec = String(t % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** The results sheet: every rider in order, the user marked */
export function resultLines(race: Race): ResultLine[] {
  const res = results(race)
  const data = race.data
  const user = data.riders[data.userId]
  const fasterLater = data.tt && user?.finished ? res.rows.filter(row =>
    row.finished && data.riders[row.id].finishT > user.finishT && row.time < user.finishT - data.tt!.startT[user.id]
  ).length : 0
  return res.rows.map((row, i) => {
    const gap = data.tt && row.finished && row.gap > 0 && row.gap < 1
      ? '+' + (row.gap < 0.01 ? '<0.01' : row.gap.toFixed(2)) + ' s'
      : row.finished && i > 0 ? (row.gap > 0 ? `+${clockText(row.gap)}` : 's.t.') : ''
    const p = data.field.riders[row.id]
    const rosterId = row.id === data.userId ? USER_ROSTER_ID : p.rosterId
    const normRid = rosterId ? normalizeRosterId(rosterId) : undefined
    const ucrRank = normRid ? data.config.ucrRanks?.[normRid] : undefined
    return {
      position: row.position,
      id: row.id,
      name: p.name,
      colour: teamColour(race, row.id),
      gap,
      ...(row.finished && row.id === data.userId ? { elapsed: clockText(row.time), rawSeconds: row.rawTime ?? row.time } : {}),
      time: row.finished && i === 0 ? clockText(row.time) : '',
      points: res.points[row.id] ?? 0,
      kom: res.kom[row.id] ?? 0,
      isUser: row.id === data.userId,
      ...(row.id === data.userId && data.director ? { report: debrief(race, res.rows.filter(x => x.finished).map(x => x.id)) } : {}),
      ...(row.id === data.userId ? { goals: raceGoals(race, res) } : {}),
      finished: row.finished,
      ...(fasterLater && row.id === data.userId ? { fasterLater } : {}),
      ...(data.tt ? { splits: ttSplitTimes(race, row.id).map((t) => (t === null ? '' : clockText(t))) } : {}),
      ...(rosterId ? { rosterId } : {}),
      ...(p.nationality ? { nationality: p.nationality } : {}),
      ...(ucrRank !== undefined ? { ucrRank } : {}),
    }
  })
}

export interface ProfileRacer {
  id: number
  /** Distance along the world's track, metres */
  atM: number
  /** Leader jersey or team kit hex colour */
  colour: string
  /** Stage-race leader jersey, if worn */
  jersey?: Jersey
}

export interface ProfileGroup {
  jerseyPalette?: JerseyPalette
  id: number
  label: GroupLabel
  /** Distance along the world's track, metres */
  atM: number
  size: number
  /** Seconds behind the front of the race (0 for the head) */
  gapS: number
  hasUser: boolean
  /** Short name for a solo non-user rider (e.g. "T. Tissot") */
  soloName?: string
  colour: string
  /** Stage-race leader jerseys present in this group (priority: yellow, green, polka, white) */
  jerseys: Jersey[]
}

// The world emits telemetry about every 125 ms. Publish standings on the
// nearest such sample, carrying fractional time across refreshes. A camera
// cut can add an extra sample. Never catch up a backlog after a stall.
export function raceHudDeadline(due: number, now: number): number | null {
  const period = 250
  if (now + period / 4 < due) return null
  return (!due || now - due > period / 2 ? now : due) + period
}
