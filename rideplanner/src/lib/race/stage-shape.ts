// Stage-race harness: N headless three-stage races (a summit finish that makes a GC, then a flat
// stage, then a hilly one), read for how the jersey contests shape the racing: the GC men ride
// quietly on the flat, the yellow jersey's team defends, the KOM and points men chase their
// jerseys. Run by stage-shape.test.ts with asserted ranges. Pure: no timers, no I/O.

import { smartUserPower } from './balance'
import { DIFFICULTIES, type RaceDifficulty } from './difficulty'
import { DIFFICULTY_USER } from './difficulty-shape'
import { placesPaid } from './points'
import { syntheticProfile, type ProfileKind } from './profiles'
import { createRace, results, step, type Race, type RaceEvent } from './race'
import { applyStage, createStageRace, nextStageConfig, nextStageSeed, standings, type StageRaceState } from './stage'

export const STAGE_FIELD = 30
const STAGES: ProfileKind[] = ['mountain', 'flat', 'rolling']

export interface StageShapeRace {
  /** Attacks by the GC top 5 on the flat stage */
  gcFlatAttacks: number
  /** While a break was away on stages 2 and 3, the share of the bunch's pulling done by the yellow jersey's team */
  yellowControl: number
  /** Share of the KOM places paid on the hilly stage taken by the KOM top 3 before it */
  komHunters: number
  /** Share of the intermediate sprints on stages 2 and 3 the points top 3 (still in the race) sprinted for */
  pointsHunters: number
  /** A rider within 3 min on GC got into a break that stayed away (the yellow team let a danger man go) */
  dangerSurvived: boolean
}

export interface StageShapeStats {
  races: number
  gcFlatAttacks: number
  yellowControl: number
  komHunters: number
  pointsHunters: number
  dangerSurvived: number
}

function runStage(race: Race, onStep: (race: Race, events: RaceEvent[]) => void): void {
  while (!race.data.over && race.data.t < 8 * 3600) onStep(race, step(race, 1, 0).events)
}

export function stageShapeRace(seed: number): StageShapeRace {
  let state: StageRaceState = createStageRace({ size: STAGE_FIELD, difficulty: 'amateur', user: null }, STAGES.length, seed)
  let gcFlatAttacks = 0
  let pulls = 0
  let yellowPulls = 0
  let komHunters = 0
  let komAll = 0
  const contested = new Set<string>()
  let ptsAll = 0
  let dangerSurvived = false
  for (let s = 0; s < STAGES.length; s++) {
    const st = state.done > 0 ? standings(state) : null
    const top5 = new Set(st ? st.gc.slice(0, 5).map((x) => x.id) : [])
    const komTop = new Set(st ? st.kom.slice(0, 3).filter((x) => x.value > 0).map((x) => x.id) : [])
    const ptsTop = new Set(st ? st.points.slice(0, 3).filter((x) => x.value > 0).map((x) => x.id) : [])
    const yellow = st ? st.jerseys.yellow : -1
    const gcGap = new Map(st ? st.gc.map((x) => [x.id, x.gap]) : [])
    const race = createRace(nextStageConfig(state), syntheticProfile(STAGES[s], seed * 7 + s), nextStageSeed(state))
    const yTeam = yellow >= 0 ? race.data.field.riders[yellow].team : -1
    const rs = race.data.riders
    runStage(race, (r, events) => {
      if (STAGES[s] === 'flat') for (const e of events) if (e.type === 'attack' && top5.has(e.rider)) gcFlatAttacks++
      for (const id of ptsTop) {
        const m = rs[id]
        if (m.intent === 'sprint' && r.data.lines[m.target]?.kind === 'sprint') contested.add(`${s}:${m.target}:${id}`)
      }
      const groups = r.data.groups
      if (!groups.length) return
      let pel = groups[0]
      for (const g of groups) if (g.members.length > pel.members.length) pel = g
      if (pel !== groups[0] && yTeam >= 0 && pel.pullerId >= 0 && !rs[pel.members[0]].finished) {
        pulls++
        if (r.data.field.riders[pel.pullerId].team === yTeam) yellowPulls++
      }
    })
    const res = results(race)
    for (const l of res.lines) {
      if (l.kind === 'kom' && STAGES[s] === 'rolling') {
        const paid = l.order.slice(0, placesPaid('kom', l.category as never))
        komAll += paid.length
        komHunters += paid.filter((id) => komTop.has(id)).length
      }
      if (l.kind === 'sprint' && s > 0) ptsAll += ptsTop.size
    }
    // A danger man (within 3 min on GC) up the road and winning the stage
    if (s > 0 && res.rows[0]?.finished) {
      const w = res.rows[0].id
      const second = res.rows.find((x) => x.finished && x.id !== w)
      if (w !== yellow && (gcGap.get(w) ?? Infinity) < 180 && second && second.time - res.rows[0].time > 60) dangerSurvived = true
    }
    state = applyStage(state, race)
  }
  return {
    gcFlatAttacks,
    yellowControl: pulls ? yellowPulls / pulls : 0,
    komHunters: komAll ? komHunters / komAll : 0,
    pointsHunters: ptsAll ? contested.size / ptsAll : 0,
    dangerSurvived,
  }
}

export function stageShapeStats(races: number, seed0 = 1): StageShapeStats {
  const runs: StageShapeRace[] = []
  for (let i = 0; i < races; i++) runs.push(stageShapeRace(seed0 + i))
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)
  return {
    races,
    gcFlatAttacks: mean(runs.map((r) => r.gcFlatAttacks)),
    yellowControl: mean(runs.map((r) => r.yellowControl)),
    komHunters: mean(runs.map((r) => r.komHunters)),
    pointsHunters: mean(runs.map((r) => r.pointsHunters)),
    dangerSurvived: runs.filter((r) => r.dangerSurvived).length / races,
  }
}

export function formatStageShape(s: StageShapeStats): string {
  const pct = (x: number) => `${(x * 100).toFixed(0)} %`
  return [
    '| Races | GC top-5 attacks on the flat stage | Yellow team share of the chase | KOM places to the KOM top 3 (hilly stage) | Points top 3 sprinting for the intermediate sprints | Danger man let go |',
    '|---|---|---|---|---|---|',
    `| ${s.races} | ${s.gcFlatAttacks.toFixed(2)} | ${pct(s.yellowControl)} | ${pct(s.komHunters)} | ${pct(s.pointsHunters)} | ${pct(s.dangerSurvived)} |`,
  ].join('\n')
}

export interface StageTierStats {
  tier: RaceDifficulty
  races: number
  /** The rider's mean GC place after the three stages, of STAGE_FIELD */
  meanGcPlace: number
  /** Share of races with the rider in the GC top 3 / top 10 / top 20 */
  podium: number
  top10: number
  top20: number
  /** Mean place on each stage (the summit finish, the flat stage, the hilly one) */
  stagePlace: number[]
}

/** The rider's GC place over the three stages, by difficulty (balance.ts' smart rider, one field carried through the stages) */
export function stageTierStats(tier: RaceDifficulty, races: number, seed0 = 1): StageTierStats {
  let gc = 0
  let podium = 0
  let top10 = 0
  let top20 = 0
  const stagePlace = STAGES.map(() => 0)
  for (let i = 0; i < races; i++) {
    const seed = seed0 + i
    let state: StageRaceState = createStageRace({ size: STAGE_FIELD, difficulty: 'amateur', tier, user: DIFFICULTY_USER }, STAGES.length, seed)
    for (let s = 0; s < STAGES.length; s++) {
      const race = createRace(nextStageConfig(state), syntheticProfile(STAGES[s], seed * 7 + s), nextStageSeed(state))
      while (!race.data.over && race.data.t < 8 * 3600) step(race, 1, smartUserPower(race))
      stagePlace[s] += results(race).rows.find((r) => r.id === race.data.userId)?.position ?? STAGE_FIELD
      state = applyStage(state, race)
    }
    const place = standings(state).gc.findIndex((x) => x.id === state.field.riders.findIndex((r) => r.isUser)) + 1
    gc += place
    if (place <= 3) podium++
    if (place <= 10) top10++
    if (place <= 20) top20++
  }
  return { tier, races, meanGcPlace: gc / races, podium: podium / races, top10: top10 / races, top20: top20 / races, stagePlace: stagePlace.map((x) => x / races) }
}

export function stageTiers(races: number, seed0 = 1): StageTierStats[] {
  return DIFFICULTIES.map((tier) => stageTierStats(tier, races, seed0))
}

export function formatStageTiers(rows: StageTierStats[]): string {
  const pct = (x: number) => `${(x * 100).toFixed(0)} %`
  const out = [`| Difficulty | Races | GC place (of ${STAGE_FIELD}) | GC podium | GC top 10 | GC top 20 | Summit stage place | Flat stage place | Hilly stage place |`, '|---|---|---|---|---|---|---|---|---|']
  for (const s of rows) out.push(`| ${s.tier} | ${s.races} | ${s.meanGcPlace.toFixed(1)} | ${pct(s.podium)} | ${pct(s.top10)} | ${pct(s.top20)} | ${s.stagePlace.map((x) => x.toFixed(1)).join(' | ')} |`)
  return out.join('\n')
}
