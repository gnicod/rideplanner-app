import type { CompiledWorld } from '../shared/open-world/world-map'
import { WorldGraph } from '../shared/open-world/world-graph'
import type { HorizonId } from '../shared/open-world/worlds/horizons'
import type { Latitude } from '../shared/open-world/worlds/latitudes'
import type { LandmarkStamp } from '../shared/open-world/landmark-stamps'
import { trackAt } from '@terrae/engine/simulation'
import { seeded } from '@terrae/engine/scene-kit'
import type { Sight } from './sight-plan'

// Scenes in the lowlands, on the climbs and along the high traverse.
// The map pins and hidden destination interrupt the sequence at their exact station.
const chapters = {
  vietnam: [
    ['stilts','terraces','market','karst','orchard','pagoda','rice','falls'],
    ['rice','market','falls','karst','stupa','stilts','terraces','tram'],
    ['pagoda','karst','forest','lookout','stilts','market','terraces','falls'],
  ],
  nepal: [
    ['chorten','village','falls','gompa','skybridge','market','forest','flags'],
    ['flags','chorten','gompa','tram','falls','market','village','skybridge'],
    ['summit','gompa','flags','chorten','stones','skybridge','forest','tram'],
  ],
  greece: [
    ['dome','olive','market','sails','temple','village','orchard','wharf'],
    ['temple','sails','market','olive','dome','forest','ruins','village'],
    ['summit','ruins','olive','sails','village','temple','dome','lookout'],
  ],
  cape: [
    ['penguins','estate','beacon','vineyard','market','tableland','orchard','wharf'],
    ['estate','tableland','vineyard','tram','forest','village','falls','market'],
    ['summit','tableland','tram','vineyard','forest','stones','estate','lookout'],
  ],
  rio: [
    ['cable','steps','market','beach','forest','village','orchard','wharf'],
    ['village','tram','steps','falls','orchard','market','forest','temple'],
    ['forest','tram','summit','lookout','village','waterfall','steps','market'],
  ],
  lapland: [
    ['cabins','antlers','ice','lavvu','birches','igloos','sled','forest'],
    ['lavvu','forest','antlers','sled','cabins','ice','cairns','igloos'],
    ['ice','cairns','antlers','lavvu','forest','observatory','stones','cabins'],
  ],
  jordan: [
    ['camp','oasis','towers','bazaar','siq','rockbow','orchard','columns'],
    ['siq','camp','columns','terraces','rockbow','towers','oasis','ruins'],
    ['rockbow','towers','siq','observatory','camp','terraces','columns','bazaar'],
  ],
  egypt: [
    ['village','oasis','market','columns','obelisk','orchard','pylons','camp'],
    ['pylons','sphinx','dunes','columns','oasis','bazaar','obelisk','ruins'],
    ['ruins','obelisk','camp','tombs','observatory','dunes','columns','village'],
  ],
  sweden: [
    ['wharf','birches','boathouses','sails','wreath','orchard','market','beacon'],
    ['birches','dale','sails','stones','forest','market','wreath','pasture'],
    ['forest','sails','pasture','dale','lookout','orchard','stones','birches'],
  ],
  scotland: [
    ['crofts','highland','viaduct','heather','ruins','stones','beacon','pasture'],
    ['viaduct','highland','heather','forest','broch','crofts','falls','stones'],
    ['cairns','broch','heather','falls','stones','ruins','highland','crofts'],
  ],
} as const
const secrets = { vietnam:'pagoda', nepal:'gompa', greece:'ruins', cape:'penguins', rio:'steps', lapland:'iceChapel', jordan:'treasury', egypt:'sanctuary', sweden:'millValley', scotland:'broch' } as const
export type LatitudeScene = typeof chapters[Latitude | HorizonId][number][number] | typeof secrets[Latitude | HorizonId] | LandmarkStamp

export function latitudePlan(w: CompiledWorld, id: Latitude | HorizonId): Sight[] {
  const graph = new WorldGraph(w)
  const sites: Sight[] = []
  const pins = w.def.stops.filter(p=>p.stamp || p.secret).map(p=>({
    ...graph.nearest(p.x,p.z), scene:p.stamp ?? secrets[id],
  }))
  for (const [road, segment] of w.roads) {
    const marks = graph.marks.get(road)!
    const random = seeded(Math.round(segment.track.total * 41))
    const page = chapters[id]
    let index = Math.floor(random()*8)
    function add(s: number, scene?: LatitudeScene) {
      const {x,z} = trackAt(segment.track,s)
      const sequence = page[z > -800 ? 0 : z > -7450 ? 1 : 2]
      if (!scene && sites.at(-1)?.scene===sequence[index % sequence.length]) index++
      const entry = scene ?? sequence[index % sequence.length]
      // Vary the second half of a long ride. Never repeat the last scene.
      if (index >= 8 && !scene) index += Math.floor(random()*3)
      index++
      sites.push({kind:'latitude', road:road as Sight['road'], s,x,z, scene:entry,
        feature:entry==='tram' || entry==='cable' ? 'tram' : undefined,
        seed:Math.floor(random()*1e8), side:random()>.5 ? 1 : -1})
    }
    for (let j=1;j<marks.length;j++) {
      const a=marks[j-1].s, b=marks[j].s
      const stops: {s:number,scene:LatitudeScene}[]=pins.filter(p=>p.road===road && p.s>a && p.s<b)
      if (road==='south' && j===1) stops.push({s:b-119,scene:page[0][0]})
      let prev=a
      // Junctions take half an interval, so a change of road still leaves
      // less than a kilometre between scenes, in either riding direction.
      function fill(to:number, end:boolean) {
        const first=prev===a ? .5 : 1
        const extra=first-(end ? .5 : 0)
        const n=Math.max(0,Math.ceil((to-prev)/722-extra))
        for(let i=0;i<n;i++) add(prev+(i+first)*(to-prev)/(n+extra)+(random()-.5)*53)
      }
      for(const pin of stops.sort((l,r)=>l.s-r.s)) {
        fill(pin.s,false)
        add(pin.s,pin.scene)
        prev=pin.s
      }
      fill(b,true)
    }
  }
  return sites
}
