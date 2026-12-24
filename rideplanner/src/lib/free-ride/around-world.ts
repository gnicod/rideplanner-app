import { scopedKey } from '../access'
import { compiledWorld, OPEN_WORLDS, isCrossing, passes, routeLegs } from '../../../packages/terrae-worlds'
import { WorldRide } from './world-ride'

export const CIRCUIT = [
  'sweden',
  'lapland',
  'norway',
  'iceland',
  'rockies',
  'utah',
  'mexico',
  'peru',
  'patagonia',
  'rio',
  'cape',
  'egypt',
  'jordan',
  'cappadocia',
  'nepal',
  'china',
  'japan',
  'vietnam',
  'bali',
  'outback',
  'newzealand',
  'greece',
  'tuscany',
  'dolomites',
  'provence',
  'alps',
  'jura',
  'catalunya',
  'pyrenees',
  'asturias',
  'atlantic',
  'canaries',
  'ardennaise',
  'flandrienne',
  'dales',
  'scotland',
]
export const STOPS = CIRCUIT.flatMap((id) => {
  const pass = Object.entries(passes).find(([, part]) => part[0] === id)
  return pass ? [id, pass[0]] : [id]
})
export const JOURNAL = 'rideplanner:around:v1'
type Device = Pick<Storage, 'getItem' | 'setItem'>
export type Direction = 1 | -1

export const titleOf = (id: string) => (isCrossing(id) ? passes[id][2] : OPEN_WORLDS[id].title)
export const nextStop = (id: string, dir: Direction) => STOPS[(STOPS.indexOf(id) + dir + STOPS.length) % STOPS.length]
export function destination(id: string, dir: Direction) {
  const next = nextStop(id, dir)
  return isCrossing(next) ? nextStop(next, dir) : next
}

export interface Journal {
  id: string
  dir: Direction
  at: number
  metres: number
  days: number
  date: string
  visited: string[]
}

export function readJournal(device: Device | null): Journal {
  const empty: Journal = { id: STOPS[0], dir: 1, at: 0, metres: 0, date: '', days: 0, visited: [] }
  try {
    const data: unknown = JSON.parse(device?.getItem(scopedKey(JOURNAL)) ?? 'null')
    if (!data || typeof data !== 'object') return empty
    const j = data as Partial<Journal>
    const valid = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
    return {
      id: j.id && STOPS.includes(j.id) ? j.id : empty.id,
      dir: j.dir === -1 ? -1 : 1,
      at: j.id && STOPS.includes(j.id) && valid(j.at) ? j.at : 0,
      metres: valid(j.metres) ? j.metres : 0,
      days: valid(j.days) ? Math.floor(j.days) : 0,
      date: typeof j.date === 'string' ? j.date : '',
      visited: Array.isArray(j.visited) ? [...new Set(j.visited.filter((id) => STOPS.includes(id)))] : [],
    }
  } catch {
    return empty
  }
}

// Enter the high district through the first lakeside junction reached on
// the northern ridge. Ride over the summit and rejoin at the other end.
function highRoad(path: WorldRide) {
  const { w, marks } = path.graph
  const loop = path.plan.legs
  const shore = marks.get('shore')
  if (!shore || !w.roads.has('skyline')) return loop
  const north = marks.get('north')!
  const start = north.find((m) => m.j === shore[0].j)!.s
  const end = north.find((m) => m.j === shore.at(-1)!.j)!.s
  const middle = [
    { road: 'shore', s0: 0, s1: shore[1].s },
    { road: 'skyline', s0: 0, s1: path.graph.total('skyline') },
    { road: 'switchbacks', s0: path.graph.total('switchbacks'), s1: 0 },
    { road: 'shore', s0: shore.at(-2)!.s, s1: shore.at(-1)!.s },
  ]
  const via = start < end ? middle : middle.reverse().map(({ road, s0, s1 }) => ({ road, s0: s1, s1: s0 }))
  return loop.flatMap((l) =>
    l.road !== 'north'
      ? [l]
      : [{ ...l, s1: Math.min(start, end) }, ...via, { ...l, s0: Math.max(start, end) }].filter((leg) => leg.s1 !== leg.s0),
  )
}

// A fixed prefix up to the signed turn. Taking the pass heads back around
// the globe. The perimeter continues forward. Neither changes a saved stage.
export class AroundLeg {
  readonly path: WorldRide
  readonly id: string
  readonly from?: string
  readonly startM: number
  readonly offset: number
  readonly forkM: number
  readonly initialPoints: ReturnType<WorldRide['points']>
  readonly openWorld: { id: string; route: string }
  readonly journal: Journal
  private readonly device: Device | null
  private readonly perimeter
  private readonly climb
  private savedAt: number
  private closed = false
  saved = true
  /** Called after each device save (the account copy follows it; final: the leg just ended) */
  onSave: ((journal: Journal, final: boolean) => void) | null = null

  constructor(journal: Journal, device: Device | null, from?: string) {
    this.from = from
    this.journal = { ...journal }
    this.device = device
    this.saved = !!device
    const { id, dir } = journal
    this.id = id
    const w = compiledWorld(id)
    const crossing = isCrossing(id)
    const route = crossing ? (dir === 1 ? 'out' : 'back') : w.def.routes[0].id
    this.openWorld = { id, route }
    this.path = new WorldRide(w, route)
    this.perimeter = highRoad(this.path)
    this.forkM = 0
    this.climb = this.perimeter
    if (!crossing) {
      const col = routeLegs(w, id === 'catalunya' ? 'coll' : 'pass')
      const first = this.perimeter[0].road
      const start = w.roads.get(col[0].road)!.track
      const junction = this.path.graph.marks.get(first)!.find((mark) => {
        const j = this.path.graph.junctions[mark.j]
        return Math.hypot(j.x - start.x[0], j.z - start.z[0]) < 3
      })
      if (junction) {
        const approach = { road: first, s0: 0, s1: junction.s }
        this.path.plan = { legs: [approach] }
        this.forkM = this.path.points().at(-1)!.distance
        this.climb = [approach, ...col]
        this.path.plan = { legs: dir === 1 ? this.perimeter : this.climb }
      }
    }
    this.initialPoints = this.path.points()
    const length = this.initialPoints.at(-1)!.distance
    this.startM = journal.at < length ? Math.min(journal.at, length - 1) : 0
    this.savedAt = -1
    this.journal.at = this.startM
    this.offset = Math.max(0, journal.metres - this.startM)
  }

  choose(dir: Direction, m: number, sync: (nav: WorldRide) => boolean) {
    if (this.closed || this.journal.dir === dir || m + 18 >= this.forkM) return false
    const previous = this.path.plan
    this.path.plan = { legs: dir === 1 ? this.perimeter : this.climb }
    if (!sync(this.path)) {
      this.path.plan = previous
      return false
    }
    this.journal.dir = dir
    this.save()
    return true
  }

  checkpoint() {
    if (this.journal.at !== this.savedAt) this.save()
  }

  save(final = false) {
    try {
      if (!this.device) return
      this.device.setItem(scopedKey(JOURNAL), JSON.stringify(this.journal))
      this.saved = true
      this.savedAt = this.journal.at
    } catch {
      this.saved = false
    } finally {
      this.onSave?.(this.journal, final)
    }
  }

  // Reject seeks, time warp and stale samples from the previous landscape.
  // A paused or reloaded rider can continue from the last accepted metre.
  sample(m: number, blocked: boolean, finished: boolean, now = new Date()) {
    const j = this.journal
    const delta = m - j.at
    if (this.closed || blocked || !Number.isFinite(m) || delta <= 0 || delta > 40) return null
    const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].join('-')
    if (j.date !== today) {
      j.days++
      j.date = today
    }
    j.metres += delta
    j.at = m
    if (!finished) {
      if (m - this.savedAt >= 20) this.save()
      return null
    }
    this.closed = true
    if (!j.visited.includes(this.id)) j.visited = [...j.visited, this.id]
    j.id = nextStop(this.id, j.dir)
    j.at = 0
    this.save(true)
    return { ...j }
  }
}
