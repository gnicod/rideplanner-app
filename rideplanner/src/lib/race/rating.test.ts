import { afterEach, expect, it, vi } from 'vitest'
import { setOwner } from '../access'
import { apiClient } from '../../services/api-client'
import { ftpSuggestion, mergeRating, readRating, syncRating } from './rating'
import { coordinateTeams, createRace } from './race'
import { syntheticProfile } from './profiles'

const now = Date.now()
const entry = (i: number, estimate = 130) => ({ at: now - 1000 + i, watts: 140, seconds: 1300, estimate })

afterEach(() => {
  setOwner()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('requires repeatable estimates and ignores fixed races and outliers', () => {
  const efforts = [entry(1), entry(1), entry(2, 0), entry(3, 210)]
  expect(ftpSuggestion(mergeRating(efforts, now), 130).confidence).toBe('low')
  efforts.push(entry(4, 134))
  expect(ftpSuggestion(mergeRating(efforts, now), 134)).toEqual({ ftpW: 132, count: 2, confidence: 'moderate' })
  efforts.push(entry(5, 130), entry(6, 132))
  expect(ftpSuggestion(mergeRating(efforts, now), 132)).toEqual({ ftpW: 132, count: 3, confidence: 'high' })
})

it('merges offline results across devices and rejects a late response after logout', async () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  })
  const sync = vi.spyOn(apiClient, 'syncRaceRating').mockResolvedValue([entry(1)])
  setOwner('first')
  await syncRating('first')
  expect(readRating()?.races).toBe(1)
  sync.mockRejectedValueOnce(new Error('offline'))
  await syncRating('first')
  expect(readRating()?.races).toBe(1)
  sync.mockResolvedValueOnce([entry(1), entry(2)])
  await syncRating('first')
  expect(sync).toHaveBeenLastCalledWith('first', [entry(1)])
  expect(readRating()?.races).toBe(2)
  const pending = syncRating('first')
  setOwner()
  await pending
  expect(readRating()).toBeNull()
})

it('sends one helper for a dropped captain and rotates the work', () => {
  // A strong sprint makes the player captain for this flat stage.
  const race = createRace({ size: 20, teammates: 2, difficulty: 'amateur', user: { ftpW: 140, sprintW: 900, weightKg: 70 } },
    syntheticProfile('flat', 3, 8), 3)
  const { groups, riders } = race.data
  race.data.t = 110
  groups[0].members = groups[0].members.filter(id => id !== 0)
  groups.push({ ...groups[0], id: 1, members: [0] })
  riders[0].group = 1
  riders[0].d = -45
  coordinateTeams(race)
  coordinateTeams(race)
  const helpers = riders.filter(r => r.intent === 'escort')
  expect(helpers).toHaveLength(1)
  expect(helpers[0].target).toBe(0)
  helpers[0].intent = 'sit'
  race.data.t += 61
  coordinateTeams(race)
  expect(riders.find(r => r.intent === 'escort')?.id).toBe(2)
})
