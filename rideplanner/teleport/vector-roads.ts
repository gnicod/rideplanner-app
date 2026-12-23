import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import type { RoadsTile } from '@terrae/engine/core'

// Preview geometry only. Map tiles omit some OSM access and junction tags.
// Quantise to a common z14 grid so adjacent tiles share boundary vertices.
const size = 2 ** 26
type Point = { x: number; y: number }

// Clip the vector tile's padded geometry to its actual footprint.
export function clip(line: Point[], extent: number) {
  const pieces: Point[][] = []
  let current: Point[] = []
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i]
    let start = 0, end = 1
    for (const axis of ['x', 'y'] as const) {
      const d = b[axis] - a[axis]
      if (!d) {
        if (a[axis] < 0 || a[axis] > extent) end = -1
        continue
      }
      const lo = -a[axis] / d, hi = (extent - a[axis]) / d
      start = Math.max(start, Math.min(lo, hi))
      end = Math.min(end, Math.max(lo, hi))
    }
    const at = (t: number) => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
    if (start < end) {
      if (!current.length || start > 0) {
        current = [at(start)]
        pieces.push(current)
      }
      current.push(at(end))
    }
    if (end < 1 || start >= end) current = []
  }
  return pieces
}

type Street = { line: Point[]; layer: number; separated: boolean }

// Map tiles can simplify away the shared vertex where two streets meet.
// Split both segments at the same coordinate before quantising their IDs.
export function joinStreets(streets: Street[], extent: number) {
  type Segment = { a: Point; b: Point; street: Street; cuts: { t: number; point: Point }[] }
  const bins = new Map<number, Segment[]>()
  const bin = (v: number) => Math.floor(v * 32 / extent)
  const segments = new Map<Street, Segment[]>()
  const joined = new Set<Point>()
  for (const street of streets) {
    if (street.separated) continue
    const list: Segment[] = []
    segments.set(street, list)
    for (let i = 1; i < street.line.length; i++) {
      const a = street.line[i - 1], b = street.line[i]
      const seg: Segment = { a, b, street, cuts: [] }
      list.push(seg)
      const dx = b.x - a.x, dy = b.y - a.y
      const seen = new Set<Segment>()
      const tolerance = 1.25 * extent / 4096
      for (let x = bin(Math.min(a.x, b.x) - tolerance); x <= bin(Math.max(a.x, b.x) + tolerance); x++) {
        for (let y = bin(Math.min(a.y, b.y) - tolerance); y <= bin(Math.max(a.y, b.y) + tolerance); y++) {
          const key = x * 64 + y
          const bucket = bins.get(key) ?? []
          for (const other of bucket) {
            if (other.street === street || other.street.layer !== street.layer || seen.has(other)) continue
            seen.add(other)
            const ex = other.b.x - other.a.x, ey = other.b.y - other.a.y
            const det = dx * ey - dy * ex
            if (Math.abs(det) < 1e-8) continue
            const rx = other.a.x - a.x, ry = other.a.y - a.y
            const t = (rx * ey - ry * ex) / det, u = (rx * dy - ry * dx) / det
            // A simplified T can end a grid unit short of, or just
            // beyond, the through road. Use its endpoint for both ways.
            const end = (s: Segment, v: number) => {
              const length = Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y)
              if (Math.abs(v) * length <= tolerance && s.a === s.street.line[0]) return s.a
              if (Math.abs(1 - v) * length <= tolerance && s.b === s.street.line[s.street.line.length - 1]) return s.b
            }
            const tip = end(seg, t), otherTip = end(other, u)
            const inside = (v: number) => v >= 0 && v <= 1
            if ((!inside(t) && !tip) || (!inside(u) && !otherTip) || (tip && otherTip)) continue
            if (tip) joined.add(tip)
            if (otherTip) joined.add(otherTip)
            const point = tip ?? otherTip ?? { x: a.x + t * dx, y: a.y + t * dy }
            if (!tip && t > 0 && t < 1) seg.cuts.push({ t, point })
            if (!otherTip && u > 0 && u < 1) other.cuts.push({ t: u, point })
          }
          bucket.push(seg)
          bins.set(key, bucket)
        }
      }
    }
  }
  // A dangling track can stop inside the pavement without actually
  // crossing the centreline. Project only an isolated end approaching
  // one unambiguous through segment. Keep parallel paths independent.
  const keyOf = (p: Point) => Math.round(p.x * 4096 / extent) * 4097 + Math.round(p.y * 4096 / extent)
  const occupied = new Map<number, number>()
  for (const street of streets) for (const p of street.line) {
    const key = keyOf(p)
    occupied.set(key, (occupied.get(key) ?? 0) + 1)
  }
  for (const [street, list] of segments) for (const first of [true, false]) {
    const end = first ? list[0] : list[list.length - 1]
    if (!end || end.cuts.length) continue
    const tip = first ? end.a : end.b, back = first ? end.b : end.a
    const reach = 2.5 * extent / 4096
    if (joined.has(tip) || occupied.get(keyOf(tip)) !== 1 || Math.min(tip.x, tip.y, extent - tip.x, extent - tip.y) < reach) continue
    const dx = tip.x - back.x, dy = tip.y - back.y
    const length = Math.hypot(dx, dy)
    if (length < reach * 2) continue
    const hits = new Map<Segment, number>()
    for (let x = bin(tip.x - reach); x <= bin(tip.x + reach); x++) {
      for (let y = bin(tip.y - reach); y <= bin(tip.y + reach); y++) {
        for (const seg of bins.get(x * 64 + y) ?? []) {
          if (seg.street === street || seg.street.layer !== street.layer) continue
          const ex = seg.b.x - seg.a.x, ey = seg.b.y - seg.a.y
          const len = Math.hypot(ex, ey)
          if (len < reach || Math.abs(dx * ey - dy * ex) < .35 * len * length) continue
          const t = ((tip.x - seg.a.x) * ex + (tip.y - seg.a.y) * ey) / (len * len)
          if (t <= 0 || t >= 1) continue
          const u = seg.a.x + t * ex - tip.x, v = seg.a.y + t * ey - tip.y
          if (u * dx + v * dy > 0 && Math.hypot(u, v) <= reach) hits.set(seg, t)
        }
      }
    }
    if (hits.size === 1) for (const [seg, t] of hits) {
      tip.x = seg.a.x + t * (seg.b.x - seg.a.x)
      tip.y = seg.a.y + t * (seg.b.y - seg.a.y)
      seg.cuts.push({ t, point: tip })
    }
  }
  for (const [street, list] of segments) {
    const line = [street.line[0]]
    for (const seg of list) {
      for (const cut of seg.cuts.sort((a, b) => a.t - b.t)) line.push(cut.point)
      line.push(seg.b)
    }
    street.line = line
  }
}

type TileStreet = Street & { way: Omit<RoadsTile['ways'][number], 'id' | 'n'> }

function decode(bytes: Buffer) {
  const layer = new VectorTile(new PbfReader(bytes)).layers.transportation
  if (!layer) return { streets: [], extent: 4096 }
  const streets: TileStreet[] = []
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i), p = f.properties
    if (f.type !== 2 || p.access === 'no' || p.access === 'private' || p.bicycle === 'no') continue
    const k = p.class === 'minor' ? 'residential' : p.class === 'path' ? String(p.subclass) : String(p.class)
    if (!/^(primary|secondary|tertiary|residential|unclassified|living_street|cycleway|track)$/.test(k)) continue
    for (const line of f.loadGeometry()) for (const piece of clip(line, layer.extent)) {
      streets.push({ line: piece, layer: Number(p.layer ?? 0), separated: p.brunnel === 'bridge' || p.brunnel === 'tunnel', way: {
        k, layer: typeof p.layer === 'number' ? p.layer : undefined,
        ow: p.oneway === 1 || p.oneway === -1 ? p.oneway : undefined,
        br: p.brunnel === 'bridge' ? 1 : undefined, tu: p.brunnel === 'tunnel' ? 1 : undefined,
        surface: typeof p.surface === 'string' ? p.surface : undefined,
      } })
    }
  }
  return { streets, extent: layer.extent }
}

// Each vector tile rounds the clipped end independently. Use the west /
// north tile's coordinate on both sides when the match is unambiguous.
export function matchBorder(streets: TileStreet[], extent: number, neighbour: ReturnType<typeof decode>, axis: 'x' | 'y') {
  const along = axis === 'x' ? 'y' : 'x'
  const ends = (line: Point[]) => [line[0], line[line.length - 1]]
  const candidates = neighbour.streets.flatMap(other => ends(other.line)
    .filter(p => Math.abs(p[axis] - neighbour.extent) < 1e-6)
    .map(p => ({ other, pos: p[along] * extent / neighbour.extent })))
  for (const street of streets) for (const p of ends(street.line)) {
    if (Math.abs(p[axis]) > 1e-6 || p[along] <= 0 || p[along] >= extent) continue
    const hits = candidates.filter(({ other, pos }) => other.way.k === street.way.k &&
      other.layer === street.layer && other.way.br === street.way.br && other.way.tu === street.way.tu &&
      Math.abs(Math.round(pos * 4096 / extent) - Math.round(p[along] * 4096 / extent)) <= 1)
    if (hits.length === 1) p[along] = hits[0].pos
  }
}

// A tunnel split by a tile edge has only two portals. Profiling each
// piece separately would pull the internal join up to the hilltop.
export function joinStructures(graph: RoadsTile) {
  type Way = RoadsTile['ways'][number]
  const ends = new Map<number, Way[]>()
  for (const w of graph.ways) for (const id of [w.n[0], w.n[w.n.length - 1]]) {
    const list = ends.get(id) ?? []
    list.push(w)
    ends.set(id, list)
  }
  const used = new Set<Way>()
  for (const w of graph.ways) {
    if (used.has(w) || (!w.tu && !w.br)) continue
    for (const forward of [true, false]) {
      while (true) {
        const id = w.n[forward ? w.n.length - 1 : 0]
        const list = ends.get(id)!
        if (list.length !== 2) break
        const next = list.find(q => q !== w && !used.has(q))
        if (!next || next.k !== w.k || next.tu !== w.tu || next.br !== w.br || next.layer !== w.layer) break
        const reverse = (next.n[0] === id) !== forward
        if ((w.ow ?? 0) !== (next.ow ?? 0) * (reverse ? -1 : 1)) break
        const n = reverse ? [...next.n].reverse() : next.n
        w.n = forward ? w.n.concat(n.slice(1)) : n.slice(0, -1).concat(w.n)
        used.add(next)
      }
    }
  }
  graph.ways = graph.ways.filter(w => !used.has(w))
}

export async function vectorRoads(x: number, y: number, read: (x: number, y: number) => Promise<Buffer>) {
  const graph: RoadsTile = { z: 13, x, y, ids: [], c: [], ways: [] }
  const nodes = new Map<number, number>()
  const load = async (tx: number, ty: number) => decode(await read(tx, ty))
  const tiles = await Promise.all([0, 1, 2, 3].map(async i => {
    const tx = x * 2 + i % 2, ty = y * 2 + Math.floor(i / 2)
    return { tx, ty, ...await load(tx, ty) }
  }))
  const neighbours = await Promise.all(tiles.map(async ({ tx, ty, streets }, i) => {
    const border = (axis: 'x' | 'y') => streets.some(({ line }) =>
      line[0][axis] === 0 || line[line.length - 1][axis] === 0)
    return Promise.all([
      i % 2 ? tiles[i - 1] : tx && border('x') ? load(tx - 1, ty).catch(() => null) : null,
      i >= 2 ? tiles[i - 2] : ty && border('y') ? load(tx, ty - 1).catch(() => null) : null,
    ])
  }))
  for (const [i, { tx, ty, streets, extent }] of tiles.entries()) {
    const [west, north] = neighbours[i]
    if (west) matchBorder(streets, extent, west, 'x')
    if (north) matchBorder(streets, extent, north, 'y')
    const node = (p: Point) => {
      const u = Math.round((tx + p.x / extent) * 4096)
      const v = Math.round((ty + p.y / extent) * 4096)
      const id = -(v * (size + 1) + u + 1)
      let index = nodes.get(id)
      if (index === undefined) {
        index = graph.ids.length
        nodes.set(id, index)
        graph.ids.push(id)
        graph.c.push(Math.round((360 * u / size - 180) * 1e6),
          Math.round(Math.atan(Math.sinh(Math.PI * (1 - 2 * v / size))) * 180e6 / Math.PI))
      }
      return index
    }
    joinStreets(streets, extent)
    for (const { line, way } of streets) {
      const n = line.map(node).filter((value, j, list) => !j || value !== list[j - 1])
      if (n.length < 2) continue
      graph.ways.push({ ...way, id: -((y * 8192 + x) * 1_000_000 + graph.ways.length + 1), n })
    }
  }
  joinStructures(graph)
  return JSON.stringify({ v: 1, graph, credit: 'OpenFreeMap © OpenMapTiles © OpenStreetMap contributors' })
}
