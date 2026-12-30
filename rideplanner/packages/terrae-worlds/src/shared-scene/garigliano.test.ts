import { Group, MeshBasicMaterial } from 'three'
import { expect, it } from 'vitest'
import type { Track } from '@terrae/engine/simulation'
import { stageApproach } from './stage-approaches'
import { tourCorridor } from './tour-passage'
import { sequence } from './tour-sequence'

it.each([4700, 7116, 11000, 18200])('keeps the SS7 tangent beside both abutments at %i m', (length) => {
  const centre = sequence('gt-napoli', length).find((p) => p.name === 'Ponte Real Ferdinando')!.station
  const heading = stageApproach('gt-napoli', length, false)!
  expect(heading(centre - 140, 0)).toBeLessThan(-0.45)
  for (let u = -48; u <= 48; u += 4) expect(heading(centre + u, 0.3)).toBeCloseTo(0, 4)
  expect(heading(centre + 190, 0)).toBeLessThan(-0.12)
})

it('grounds both ends of Ponte Real Ferdinando and takes the Garigliano across Via Appia', () => {
  const length = 9000,
    offset = 960,
    total = length + 2 * offset
  const station = offset + length * 0.57968
  const s = Float64Array.from({ length: total / 4 + 1 }, (_, i) => i * 4)
  const track: Track = {
    s,
    x: s,
    y: s.map((u) => (u - station) * 0.01),
    z: s.map(() => 0),
    n: s.length,
    total,
    routeTotal: length,
    baseAlt: 9,
    truncated: false,
  }
  const decks: number[] = []
  const corridor = tourCorridor('gt-napoli', track, offset, length, (k, x, _, z, w, _h, d) => {
    if (k === 'box' && Math.abs(w - 80.4) < 0.01 && d === 5.5) {
      expect(x).toBeCloseTo(station)
      decks.push(z)
    }
  })!
  corridor.render(new Group(), station - 40, station + 40)
  expect(decks).toEqual([25.55])
  const mat = new MeshBasicMaterial()
  const river = corridor.water!(mat)
  const pos = river.geometry.getAttribute('position')
  let min = Infinity,
    max = -Infinity
  const level = pos.getY(0)
  for (let i = 0; i < pos.count; i++) {
    min = Math.min(min, pos.getZ(i))
    max = Math.max(max, pos.getZ(i))
    expect(pos.getY(i)).toEqual(level)
  }
  expect(min).toBeLessThan(-100)
  expect(max).toBeGreaterThan(100)
  for (const z of [-11, 11, ...decks]) {
    expect(corridor.highGround(station, z, 0, 9)).toBeLessThan(level)
    for (const u of [-40.2, 40.2]) expect(corridor.highGround(station + u, z, 0, -12)).toBeGreaterThan(level + 3)
  }
  expect(corridor.frame(station - 42)!.yaw).toBeGreaterThan(0.25)
  expect(corridor.frame(station + 80)!.yaw).toBeCloseTo(0)
  river.geometry.dispose()
  mat.dispose()
  corridor.dispose()
})
