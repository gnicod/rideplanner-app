import { PRO_SERIES } from '../lib/race/pro-series'
import type { CalendarTerrain } from '../lib/race/world-calendar'
import { GRAND_TOURS } from './grand-tours'

// 2027 WorldTour start dates, from the UCI Management Committee calendar
// (3gcQrTKviMYusno70LIePJ). The game has its own shorter stage itineraries.
// Month and day as MMDD. Missing days in the tours are rest days.
const dates: Record<string, number[]> = {
  'ochre-week': [119, 121, 124], 'ocean-road': [131],
  'desert-wind': [215, 217, 221], 'flandria-classic': [227],
  'strade-rosse': [306], 'race-to-sun': [307, 310, 313, 314], 'two-seas': [308, 311, 313, 314],
  'riviera-opener': [320], 'costa-brava': [322, 324, 326, 328], 'bruges-wind': [324],
  'harelbeke-hills': [326], 'fields-west': [328], 'schelde-cross': [331],
  'ronde-bergen': [404], 'basque-week': [405, 407, 410], 'hell-of-brabant': [411],
  'limburg-gold': [418], 'ardenne-arrow': [421], 'liege-peaks': [425],
  'romand-lakes': [427, 429, 502], taunus: [502],
  'giro-2027': [508, 509, 510, 511, 512, 513, 514, 515, 516, 518, 519, 520, 521, 522, 523, 525, 526, 527, 528, 529, 530],
  'dauphine-peaks': [606, 609, 612, 613], 'nordic-sprint': [613], 'alpine-cross': [616, 618, 620],
  'regions-2027': [702, 703, 704, 706, 707, 708, 709, 710, 711, 713, 714, 715, 716, 717, 718, 720, 721, 722, 723, 724, 725],
  'basque-classic': [731], vistula: [802, 805, 808], 'north-sea-gp': [815],
  'low-country': [818, 819, 821, 822], 'bretagne-classic': [822],
  'maple-gp': [910], 'royal-hill': [912], 'autumn-leaves': [1009], 'dragon-week': [1012, 1014, 1016, 1017],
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
