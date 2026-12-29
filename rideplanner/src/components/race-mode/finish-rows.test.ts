import { expect, it } from 'vitest'
import { finishRows } from './finish-rows'

it.each([1, 10, 11, 37])('includes rider %i once after selecting the leaders', position => {
  const field = Array.from({ length: 40 }, (_, i) => ({ position: i + 1, isUser: i + 1 === position }))
  const shown = finishRows(field)
  expect(shown.slice(0, 10)).toEqual(field.slice(0, 10))
  expect(shown.filter(row => row.isUser)).toEqual([field[position - 1]])
  expect(shown.slice(10)).toEqual(position > 10 ? [field[position - 1]] : [])
  expect(field).toHaveLength(40)
})

it('keeps short fields and does not invent a place for an ineligible rider', () => {
  const rows = Array.from({ length: 15 }, () => ({ isUser: false }))
  expect(finishRows(rows)).toHaveLength(10)
  expect(finishRows(rows.slice(0, 5))).toHaveLength(5)
})
