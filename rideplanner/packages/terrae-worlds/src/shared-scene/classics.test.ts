import { expect, it } from 'vitest'
import { compiledWorld } from '../shared/open-world/registry'
import { climbBoards } from './sapins'
import { COUNTRY_KITS } from './open-world-countryside'

it.each(['ardennaise', 'flandrienne'])('dresses %s and signs all three ascents, including short ones', id => {
  const w = compiledWorld(id)
  expect(COUNTRY_KITS).toHaveProperty(w.def.kit)
  const boards = climbBoards(w)
  for (const road of ['grove', 'pass', 'spur']) {
    const { def, track } = w.roads.get(road)!
    const signs = boards.filter(b => b[4] === road)
    expect(signs.length).toBeGreaterThanOrEqual(2)
    expect(signs.every(b => b[2] === def.name)).toBe(true)
    expect(signs[0][3]).toContain('%')
    expect(signs.at(-1)![3]).toBe(Math.round(track.y[track.n - 1]) + ' m')
  }
})
