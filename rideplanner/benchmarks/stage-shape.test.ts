// The stage-race harness: three-stage races (summit finish, flat, hilly) with asserted ranges, so
// the jersey contests keep shaping the racing. RACE_STAGE_N sets the races (default 16).
//   nice -n 15 npx vitest run --maxWorkers=1 --reporter=verbose benchmarks/stage-shape.test.ts

import { describe, expect, it } from 'vitest'
import { formatStageShape, formatStageTiers, stageShapeStats, stageTiers, type StageShapeStats, type StageTierStats } from '../src/lib/race/stage-shape'

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {}
const N = Number(env.RACE_STAGE_N ?? 16)
const NT = Number(env.RACE_STAGE_TIER_N ?? 16)

describe('stage-race shape', () => {
  let stats: StageShapeStats | null = null
  const get = () => (stats ??= stageShapeStats(N))

  it('prints the table', () => {
    console.log(`\n${formatStageShape(get())}\n`)
  }, 600_000)

  it('the GC men ride quietly on the flat (before: 5.3 attacks a stage)', () => {
    expect(get().gcFlatAttacks).toBeLessThanOrEqual(2)
  })

  it('the yellow jersey\'s team defends it: a big share of the chasing (before: 13 %), and no danger man let go', () => {
    expect(get().yellowControl).toBeGreaterThanOrEqual(0.25)
    expect(get().dangerSurvived).toBeLessThanOrEqual(0.2)
  })

  it('the KOM and points men chase their jerseys', () => {
    expect(get().komHunters).toBeGreaterThanOrEqual(0.35)
    expect(get().pointsHunters).toBeGreaterThanOrEqual(0.4)
  })
})

describe('stage-race shape by difficulty', () => {
  let tiers: StageTierStats[] | null = null
  const get = () => (tiers ??= stageTiers(NT))

  it('prints the table', () => {
    console.log(`\n${formatStageTiers(get())}\n`)
  }, 1_800_000)

  it('the rider\'s GC place gets worse at every level over three stages', () => {
    const gc = get().map((t) => t.meanGcPlace)
    for (let i = 1; i < gc.length; i++) expect(gc[i], get()[i].tier).toBeGreaterThan(gc[i - 1] + 1.5)
  })

  it('Easy: the GC podium is within reach; Normal: the top 10 to 20; Hard and Pro: survive', () => {
    const [easy, normal, hard, pro] = get()
    expect(easy.meanGcPlace).toBeLessThanOrEqual(7)
    expect(easy.top10).toBeGreaterThanOrEqual(0.8)
    expect(normal.meanGcPlace).toBeGreaterThanOrEqual(5)
    expect(normal.meanGcPlace).toBeLessThanOrEqual(15)
    expect(normal.top20).toBeGreaterThanOrEqual(0.8)
    expect(hard.meanGcPlace).toBeGreaterThanOrEqual(11)
    expect(hard.podium).toBeLessThanOrEqual(0.2)
    expect(pro.meanGcPlace).toBeGreaterThanOrEqual(17)
    expect(pro.top10).toBeLessThanOrEqual(0.2)
  })
})
