import { expect, it } from 'vitest'
import { ttClassification, ttProgress } from './tt-classification'
import type { TTLiveRider } from './tt-live'

function rider(id: number, elapsedS: number, split: number | null, finished: boolean): TTLiveRider {
  return {
    id, name: String(id), user: id === 1, colour: '#fff', elapsedS, finished, kmToGo: finished ? 0 : 1,
    watts: finished ? null : 250, wKg: finished ? null : 4, splits: [split],
    stage: { place: id, gapS: id - 1, timeS: 100 + id }, gc: null,
  }
}

const field = [rider(1, 50, null, false), rider(2, 102, 48, true), rider(3, 103, 48, true), rider(4, 104, 51, true)]

it('separates projected stage, actual finish order and active riders', () => {
  const ids = (view: 'finish' | 'stage' | 'power' | 'gc') => ttClassification(field, view).map(r => r.rider.id)
  expect(ids('stage')).toEqual([1, 2, 3, 4])
  expect(ids('finish')).toEqual([2, 3, 4])
  expect(ttClassification(field, 'finish').map(r => r.gapS)).toEqual([0, 1, 2])
  expect(ids('power')).toEqual([1])
  expect(ids('gc')).toEqual([])
})

it('counts only crossings, shares tied ranks and measures gaps to the fastest split', () => {
  expect(ttClassification(field, 0).map(r => [r.place, r.timeS, r.gapS])).toEqual([[1, 48, 0], [1, 48, 0], [3, 51, 3]])
  expect(ttClassification(field, 1)).toEqual([])
})

it('separates projected first from the time to beat and counts later starters', () => {
  expect(ttProgress(field, 6)).toMatchObject({ projection: { place: 1 }, estimated: 4, remaining: 3, best: 102 })
  expect(ttProgress([], 6)).toEqual({ projection: null, estimated: 0, remaining: 6, best: null })
  expect(ttProgress([rider(1, 101, 48, true)], 6).projection).toBeNull()
})
