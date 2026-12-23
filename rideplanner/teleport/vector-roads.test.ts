import { expect, it } from 'vitest'
import { RoadGraph, tileAt, type RoadsTile } from '../src/lib/free-ride/road-graph'
import { walkStraight } from '../src/lib/free-ride/walk'
import { joinStreets, joinStructures, matchBorder } from './vector-roads'

function street(...coordinates: number[][]) {
  return { line: coordinates.map(([x, y]) => ({ x, y })), way: { k: 'residential' }, layer: 0, separated: false }
}

it('shares ordered nodes at crossings and rounded T junctions without connecting a bridge or another layer', () => {
  const main = street([0, 40], [200, 40])
  const cross = street([150, 0], [150, 80])
  const side = street([64, 0], [64, 39])
  const bridge = { ...street([80, 0], [80, 80]), separated: true }
  const upper = { ...street([90, 0], [90, 80]), layer: 1 }
  joinStreets([cross, main, bridge, upper, side], 4096)
  expect(main.line).toEqual([{ x: 0, y: 40 }, side.line[1], { x: 150, y: 40 }, { x: 200, y: 40 }])
  expect(cross.line[1]).toEqual(main.line[2])
  expect(side.line).toHaveLength(2)
  expect(bridge.line).toHaveLength(2)
  expect(upper.line).toHaveLength(2)
})

it('matches a one-unit tile rounding difference but leaves ambiguous or distant endpoints alone', () => {
  const east = street([0, 213], [50, 180])
  const west = street([4050, 220], [4096, 212])
  const nearby = street([4000, 214], [4096, 214])
  matchBorder([east], 4096, { extent: 4096, streets: [west, nearby] }, 'x')
  expect(east.line[0].y).toBe(213)
  matchBorder([east], 4096, { extent: 4096, streets: [west] }, 'x')
  expect(east.line[0].y).toBe(212)
  matchBorder([east], 4096, { extent: 4096, streets: [nearby] }, 'x')
  expect(east.line[0].y).toBe(212)
})

it('projects a dangling track onto a single road without bending that road or joining a parallel path', () => {
  const main = street([0, 40], [200, 40])
  const track = street([25, 16], [50, 38])
  const path = street([68, 42], [120, 42])
  joinStreets([main, track, path], 4096)
  expect(main.line).toEqual([{ x: 0, y: 40 }, { x: 50, y: 40 }, { x: 200, y: 40 }])
  expect(track.line[1]).toEqual(main.line[1])
  expect(path.line).toEqual([{ x: 68, y: 42 }, { x: 120, y: 42 }])
})

it('preserves one tunnel across reversed tile fragments and stops at the portal', () => {
  const graph: RoadsTile = { z: 13, x: 1, y: 1, c: [], ids: [], ways: [
    { id: -1, k: 'primary', n: [0, 1], tu: 1, ow: 1 },
    { id: -2, k: 'primary', n: [2, 1], tu: 1, ow: -1 },
    { id: -3, k: 'primary', n: [2, 3], ow: 1 },
  ] }
  joinStructures(graph)
  expect(graph.ways.map(w => w.n)).toEqual([[0, 1, 2], [2, 3]])
})

it('loads the continuation at a rounded tile endpoint before considering a U-turn', async () => {
  const g = new RoadGraph()
  const west = tileAt(-.001, 1), east = tileAt(.001, 1)
  g.addTile({ ...east, z: 13, ids: [1, 2], c: [2000, 1000000, 0, 1000000],
    ways: [{ id: -1, k: 'residential', n: [0, 1] }] })
  const walk = await walkStraight(g, .001, 1, { lengthM: 250, ensure: async (lng, lat) => {
    if (tileAt(lng, lat).key !== west.key) return false
    g.addTile({ ...west, z: 13, ids: [2, 3], c: [0, 1000000, -2000, 1000000],
      ways: [{ id: -2, k: 'residential', n: [0, 1] }] })
    return true
  } })
  expect(walk?.uturns).toEqual([])
  expect(walk!.lng.at(-1)).toBeLessThan(0)
})
