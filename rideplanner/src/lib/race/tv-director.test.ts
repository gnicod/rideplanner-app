import { describe, expect, it } from 'vitest'
import { raceBroadcast } from './broadcast'
import { syntheticProfile } from './profiles'
import { createRace, type GroupView } from './race'
import { createStageRace, nextStageConfig } from './stage'
import { createTvDirector } from './tv-director'

function setup() {
  const state = createStageRace({ size: 10, difficulty: 'amateur', user: { ftpW: 230, weightKg: 70 } }, 2, 9)
  state.done = 1
  state.field.riders.forEach((p) => {
    state.gcTime[p.id] = 3600 + 100 * p.id
  })
  state.field.riders[1].name = 'Alejandro Vega'
  const race = createRace(
    {
      ...nextStageConfig(state),
      jerseys: { 0: 'yellow', 1: 'polka' },
      course: { sprintsAt: [10000], climbs: [{ start: 13000, end: 16000, gain: 330 }] },
    },
    syntheticProfile('flat', 1, 25),
    9,
  )
  const group = (id: number, riders: number[], headD: number, gapS: number): GroupView => ({
    id,
    riders,
    headD,
    gapS,
    pullerId: -1,
    mode: 'peloton',
  })
  race.views = [group(2, [1, 2], 500, 0), group(3, [0, 3, 4, 5, 6, 7, 8, 9], 400, 10)]
  const director = createTvDirector(race, state)
  const frame = (t: number) => {
    race.data.t = t
    return director.frame(raceBroadcast(race)!, t)
  }
  return { race, state, director, frame }
}

describe('road race TV', () => {
  it('names the break, preserves the peloton, and moves jerseys after a catch', () => {
    const { race, frame, director } = setup()
    expect(raceBroadcast(race)?.groups).toMatchObject([
      { riderName: 'Vega', jerseys: ['polka'] },
      { label: 'peloton', jerseys: ['yellow'] },
    ])
    expect(raceBroadcast(race)?.groups[1].riderName).toBeUndefined()
    expect(frame(0)?.title).toBe('gc')
    const front = race.views.shift()!
    race.views[0].riders.push(...front.riders)
    director.push([{ type: 'caught', t: 1, group: front.id, by: 3, riders: front.riders }])
    expect(frame(1)?.title).toBe('caught')
    expect(raceBroadcast(race)?.groups[0].jerseys).toEqual(['yellow', 'polka'])
  })
  it('uses the lead group for countdowns and replaces results with cumulative points', () => {
    const { race, state, director, frame } = setup()
    race.views[0].headD = 8000
    expect(frame(0)).toMatchObject({ title: 'sprint', headline: '2.0 km' })
    const line = race.data.lines[0]
    state.points[1] = 40
    line.crossed = [1, 2, 3].map((id) => ({ id, t: id }))
    race.views[0].headD = 10001
    director.push([{ type: 'line', kind: 'sprint', top: [1, 2, 3], line: line.id, t: 2 }])
    expect(frame(2)?.rows?.map((row) => row.value)).toEqual(['+20 pts', '+17 pts', '+15 pts'])
    expect(frame(11)?.rows?.[0].value).toBe('60 pts')
    expect(state.points[1]).toBe(40)
    race.views[0].headD = 15900
    expect(frame(22)).toMatchObject({ title: 'summit', headline: '100 m' })
  })
  it('interrupts a routine card for an attack and a virtual lead change without transferring yellow', () => {
    const { race, director, frame } = setup()
    frame(0)
    director.push([{ type: 'attack', rider: 1, group: 2, t: 1 }])
    expect(frame(1)?.title).toBe('attack')
    race.views[1].gapS = 126
    expect(frame(2)).toMatchObject({ title: 'virtual', headline: 'Vega' })
    expect(frame(3)?.rows?.[1].value).toBe('+0:26')
    expect(race.data.config.jerseys?.[0]).toBe('yellow')
    expect(frame(13)).toBeNull()
  })
  it('compares the two groups directly when yellow loses contact', () => {
    const { race, frame, director } = setup()
    race.views[0].gapS = 2
    director.push([{ type: 'dropped', rider: 0, from: 2, t: 1 }])
    expect(frame(1)).toMatchObject({ title: 'dropped', duel: [1, 0], headline: expect.stringContaining('+0:08') })
    race.views[1].gapS = 13
    expect(frame(2)?.headline).toContain('+0:11')
  })
  it('clears the finale and holds the finish when the winner is no longer in the live groups', () => {
    const { race, frame } = setup()
    race.views[0].headD = 24500
    expect(frame(0)).toBeNull()
    race.data.lines.at(-1)!.crossed.push({ id: 1, t: 2450 })
    race.data.riders[1].finished = true
    expect(raceBroadcast(race)?.kmToGo).toBe(0)
    expect(frame(1)?.title).toBe('winner')
    expect(frame(9)?.title).toBe('results')
  })
})

it('includes the run-in before a short climb and retains its own trace after the foot', () => {
  const { race, frame } = setup()
  const front = race.views[0]
  front.headD = 11500
  const lead = frame(0)!
  expect(lead).toMatchObject({ countdown: 'kom', remainingM: 4500, lengthM: 5000, progress: .1 })
  front.headD = 12000
  expect(frame(1)?.chart).toBe(lead.chart)
  front.headD = 12800
  const foot = frame(2)!
  expect(foot.title).toBe('climb')
  expect(foot.chart).not.toBe(lead.chart)
  front.headD = 14500
  const climb = frame(14)!
  expect(climb).toMatchObject({ countdown: 'kom', remainingM: 1500, lengthM: 3000, progress: .5 })
  expect(climb.chart).toBe(foot.chart)
})

it('uses the real approach and measures only as far as the scoring line', () => {
  const { race, frame } = setup()
  const { elev, length } = race.course
  for (let i = 0; i < elev.length; i++) {
    const at = i * length / (elev.length - 1)
    elev[i] = Math.min(at, 10000) * .04
  }
  race.views[0].headD = 8100
  const first = frame(0)!
  expect(first.chart).toHaveLength(81)
  expect(first.chart![80] - first.chart![0]).toBeCloseTo(120)
  expect(first.approach?.grade).toBeCloseTo(4)
  expect(first.approach?.metres).toBe(250)
  race.views[0].headD = 9930
  const next = frame(1)!
  expect(next.chart).toBe(first.chart)
  expect(next.progress).toBeGreaterThan(first.progress!)
  expect(next.approach?.metres).toBe(70)
  expect(next.approach?.grade).toBeCloseTo(4)
  race.views[0].headD = 15950
  const summit = frame(2)!
  expect(summit.countdown).toBe('kom')
  expect(summit.chart).not.toBe(first.chart)
  expect(summit.lengthM).toBe(3000)
  expect(summit.approach).toEqual({ grade: 0, metres: 50 })
})

it('counts sprint bonuses once, keeps GC order on a tie, and leaves actual jerseys alone', () => {
  const { race, frame } = setup()
  race.views[1].gapS = 100
  expect(frame(0)?.title).toBe('gc')
  race.data.lines[0].crossed = [{ id: 1, t: 1 }]
  race.views[0].headD = 10001
  expect(frame(1)).toMatchObject({ title: 'virtual', headline: 'Vega' })
  race.views[1].gapS = 96
  expect(frame(12)?.title).toBe('virtual')
  expect(frame(12)?.headline).not.toBe('Vega')
  expect(race.data.config.jerseys?.[0]).toBe('yellow')
})

it('tracks the actual peloton on the sprint and summit charts and clears it on a catch', () => {
  const { race, frame } = setup()
  const [front, bunch] = race.views
  front.headD = 8500
  bunch.headD = 7600
  expect(frame(0)?.peloton).toEqual({ progress: .2, gapS: 10 })
  front.headD = 14500
  bunch.headD = 12999
  expect(frame(1)?.peloton).toBeUndefined()
  bunch.headD = 13750
  bunch.gapS = 42
  expect(frame(2)?.peloton).toEqual({ progress: .25, gapS: 42 })
  front.riders.push(...bunch.riders)
  race.views.pop()
  expect(frame(3)?.peloton).toBeUndefined()
})
