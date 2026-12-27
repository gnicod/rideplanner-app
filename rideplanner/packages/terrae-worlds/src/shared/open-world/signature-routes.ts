import { STEP_M, type CompiledWorld } from './world-map'
import { WorldGraph, type Leg } from './world-graph'

export type Monument =
  | 'wall'
  | 'ferry'
  | 'eruption'
  | 'cenote'
  | 'lake'
  | 'falls'
  | 'fort'
  | 'viaduct'
  | 'needle'
  | 'pagoda'
  | 'terraces'
  | 'harbour'
  | 'temple'
  | 'glacier'
  | 'oasis'
  | 'citadel'
type End = 'start' | 'end' | number

// Only the two termini can be mid-road. Every interior turn must be an
// existing, compiled junction. Landmark preferences are in local road metres.
function ride(
  name: string,
  roads: string[],
  from: End,
  to: End,
  monument: Monument,
  road: string,
  station: number,
  paint: string,
) {
  return { name, roads, from, to, monument, road, station, paint }
}

export const signatures = {
  ardennes: ride('De la Roche à la Redoute', ['grove', 'link', 'pass'], 'end', 'end', 'fort', 'pass', 3030, '#d8ab36'),
  catalunya: ride(
    'Garraf · Mar i muntanya',
    ['corniche', 'riera', 'coll', 'pla'],
    'start',
    3900,
    'citadel',
    'coll',
    4290,
    '#e47926',
  ),
  jura: ride(
    'La reculée des cascades',
    ['valley', 'link', 'ridge', 'pass'],
    'start',
    'start',
    'falls',
    'link',
    2330,
    '#008a89',
  ),
  alps: ride(
    'Les balcons de glace',
    ['east', 'ridge', 'pass', 'valley'],
    3000,
    'end',
    'glacier',
    'pass',
    7870,
    '#2cb3ef',
  ),
  dales: ride(
    'Wharfedale Steam Line',
    ['valley', 'pass', 'link', 'west', 'ridge'],
    'start',
    1350,
    'viaduct',
    'link',
    1980,
    '#b74532',
  ),
  outback: ride(
    'Ochre Divide',
    ['link', 'ridge', 'pass', 'valley'],
    'start',
    'end',
    'needle',
    'ridge',
    6010,
    '#e85324',
  ),
  canaries: ride(
    'Cumbre de fuego',
    ['valley', 'pass', 'link', 'east', 'ridge'],
    'start',
    3600,
    'eruption',
    'link',
    3240,
    '#fb5836',
  ),
  provence: ride(
    'Les terrasses du couchant',
    ['pass', 'ridge', 'link', 'valley'],
    'start',
    'end',
    'terraces',
    'link',
    3350,
    '#9464dd',
  ),
  japan: ride(
    'Sakura · Five-storey shrine',
    ['grove', 'north', 'spur', 'south'],
    'start',
    'end',
    'pagoda',
    'north',
    5990,
    '#e46191',
  ),
  dolomites: ride(
    'Le torri di pietra',
    ['south', 'grove', 'north', 'pass'],
    4200,
    'start',
    'needle',
    'grove',
    4100,
    '#ec8652',
  ),
  atlantic: ride(
    'La route des phares',
    ['east', 'south', 'pass', 'north'],
    'end',
    'end',
    'harbour',
    'south',
    8400,
    '#279cce',
  ),
  pyrenees: ride(
    'Cirque des eaux vives',
    ['grove', 'north', 'pass', 'south'],
    'start',
    'start',
    'falls',
    'pass',
    7130,
    '#357962',
  ),
  cappadocia: ride(
    'Chimneys of the Rose Valley',
    ['north', 'spur', 'south', 'grove'],
    'end',
    'end',
    'needle',
    'spur',
    2810,
    '#df7662',
  ),
  norway: ride(
    'Fjordkryssing · Sky road',
    ['switchbacks', 'shore', 'skyline'],
    4140,
    7980,
    'ferry',
    'shore',
    5166,
    '#d33441',
  ),
  iceland: ride(
    'Fire beneath the ice',
    ['shore', 'skyline', 'hidden', 'switchbacks'],
    'start',
    5290,
    'eruption',
    'skyline',
    1640,
    '#e04720',
  ),
  tuscany: ride(
    'Strada dei cipressi',
    ['shore', 'switchbacks', 'hidden', 'skyline'],
    'end',
    9170,
    'terraces',
    'hidden',
    1760,
    '#ba8542',
  ),
  rockies: ride(
    'Icefield Divide',
    ['skyline', 'hidden', 'switchbacks', 'shore'],
    9410,
    'end',
    'glacier',
    'skyline',
    5560,
    '#198b95',
  ),
  utah: ride(
    'The Narrows',
    ['switchbacks', 'hidden', 'skyline', 'shore'],
    7520,
    'start',
    'needle',
    'hidden',
    2590,
    '#be482a',
  ),
  asturias: ride(
    'La garganta del oso',
    ['shore', 'skyline', 'hidden', 'switchbacks'],
    'end',
    7260,
    'falls',
    'hidden',
    2210,
    '#36a470',
  ),
  china: ride(
    'Great Wall · Lantern descent',
    ['switchbacks', 'hidden', 'skyline', 'shore'],
    7260,
    'start',
    'wall',
    'hidden',
    4100,
    '#da3731',
  ),
  mexico: ride(
    'Del cenote al templo',
    ['skyline', 'hidden', 'switchbacks', 'shore'],
    'start',
    'start',
    'cenote',
    'hidden',
    1280,
    '#06b79a',
  ),
  peru: ride('Camino de las nubes', ['grove', 'secret', 'pass'], 12880, 12820, 'citadel', 'secret', 1730, '#bc5133'),
  bali: ride(
    'Steps of the water temple',
    ['pass', 'secret', 'grove'],
    10860,
    12460,
    'temple',
    'secret',
    2300,
    '#2ead8e',
  ),
  patagonia: ride(
    'Col del viento',
    ['link', 'pass', 'secret', 'grove'],
    'start',
    13380,
    'glacier',
    'secret',
    2860,
    '#3f7db2',
  ),
  newzealand: ride(
    'The fern gorge',
    ['pass', 'secret', 'grove', 'link'],
    10460,
    'end',
    'falls',
    'grove',
    3030,
    '#1baa7b',
  ),
  lapland: ride(
    'Revontulet · Across the ice',
    ['pass', 'secret', 'spur'],
    2920,
    13420,
    'lake',
    'secret',
    5370,
    '#34d9bd',
  ),
  jordan: ride('The rose-red treasury', ['spur', 'secret', 'pass'], 12960, 3100, 'temple', 'secret', 2050, '#d6784f'),
  egypt: ride(
    'Road of the sun boats',
    ['link', 'pass', 'secret', 'spur'],
    'start',
    14300,
    'oasis',
    'pass',
    4720,
    '#f8ac23',
  ),
  sweden: ride('The red harbour', ['pass', 'secret', 'spur'], 13320, 2490, 'harbour', 'secret', 3020, '#2885c3'),
  scotland: ride('The castle and the glen', ['spur', 'secret', 'pass'], 3530, 13800, 'fort', 'secret', 2020, '#594e96'),
  vietnam: ride('Cloud terraces', ['pass', 'secret', 'spur'], 3510, 2280, 'terraces', 'pass', 6610, '#c7c92c'),
  nepal: ride('Monastery in the sky', ['spur', 'secret', 'pass'], 4200, 16120, 'pagoda', 'pass', 12340, '#b72e37'),
  greece: ride('Aegean acropolis', ['pass', 'secret', 'spur'], 13180, 12080, 'temple', 'secret', 2010, '#38a7d6'),
  cape: ride('Cape of the lantern', ['spur', 'secret', 'pass'], 12330, 12120, 'harbour', 'spur', 10800, '#28917a'),
  rio: ride('Viaduto da floresta', ['pass', 'secret', 'spur'], 11280, 13200, 'viaduct', 'secret', 1840, '#f4af19'),
  ardennaise: ride('Les trois murs', ['south', 'grove', 'north', 'secret', 'south', 'pass', 'north', 'link', 'south', 'spur'], 'start', 'end', 'fort', 'pass', 1070, '#d43c32'),
  flandrienne: ride('Kasseien en hellingen', ['south', 'grove', 'north', 'secret', 'south', 'pass', 'north', 'link', 'south', 'spur'], 'start', 'end', 'citadel', 'pass', 1400, '#ffcb13'),
} satisfies Record<string, ReturnType<typeof ride>>

export function signature(id: string) {
  return Object.hasOwn(signatures, id) ? signatures[id as keyof typeof signatures] : undefined
}

const cache = new WeakMap<CompiledWorld, Leg[]>()
export function signatureLegs(w: CompiledWorld) {
  const spec = signature(w.def.id)
  if (!spec) return []
  let legs = cache.get(w)
  if (!legs) {
    const graph = new WorldGraph(w)
    const port = (road: string, other: string) => {
      const match = graph.marks.get(road)?.find((m) => graph.junctions[m.j].ports.some((p) => p.road === other))
      if (!match) throw new Error(`Disconnected signature ride in ${w.def.id} between ${road} and ${other}`)
      return match.s
    }
    const station = (road: string, end: End) =>
      end === 'start' ? 0 : end === 'end' ? graph.total(road) : Math.round(end / STEP_M) * STEP_M
    legs = spec.roads.map((road, i, all) => ({
      road,
      s0: i === 0 ? station(road, spec.from) : port(road, all[i - 1]),
      s1: i === all.length - 1 ? station(road, spec.to) : port(road, all[i + 1]),
    }))
    cache.set(w, legs)
  }
  return legs.map((l) => ({ ...l }))
}
