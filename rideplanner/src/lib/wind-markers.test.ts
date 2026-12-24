import { expect, test } from 'vitest'
import { visibleWindPoints } from './wind-markers'

test('the selected reading wins even at a repeated coordinate', () => {
  const pixels = [{ x: 10, y: 10 }, { x: 10, y: 10 }, { x: 40, y: 40 }, { x: 54, y: 10 }]
  expect(visibleWindPoints(pixels, 1)).toEqual([1, 3])
  expect(visibleWindPoints(pixels, 2)).toEqual([2])
  expect(visibleWindPoints([], 0)).toEqual([])
})

test('zooming in reveals readings without changing their route indexes', () => {
  const pixels = [{ x: 0, y: 0 }, { x: 0, y: 23 }]
  expect(visibleWindPoints(pixels, 0)).toEqual([0])
  expect(visibleWindPoints(pixels.map(p => ({ ...p, y: p.y * 2 })), 0)).toEqual([0, 1])
})
