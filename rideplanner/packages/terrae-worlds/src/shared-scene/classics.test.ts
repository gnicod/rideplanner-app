import { expect, it } from 'vitest'
import { compiledWorld } from '../shared/open-world/registry'
import models from './classic-models.json'
import { networkGround } from './open-world-roads'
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

it.each(['ardennaise', 'flandrienne'])('grounds a distinct landmark beside each %s climb', id => {
  const w = compiledWorld(id)
  const { coarseHeight } = networkGround(w, 12.5)
  const buildings = w.def.places.filter(p => p.climbLandmark)
  expect(buildings.map(p => w.roadNear(p.x, p.z).id)).toEqual(['grove', 'pass', 'spur'])
  expect(new Set(buildings.map(p => p.kind)).size).toBe(3)
  for (const p of buildings) {
    const near = models[p.kind as keyof typeof models]
    const far = models[(p.kind + '-far') as keyof typeof models]
    expect(far.f.length).toBeLessThan(near.f.length / 2)
    const c = Math.cos(Number(p.yaw)), s = Math.sin(Number(p.yaw))
    for (const { p: verts } of [near, far]) {
      let clearance = Infinity, burial = Infinity
      for (let i = 0; i < verts.length; i += 3) {
        const x = p.x + c * verts[i] + s * verts[i+2]
        const z = p.z + c * verts[i+2] - s * verts[i]
        if (verts[i+1] < 4) clearance = Math.min(clearance, w.roadNear(x, z).d)
        if (verts[i+1] < -1) {
          burial = Math.min(burial, coarseHeight(x,z) - coarseHeight(p.x,p.z) - verts[i+1])
        }
      }
      expect(clearance).toBeGreaterThan(5)
      expect(Number.isFinite(burial) && burial > 0).toBe(true)
    }
  }
})
