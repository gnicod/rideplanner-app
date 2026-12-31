import { north } from './tour-north'
import { east } from './tour-east'
import { south } from './tour-south'
import { giroStart } from './giro-start'
import { giroFinale } from './giro-finale'
import giroTrace from './giro-trace.json'
import trace from './tour-trace.json'
import type { Passage } from './tour-passage'

const stages: Record<number, Passage[]> = { ...north, ...east, ...south }
const italy: Record<number, Passage[]> = { ...giroStart, ...giroFinale }
export function tourLine(site: string) {
  if (Object.hasOwn(giroTrace, site)) return giroTrace[site as keyof typeof giroTrace]
  return Object.hasOwn(trace, site) ? trace[site as keyof typeof trace] : undefined
}
export function sequence(site: string, length: number, circuit?: ReturnType<typeof import('./paris-circuit').parisCircuit>) {
  const line = tourLine(site)
  if (!line) return []
  const giro = Object.hasOwn(giroTrace, site)
  const stops = (giro ? italy : stages)[line.day].slice()
  if (!giro && line.day === 14)
    stops.splice(2, 0, { at: 0.31643, name: 'Cirque de Navacelles', scene: 'cliff', side: 1 })
  if (!giro && line.day === 21) stops.splice(1, 0, { at: 0.31212, name: 'Tour Eiffel', scene: 'river', side: 1 })
  if (circuit && site === 'gt-sacre-coeur') {
    // The compressed double circuit has its own plaza geometry. Keep
    // the station list in riding order for reviews and route previews.
    const [palace, tower, concorde, etoile] = stops
    stops.length = 0
    stops.push({ ...palace, at: .054 }, { ...tower, at: circuit.tower / length })
    for (const crossing of [circuit.line, circuit.line + circuit.lap]) {
      const arc = crossing + circuit.ahead + circuit.turn / 2
      stops.push({ ...etoile, at: arc / length }, { ...concorde, at: (arc + circuit.lap / 2) / length })
    }
  }
  return stops.map((p, j) => {
    // The D713 descent is enlarged on either side of the Vis crossing.
    const nav = p.name === 'Cirque de Navacelles'
    // The last kilometre contains the fixed Portet gallery. Keep the
    // preceding pass clear of its entrance even on the short course.
    const station = nav
      ? length / 3 - 193
      : p.name === 'Hourquette d’Ancizan'
        ? Math.min(p.at * length, Math.max(0.69 * length, length - 1300))
        : p.at * length
    const crossing =
      p.name === 'Ponts de la Caille'
        ? ('caille' as const)
        : p.name === 'Barrage de Roselend'
          ? ('roselend' as const)
          : p.name === 'Lac de Nantua'
            ? ('nantua' as const)
            : undefined
    const gap = Math.min(p.at - (stops[j - 1]?.at ?? -0.1), (stops[j + 1]?.at ?? 1.1) - p.at) * length
    const half = Math.max(67, Math.min(0.46 * gap, p.scene === 'city' ? 246 : p.scene === 'town' ? 181 : 125))
    return { ...p, giro, nav, crossing, station, half, km: (p.at * line.length) / 1000, day: line.day }
  })
}
