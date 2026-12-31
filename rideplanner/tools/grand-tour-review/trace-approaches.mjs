// Rebuild from the ordered GPX files listed in passages.json. Use
// node tools/grand-tour-review/trace-approaches.mjs /path/to/numbered-gpx
// The route files are 00.gpx through 41.gpx. No network request at runtime.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../../packages/terrae-worlds/src/shared-scene/', import.meta.url)
const stages = JSON.parse(readFileSync(new URL('passages.json', import.meta.url), 'utf8'))
// Real road stations, before mapping them to timed sectors. The
// Tourmalet, Montmartre and the Chambord estate have bespoke curves.
const passes = {
  'gt-bobbio': {
    'Madonna del Ghisallo': 0.1412, 'Culmine di San Pietro': 0.43442, 'Forcella di Bura': 0.53837,
    'Miragolo San Salvatore': 0.69542, Alino: 0.80467,
  },
  'gt-aprica': { 'Passo del Mortirolo': 0.232992, 'Passo di Gavia': 0.479236, 'Passo del Mortirolo (2)': 0.83147 },
  'gt-sacile': { 'Passo della Forcella': 0.30457 },
  'gt-carlisle': { 'Moorfoot Hills': 0.097 },
  'gt-mersey': { 'Jubilee Tower': 0.3958, 'Forest of Bowland': 0.5029 },
  'gt-cardiff': { 'Bannau Brycheiniog': 0.5453, Rhondda: 0.7589 },
  'gt-colombier': { 'Col du Berthiand': 0.3545, 'Col de Cuvéry': 0.5558, 'Col de Richemond': 0.7065 },
  'gt-sallanches': {
    'Le Salève': 0.1666, 'Montée de Brison': 0.43353, 'Côte de Domancy (1)': 0.65501,
    'Montée du Bettex': 0.74318, 'Côte du Plateau d’Assy': 0.87308, 'Côte de Domancy (2)': 0.95005,
  },
  'gt-saisies': {
    'Col de la Colombière': 0.108, 'Col de la Croix Fry': 0.2692, 'Col de la Forclaz de Queige': 0.56973,
    'Col du Pré': 0.7537, 'Montée de Bisanne': 0.97467,
  },
  'gt-mende': { 'Col de la Serreyrède': 0.5767, 'Mont Aigoual': 0.6079 },
  'gt-portet': { 'Col du Soulor': 0.2845, 'Hourquette d’Ancizan': 0.8046 },
  'gt-laruns': { 'Col de Burdincurutcheta': 0.2771, 'Col de Bagargui': 0.33242, 'Col de Soudet': 0.5948, 'Col de Marie Blanque': 0.8846 },
}

function trace(index, expected) {
  const file = join(process.argv[2], String(index).padStart(2, '0') + '.gpx')
  const rows = [...readFileSync(file, 'utf8').matchAll(/<(?:trkpt|rtept) lat="([^"]*)" lon="([^"]*)"/g)]
  if (rows.length < 20) throw Error('Missing track in ' + file)
  const scale = 111195 * Math.cos(rows.at(-1)[1] * Math.PI / 180)
  let length = 0
  const points = []
  for (const [, lat, lon] of rows) {
    const x = lon * scale, z = -lat * 111195
    const prev = points.at(-1)
    if (prev) {
      const ds = Math.hypot(x - prev.x, z - prev.z)
      if (!ds) continue
      length += ds
    }
    points.push({ x, z, s: length })
  }
  if (Math.abs(length - expected) > 3) throw Error('Wrong GPX for stage ' + index)
  function at(s) {
    if (s <= 0) return points[0]
    if (s >= length) return points.at(-1)
    const i = points.findIndex(p => p.s >= s)
    const a = points[i - 1], b = points[i], k = (s - a.s) / (b.s - a.s)
    return { x: a.x + k * (b.x - a.x), z: a.z + k * (b.z - a.z) }
  }
  function heading(s) {
    const a = at(s - 12), b = at(s + 12)
    return Math.atan2(b.z - a.z, b.x - a.x) * 180 / Math.PI
  }
  return (fraction) => {
    const pivot = length * fraction
    const end = fraction === 1
    const bearings = []
    const anchor = heading(pivot)
    // Clockwise relative to the tangent at the sign. Leave the last
    // few metres straight so the two feet of a gantry stay square.
    for (let d = end ? -180 : -100; d <= (end ? 0 : 100); d += 10) {
      const h = Math.abs(d) <= 10 ? 0 : heading(pivot + d) - anchor
      const prev = bearings.at(-1) ?? 0
      bearings.push(prev + ((h - prev + 900) % 360) - 180)
    }
    // Place the bisector along the map axis on the tightest bends.
    // Preserve the actual sweep up to the ribbon's forward limit.
    const zero = end ? 18 : 10
    const centre = bearings[zero]
    const lo = Math.min(...bearings), hi = Math.max(...bearings)
    const cap = end ? 54 : 51
    const middle = Math.max(hi - cap, Math.min(centre, lo + cap))
    const offset = hi - lo > 2 * cap ? (hi + lo) / 2 : middle
    const factor = Math.min(1, 2 * cap / Math.max(1, hi - lo))
    const line = bearings.map(a => Math.round((a - offset) * factor))
    // Limit turn rate through compressed hairpins and roundabouts.
    for (const step of [-1, 1]) {
      for (let i = zero + step; i >= 0 && i < line.length; i += step) {
        const last = line[i - step]
        line[i] = Math.min(last + 23, Math.max(last - 23, line[i]))
      }
    }
    return line
  }
}
function write(name, values) {
  const file = fileURLToPath(new URL(name + '.json', root))
  writeFileSync(file, '{\n' + Object.entries(values).map(([k, v]) =>
    '  ' + JSON.stringify(k) + ': [' + v.join(', ') + ']').join(',\n') + '\n}\n')
}
const final = {}, cols = {}
for (const [i, stage] of stages.entries()) {
  const line = trace(i, stage.length)
  if (stage.key !== 'gt-sacre-coeur' && stage.key !== 'gt-chambord') final[stage.key] = line(1)
  for (const [name, fraction] of Object.entries(passes[stage.key] ?? {})) cols[name] = line(fraction)
}
write('finish-bearings', final)
write('summit-bearings', cols)
