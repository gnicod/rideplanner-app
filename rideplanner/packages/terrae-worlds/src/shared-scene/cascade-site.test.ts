import { expect, it } from 'vitest'
import { compiledWorld } from '../shared/open-world/registry'
import { cascadeChannel } from './cascade-channel'
import { cascadeSite } from './cascade-site'
import { roadsideGaps } from './world-verge'

it('anchors the cirque to the downstream pool and keeps its rock and water aligned', () => {
  const w = compiledWorld('alps')
  const H = (x: number, z: number) => 1400 + x * .25 - z * .15
  const pieces: number[][] = []
  const prop = (_: string, ...args: (number | string | undefined)[]) => {
    const [x, y, z, sx, sy, sz, , yaw] = args as number[]
    pieces.push([x, y, z, sx, sy, sz, yaw])
    const surface = H(x + Math.sin(yaw) * 27 * sz, z + Math.cos(yaw) * 27 * sz)
    expect(y + sy - surface).toBeCloseTo(.09, 5)
  }
  expect(cascadeSite({ w, H, prop }, 1000, 1000, .48, 1.6, .2)).toBe(true)
  expect(pieces).toHaveLength(2)
  expect(pieces[0]).toEqual(pieces[1])
  expect(cascadeSite({ w, H: () => -10000, prop }, 1000, 1000, .48, 1.6, .2)).toBe(false)
  const blocked = { ...w, roadNear: () => ({ id: 'pass', d: 0, y: 1200 }) }
  expect(cascadeSite({ w: blocked, H, prop }, 1000, 1000, .48, 1.6, .2)).toBe(false)
  expect(pieces).toHaveLength(2)
})

it('feeds the head of the waterfall with upward-facing water', () => {
  const { p, f } = cascadeChannel({ p: [], f: [], c: [] }, true)
  expect(f.length).toBeGreaterThan(0)
  for (let i = 0; i < f.length; i += 4) {
    const [a, b, c] = f.slice(i, i + 3).map(n => n * 3)
    const normalY = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2])
    expect(normalY).toBeGreaterThan(0)
  }
})

it('adds stable groups on empty banks and leaves busy or reserved banks alone', () => {
  const w = compiledWorld('flandrienne')
  function populate(reserved = false, busy = false) {
    const points: number[][] = []
    roadsideGaps(-8000, -8000, 16000, {
      w, H: (x, z) => w.roadNear(x, z).y,
      prop: (_, x, y, z) => { points.push([x, y, z]) },
    }, () => reserved, () => busy)
    return points
  }
  const plants = populate()
  expect(plants.length).toBeGreaterThan(0)
  expect(plants.every(([x, , z]) => w.roadNear(x, z).d >= 11)).toBe(true)
  expect(populate()).toEqual(plants)
  expect(populate(true)).toHaveLength(0)
  expect(populate(false, true)).toHaveLength(0)
})

it('opens deep valleys around the road while retaining the profiled road bed', () => {
  const w = compiledWorld('patagonia')
  const t = w.roads.get('grove')!.track
  const i = 1016
  const x = t.x[i], z = t.z[i], y = t.y[i]
  const dx = t.x[i + 1] - x, dz = t.z[i + 1] - z
  const n = Math.hypot(dx, dz)
  expect(w.heightAt(x, z)).toBeCloseTo(y - .25, 3)
  for (const sign of [-1, 1]) {
    const d = sign * 55 / n
    const rise = w.heightAt(x - dz * d, z + dx * d) - y
    expect(rise).toBeGreaterThan(5)
    expect(rise).toBeLessThan(60)
  }
})
