// @ts-check
// Surface stretches from a BRouter route (geojson `messages`, WayTags per segment): the same
// classes as backend/src/surface/surface-class.ts, for review shots (w3d-shots --surface).

const MAP = {}
const add = (type, values) => { for (const v of values) MAP[v] = type }
add('paved', ['asphalt', 'paved', 'concrete', 'concrete:plates', 'concrete:lanes', 'tarmac', 'chipseal', 'paving_stones', 'paving_stones:lanes', 'bricks', 'metal', 'metal_grid', 'wood', 'rubber'])
add('cobbles', ['sett', 'cobblestone', 'unhewn_cobblestone', 'cobblestone:flattened', 'grass_paver'])
add('compacted-gravel', ['compacted', 'fine_gravel'])
add('loose-gravel', ['gravel', 'pebblestone', 'rock', 'stone', 'shells', 'crushed_limestone'])
add('unpaved-dirt', ['dirt', 'earth', 'ground', 'grass', 'mud', 'sand', 'soil', 'woodchips', 'clay', 'snow', 'ice'])
const GRADE = { grade1: 'paved', grade2: 'compacted-gravel', grade3: 'loose-gravel', grade4: 'unpaved-dirt', grade5: 'unpaved-dirt' }
const PAVED = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service', 'cycleway', 'road', 'busway'])

/** @param {Record<string, string>} t */
export function classify(t) {
  const s = t.surface
  const g = t.tracktype
  const h = (t.highway ?? '').replace(/_link$/, '')
  if (s && s !== 'unpaved' && MAP[s]) return { surface: MAP[s], info: `surface=${s}` }
  if (g && GRADE[g]) return { surface: s === 'unpaved' && GRADE[g] === 'paved' ? 'compacted-gravel' : GRADE[g], info: `tracktype=${g}` }
  if (s === 'unpaved') return { surface: 'unpaved-dirt', info: 'surface=unpaved' }
  if (s) return { surface: 'unknown', info: `surface=${s}` }
  if (h && PAVED.has(h)) return { surface: 'paved', info: `highway=${h}` }
  return { surface: 'unknown', info: h ? `highway=${h}` : 'unknown' }
}

/** BRouter geojson -> surface stretches (metres from the start) */
export function stretchesFromBrouter(json) {
  const m = json.features[0].properties.messages
  const head = m[0]
  const iD = head.indexOf('Distance')
  const iT = head.indexOf('WayTags')
  const out = []
  let at = 0
  for (const row of m.slice(1)) {
    const len = Number(row[iD])
    const tags = Object.fromEntries(String(row[iT]).split(' ').filter(Boolean).map((kv) => kv.split('=')))
    const c = classify(tags)
    const last = out[out.length - 1]
    if (last && last.surface === c.surface && last.surfaceInfo === c.info) last.endDistance = at + len
    else out.push({ startDistance: at, endDistance: at + len, surface: c.surface, surfaceInfo: c.info })
    at += len
  }
  return out
}
