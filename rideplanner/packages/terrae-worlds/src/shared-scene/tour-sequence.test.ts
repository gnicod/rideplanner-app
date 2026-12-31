import { describe, it, expect } from 'vitest'
import { sequence, tourLine } from './tour-sequence'
import giro from './giro-trace.json'
import traces from './tour-trace.json'
import { stageApproach } from './stage-approaches'
import type { PassageKit } from './tour-passage'

describe('Tour des Régions course passages', () => {
  it.each([
    { name: 'Tour', routes: traces, minStops: 4 },
    { name: 'Giro', routes: giro, minStops: 1 },
  ])('keeps the $name itinerary in GPX order and the builds outside the road', ({ routes, minStops }) => {
    expect(Object.keys(routes)).toHaveLength(21)
    const liftCables: number[] = []
    let count = 0,
      builds = 0
    for (const [key, line] of Object.entries(routes)) {
      const stops = sequence(key, 9000)
      expect(line.headings).toHaveLength(241)
      expect(stops.length).toBeGreaterThanOrEqual(minStops)
      expect(stops.every((p) => p.giro === (routes === giro))).toBe(true)
      expect(
        stops.some((p) => p.build || p.crossing || p.nav),
        key,
      ).toBe(true)
      let last = 0
      for (const p of stops) {
        count++
        expect(p.station, p.name).toBeGreaterThan(last)
        expect(p.station, p.name).toBeLessThan(9000)
        expect(p.km, p.name).toBeCloseTo((p.at * line.length) / 1000)
        last = p.station
        if (!p.build) continue
        builds++
        const kit: PassageKit = {
          box(u, d, y, w, h, l, _colour, lean = 0, turn = 0) {
            expect([u, d, y, w, h, l].every(Number.isFinite), p.name).toBe(true)
            expect(Math.min(w, h, l), p.name).toBeGreaterThan(0)
            // The Bettex lift spans the carriageway. Check both ropes
            // against the tops of the pylons instead of testing them
            // as if they were buildings standing on the asphalt.
            if (p.name === 'Montée du Bettex' && Math.abs(d) < l / 2) {
              expect([lean, turn]).toEqual([0, 0])
              expect(Math.max(w, h)).toBeLessThan(.15)
              expect(y - h / 2).toBeGreaterThan(12)
              expect(d - l / 2).toBeLessThanOrEqual(-22)
              expect(d + l / 2).toBeGreaterThanOrEqual(18)
              liftCables.push(u)
              return
            }
            expect(Math.abs(d) - l / 2, p.name).toBeGreaterThan(4)
            // World boxes lean around Z before turning around Y. Include
            // the projected corners of angled façades and sloping rock.
            const along = Math.abs(Math.cos(lean)) * w + Math.abs(Math.sin(lean)) * h
            const across = Math.abs(Math.sin(turn)) * along + Math.abs(Math.cos(turn)) * l
            expect(Math.abs(d) - across / 2, p.name).toBeGreaterThan(3.25)
          },
          prop(_k, u, d) {
            expect(Math.abs(d), p.name + ' at ' + u).toBeGreaterThan(3.25)
          },
        }
        p.build(kit)
      }
    }
    expect(liftCables).toEqual(routes === traces ? [-3, 3] : [])
    if (routes === traces) {
      // The original 117 stops plus five on the Sallanches circuit,
      // three in the Beaufortain and Marie Blanque on the way to Laruns.
      expect(count).toBe(126)
    } else expect(count).toBe(builds)
    expect(builds).toBeGreaterThanOrEqual(32)
    expect(tourLine('local-club-ride')).toBeUndefined()
  })
  it.each([4700, 7116, 11000, 18200])('keeps the descent and bridge on a continuous course at %i m', (length) => {
    const stops = sequence('gt-mende', length)
    const index = stops.findIndex((p) => p.nav)
    expect(stops[index].km).toBeCloseTo(62.75, 1)
    expect(stops[index - 1].name).toBe('La Vacquerie')
    expect(stops[index + 1].name).toBe('Le Vigan')
    const heading = stageApproach('gt-mende', length, false)!
    const angleAt = (u: number) => heading(length / 3 + u, 0)
    // The D130E7 turns left above the balcony. The two lower hairpins
    // reverse in quick succession before the bridge and climb towards Blandas.
    expect(angleAt(-488) - angleAt(-432)).toBeGreaterThan(2.7)
    expect(angleAt(-154) - angleAt(-214)).toBeGreaterThan(2.6)
    expect(angleAt(-129) - angleAt(-70)).toBeGreaterThan(2.55)
    expect(angleAt(256) - angleAt(192)).toBeGreaterThan(2.6)
    expect(Math.abs(angleAt(0))).toBeLessThan(0.1)
    for (let u = -655; u < 655; u += 5) {
      const angle = angleAt(u)
      const next = angleAt(u + 5)
      // Check both outer edges of the ten-metre cross section for foldover.
      // Sharper turns can run almost perpendicular to the valley axis.
      const dx = 5 * Math.cos((angle + next) / 2)
      const shift = 10 * Math.abs(Math.sin(next) - Math.sin(angle))
      expect(dx - shift).toBeGreaterThan(0)
      expect(Math.abs(angle - next)).toBeLessThan(0.4)
    }
  })
})
