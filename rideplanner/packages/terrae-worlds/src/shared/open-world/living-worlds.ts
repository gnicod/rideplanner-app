import { trackAt, tangentAt } from '@terrae/engine/simulation'
import { signature, signatureLegs, type Monument } from './signature-routes'
import { WorldGraph } from './world-graph'
import type { CompiledWorld } from './world-map'
import { isCrossing, passes } from './worlds/crossings'
import { revermontSite } from './worlds/revermont'

// Signature scene, local outings, road experience, rare encounter, festival colours.
// Waterfalls belong to fixed landmarks with a rock face and a receiving pool.
// Positions belong to roads. The weekly programme can change without moving a stamp.
export const programmes = {
  catalunya: ['castellers', ['regatta', 'wine', 'gulls', 'cafe'], 'arcade', 'whale', '#f13732', '#ffd924'],
  ardennes: ['vintage', ['cafe', 'orchard', 'sheep', 'falcons'], 'woods', 'migration', '#f7be31', '#d03c27'],
  jura: ['dairy', ['cheese', 'falcons', 'orchard', 'hay'], 'woods', 'migration', '#e13e32', '#f3d9a1'],
  alps: ['gliders', ['dairy', 'goats', 'cheese', 'falcons'], 'ice', 'migration', '#da3e33', '#58c5fd'],
  dales: ['sheepdogs', ['hay', 'orchard', 'sheep', 'tea'], 'rail', 'steam', '#0b918a', '#ffd769'],
  outback: ['horses', ['dust', 'falcons', 'camp', 'kites'], 'canyon', 'eclipse', '#d33a2b', '#ffd443'],
  canaries: ['crater', ['surf', 'gulls', 'fruit', 'gliders'], 'lava', 'whale', '#fd6f26', '#42bcfd'],
  provence: ['lavender', ['wine', 'bees', 'orchard', 'boules'], 'arcade', 'balloons', '#9e67e0', '#ffd03c'],
  japan: ['sakura', ['carp', 'tea', 'cranes', 'market'], 'bamboo', 'pagoda', '#f8718f', '#ffd7e5'],
  dolomites: ['paragliders', ['cheese', 'goats', 'cafe', 'falcons'], 'gallery', 'eclipse', '#fd4a34', '#f6c344'],
  atlantic: ['tallShips', ['surf', 'gulls', 'fish', 'regatta'], 'reef', 'whale', '#2383bb', '#ff7542'],
  pyrenees: ['transhumance', ['goats', 'hay', 'falcons', 'cheese'], 'songbirds', 'migration', '#f8c23c', '#d43838'],
  cappadocia: ['balloons', ['camp', 'horses', 'tea', 'kites'], 'canyon', 'eclipse', '#ea4431', '#ffac19'],
  norway: ['cruise', ['songbirds', 'fish', 'gulls', 'goats'], 'falcons', 'whale', '#db354a', '#369ddd'],
  iceland: ['geyser', ['horses', 'gulls', 'camp', 'sheep'], 'lava', 'crater', '#31c2dc', '#f75b38'],
  tuscany: ['vintage', ['wine', 'cafe', 'orchard', 'hay'], 'arcade', 'balloons', '#b32439', '#ffc150'],
  rockies: ['bear', ['falcons', 'fish', 'camp', 'songbirds'], 'woods', 'migration', '#af2921', '#ffd262'],
  utah: ['dust', ['horses', 'falcons', 'camp', 'gliders'], 'canyon', 'eclipse', '#fd7533', '#1bc5ca'],
  asturias: ['cider', ['orchard', 'dairy', 'surf', 'falcons'], 'goats', 'migration', '#3fb55f', '#ffd531'],
  china: ['dragon', ['lanterns', 'tea', 'cranes', 'market'], 'bamboo', 'pagoda', '#ed251c', '#ffbe27'],
  mexico: ['calavera', ['fruit', 'marigolds', 'kites', 'market'], 'arcade', 'monarchs', '#f13585', '#ff9726'],
  peru: ['sunDance', ['llamas', 'fruit', 'falcons', 'market'], 'rope', 'migration', '#ed4537', '#ffd132'],
  bali: ['kites', ['fruit', 'rice', 'lanterns', 'surf'], 'bamboo', 'pagoda', '#fe5033', '#ffd82c'],
  patagonia: ['condors', ['horses', 'llamas', 'camp', 'gliders'], 'ice', 'migration', '#47baff', '#ffd432'],
  newzealand: ['shearing', ['sheepdogs', 'surf', 'orchard', 'gliders'], 'woods', 'migration', '#22b589', '#ffdd4a'],
  lapland: ['sled', ['reindeer', 'camp', 'fish', 'cranes'], 'ice', 'migration', '#388ef6', '#f64938'],
  jordan: ['caravan', ['camp', 'falcons', 'tea', 'dust'], 'canyon', 'eclipse', '#bd4432', '#ffd76b'],
  egypt: ['sunrise', ['regatta', 'caravan', 'market', 'falcons'], 'arcade', 'eclipse', '#ffb520', '#2aa8c2'],
  sweden: ['midsummer', ['cranes', 'berries', 'orchard', 'regatta'], 'woods', 'migration', '#148dcb', '#ffcd32'],
  scotland: ['steam', ['sheep', 'falcons', 'fish', 'dairy'], 'rail', 'migration', '#185995', '#d665af'],
  vietnam: ['floating', ['rice', 'buffalo', 'fruit', 'cranes'], 'bamboo', 'pagoda', '#eb4131', '#ffca23'],
  nepal: ['yak', ['tea', 'falcons', 'market', 'goats'], 'rope', 'pagoda', '#2469c3', '#f63c2b'],
  greece: ['regatta', ['fish', 'gulls', 'cafe', 'orchard'], 'reef', 'whale', '#087bdd', '#fcfcf6'],
  cape: ['penguins', ['wine', 'surf', 'gliders', 'gulls'], 'reef', 'whale', '#16af99', '#ffb82e'],
  rio: ['carnival', ['volley', 'gliders', 'surf', 'fruit'], 'woods', 'monarchs', '#08b888', '#ffdc25'],
  ardennaise: ['falcons', ['songbirds', 'sheep', 'dairy', 'orchard'], 'woods', 'migration', '#da3836', '#ffd870'],
  flandrienne: ['vintage', ['hay', 'market', 'cafe', 'horses'], 'arcade', 'balloons', '#ecb700', '#232328'],
} as const

export type LivingRegion = keyof typeof programmes
type Programme = (typeof programmes)[LivingRegion]
export type Encounter = Programme[0 | 2 | 3] | Programme[1][number] | 'play' | 'cafe' | 'dog' | 'songbirds'
export interface LivingSite {
  passage?: boolean
  detail?: boolean
  haven?: boolean
  monument?: Monument
  region: LivingRegion
  kind: Encounter
  scale: 'local' | 'feature' | 'festival' | 'rare'
  road: string
  s: number
  x: number
  y: number
  z: number
  dx: number
  dz: number
  seed: number
}

export function featuredRegions(week: number) {
  const regions = Object.keys(programmes) as LivingRegion[]
  const offset = ((week % regions.length) + regions.length) * 5
  return Array.from({ length: 5 }, (_, i) => regions[(offset + i) % regions.length])
}

function hash(key: string) {
  let n = 17
  for (const c of key) n = Math.imul(n ^ c.charCodeAt(0), 16777619)
  return n >>> 0
}

// A conservative patch of sea around the hull, in map coordinates. Use the
// same test for stamp selection and when fitting the model to the drawn mesh.
export function offshore(p: LivingSite, H: (x: number, z: number) => number, radius: number, limit = 410, level = 0) {
  for (const distance of [21, 34, 52, 79, 115, 157, 205, 273, 344, 410]) {
    if (distance > limit || Math.abs(p.y - level) > distance * 0.65 + 10) continue
    for (const side of [-1, 1])
      for (const u of [0, -distance * 0.7, distance * 0.7]) {
        const v = side * distance
        const x = p.x + p.dx * u - p.dz * v,
          z = p.z + p.dz * u + p.dx * v
        if (H(x, z) > level - 1.6) continue
        let clear = true
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4
          if (H(x + Math.cos(a) * (radius + 5), z + Math.sin(a) * (radius + 5)) > level - 1) {
            clear = false
            break
          }
        }
        if (clear) return { x, z, y: level - p.y }
      }
  }
  return null
}

// Rotate the headline with two different regional scenes along long roads.
// The featured ride still gets its advertised festival before the first fork.
const outings: Record<LivingRegion, [Encounter, Encounter]> = {
  catalunya: ['regatta', 'wine'],
  ardennes: ['cider', 'dairy'],
  jura: ['cheese', 'gliders'],
  alps: ['transhumance', 'goats'],
  dales: ['dairy', 'shearing'],
  outback: ['dust', 'camp'],
  canaries: ['gliders', 'surf'],
  provence: ['wine', 'orchard'],
  japan: ['carp', 'lanterns'],
  dolomites: ['transhumance', 'gliders'],
  atlantic: ['surf', 'regatta'],
  pyrenees: ['paragliders', 'horses'],
  cappadocia: ['horses', 'camp'],
  norway: ['fish', 'falcons'],
  iceland: ['horses', 'sheep'],
  tuscany: ['wine', 'orchard'],
  rockies: ['goats', 'horses'],
  utah: ['horses', 'gliders'],
  asturias: ['surf', 'dairy'],
  china: ['lanterns', 'market'],
  mexico: ['marigolds', 'kites'],
  peru: ['llamas', 'market'],
  bali: ['lanterns', 'surf'],
  patagonia: ['horses', 'gliders'],
  newzealand: ['sheepdogs', 'surf'],
  lapland: ['reindeer', 'camp'],
  jordan: ['dust', 'camp'],
  egypt: ['caravan', 'regatta'],
  sweden: ['regatta', 'berries'],
  scotland: ['sheepdogs', 'dairy'],
  vietnam: ['rice', 'buffalo'],
  nepal: ['market', 'goats'],
  greece: ['fish', 'cafe'],
  cape: ['surf', 'wine'],
  rio: ['gliders', 'volley'],
  ardennaise: ['sheepdogs', 'cheese'],
  flandrienne: ['dairy', 'orchard'],
}
const life = ['play', 'cafe', 'dog', 'songbirds'] as const

export function livingPlan(w: CompiledWorld, week: number) {
  const id = w.def.id
  const featured = featuredRegions(week)
  const regions = isCrossing(id) ? passes[id] : null
  const sites: LivingSite[] = []
  const rareSites: LivingSite[] = []
  const rotation = new Set<LivingSite>()
  if (!regions && !Object.hasOwn(programmes, id)) return sites
  const graph = new WorldGraph(w)
  // Keep existing passport encounters in place. Only the return from
  // Salins splits an original Jura road, at the end of Vignoble.
  const turns = id === 'jura' ? (graph.marks.get('vignoble') ?? []).slice(-1) : graph.marks.get('highroad') ?? []
  const extension = (road: string) => road === 'highroad' || w.roads.get(road)?.def.extension
  const originalMarks = (road: string) => {
    const marks = graph.marks.get(road) ?? []
    return !turns.length || extension(road) ? marks : marks.filter(m => !turns.some(t => m.j === t.j))
  }
  const first = w.def.roads[0].id
  for (const [road, { track }] of w.roads) {
    const marks = originalMarks(road)
    const edges = [0, ...marks.map((m) => m.s).filter((s) => s > 0 && s < track.total), track.total]
    const entry = marks.find((m) => m.s >= 240 && m.s < track.total)?.s
    const key = hash(id + '/' + road)
    let i = 0
    // Midpoints bound the distance across forks in either direction. A short
    // connector still gets its own view. Never depend on the chosen itinerary.
    for (let j = 1; j < edges.length; j++) {
      const length = edges[j] - edges[j - 1]
      const count = Math.max(1, Math.ceil(length / 450))
      for (let k = 0; k < count; k++, i++) {
        const stepM = length / count
        const approach = road === first && entry === edges[j]
        // Leave time to see the festival before the first turn. Spread the
        // change back along the approach so the earlier gaps stay small too.
        const shift = approach
          ? Math.max(0, Math.min(stepM * 0.5 - 129, count === 1 ? 260 - stepM * 0.5 : (count - 1) * (490 - stepM)))
          : 0
        const s = edges[j - 1] + stepM * (k + 0.5) + shift * (count === 1 ? 1 : k / (count - 1))
        const region = (regions ? regions[s < track.total / 2 ? 0 : 1] : id) as LivingRegion
        const [signature, local, roadShow] = programmes[region]
        const seed = hash(road + region + i)
        const launch = road === first && (entry ? edges[j] === entry && k === count - 1 : i === 0)
        const major = launch || i % 10 === 0 || (featured.includes(region) && i % 10 === 5)
        const scale = major ? 'festival' : i % 2 && k > 0 && k < count - 1 ? 'local' : 'feature'
        const step = key + Math.floor(i / 2)
        const recent = (kind: Encounter) =>
          (i > 0 && sites.at(-1)?.kind === kind) || (i > 1 && sites.at(-2)?.kind === kind)
        let kind: Encounter
        if (launch || (major && i % 10 === 5)) {
          kind = signature
        } else if (major) {
          const order = [signature, ...outings[region]]
          const turn = (Math.floor(i / 10) + key + week) % order.length
          kind = order[turn]
          // Avoid repeating the first scene just around the bend.
          if ((road === first && entry && Math.abs(entry - s) < 3000 && kind === signature) || recent(kind)) {
            kind = outings[region].find((o) => o !== signature && !recent(o)) ?? order[(turn + 1) % order.length]
          }
        } else if (i % 10 === 4) {
          kind = roadShow
        } else {
          const choices = scale === 'local' && step % 3 === 0 ? life : local
          const index = (step + (i % 2) * 2 + week) % choices.length
          kind = choices[index]
          for (let offset = 1; offset < choices.length && (recent(kind) || kind === roadShow); offset++)
            kind = choices[(index + offset) % choices.length]
        }
        const [dx, dz] = tangentAt(track, s)
        const site: LivingSite = { region, kind, scale, road, s, dx, dz, seed, ...trackAt(track, s) }
        // Alternate the long passage and the smaller regional sight. Keep
        // both positions independent of the programme and its week.
        if (i % 20 === 4 && !major && length / count > 175) site.passage = true
        if (i % 10 === 5 && !launch) rotation.add(site)
        sites.push(site)
        if (!extension(road) && !major && i % 10 !== 5 && i % 10 !== 4) rareSites.push(site)
      }
    }
  }
  // One fixed discovery on a quieter road. The passport can reconstruct a
  // visit from the same real, ridden intervals even after a programme change.
  const candidates = rareSites.filter((p) => p.scale === 'feature')
  let rare = candidates[hash(id) % candidates.length]
  if (rare && programmes[rare.region][3] === 'whale') {
    // Whales need open water. Search all smaller sites, keeping the launch
    // and the other headline events intact. This choice is week independent.
    const coast = rareSites.filter((p) => p.s > 240 && p.y < 115)
    rare =
      coast.find((p) => offshore(p, w.heightAt, 14, 205)) ?? coast.find((p) => offshore(p, w.heightAt, 14, 410)) ?? rare
  }
  if (rare) {
    rare.scale = 'rare'
    rare.kind = programmes[rare.region][3]
  }
  // Fill each arm independently. Never renumber existing landmarks, the
  // weekly rotation or a rider's rare stamp when adding roadside details.
  const dense: LivingSite[] = []
  let index = 0
  for (const [road, { track }] of w.roads) {
    const marks = originalMarks(road)
    const edges = [0, ...marks.map((m) => m.s).filter((s) => s > 0 && s < track.total), track.total]
    const insert = (s: number) => {
      const region = (regions ? regions[s < track.total / 2 ? 0 : 1] : id) as LivingRegion
      const seed = hash(region + '/' + road + '/' + Math.round(s))
      const [dx, dz] = tangentAt(track, s)
      const kind = programmes[region][1][(seed + week) % 4]
      dense.push({ region, kind, seed, scale: 'local', detail: true, road, s, dx, dz, ...trackAt(track, s) })
    }
    for (let j = 1; j < edges.length; j++) {
      const a = edges[j - 1],
        b = edges[j]
      const start = dense.length
      let prev = a
      while (index < sites.length && sites[index].road === road && sites[index].s < b) {
        const p = sites[index++]
        if (p.s - prev > (prev === a ? 125 : 250)) insert(prev + Math.min(prev === a ? 125 : 250, (p.s - prev) / 2))
        dense.push(p)
        prev = p.s
      }
      if (b - prev > 125) insert(b - Math.min(125, (b - prev) / 2))
      // At a turn the last and first approaches add together. Keep each
      // within half the 5 km allowance, including on short connecting arms.
      const arm = dense.slice(start)
      for (const end of [a, b]) {
        const near = arm.filter((p) => Math.abs(p.s - end) <= 2500)
        // The same slots must be free for a permanent landmark each week.
        if (near.some((p) => p.passage || p.scale === 'rare' || (p.scale === 'festival' && !rotation.has(p)))) continue
        const score = (p: LivingSite) =>
          Math.abs(Math.abs(p.s - end) - Math.min(1900, (b - a) / 2)) + (p.detail ? 350 : 0)
        const show = near.sort((p, q) => score(p) - score(q))[0]
        if (!show) continue
        show.scale = 'festival'
        show.detail = false
        show.kind = programmes[show.region][0]
      }
    }
  }
  // One fixed side trip. Use the existing quiet lane so that rides,
  // trainer profiles and saved road intervals keep their original meaning.
  const preferred = ['secret', 'hidden', 'spur', 'link', 'cap', 'pass']
  for (const road of [...preferred, ...w.roads.keys()]) {
    const onLane = dense.filter(
      (p) => p.road === road && p.detail && p.s > 160 && p.s < w.roads.get(road)!.track.total - 160,
    )
    if (!onLane.length) continue
    const haven = onLane[Math.floor(onLane.length * 0.59)]
    haven.haven = true
    haven.detail = false
    haven.kind = 'lanterns'
    haven.scale = 'feature'
    break
  }
  const spec = signature(id)
  if (spec) {
    // Reuse a quiet slot, leaving stamps, weekly events and passages intact.
    const legs = signatureLegs(w)
    const place = (road: string, station: number, monument: Monument) => {
      const leg = legs.find((l) => l.road === road)!
      const site = dense
        .filter(
          (p) =>
            p.road === road &&
            !rotation.has(p) &&
            !p.haven &&
            !p.monument &&
            !p.passage &&
            p.scale !== 'festival' &&
            p.scale !== 'rare' &&
            p.s > Math.min(leg.s0, leg.s1) + 120 &&
            p.s < Math.max(leg.s0, leg.s1) - 120,
        )
        .sort((a, b) => Math.abs(a.s - station) - Math.abs(b.s - station))[0]
      if (site) {
        site.monument = monument
        site.detail = false
        site.scale = 'feature'
      }
    }
    place(spec.road, spec.station, spec.monument)
    if (id === 'norway') place('shore', 6869, 'falls')
    if (id === 'mexico') place('hidden', 2354, 'temple')
  }
  for (const turn of turns) {
    for (const port of graph.junctions[turn.j].ports) {
      if (extension(port.road)) continue
      const road = port.road
      const track = w.roads.get(road)!.track
      const marks = graph.marks.get(road)!
      const index = marks.findIndex(m => m.j === turn.j)
      for (const dir of [-1, 1]) {
        const end = marks[index + dir]?.s ?? (dir < 0 ? 0 : track.total)
        const arm = dense.filter(p => p.road === road && (p.s-port.s)*dir > 0 && (end-p.s)*dir > 0)
        if (dir < 0) arm.reverse()
        if (!arm[0] || Math.abs(arm[0].s - port.s) > 125) {
          const s = port.s + dir * 100
          const seed = hash(id + '/turn/' + s)
          const [dx,dz] = tangentAt(track,s)
          const region = id as LivingRegion
          const marker: LivingSite = {road,s,region,seed,kind:programmes[region][1][seed%4],scale:'feature',dx,dz,...trackAt(track,s)}
          const at = dense.findIndex(p => p.road === road && p.s > s)
          dense.splice(at,0,marker)
          arm.unshift(marker)
        }
        const nearest = arm[0]
        if (nearest.scale === 'local') nearest.scale = 'feature'
        if (!arm.some(p => Math.abs(p.s-port.s)<=2500 && (p.scale==='rare'||p.scale==='festival'||p.passage))) {
          const show = arm.find(p=> !p.haven && !p.monument && Math.abs(p.s-port.s)<2500)
          if (show) {
            show.scale='festival'
            show.detail=false
            show.kind=programmes[show.region][0]
          }
        }
      }
    }
  }
  // Valley and coastal programmes sometimes include a fishing or surf
  // scene. Keep those on the original roads below the pass.
  if (turns.length) for (const p of dense) {
    if (p.road !== 'highroad') continue
    if (p.kind === 'surf' || p.kind === 'fish') p.kind = p.seed % 2 ? 'falcons' : 'goats'
    if (p.kind === 'orchard' || p.kind === 'fruit') p.kind = p.region === 'peru' ? 'llamas' : 'dairy'
  }
  // The villages have their own activity and the lookout is a launch
  // site. Keep the weekly herds and festival props outside those scenes.
  if (id === 'jura') return dense.filter(p => {
    const site = revermontSite(p.x, p.z)
    if (!site) return true
    if (site !== 'poupet' || Math.abs(p.x + 6100) > 85) return false
    p.kind = 'paragliders'
    p.detail = false
    p.scale = 'feature'
    return true
  })
  return dense
}
