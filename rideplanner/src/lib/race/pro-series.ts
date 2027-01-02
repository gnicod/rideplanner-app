import type { CalendarTerrain } from './world-calendar'

// Original events in calendar order. Each finale is a road in an existing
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
  event('ochre-week', 'Southern Cross Tour',
    finish('outback', 'valley', 'flat', .81), finish('outback', 'east', 'hilly'), finish('outback', 'pass', 'hilly', .83)),
  event('ocean-road', 'Southern Ocean Classic', finish('cape', 'south', 'hilly', .86)),
  event('desert-wind', 'Tour of the Red Sands',
    finish('egypt', 'south', 'flat', .67), finish('jordan', 'south', 'tt', .77), finish('jordan', 'spur', 'mountain')),
  event('flandria-classic', 'Omloop van Flandria', finish('flandrienne', 'grove', 'hilly')),
  event('strade-rosse', 'Strade Rosse', finish('tuscany', 'caterina', 'hilly')),
  event('race-to-sun', 'La Route du Soleil',
    finish('jura', 'valley', 'flat', .7), finish('provence', 'valley', 'tt', .75),
    finish('alps', 'pass', 'mountain', .9), finish('catalunya', 'corniche', 'hilly', .95)),
  event('two-seas', 'Corsa dei Due Mari',
    finish('tuscany', 'south', 'tt', .71), finish('tuscany', 'east', 'hilly', .87),
    finish('dolomites', 'spur', 'mountain'), finish('tuscany', 'shore', 'flat', .82)),
  event('riviera-opener', 'GP della Riviera', finish('catalunya', 'poggio', 'hilly')),
  event('costa-brava', 'Volta de la Costa Brava',
    finish('catalunya', 'corniche', 'flat', .54), finish('catalunya', 'riera', 'hilly'),
    finish('pyrenees', 'spur', 'mountain'), finish('catalunya', 'pla', 'hilly', .04, -1)),
  event('bruges-wind', 'Brugse Polders', finish('flandrienne', 'south', 'flat', .82)),
  event('harelbeke-hills', 'Prijs van de Hellingen', finish('flandrienne', 'pass', 'hilly')),
  event('fields-west', 'Dwars door de Polders', finish('flandrienne', 'south', 'flat', .1, -1)),
  event('schelde-cross', 'Scheldebocht', finish('flandrienne', 'east', 'hilly', .9)),
  event('ronde-bergen', 'Ronde van de Bergen', finish('flandrienne', 'spur', 'hilly')),
  event('basque-week', 'Itzuli Berdea',
    finish('asturias', 'south', 'tt', .69), finish('pyrenees', 'east', 'hilly', .47), finish('asturias', 'pass', 'mountain')),
  event('hell-of-brabant', 'Brabant Pavé', finish('flandrienne', 'north', 'flat', .9)),
  event('limburg-gold', 'Limburgse Heuvels', finish('ardennes', 'cauberg', 'hilly')),
  event('ardenne-arrow', 'Flèche Ardennaise', finish('ardennaise', 'spur', 'hilly')),
  event('liege-peaks', 'Classique des Ardennes', finish('ardennaise', 'pass', 'hilly')),
  event('romand-lakes', 'Tour des Lacs',
    finish('jura', 'valley', 'tt', .84), finish('jura', 'poupet', 'hilly'), finish('alps', 'east', 'mountain')),
  event('taunus', 'Mainbogen', finish('ardennes', 'south', 'flat', .77)),
  event('dauphine-peaks', 'Critérium des Cimes',
    finish('jura', 'vignoble', 'hilly'), finish('alps', 'valley', 'tt', .6),
    finish('alps', 'pass', 'mountain'), finish('alps', 'highroad', 'mountain')),
  event('nordic-sprint', 'Baltic Quays Sprint', finish('sweden', 'south', 'flat', .82)),
  event('alpine-cross', 'Tour des Glaciers',
    finish('alps', 'valley', 'flat', .17, -1), finish('alps', 'ridge', 'tt', .83), finish('dolomites', 'pass', 'mountain')),
  event('basque-classic', 'Clásica Cantábrica', finish('asturias', 'murgil', 'mountain')),
  event('vistula', 'Tour of the Amber Hills',
    finish('sweden', 'south', 'flat', .12, -1), finish('ardennes', 'east', 'hilly'), finish('ardennaise', 'grove', 'hilly')),
  event('north-sea-gp', 'Grand Prix du Nord', finish('atlantic', 'south', 'flat', .8)),
  event('low-country', 'Tour des Deux Flandres',
    finish('flandrienne', 'south', 'flat', .61), finish('flandrienne', 'north', 'tt', .67),
    finish('ardennes', 'spur', 'hilly'), finish('flandrienne', 'west', 'hilly', .88)),
  event('bretagne-classic', 'Classique d’Arvor', finish('atlantic', 'pass', 'hilly')),
  event('maple-gp', 'Grand Prix des Remparts', finish('rockies', 'montagne', 'hilly')),
  event('royal-hill', 'Circuit de la Montagne', finish('rockies', 'houde', 'hilly')),
  event('autumn-leaves', 'Giro delle Foglie', finish('dolomites', 'grove', 'mountain', .96)),
  event('dragon-week', 'Tour of the Dragon Hills',
    finish('china', 'south', 'flat', .73), finish('china', 'east', 'hilly', .59),
    finish('china', 'spur', 'mountain'), finish('china', 'south', 'flat', .22, -1)),
]

export type ProEvent = typeof PRO_SERIES[number]
export function proEvent(slug?: string) {
  return PRO_SERIES.find(event => event.slug === slug)
}
