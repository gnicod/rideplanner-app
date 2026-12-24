// One JSON line per tile from build.py. Keep selection and tag handling in the same
// reducers as the live API, including bike-specific one-ways and 1 m simplification.
import { createInterface } from 'node:readline'
import { slimRoads } from '../../backend/src/pois/world-roads-query'
import { slimExtras, type ExtraFeature } from '../../backend/src/pois/world-extras-query'
import { toMarks } from '../../backend/src/pois/world-marks-query'

type Row = ['r' | 'w' | 'n' | 'c', number, Record<string, string>, [number, number, number][]] | ['R' | 'D', number, number]
type Tile = [[number, number, number, [number, number, number, number]], Row[]]
type Detail = Omit<ExtraFeature, 'k'> & { k: string }

function encode([[z, x, y, [west, south, east, north]], rows]: Tile) {
  const roads: Parameters<typeof slimRoads>[2] = []
  const details: Detail[] = []
  const refs: [number, number, number][] = []
  for (const row of rows) {
    if (row.length === 3) {
      refs.push([row[0] === 'R' ? 0 : 1, row[1], row[2]])
      continue
    }
    const [kind, id, tags, points] = row
    if (kind === 'c') {
      details.push({ id: 'n' + id, k: 'crossing', p: [points[0][1], points[0][2]], t: tags })
      continue
    }
    const element = kind === 'n'
      ? { id, tags, type: 'node', lon: points[0][1], lat: points[0][2] }
      : { id, tags, type: 'way', nodes: points.map(p => p[0]), geometry: points.map(([, lon, lat]) => ({ lon, lat })) }
    if (kind === 'r') roads.push(element)
    else details.push(...slimExtras([element]))
  }
  if (z === 10) {
    const marks = toMarks(details as ExtraFeature[]).filter(({ p: [lon, lat] }) => lon >= west && lon < east && lat > south && lat <= north)
    return Buffer.from(JSON.stringify({ marks }))
  }

  const bytes = [82, 80, 1] // RP, format version
  function uint(value: number) {
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Bad integer')
    while (value >= 128) {
      bytes.push(128 + value % 128)
      value = Math.floor(value / 128)
    }
    bytes.push(value)
  }
  function deltas(values: number[]) {
    let last = 0
    for (const value of values) {
      const d = value - last
      uint(d < 0 ? -2 * d - 1 : 2 * d)
      last = value
    }
  }

  const graph = slimRoads(x, y, roads)
  uint(graph.ids.length)
  deltas(graph.ids)
  deltas(graph.c.filter((_, i) => !(i % 2)))
  deltas(graph.c.filter((_, i) => i % 2))
  uint(graph.ways.length)
  deltas(graph.ways.map(w => w.id))
  let next = 0
  for (const way of graph.ways) {
    uint(way.n.length)
    for (const index of way.n) {
      uint(next - index)
      if (next === index) next++
    }
  }
  uint(details.length)
  deltas(details.map(d => Number(d.id.slice(1)) * 2 + Number(d.id[0] === 'w')))
  const xs: number[] = [], ys: number[] = []
  for (const feature of details) {
    uint(feature.l?.length ?? 0)
    for (const [lon, lat] of feature.l ?? [feature.p!]) {
      xs.push(Math.round(lon * 1e6))
      ys.push(Math.round(lat * 1e6))
    }
  }
  deltas(xs)
  deltas(ys)
  uint(refs.length)
  for (const [type, home, id] of refs) {
    uint(home * 2 + type)
    uint(id)
  }
  const attrs = [graph.ways.map(way => ({ ...way, id: undefined, n: undefined })), details.map(d => [d.k, d.t])]
  return Buffer.concat([Buffer.from(bytes), Buffer.from(JSON.stringify(attrs))])
}

for await (const line of createInterface({ input: process.stdin })) {
  process.stdout.write(encode(JSON.parse(line)).toString('base64') + '\n')
}
