import { crossingPlan } from './crossing-kit'
import { isCrossing } from '../shared/open-world/worlds/crossings'
import { isHorizon } from '../shared/open-world/worlds/horizons'
import { isLatitude } from '../shared/open-world/worlds/latitudes'
import { latitudePlan, type LatitudeScene } from './latitude-plan'
import { isSouthern, type SouthernRegion } from '../shared/open-world/worlds/southern'
import { farSequences, inlandFeature, sequences, type JourneyFeature } from './journey-kit'
import { districtStation } from '../shared/open-world/worlds/districts'
import { WorldGraph } from '../shared/open-world/world-graph'
import type { CompiledWorld } from '../shared/open-world/world-map'
import { trackAt } from '@terrae/engine/simulation'
import { seeded } from '@terrae/engine/scene-kit'

// In riding order around the perimeter, then up each cross-country road.
// 'vista' protects a hand-placed scene (the lake, aqueduct, arches, etc.).
// Keep the climbs different from the coastal road even on the way back.
const itineraries = {
  china: {
    south: ['orchard','pagoda','terraces', 'vista','village','cliffs','temple','orchard', 'gate','terraces','pagoda','ridge','market', 'cliffs','village','bamboo','temple'],
    east: ['ridge','gate','orchard','temple','bamboo','village','cliffs','pagoda'],
    north: ['market','terraces','bamboo','pagoda','cliffs','gate','orchard','temple','ridge','terraces','village','bamboo','gate','cliffs','pagoda','orchard'],
    west: ['temple','ridge','market','terraces','gate','village','orchard','cliffs'],
    grove: ['terraces','market','pagoda','ridge','bamboo','temple','cliffs','orchard','gate'],
    pass: ['orchard','village','cliffs','pagoda','terraces','temple','bamboo','gate','ridge','market','cliffs','pagoda','temple'],
    spur: ['gate','terraces','village','ridge','orchard','cliffs','temple','bamboo','pagoda'],
  },
  norway: {
    south: ['beacon','wharf','falls', 'vista','stave','cliffs','vista','wharf', 'falls','beacon','pasture','stave', 'cliffs','cottages','wharf','beacon'],
    east: ['falls','pine','cottages','stones','stave','cliffs','pasture','ridge','falls'],
    north: ['stones','ridge','pasture','stave','pine','falls','cliffs','cottages','ridge','stones','falls','pasture','pine','stave','cliffs'],
    west: ['pine','stave','ridge','pasture','stones','falls','cottages','beacon'],
    grove: ['stave','stones','cliffs','falls','pasture','pine','ridge','cottages','falls'],
    pass: ['cottages','falls','pine','cliffs','stave','ridge','stones','pasture','falls','cliffs','pine','stave','ridge','stones','falls'],
    spur: ['cliffs','stave','falls','pasture','cottages','stones','pine','ridge'],
  },
  iceland: {
    south: ['turf','beacon','basalt', 'vista','chapel','lava','vista','falls', 'stones','basalt','pasture','springs','turf','beacon','cliffs', 'lava','chapel','falls'],
    east: ['beacon','turf','basalt','springs','cliffs','pasture','chapel'],
    north: ['stones','basalt','turf','lava','springs','falls','chapel','pasture','cliffs','stones','turf','basalt','falls','lava'],
    west: ['springs','stones','chapel','pasture','lava','falls','basalt'],
    grove: ['falls','turf','pasture','basalt','stones','chapel','cliffs','springs','lava','falls'],
    pass: ['turf','springs','basalt','chapel','falls','stones','lava','cliffs','springs','basalt'],
    spur: ['pasture','chapel','cliffs','springs','falls','turf','stones','basalt','lava'],
  },
  tuscany: {
    south: ['vines','mill','abbey','olives', 'vista','hay','vista','borgo', 'vines','castle','poppies','mill','abbey','olives', 'hay','borgo','poppies','vines'],
    east: ['castle','olives','mill','poppies','abbey','vines','hay','borgo','olives'],
    north: ['abbey','pine','borgo','hay','mill','vines','castle','olives','poppies','borgo','vines','abbey','hay','pine','mill'],
    west: ['poppies','castle','vines','olives','abbey','hay','borgo','mill'],
    grove: ['olives','borgo','hay','castle','mill','poppies','vines','abbey'],
    pass: ['vines','mill','borgo','poppies','abbey','pine','castle','olives','borgo'],
    spur: ['mill','hay','vines','abbey','olives','castle','poppies','borgo'],
  },
  rockies: {
    south: ['pine','trestle','lodge', 'vista','lookout','falls','vista','cut', 'trestle','lodge','pine','lookout','falls', 'ridge','cut','trestle'],
    east: ['lodge','lookout','gold','falls','ridge','cut','trestle','pine'],
    north: ['falls','gold','trestle','ridge','lookout','cut','lodge','pine','falls','lookout','ridge','gold','lodge','cut','trestle'],
    west: ['ridge','lodge','gold','lookout','cut','pine','falls','trestle'],
    grove: ['cut','trestle','pine','falls','lodge','gold','ridge','lookout','cut'],
    pass: ['lookout','gold','trestle','falls','cut','lodge','ridge','pine','lookout'],
    spur: ['pine','lodge','ridge','gold','trestle','cut','lookout','falls','gold'],
  },
  utah: {
    south: ['hoodoo','ranch','mesa','balanced', 'vista','observatory','wash','vista','ranch', 'arch','hoodoos','mesa','observatory','balanced','wash', 'ranch','cut','arch','mesa','hoodoo'],
    east: ['wash','observatory','cut','hoodoos','ranch','balanced','mesa'],
    north: ['arch','wash','mesa','ranch','hoodoo','balanced','cut','observatory','arch','wash','hoodoos','ranch','mesa','balanced','cut'],
    west: ['hoodoos','observatory','ranch','arch','wash','mesa'],
    grove: ['ranch','mesa','balanced','wash','hoodoo','cut','arch','observatory','mesa','hoodoos'],
    pass: ['cut','balanced','observatory','hoodoos','wash','arch','ranch','mesa','balanced'],
    spur: ['hoodoo','wash','arch','cut','mesa','balanced','ranch','observatory'],
  },
  asturias: {
    south: ['pasture','bridge','hillside', 'vista','falls','hermitage','pasture','cut', 'bridge','dairy','hillside','falls','pasture', 'cut','hermitage','dairy','bridge'],
    east: ['falls','dairy','cut','hermitage','hillside','pasture','bridge','ridge'],
    north: ['dairy','hillside','ridge','pasture','falls','cut','hermitage','bridge','dairy','falls','ridge','pasture','cut','bridge','hermitage'],
    west: ['ridge','hermitage','hillside','dairy','cut','falls','bridge','pasture'],
    grove: ['hermitage','cut','dairy','hillside','bridge','pasture','ridge','falls','cut'],
    pass: ['pasture','bridge','dairy','falls','cut','hermitage','ridge','hillside','pasture','falls','bridge','cut','hermitage'],
    spur: ['bridge','hillside','pasture','falls','hermitage','cut','ridge','bridge','dairy','hillside'],
  },
  mexico: {
    south: ['plaza','distillery','agaves', 'vista','terraces','ruins','fiesta','orchard', 'distillery','agaves','ruins','market', 'fiesta','ridge','plaza','distillery'],
    east: ['market','agaves','terraces','plaza','ruins','orchard','distillery','ridge'],
    north: ['fiesta','orchard','ruins','agaves','market','ridge','distillery','plaza','terraces','fiesta','ruins','orchard','market','agaves','distillery'],
    west: ['orchard','ruins','market','distillery','terraces','ridge','agaves','plaza'],
    grove: ['agaves','distillery','fiesta','ruins','orchard','plaza','market','terraces','ridge'],
    pass: ['plaza','terraces','distillery','agaves','market','ruins','ridge','terraces','fiesta','orchard','agaves','ruins'],
    spur: ['distillery','market','orchard','fiesta','agaves','ridge','ruins','plaza','terraces'],
  },
} as const

// The shore is settled and the summit is exposed. Plan each climb in its
// own order. A turn at the saddle should bring a change of scenery.
const upland = {
  china: {
    shore: ['orchard','gate','terraces','market','bamboo','village','gate','orchard','pagoda','terraces','lanterns','bamboo'],
    skyline: ['gate','terraces','cliffs','orchard','village','bamboo','pagoda','ridge','terraces','temple','cliffs','bamboo','ridge','gate','pagoda'],
    switchbacks: ['orchard','gate','market','terraces','cliffs','temple','orchard','bamboo','lanterns','pagoda','cliffs','ridge','gate','temple','terraces','bamboo'],
    balcony: ['pagoda','cliffs','gate','bamboo','terraces','ridge','temple','bamboo','village','orchard'],
    hidden: ['bamboo','gate','village','market','pagoda','orchard','terraces','temple'],
  },
  norway: {
    shore: ['beacon','pine','pasture','wharf','stones','cottages','stave','cliffs','wharf','pine'],
    skyline: ['wharf','stave','cliffs','pasture','falls','pine','stones','ridge','cottages','cut','falls','cliffs'],
    switchbacks: ['pine','stave','cottages','pasture','falls','ridge','cut','stones','pine','cliffs','stave','falls','stones'],
    balcony: ['stones','falls','pine','ridge','cliffs','cut','stave','stones','ridge'],
    hidden: ['pasture','cottages','stave','pine','beacon','wharf','stones','falls'],
  },
  rockies: {
    shore: ['gold','lookout','pine','lodge','trestle','falls','gold','ridge','lodge','cut'],
    skyline: ['lodge','gold','trestle','falls','pine','cut','lookout','ridge','gold','falls','cliffs','pine'],
    switchbacks: ['gold','cut','pine','lodge','trestle','lookout','falls','pine','ridge','cut','gold','cliffs','lookout'],
    balcony: ['lookout','pine','falls','ridge','cut','lodge','gold','cliffs'],
    hidden: ['pine','lodge','gold','falls','cut','lookout','ridge','trestle'],
  },
  iceland: {
    shore: ['basalt','pasture','turf','springs','beacon','stones','lava','falls','chapel','cliffs'],
    skyline: ['chapel','springs','pasture','falls','basalt','lava','turf','stones','cliffs','springs','lava','falls'],
    switchbacks: ['turf','pasture','springs','chapel','stones','lava','basalt','falls','cliffs','springs'],
    balcony: ['basalt','lava','cliffs','stones','springs','falls','ridge'],
    hidden: ['turf','springs','stones','basalt','chapel','lava','pasture','falls'],
  },
  tuscany: {
    shore: ['sunflowers','borgo','olives','mill','vines','abbey','hay','poppies','castle','sunflowers'],
    skyline: ['borgo','olives','abbey','sunflowers','mill','vines','hay','castle','poppies','pine','quarry'],
    switchbacks: ['mill','hay','vines','abbey','borgo','poppies','sunflowers','quarry','olives','pine','castle'],
    balcony: ['castle','olives','quarry','pine','vines','abbey','poppies','mill'],
    hidden: ['sunflowers','mill','abbey','olives','poppies','vines','hay','castle'],
  },
  asturias: {
    shore: ['pasture','hillside','bridge','dairy','falls','hermitage','cut','pasture','ridge'],
    skyline: ['dairy','hillside','bridge','pasture','cut','hermitage','ridge','falls','cliffs','bridge','pasture'],
    switchbacks: ['pasture','dairy','bridge','hillside','hermitage','cut','falls','ridge','cliffs','hermitage','falls'],
    balcony: ['ridge','cut','falls','hillside','bridge','hermitage','pasture','cliffs'],
    hidden: ['hillside','pasture','falls','hermitage','bridge','cut','dairy'],
  },
  utah: {
    shore: ['ranch','wash','hoodoo','mesa','balanced','mine','arch','cut','hoodoos','wash'],
    skyline: ['hoodoo','mesa','ranch','cut','arch','balanced','wash','mine','hoodoos','observatory','mesa','cut'],
    switchbacks: ['ranch','wash','mine','hoodoo','arch','mesa','cut','observatory','balanced','hoodoos','mesa'],
    balcony: ['hoodoos','cut','arch','balanced','mesa','wash','hoodoo','observatory'],
    hidden: ['hoodoo','wash','ranch','mesa','balanced','arch','cut','mine'],
  },
  mexico: {
    shore: ['market','terraces','plaza','orchard','fiesta','agaves','ruins','distillery','jungle','pyramid'],
    skyline: ['plaza','terraces','agaves','fiesta','ruins','orchard','ridge','pyramid','jungle','market','cut','distillery'],
    switchbacks: ['orchard','ruins','plaza','market','distillery','jungle','agaves','pyramid','ridge','cut','fiesta'],
    balcony: ['jungle','ruins','orchard','ridge','pyramid','terraces','agaves','cut'],
    hidden: ['agaves','distillery','plaza','ruins','jungle','market','terraces','fiesta'],
  },
} as const

type Region = keyof typeof itineraries
type DistrictRoad = keyof typeof upland[Region]
type Road = keyof typeof itineraries[Region] | DistrictRoad
export type SightKind = (typeof itineraries[Region] & typeof upland[Region])[Road][number]
  | 'harbour' | 'summit' | 'retreat' | 'crossing' | 'journey' | 'latitude'
export interface Sight {
  kind: SightKind
  road: Road | 'secret' | 'link' | 'highroad'
  feature?: JourneyFeature
  scene?: LatitudeScene
  s: number
  side: number
  seed: number
  x: number
  z: number
}

function hasItinerary(id: string): id is Region {
  return Object.hasOwn(itineraries, id)
}

// The shore approach and the hidden stop have fixed reveals. Split every
// other stretch at junctions, retaining the same sites for a reverse ride.
function planJourney(w: CompiledWorld, id: SouthernRegion): Sight[] {
  const graph = new WorldGraph(w)
  const sights: Sight[] = []
  const order = sequences[id]
  let chapter = 0
  for (const [road, segment] of w.roads) {
    // A later shortcut must not move existing landmarks, bridge cuts or
    // tram spans. Keep the original rhythm and fill the new junction below.
    const allMarks = graph.marks.get(road)!
    const fork = road === 'link' ? undefined : allMarks.find(m =>
      graph.junctions[m.j].ports.some(p => p.road === 'link'))
    const marks = allMarks.filter(m => m !== fork)
    const first = sights.length
    const t = segment.track
    const random = seeded(Math.round(t.total * 31))
    const offset = chapter++ * 3
    let i = offset
    function add(s: number, feature: JourneyFeature) {
      const { x, z } = trackAt(t,s)
      // Save the timber trestles for the railway. Crown Saddle crosses two
      // mountain ravines on the suspension spans shared with Norway.
      const crossing = id === 'newzealand' && road === 'pass' && feature === 'bridge'
      sights.push({ road:road as Sight['road'], s, x, z, kind:crossing ? 'crossing' : 'journey',
        feature:crossing ? undefined : inlandFeature(id,road,s,feature,trackAt(t,s).y-(w.def.waterLevel ?? 0)),
        seed:Math.round(random()*1e8), side:random()<.5 ? -1 : 1 })
    }
    function fill(a:number, b:number) {
      const count = Math.ceil((b-a)/785)
      for (let k=0;k<count;k++) {
        const s=a+(k+.5)*(b-a)/count+(random()-.5)*68
        const late = i-offset >= order.length && (road==='east' || road==='north' || road==='west')
        const sequence = late ? farSequences[id] : order
        add(s,sequence[i++%sequence.length])
      }
    }
    for (let k=1;k<marks.length;k++) {
      const a=marks[k-1].s,b=marks[k].s
      if (road==='south' && k===1) {
        add(111,order[i++])
        fill(360,b-390)
        add(b-145,order[0])
      } else if (road==='secret') {
        const stop=districtStation(segment)
        fill(a,stop-258)
        add(stop,id==='newzealand' ? 'falls' : id==='bali' ? 'temples' : 'portal')
        fill(stop+258,b)
      } else fill(a,b)
    }
    if (fork) {
      const along = sights.splice(first).filter(p => Math.abs(p.s-fork.s)>120)
      sights.push(...along)
      for (const dir of [-1,1]) {
        const next = along.filter(p => (p.s-fork.s)*dir>0)
        const gap = Math.min(...next.map(p => Math.abs(p.s-fork.s)))
        if (gap>460) add(fork.s + dir*Math.min(360,gap/2),'trees')
      }
      sights.push(...sights.splice(first).sort((a,b)=>a.s-b.s))
    }
  }
  return sights
}

// Divide each junction-to-junction leg independently. Even at a turn
// the two half intervals never add up to a kilometre. Jitter is fixed
// by road, so it survives reversing, racing or streaming a tile again.
export function planSights(w: CompiledWorld): Sight[] {
  const id = w.def.id
  if (isCrossing(id)) return crossingPlan(w,id)
  if (isLatitude(id) || isHorizon(id)) return latitudePlan(w,id)
  if (isSouthern(id)) return planJourney(w,id)
  if (!hasItinerary(id)) return []
  const graph = new WorldGraph(w)
  const sights: Sight[] = []
  const list = { ...itineraries[id], ...upland[id], highroad: itineraries[id].grove }
  for (const road of Object.keys(list) as (Road | 'highroad')[]) {
    const segment = w.roads.get(road)
    if (!segment) continue
    const t = segment.track
    const marks = graph.marks.get(road)!
    const order = list[road]
    const random = seeded(Math.round(t.total * 31))
    let next = 0
    const attraction = road === 'shore' ? 'harbour' : road === 'skyline' ? 'summit'
      : road === 'hidden' ? 'retreat' : road === 'balcony' ? 'crossing' : undefined
    const station = districtStation(segment)
    function place(s: number, kind: SightKind) {
      const { x, z } = trackAt(t, s)
      const side = road === 'south' && (id === 'norway' || id === 'rockies') ? -1 : random() < .5 ? 1 : -1
      sights.push({ kind, road, s, side, x, z, seed: Math.round(random() * 1e8) })
    }
    // A junction accounts for half an interval on the next road. A named
    // attraction occupies a whole station, so leave a full interval there.
    function fill(a: number, b: number, anchor?: 'start' | 'end') {
      const extra = anchor ? .5 : 0
      const n = Math.ceil((b - a) / 815 - extra)
      for (let i = 0; i < n; i++) {
        const u = (i + (anchor === 'start' ? 1 : .5)) / (n + extra)
        place(a + (b - a) * u + (random() - .5) * 112, order[next++ % order.length])
      }
    }
    for (let j = 1; j < marks.length; j++) {
      const a = marks[j - 1].s
      const b = marks[j].s
      if (attraction && station > a && station < b) {
        fill(a, station, 'end')
        place(station, attraction)
        fill(station, b, 'start')
      } else fill(a, b)
    }
  }
  return sights
}
