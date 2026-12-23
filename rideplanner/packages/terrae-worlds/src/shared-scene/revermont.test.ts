import { expect, it } from 'vitest'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import { compiledWorld } from '../shared/open-world/registry'
import { FORTS } from '../shared/open-world/worlds/revermont'
import { networkGround } from './open-world-roads'
import { REVERMONT_MODELS } from './revermont-models'
import { revermontTile } from './revermont'
import { climbBoards, landmarkBoards } from './sapins'

const w = compiledWorld('jura')
const { coarseHeight: H } = networkGround(w, 12.5)

it('keeps the valley road between two separate fortified heights', () => {
  const centre = -6795
  const road = H(centre, -1760)
  expect(FORTS.map(f => Math.sign(f.x - centre))).toEqual([1, -1])
  for (const fort of FORTS) {
    expect(H(fort.x, fort.z)).toBeGreaterThan(road + 35)
    expect(w.roadNear(fort.x, fort.z).d).toBeGreaterThan(85)
  }
})

it('places each building on the drawn ground and clear of every road', () => {
  const seen = new Set<string>()
  const buildings = new Set(Object.keys(REVERMONT_MODELS))
  for (let x0 = -7200; x0 < -5400; x0 += 800) for (let z0 = -6400; z0 < 960; z0 += 800) {
    revermontTile(x0, z0, 800, {
      w, H,
      prop(shape, x, y, z) {
        if (!buildings.has(shape)) return
        const key = [shape,x,z].join('/')
        expect(seen.has(key)).toBe(false)
        seen.add(key)
        expect(y).toBeCloseTo(H(x,z) - 0.08)
        expect(w.roadNear(x,z).d).toBeGreaterThan(shape === 'grande-saline' ? 16 : 9)
      },
    })
  }
  for (const shape of ['grande-saline','donjon-chalon','croix-du-poupet']) {
    expect([...seen].filter(key => key.startsWith(shape + '/'))).toHaveLength(1)
  }
})

it('keeps the vines close to the rider on both sides of the climb and beside the village wall', () => {
  const t = w.roads.get('vignoble')!.track
  const views = [1515, 1630, 1840, 2820].map(s => ({
    p: trackAt(t, s), dir: tangentAt(t, s), left: false, right: false,
  }))
  let clearance = Infinity
  let error = 0
  for (let x0 = -7200; x0 <= -5600; x0 += 800) for (const z0 of [0, 800]) {
    revermontTile(x0, z0, 800, {
      w, H,
      prop(shape, x, y, z, sx, _sy, _sz, _ink, yaw = 0, lean = 0) {
        if (shape !== 'savagnin') return
        // Ends of the pitched, scaled six-metre trellis.
        for (const end of [-3 * sx, 3 * sx]) {
          const a = x + end * Math.cos(lean) * Math.cos(yaw)
          const b = z - end * Math.cos(lean) * Math.sin(yaw)
          clearance = Math.min(clearance, w.roadNear(a, b).d)
          error = Math.max(error, Math.abs(H(a, b) - (y + end * Math.sin(lean) + 0.04)))
        }
        for (const view of views) {
          const dx = x - view.p.x, dz = z - view.p.z
          const [u, v] = view.dir
          const ahead = dx * u + dz * v, side = dz * u - dx * v
          if (ahead < 0 || ahead > 65 || Math.abs(side) > 24) continue
          if (side > 0) view.right = true
          else view.left = true
        }
      },
    })
  }
  expect(clearance).toBeGreaterThan(7.4)
  expect(error).toBeLessThan(0.001)
  expect(views.every(v => v.right)).toBe(true)
  expect(views.slice(0, 3).every(v => v.left)).toBe(true)
  expect(views[3].left).toBe(false)
})

it('signposts each stamp on both approaches and reads the summit height from the climb', () => {
  const boards = landmarkBoards(w)
  for (const stamp of ['vigneron', 'remparts', 'poupet']) {
    expect(boards.filter(b => b.stamp === stamp).map(b => b.dir)).toEqual([-1, 1])
  }
  expect(climbBoards(w).at(-1)?.slice(2)).toEqual(['Mont Poupet', '853 m', 'poupet'])
})
