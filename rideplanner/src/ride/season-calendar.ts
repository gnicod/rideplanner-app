import { compactDays, PRO_SERIES } from '../lib/race/pro-series'
import type { CalendarTerrain } from '../lib/race/world-calendar'
import { GRAND_TOURS } from './grand-tours'

// 2027 WorldTour start dates, from the UCI Management Committee calendar
// (3gcQrTKviMYusno70LIePJ). Courses are unofficial, shortened adaptations.
// Month and day as MMDD. Missing days in the tours are rest days.
const dates: Record<string, number[]> = {
  'ochre-week': [119, 120, 121, 122, 123, 124], 'ocean-road': [131],
  'desert-wind': [215, 216, 217, 218, 219, 220, 221], 'flandria-classic': [227],
  'strade-rosse': [306], 'race-to-sun': [307, 308, 309, 310, 311, 312, 313, 314], 'two-seas': [308, 309, 310, 311, 312, 313, 314],
  'riviera-opener': [320], 'costa-brava': [322, 323, 324, 325, 326, 327, 328], 'bruges-wind': [324],
  'harelbeke-hills': [326], 'fields-west': [328], 'schelde-cross': [331],
  'ronde-bergen': [404], 'basque-week': [405, 406, 407, 408, 409, 410], 'hell-of-brabant': [411],
  'limburg-gold': [418], 'ardenne-arrow': [421], 'liege-peaks': [425],
  'romand-lakes': [427, 428, 429, 430, 501, 502], taunus: [502],
  'giro-2027': [508, 509, 510, 511, 512, 513, 514, 515, 516, 518, 519, 520, 521, 522, 523, 525, 526, 527, 528, 529, 530],
  'dauphine-peaks': [606, 607, 608, 609, 610, 611, 612, 613], 'nordic-sprint': [613], 'alpine-cross': [616, 617, 618, 619, 620],
  'regions-2027': [702, 703, 704, 706, 707, 708, 709, 710, 711, 713, 714, 715, 716, 717, 718, 720, 721, 722, 723, 724, 725],
  'basque-classic': [731], vistula: [802, 803, 804, 805, 806, 807, 808], 'north-sea-gp': [815],
  'low-country': [818, 819, 820, 821, 822], 'bretagne-classic': [822],
  'maple-gp': [910], 'royal-hill': [912], 'autumn-leaves': [1009], 'dragon-week': [1012, 1013, 1014, 1015, 1016, 1017],
}

export interface Fixture {
  slug: string
  name: string
  stage: number
  total: number
  road: string
  terrain: CalendarTerrain
  cover: string
  date: number
  round: number
  compact?: boolean
}

export const rounds = Object.keys(dates).map((slug, round) => {
  const pro = PRO_SERIES.find(p => p.slug === slug)
  const tour = GRAND_TOURS.find(t => t.id === slug)
  return dates[slug].map((md, i): Fixture => {
    const day = tour?.stages[i]
    const finale = pro?.finales[i]
    const climb = day ? day.grades.reduce((a, g) => a + Math.max(0, g), 0) / day.grades.length : 0
    return {
      slug, round, stage: i + 1, total: dates[slug].length,
      date: Date.UTC(2027, Math.floor(md / 100) - 1, md % 100),
      name: pro?.name ?? tour!.name, cover: finale?.world ?? tour!.cover,
      road: day?.name ?? '',
      terrain: finale?.terrain ?? (day?.format === 'itt' ? 'tt' : climb >= 2 ? 'mountain' : climb >= .8 ? 'hilly' : 'flat'),
    }
  })
})

export const fixtures = rounds.flat().sort((a, b) => a.date - b.date)

// A loaded season keeps the original length of events already entered.
// Reindex only those rounds. Later races use the full schedule even if
// their start dates overlap the end of a previously entered race.
const calendars = new Map<number, Fixture[]>()

export function seasonFixtures(s: { compactThrough?: number }) {
  const last = s.compactThrough
  if (last == null) return fixtures
  const cached = calendars.get(last)
  if (cached) return cached
  const calendar = rounds.flatMap((week, round) => {
    const days = compactDays[week[0].slug]
    if (round > last || !days) return week
    return days.map((day, i) => ({ ...week[day - 1], stage: i + 1, total: days.length, compact: true }))
  }).sort((a, b) => a.date - b.date)
  calendars.set(last, calendar)
  return calendar
}
