import { CELL_M } from './course'
import { describe, expect, it } from 'vitest'
import { broadcastLineAlert, groupLabels, raceBroadcast } from './broadcast'
import { racerPositions, raceGroupInCameraRange } from './race-view'
import type { GroupView, Race } from './race'

function view(id: number, riders: number[], headD: number, gapS: number): GroupView {
  return { id, mode: 'peloton', riders, headD, gapS, pullerId: -1 }
}

function makeRace(views: GroupView[], userD = 5700, riders: unknown[] = [{ id: 0, d: userD, v: 10, lat: 0 }]): Race {
  return {
    data: {
      userId: 0,
      riders,
      field: {
        riders: riders.map(() => ({ team: 0 })),
        teams: [{ id: 0, kit: { primary: '#ffffff' } }],
      },
      config: {},
    },
    views,
    course: { length: 10_000 },
  } as unknown as Race
}

describe('groupLabels', () => {
  it('labels the front, chase, peloton and gruppetto by live group size', () => {
    expect(groupLabels([{ size: 3 }, { size: 5 }, { size: 12 }, { size: 2 }])).toEqual(['break', 'chase', 'peloton', 'gruppetto'])
  })

  it('uses the front-most biggest group as the peloton and handles one group', () => {
    expect(groupLabels([{ size: 12 }, { size: 3 }])).toEqual(['peloton', 'gruppetto'])
    expect(groupLabels([{ size: 12 }])).toEqual(['peloton'])
    expect(groupLabels([])).toEqual([])
  })
})

describe('raceBroadcast', () => {
  const views = [
    view(10, [1, 2], 6000, 0),
    view(11, [3, 4], 5900, 20),
    view(12, [0, 5, 6], 5800, 50),
  ]

  it('reads live simulated groups, gaps to lead and player, and both progress markers', () => {
    const broadcast = raceBroadcast(makeRace(views))
    expect(broadcast).toMatchObject({
      leaderProgress: 0.6,
      playerProgress: 0.57,
      kmToGo: 4,
    })
    expect(broadcast?.groups).toEqual([
      { id: 10, label: 'break', size: 2, gapToLeadS: 0, gapToPlayerS: -50, isPlayer: false, jerseys: [], favorites: false },
      { id: 11, label: 'chase', size: 2, gapToLeadS: 20, gapToPlayerS: -30, isPlayer: false, jerseys: [], favorites: false },
      { id: 12, label: 'peloton', size: 3, gapToLeadS: 50, gapToPlayerS: 0, isPlayer: true, jerseys: [], favorites: false },
    ])
  })

  it('tracks the gradient under each group independently on both sides of a summit', () => {
    const race = makeRace(views)
    race.course.grade = new Float32Array(1001)
    race.course.grade[6000 / CELL_M] = -.08342
    race.course.grade[5900 / CELL_M] = .1242
    race.course.grade[5800 / CELL_M] = .0678
    expect(raceBroadcast(race)?.groups.map(group => group.gradePct)).toEqual([-8.3, 12.4, 6.8])
  })

  it('keeps each jersey with the simulated group that contains its wearer', () => {
    const race = makeRace(views)
    race.data.config.jerseys = { 1: 'yellow', 2: 'yellow', 3: 'green', 5: 'polka', 6: 'white' }
    expect(raceBroadcast(race)?.groups.map((group) => [group.id, group.jerseys])).toEqual([
      [10, ['yellow']],
      [11, ['green']],
      [12, ['polka', 'white']],
    ])
  })

  it('labels the unique group with the most team leaders as Favorites', () => {
    const riders = Array.from({ length: 7 }, (_, id) => ({ id, d: 5700, v: 10, lat: 0 }))
    const race = makeRace(views, 5700, riders)
    const team = (id: number, leaderId: number) => ({ id, name: `Team ${id}`, leaderId, kit: { primary: '#fff', secondary: '#000' }, isUser: false })
    race.data.field.teams = [team(0, 0), team(1, 3), team(2, 4)]
    expect(raceBroadcast(race)?.groups.map((group) => group.favorites)).toEqual([false, true, false])
    race.data.field.teams = [team(0, 0), team(1, 3)]
    expect(raceBroadcast(race)?.groups.map((group) => group.favorites)).toEqual([false, false, false])
  })

  it('returns null for a time trial', () => {
    const race = makeRace(views)
    race.data.tt = {} as NonNullable<Race['data']['tt']>
    expect(raceBroadcast(race)).toBeNull()
  })

  it('carries the same group metadata and selected id into the racer stream', () => {
    const ai = { id: 1, d: 5900, v: 10, lat: 0, finished: true, group: 10, intent: 'sit' }
    const race = makeRace(views, 5700, [{ id: 0, d: 5700, v: 10, lat: 0 }, ai])
    const positions = racerPositions(race, 100, [], 10)
    expect(positions).toHaveLength(1)
    expect(positions[0]).toMatchObject({
      id: 1,
      distanceM: 6000,
      focusGroupId: 10,
      raceGroup: { id: 10, label: 'break', gapToLeadS: 0, gapToPlayerS: -50 },
    })
  })
})

describe('broadcastLineAlert', () => {
  it('shows sprints in the last 3 km and KOMs in the last 5 km only', () => {
    expect(broadcastLineAlert({ kind: 'sprint', km: 3 })).toEqual({ kind: 'sprint', km: 3 })
    expect(broadcastLineAlert({ kind: 'sprint', km: 3.1 })).toBeNull()
    expect(broadcastLineAlert({ kind: 'kom', category: 'HC', km: 5 })).toEqual({ kind: 'kom', category: 'HC', km: 5 })
    expect(broadcastLineAlert({ kind: 'kom', km: 5.1 })).toBeNull()
    expect(broadcastLineAlert({ kind: 'kom', km: 0 })).toBeNull()
    expect(broadcastLineAlert(null)).toBeNull()
  })
})

describe('raceGroupInCameraRange', () => {
  it('checks visible AI members, includes the player group, and rejects missing groups', () => {
    const race = makeRace(
      [view(10, [1], 5900, 0), view(12, [0], 5800, 50)],
      5700,
      [{ id: 0, d: 5700, v: 10, lat: 0 }, { id: 1, d: 5900, v: 10, lat: 0 }],
    )
    expect(raceGroupInCameraRange(race, 10, 5800, 100)).toBe(true)
    expect(raceGroupInCameraRange(race, 10, 1000, 100)).toBe(false)
    expect(raceGroupInCameraRange(race, 12, 5800, 100)).toBe(true)
    expect(raceGroupInCameraRange(race, 99, 5800, 100)).toBe(false)
  })
})
