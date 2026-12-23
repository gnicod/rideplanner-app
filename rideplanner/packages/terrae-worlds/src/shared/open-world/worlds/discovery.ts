import type { WorldDef } from '../world-map'

type Point = [number, number]

export function addDiscovery(world: WorldDef, name: string, pts: Point[], reverse = false) {
  world.roads.push({ id:'link', name, pts, half:2.65, unmarked:true, maxGrade:.093 })
  const legs = [{road:'south',from:'grove',to:'pass'},{road:'pass',from:'start',to:'link'},
    {road:'link',from:'end',to:'start'},{road:'grove',from:'link',to:'start'}]
  if (reverse) {
    // Start on the lakeside even when water belongs on the rider's left.
    legs.push(legs.shift()!)
    legs.reverse().forEach(l => { [l.from,l.to] = [l.to,l.from] })
  }
  world.routes.splice(1,0,{id:'discovery',name,legs})
}
