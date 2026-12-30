import { describe, expect, it } from 'vitest'
import { MeshBasicMaterial } from 'three'
import { trackAt, type Track } from '@terrae/engine/simulation'
import { mountainCrossing } from './mountain-crossings'
import { sequence } from './tour-sequence'
import { stageApproach } from './stage-approaches'

const offset = 960
function crossing(key: string) {
  // A sloping test track catches false water surfaces following the road grade.
  const length = 6400,
    total = length + 2 * offset
  const s = Float64Array.from({ length: total / 4 + 1 }, (_, i) => i * 4)
  const track: Track = {
    x: s,
    z: s.map(() => 0),
    s,
    y: s.map((u) => u * 0.05),
    total,
    n: s.length,
    routeTotal: length,
    baseAlt: 400,
    truncated: false,
  }
  const side = (u: number, d: number) => ({ ...trackAt(track, u), z: d })
  const towers = new Set<number>()
  const span = mountainCrossing(key, track, offset, length, side, (k, _x, _, z) => {
    if (k === 'drum') towers.add(z)
  })!
  return { span, towers, track, side }
}
describe('mountain crossings', () => {
  it('carries the rider over the Usses beside the four towers on the left', () => {
    const { span, towers, track, side } = crossing('gt-sallanches')
    const s = span.station
    const y = trackAt(track, s).y
    expect(span.water).toBeUndefined()
    expect(span.ground(s, 3, y, y)).toBe(y)
    for (const d of [-10, 10]) expect(span.ground(s, d, y, y)).toBeLessThan(y - 140)
    expect(span.frame(s - 50)!.yaw).toBeLessThan(0)
    span.render(0, track.total, side)
    expect(towers.size).toBe(4)
    for (const z of towers) expect(z).toBeLessThan(-30)
  })
  it.each(['gt-colombier', 'gt-saisies'])('places a level lake to rider right for %s', (key) => {
    const { span, track } = crossing(key)
    const mat = new MeshBasicMaterial()
    const mesh = span.water!(mat)
    const pos = mesh.geometry.getAttribute('position')
    let near = Infinity,
      far = 0,
      lo = Infinity,
      hi = -Infinity
    for (let i = 0; i < pos.count; i++) {
      near = Math.min(near, pos.getZ(i))
      far = Math.max(far, pos.getZ(i))
      lo = Math.min(lo, pos.getY(i))
      hi = Math.max(hi, pos.getY(i))
    }
    expect(near).toBeGreaterThan(4)
    expect(far).toBeGreaterThan(300)
    expect(hi).toEqual(lo)
    expect(hi).toBeLessThan(trackAt(track, span.station - 170).y)
    expect(span.frame(span.station - 50)!.yaw).toBeGreaterThan(0)
    mesh.geometry.dispose()
    mat.dispose()
  })
  it.each([4888, 7320, 10985])('keeps summit approaches outside the Portet tunnel at %im', (length) => {
    const stops = sequence('gt-portet', length)
    const pass = stops.find((p) => p.name === 'Col du Tourmalet')!
    const saddle = stops.find((p) => p.name === 'Hourquette d’Ancizan')!
    expect(saddle.station).toBeGreaterThan(pass.station + 260)
    expect(saddle.station + saddle.half).toBeLessThan(length - 1120)
    const heading = stageApproach('gt-portet', length, false)!
    expect(heading(pass.station + 137, 0) - heading(pass.station, 0)).toBeGreaterThan(1.15)
    for (let u = -240; u < 240; u += 5) {
      const a = heading(pass.station + u, 0),
        b = heading(pass.station + u + 5, 0)
      expect(5 * Math.cos((a + b) / 2) - 10 * Math.abs(Math.sin(b) - Math.sin(a))).toBeGreaterThan(0)
    }
  })
  it.each([6504, 9756, 14640])('keeps the D1201 straight between both abutments at %im', (length) => {
    const road = stageApproach('gt-sallanches', length, false)!
    const s = sequence('gt-sallanches', length)[0].station
    for (let u = -115; u < 115; u += 5) expect(road(s + u, 0)).toBeCloseTo(0)
    expect(road(s + 190, 0)).toBeLessThan(-0.3)
  })
})
