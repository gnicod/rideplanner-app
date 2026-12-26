// Race-shape harness: N seeded headless road races per scenario (flat, hilly, summit finish),
// read like a race report: did an early break go, how big, how far it got, where it was
// caught, how many groups finished, the winning gap and who won. Run by race-shape.test.ts,
// which asserts the ranges below so the race's shape doesn't regress. Pure: no timers, no I/O.
//
// Targets from real racing, scaled to our 60–70 km courses:
// - grand tour stages won by the break: about 2–4 % of flat stages, about 44 % of hilly ones,
//   40–60 % of mountain stages (Frontier Economics, "Breaking down the breakaway", 2019;
//   cyclingbeginner.com's breakaway analysis). A game wants a little more hope on the flat.
// - flat stages: a break of 2–6, a few minutes' lead, caught in the last 5–20 km.
// - summit finishes: the favourites attack in the last few km and finish in ones and twos,
//   seconds apart; the sprinters come in in a gruppetto minutes down.

import { climbNear, gradeAt } from './course'
import { syntheticProfile, type ProfileKind } from './profiles'
import { createRace, results, step, timeGapBetween, type Race } from './race'
import { PERSONALITIES, type Personality } from './riders'
import type { RaceDifficulty } from './difficulty'
import type { RaceWeather } from './wind'

/** 'climb': a hill-climb race, uphill all the way */
export type Scenario = 'flat' | 'hilly' | 'summit' | 'climb'

export const SCENARIO_PROFILE: Record<Scenario, ProfileKind> = { flat: 'flat', hilly: 'rolling', summit: 'mountain', climb: 'hillclimb' }

export const SHAPE_FIELD = 30

export interface ShapeRace {
  seed: number
  /** An early break (1–8 riders, a minute clear in the first half; the one away at half-way if the first was caught) went */
  breakWent: boolean
  breakSize: number
  /** Km from the start where it went */
  breakKm: number
  /** Its biggest lead over the first rider behind it, s (until the last 10 km) */
  maxGapS: number
  /** Km to go when the last of it was caught (-1: never caught) */
  catchKm: number
  /** The early break won: its rider took the stage, not caught (or only inside the last km) */
  breakWon: boolean
  /** Groups at the finish (same-time groups of 2 or more, plus riders alone) */
  finishGroups: number
  /** Riders in the winner's group */
  winnerGroupSize: number
  /** Winner to second place, s */
  winGapS: number
  winner: Personality
  /** Riders who were pulling for a team with a leader in the bunch while the break was away, share */
  controlShare: number
  /** Team leaders' mean place in the bunch over the first third, as a share of its size (0 front, 1 back) */
  leaderRank: number
  /** The same in the 2 km before a categorised climb and the last 5 km: the leaders fight for the front */
  leaderFightRank: number
  /** Bunch length per rider on climbs over the same on calm flat roads (how it strings out) */
  strung: number
  /** Attacks by climbers and team leaders 1.5–4.5 km from the line */
  lateGcAttacks: number
  /** Groups (5 s apart) among the slower half of the finishers (the gruppetto stays together: few) */
  backGroups: number
  /** The winner's sprint launch, m to go (-1 when he didn't sprint for the line) */
  launchM: number
  /** The winner rode a team-mate's wheel 500 m out (a lead-out) */
  ledOut: boolean
  /** Attacks by personality, and how many of them on a climb (3 % or more) */
  attacksBy: Record<Personality, { n: number; climb: number }>
  /** Attacks in the first fifth of the race (from the gun) */
  earlyAttacks: number
  /** Seconds some group spent sitting up ('wait') or riding as a gruppetto */
  waitS: number
  gruppettoS: number
  /** Average speed of the winner, km/h */
  kmh: number
  /** Seconds the bunch rode in an echelon */
  echelonS: number
  /** Mean speed on descents of 4 % and more, km/h (every rider, every second) */
  descentKmh: number
  /** The front group's share of the field 10 km out */
  frontShare10: number
}

export interface ShapeStats {
  scenario: Scenario
  /** Course length, km (the scenario's default when not set) */
  km?: number
  races: number
  breakRate: number
  breakSuccess: number
  meanBreakSize: number
  meanMaxGapS: number
  /** Mean km to go of the catch, over the caught breaks */
  meanCatchKm: number
  /** Share of the caught breaks caught in the last 5–20 km */
  catchInWindow: number
  meanFinishGroups: number
  meanWinnerGroup: number
  meanWinGapS: number
  winners: Record<Personality, number>
  controlShare: number
  leaderRank: number
  leaderFightRank: number
  strung: number
  lateGcAttacks: number
  backGroups: number
  /** Mean launch of the winners of bunch sprints (winner group of 8 or more) */
  sprintLaunchM: number
  /** Share of bunch sprints won off a team-mate's wheel */
  ledOut: number
  /** Share of each personality's attacks made on a climb */
  climbAttackShare: Record<Personality, number>
  earlyAttacks: number
  waitS: number
  gruppettoS: number
  kmh: number
  echelonS: number
  descentKmh: number
  frontShare10: number
  weather?: string
  /** The difficulty the races ran at (none: the legacy Amateur band, Normal tactics) */
  tier?: RaceDifficulty
  /** Attacks and bridges by anyone, per race */
  attacksPerRace: number
}

function pelotonOf(race: Race) {
  const groups = race.data.groups
  let pel = groups[0]
  for (const g of groups) if (g.members.length > pel.members.length) pel = g
  return pel
}

/** One headless road race, read as a race report */
/** Weather scenarios: the course runs due north all along (heading 0), the wind from `fromDeg` */
export interface ShapeWeather extends RaceWeather {
  label: string
}

export function shapeRace(scenario: Scenario, seed: number, km?: number, weather?: ShapeWeather, tier?: RaceDifficulty): ShapeRace {
  const config = weather ? { course: { headingDeg: [0] }, weather: { windKmh: weather.windKmh, windFromDeg: weather.windFromDeg, wet: weather.wet } } : {}
  const race = createRace({ size: SHAPE_FIELD, difficulty: 'amateur', user: null, ...(tier ? { tier } : {}), ...config }, syntheticProfile(SCENARIO_PROFILE[scenario], seed, km), seed)
  const L = race.course.length
  const rs = race.data.riders
  const fieldRiders = race.data.field.riders
  let breakIds: number[] | null = null
  let breakKm = 0
  let maxGapS = 0
  let catchKm = -1
  let tookHalf = false
  let controlled = 0
  let awaySteps = 0
  let rankSum = 0
  let rankN = 0
  let fightSum = 0
  let fightN = 0
  let climbLen = 0
  let climbN = 0
  let flatLen = 0
  let flatN = 0
  let lateGcAttacks = 0
  const launch = rs.map(() => -1)
  const sprintLine = race.data.lines.length - 1
  const at500: Array<number | null> = rs.map(() => null)
  let earlyAttacks = 0
  let waitS = 0
  let gruppettoS = 0
  let echelonS = 0
  let descSum = 0
  let descN = 0
  let frontShare10 = -1
  const attacksBy = Object.fromEntries(PERSONALITIES.map((p) => [p, { n: 0, climb: 0 }])) as Record<Personality, { n: number; climb: number }>
  while (!race.data.over && race.data.t < 8 * 3600) {
    const f = step(race, 1, 0)
    for (const e of f.events) {
      if (e.type !== 'attack') continue
      const p = fieldRiders[e.rider]
      const toGo = L - rs[e.rider].d
      attacksBy[p.personality].n++
      if (rs[e.rider].d < L / 5) earlyAttacks++
      if (gradeAt(race.course, Math.max(0, rs[e.rider].d)) >= 0.03) attacksBy[p.personality].climb++
      if (toGo > 1500 && toGo < 4500 && (p.role === 'leader' || p.personality === 'climber')) lateGcAttacks++
    }
    for (let k = 0; k < race.order.length; k++) {
      const r = rs[race.order[k]]
      if (r.finished) continue
      if (launch[r.id] < 0 && r.intent === 'sprint' && r.target === sprintLine) launch[r.id] = L - r.d
      if (at500[r.id] === null && L - r.d < 500) {
        // The wheel he is on: the nearest rider just ahead in his lane
        at500[r.id] = -1
        for (let j = k - 1; j >= 0; j--) {
          const a = rs[race.order[j]]
          if (a.d - r.d > 4) break
          if (!a.finished && Math.abs(a.lat - r.lat) < 0.8) {
            at500[r.id] = a.id
            break
          }
        }
      }
    }
    const groups = race.data.groups
    if (groups.length === 0) continue
    for (const r of rs) {
      if (!r.finished && r.d > 0 && gradeAt(race.course, r.d) <= -0.04) {
        descSum += r.v * 3.6
        descN++
      }
    }
    for (const g of groups) {
      if (g.echelon) echelonS++
      if (g.mode === 'wait') waitS++
      else if (g.mode === 'gruppetto' && g.members.length >= 2) gruppettoS++
    }
    const pel = pelotonOf(race)
    const pi = groups.indexOf(pel)
    const pelHead = rs[pel.members[0]]
    if (frontShare10 < 0 && rs[groups[0].members[0]].d >= L - 10_000) frontShare10 = groups[0].members.length / SHAPE_FIELD
    if (pelHead.finished) continue
    // Where the leaders ride in the first third, and how long the bunch is on climbs and calm roads
    const size = pel.members.length
    if (size >= 10) {
      const tail = rs[pel.members[size - 1]]
      const per = (pelHead.d - tail.d) / size
      if (gradeAt(race.course, pelHead.d) > 0.045 && gradeAt(race.course, tail.d) > 0.045) {
        climbLen += per
        climbN++
      } else if (pelHead.d < L / 3 && pel.pace < 0.8 && Math.abs(gradeAt(race.course, pelHead.d)) < 0.015) {
        flatLen += per
        flatN++
      }
      const next = climbNear(race.course, pelHead.d, 2000)
      const fight = (next && next.category && next.start > pelHead.d) || L - pelHead.d < 5000
      if (pelHead.d < L / 3 || fight) {
        for (let k = 0; k < size; k++) {
          if (fieldRiders[pel.members[k]].role !== 'leader') continue
          if (fight) {
            fightSum += k / (size - 1)
            fightN++
          } else {
            rankSum += k / (size - 1)
            rankN++
          }
        }
      }
    }
    // The early break: the first one a minute clear in the first half, or, if that one was caught,
    // the one up the road at half-way (the move that went after it)
    const atHalf = !tookHalf && pelHead.d >= L / 2
    if (atHalf) tookHalf = true
    if (pi > 0 && ((!breakIds && pelHead.d < L / 2) || (atHalf && catchKm >= 0))) {
      const ahead: number[] = []
      for (let k = 0; k < pi; k++) ahead.push(...groups[k].members)
      const gapS = timeGapBetween(race, rs[groups[0].members[0]].d, pelHead.d, pelHead.v)
      if (ahead.length <= 8 && gapS > 60) {
        breakIds = ahead
        breakKm = pelHead.d / 1000
        catchKm = -1
      }
    }
    if (breakIds && catchKm < 0 && !breakIds.some((id) => rs[id].finished)) {
      // Caught: a rider from behind is past the break's best rider, or its group swelled with the chasers
      let front = breakIds[0]
      for (const id of breakIds) if (rs[id].d > rs[front].d) front = id
      const fg = race.groupById.get(rs[front].group)
      let passed = false
      let chaser = -Infinity
      for (const r of rs) {
        if (r.finished || breakIds.includes(r.id)) continue
        if (r.d > rs[front].d + 5) passed = true
        chaser = Math.max(chaser, r.d)
      }
      if (passed || (fg && fg.members.length > breakIds.length + 3)) catchKm = (L - rs[front].d) / 1000
      else {
        // The break's lead over the first rider behind it, until the last 10 km
        if (L - rs[front].d > 10_000) maxGapS = Math.max(maxGapS, timeGapBetween(race, rs[front].d, chaser, Math.max(8, rs[front].v)))
        // Who rides on the front of the bunch: a team with its leader in the bunch?
        if (pel.pullerId >= 0) {
          awaySteps++
          const team = fieldRiders[pel.pullerId].team
          const leader = race.data.field.teams.find((t) => t.id === team)?.leaderId ?? -1
          if (leader >= 0 && leader !== pel.pullerId && rs[leader].group === pel.id) controlled++
        }
      }
    }
  }
  const res = results(race)
  const rows = res.rows.filter((r) => r.finished)
  const win = rows[0]
  let finishGroups = 0
  let prev = NaN
  for (const r of rows) {
    if (r.time !== prev) finishGroups++
    prev = r.time
  }
  // Groups among the slower half: a new one at each gap of 5 s or more (a summit sprint splits
  // a group at the line by a second or two; that is still one group on the road)
  const slow = rows.slice(Math.floor(rows.length / 2))
  let backGroups = 0
  prev = -Infinity
  for (const r of slow) {
    if (r.rawTime - prev >= 5) backGroups++
    prev = r.rawTime
  }
  const mate = at500[win.id]
  return {
    leaderRank: rankN ? rankSum / rankN : 0.5,
    leaderFightRank: fightN ? fightSum / fightN : 0.5,
    strung: flatN && climbN ? climbLen / climbN / (flatLen / flatN) : 1,
    lateGcAttacks, backGroups, launchM: launch[win.id], attacksBy, earlyAttacks, waitS, gruppettoS, kmh: (L / win.time) * 3.6,
    echelonS, descentKmh: descN ? descSum / descN : 0, frontShare10: Math.max(0, frontShare10),
    ledOut: mate !== null && mate >= 0 && fieldRiders[mate].team === fieldRiders[win.id].team,
    seed, breakWent: !!breakIds, breakSize: breakIds?.length ?? 0, breakKm, maxGapS, catchKm,
    breakWon: !!breakIds && breakIds.includes(win.id) && catchKm < 1,
    finishGroups, winnerGroupSize: rows.filter((r) => r.time === win.time).length,
    winGapS: rows.length > 1 ? rows[1].time - win.time : 0,
    winner: fieldRiders[win.id].personality,
    controlShare: awaySteps ? controlled / awaySteps : 0,
  }
}

export function shapeStats(scenario: Scenario, races: number, seed0 = 1, km?: number, weather?: ShapeWeather, tier?: RaceDifficulty): { stats: ShapeStats; runs: ShapeRace[] } {
  const runs: ShapeRace[] = []
  for (let i = 0; i < races; i++) runs.push(shapeRace(scenario, seed0 + i, km, weather, tier))
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  const went = runs.filter((r) => r.breakWent)
  const caught = went.filter((r) => r.catchKm >= 0)
  const sprints = runs.filter((r) => r.winnerGroupSize >= 8)
  const winners = Object.fromEntries(PERSONALITIES.map((p) => [p, 0])) as Record<Personality, number>
  for (const r of runs) winners[r.winner]++
  return {
    runs,
    stats: {
      scenario, km, races,
      breakRate: went.length / races,
      breakSuccess: runs.filter((r) => r.breakWon).length / races,
      meanBreakSize: mean(went.map((r) => r.breakSize)),
      meanMaxGapS: mean(went.map((r) => r.maxGapS)),
      meanCatchKm: mean(caught.map((r) => r.catchKm)),
      catchInWindow: caught.length ? caught.filter((r) => r.catchKm >= 5 && r.catchKm <= 20).length / caught.length : 0,
      meanFinishGroups: mean(runs.map((r) => r.finishGroups)),
      meanWinnerGroup: mean(runs.map((r) => r.winnerGroupSize)),
      meanWinGapS: mean(runs.map((r) => r.winGapS)),
      winners,
      controlShare: mean(went.map((r) => r.controlShare)),
      leaderRank: mean(runs.map((r) => r.leaderRank)),
      leaderFightRank: mean(runs.map((r) => r.leaderFightRank)),
      strung: mean(runs.map((r) => r.strung)),
      lateGcAttacks: mean(runs.map((r) => r.lateGcAttacks)),
      backGroups: mean(runs.map((r) => r.backGroups)),
      sprintLaunchM: mean(sprints.filter((r) => r.launchM >= 0).map((r) => r.launchM)),
      ledOut: sprints.length ? sprints.filter((r) => r.ledOut).length / sprints.length : 0,
      earlyAttacks: mean(runs.map((r) => r.earlyAttacks)),
      waitS: mean(runs.map((r) => r.waitS)),
      gruppettoS: mean(runs.map((r) => r.gruppettoS)),
      kmh: mean(runs.map((r) => r.kmh)),
      echelonS: mean(runs.map((r) => r.echelonS)),
      descentKmh: mean(runs.filter((r) => r.descentKmh > 0).map((r) => r.descentKmh)),
      frontShare10: mean(runs.map((r) => r.frontShare10)),
      weather: weather?.label,
      tier,
      attacksPerRace: mean(runs.map((r) => PERSONALITIES.reduce((n, p) => n + r.attacksBy[p].n, 0))),
      climbAttackShare: Object.fromEntries(PERSONALITIES.map((p) => {
        let n = 0
        let c = 0
        for (const r of runs) {
          n += r.attacksBy[p].n
          c += r.attacksBy[p].climb
        }
        return [p, n ? c / n : 0]
      })) as Record<Personality, number>,
    },
  }
}

const pct = (x: number) => `${(x * 100).toFixed(0)} %`

export function formatShape(rows: ShapeStats[]): string {
  const out = ['| Scenario | Races | Break went | Break won | Break size | Max gap | Catch km | Caught 5–20 km | Finish groups | Winner group | Win gap | Control | Winners |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|']
  for (const s of rows) {
    const w = PERSONALITIES.filter((p) => s.winners[p] > 0).sort((a, b) => s.winners[b] - s.winners[a]).map((p) => `${p} ${s.winners[p]}`).join(', ')
    out.push(`| ${s.scenario}${s.km ? ` ${s.km} km` : ''}${s.weather ? ` ${s.weather}` : ''} | ${s.races} | ${pct(s.breakRate)} | ${pct(s.breakSuccess)} | ${s.meanBreakSize.toFixed(1)} | ${s.meanMaxGapS.toFixed(0)} s | ${s.meanCatchKm.toFixed(1)} | ${pct(s.catchInWindow)} | ${s.meanFinishGroups.toFixed(1)} | ${s.meanWinnerGroup.toFixed(1)} | ${s.meanWinGapS.toFixed(1)} s | ${pct(s.controlShare)} | ${w} |`)
  }
  out.push('', '| Scenario | Leaders in the bunch (0 front, 1 back), first third | Before climbs and the finale | Strung out on climbs (×) | GC attacks 1.5–4.5 km out | Groups in the slower half | Sprint launch | Bunch sprints off a lead-out |', '|---|---|---|---|---|---|---|---|')
  for (const s of rows) out.push(`| ${s.scenario}${s.km ? ` ${s.km} km` : ''}${s.weather ? ` ${s.weather}` : ''} | ${s.leaderRank.toFixed(2)} | ${s.leaderFightRank.toFixed(2)} | ${s.strung.toFixed(2)} | ${s.lateGcAttacks.toFixed(1)} | ${s.backGroups.toFixed(1)} | ${s.sprintLaunchM.toFixed(0)} m | ${pct(s.ledOut)} |`)
  out.push('', '| Scenario | Attacks in the first fifth | Sitting up (s) | Gruppetto (s) | Winner km/h |', '|---|---|---|---|---|')
  for (const s of rows) out.push(`| ${s.scenario}${s.km ? ` ${s.km} km` : ''}${s.weather ? ` ${s.weather}` : ''} | ${s.earlyAttacks.toFixed(1)} | ${s.waitS.toFixed(0)} | ${s.gruppettoS.toFixed(0)} | ${s.kmh.toFixed(1)} |`)
  out.push('', '| Scenario | Echelon (s) | Front group 10 km out | Descents km/h |', '|---|---|---|---|')
  for (const s of rows) out.push(`| ${s.scenario}${s.km ? ` ${s.km} km` : ''}${s.weather ? ` ${s.weather}` : ''} | ${s.echelonS.toFixed(0)} | ${(s.frontShare10 * 100).toFixed(0)} % | ${s.descentKmh.toFixed(1)} |`)
  return out.join('\n')
}
