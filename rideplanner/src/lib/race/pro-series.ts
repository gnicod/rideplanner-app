import type { CalendarTerrain } from './world-calendar'

// Unofficial short courses for the 2027 calendar. Each finish is in a RidePlanner
// world. "at" is its finish fraction, and dir is the direction of racing.
function finish(world: string, road: string, terrain: CalendarTerrain, at = 1, dir: 1 | -1 = 1) {
  return { world, road, terrain, at, dir }
}
export type Finale = ReturnType<typeof finish>

function event(slug: string, name: string, ...finales: Finale[]) {
  const stages = finales.map(s => s.terrain)
  const kind = stages.length === 1 ? 'one-day' as const : 'stage' as const
  const terrain = stages.includes('mountain') ? 'mountain' : stages.includes('hilly') ? 'hilly' : stages[0]
  return { slug, name, kind, terrain, stages: kind === 'stage' ? stages : undefined, finales }
}

// The two 21-day tours have their own cards and profiles. The shorter
// races share the same 20, 30 and 45 minute per-stage choices.
export const PRO_SERIES = [
  event('ochre-week', 'Santos Tour Down Under',
    finish('outback', 'valley', 'flat', .81),
    finish('outback', 'west', 'flat', .82, -1),
    finish('outback', 'east', 'hilly'),
    finish('outback', 'link', 'hilly', .64),
    finish('outback', 'willunga', 'hilly'),
    finish('outback', 'pass', 'hilly', .83)),
  event('ocean-road', 'Mapei Cadel Evans Great Ocean Road Race – Men', finish('cape', 'south', 'hilly', .86)),
  event('desert-wind', 'UAE Tour',
    finish('egypt', 'south', 'flat', .67),
    finish('egypt', 'west', 'flat', .31, -1),
    finish('jordan', 'south', 'tt', .77),
    finish('jordan', 'east', 'mountain', .89),
    finish('egypt', 'north', 'flat', .74),
    finish('egypt', 'grove', 'flat', .12, -1),
    finish('jordan', 'spur', 'mountain')),
  event('flandria-classic', 'Omloop Nieuwsblad', finish('flandrienne', 'grove', 'hilly')),
  event('strade-rosse', 'Strade Bianche', finish('tuscany', 'caterina', 'hilly')),
  event('race-to-sun', 'Paris-Nice',
    finish('jura', 'valley', 'flat', .7),
    finish('jura', 'east', 'hilly', .61),
    finish('provence', 'west', 'flat', .16, -1),
    finish('provence', 'valley', 'tt', .75),
    finish('provence', 'ridge', 'hilly', .86),
    finish('provence', 'pass', 'mountain'),
    finish('alps', 'pass', 'mountain', .9),
    finish('catalunya', 'corniche', 'hilly', .95)),
  event('two-seas', 'Tirreno-Adriatico',
    finish('tuscany', 'south', 'tt', .71),
    finish('tuscany', 'south', 'flat', .19, -1),
    finish('tuscany', 'north', 'hilly', .65),
    finish('tuscany', 'east', 'hilly', .87),
    finish('tuscany', 'pass', 'mountain', .93),
    finish('dolomites', 'spur', 'mountain'),
    finish('tuscany', 'shore', 'flat', .82)),
  event('riviera-opener', 'Milano-Sanremo', finish('catalunya', 'poggio', 'hilly')),
  event('costa-brava', 'Volta Ciclista a Catalunya',
    finish('catalunya', 'corniche', 'flat', .54),
    finish('catalunya', 'pla', 'flat', .66),
    finish('catalunya', 'riera', 'hilly'),
    finish('catalunya', 'coll', 'mountain', .94),
    finish('pyrenees', 'spur', 'mountain'),
    finish('pyrenees', 'east', 'mountain', .83),
    finish('catalunya', 'pla', 'hilly', .04, -1)),
  event('bruges-wind', 'Ronde van Brugge – Tour of Bruges', finish('flandrienne', 'south', 'flat', .82)),
  event('harelbeke-hills', 'E3 Saxo Classic', finish('flandrienne', 'pass', 'hilly')),
  event('fields-west', 'In Flanders Fields – From Middelkerke to Wevelgem', finish('flandrienne', 'south', 'flat', .1, -1)),
  event('schelde-cross', 'Dwars door Vlaanderen – À Travers la Flandre', finish('flandrienne', 'east', 'hilly', .9)),
  event('ronde-bergen', 'Ronde van Vlaanderen', finish('flandrienne', 'spur', 'hilly')),
  event('basque-week', 'Itzulia Basque Country',
    finish('asturias', 'south', 'tt', .69),
    finish('asturias', 'east', 'hilly', .38),
    finish('pyrenees', 'east', 'hilly', .47),
    finish('asturias', 'grove', 'hilly', .84),
    finish('pyrenees', 'west', 'hilly', .27, -1),
    finish('asturias', 'pass', 'mountain')),
  event('hell-of-brabant', 'Paris-Roubaix Hauts-de-France', finish('flandrienne', 'north', 'flat', .9)),
  event('limburg-gold', 'Amstel Gold Race', finish('ardennes', 'cauberg', 'hilly')),
  event('ardenne-arrow', 'La Flèche Wallonne', finish('ardennaise', 'spur', 'hilly')),
  event('liege-peaks', 'Liège-Bastogne-Liège', finish('ardennaise', 'pass', 'hilly')),
  event('romand-lakes', 'Tour de Romandie',
    finish('jura', 'valley', 'tt', .84),
    finish('jura', 'west', 'flat', .27, -1),
    finish('jura', 'poupet', 'hilly'),
    finish('jura', 'ridge', 'hilly', .93),
    finish('alps', 'ridge', 'mountain', .69),
    finish('alps', 'east', 'mountain')),
  event('taunus', 'Eschborn-Frankfurt', finish('ardennes', 'south', 'flat', .77)),
  event('dauphine-peaks', 'Tour Auvergne – Rhône-Alpes',
    finish('jura', 'vignoble', 'hilly'),
    finish('jura', 'east', 'hilly', .89),
    finish('jura', 'west', 'flat', .79),
    finish('alps', 'valley', 'tt', .6),
    finish('alps', 'east', 'hilly', .43),
    finish('alps', 'ridge', 'mountain', .93),
    finish('alps', 'pass', 'mountain'),
    finish('alps', 'highroad', 'mountain')),
  event('nordic-sprint', 'Copenhagen Sprint', finish('sweden', 'south', 'flat', .82)),
  event('alpine-cross', 'Tour de Suisse',
    finish('alps', 'valley', 'flat', .17, -1),
    finish('alps', 'west', 'hilly', .75, -1),
    finish('alps', 'ridge', 'tt', .83),
    finish('alps', 'east', 'mountain', .92),
    finish('dolomites', 'pass', 'mountain')),
  event('basque-classic', 'DSSK – Donostia San Sebastián Klasikoa', finish('asturias', 'murgil', 'mountain')),
  event('vistula', 'Tour de Pologne',
    finish('sweden', 'south', 'flat', .12, -1),
    finish('sweden', 'west', 'flat', .84),
    finish('sweden', 'east', 'flat', .39),
    finish('ardennes', 'east', 'hilly'),
    finish('ardennes', 'north', 'hilly', .79),
    finish('ardennaise', 'south', 'tt', .62),
    finish('ardennaise', 'grove', 'hilly')),
  event('north-sea-gp', 'ADAC Cyclassics', finish('atlantic', 'south', 'flat', .8)),
  event('low-country', 'Renewi Tour',
    finish('flandrienne', 'south', 'flat', .61),
    finish('flandrienne', 'north', 'tt', .67),
    finish('flandrienne', 'east', 'flat', .52, -1),
    finish('ardennes', 'spur', 'hilly'),
    finish('flandrienne', 'west', 'hilly', .88)),
  event('bretagne-classic', 'Bretagne Classic – CIC', finish('atlantic', 'pass', 'hilly')),
  event('maple-gp', 'Grand Prix Cycliste de Québec', finish('rockies', 'montagne', 'hilly')),
  event('royal-hill', 'Grand Prix Cycliste de Montréal', finish('rockies', 'houde', 'hilly')),
  event('autumn-leaves', 'Il Lombardia', finish('dolomites', 'grove', 'mountain', .96)),
  event('dragon-week', 'Tour of Guangxi',
    finish('china', 'south', 'flat', .73),
    finish('china', 'west', 'flat', .29, -1),
    finish('china', 'east', 'hilly', .59),
    finish('china', 'north', 'hilly', .64),
    finish('china', 'spur', 'mountain'),
    finish('china', 'south', 'flat', .22, -1)),
]

export type ProEvent = typeof PRO_SERIES[number]

// Before full race weeks, these were the playable days (one-based).
// Keep old course URLs and in-progress stage races on their exact roads.
export const compactDays: Partial<Record<string, readonly number[]>> = {
  'ochre-week': [1, 3, 6],
  'desert-wind': [1, 3, 7],
  'race-to-sun': [1, 4, 7, 8],
  'two-seas': [1, 4, 6, 7],
  'costa-brava': [1, 3, 5, 7],
  'basque-week': [1, 3, 6],
  'romand-lakes': [1, 3, 6],
  'dauphine-peaks': [1, 4, 7, 8],
  'alpine-cross': [1, 3, 5],
  'vistula': [1, 4, 7],
  'low-country': [1, 2, 4, 5],
  'dragon-week': [1, 3, 5, 6],
}

export function proEvent(slug?: string, compact = false) {
  const full = PRO_SERIES.find(race => race.slug === slug)
  const days = full && compact && compactDays[full.slug]
  return full && days ? event(full.slug, full.name, ...days.map(day => full.finales[day - 1])) : full
}
