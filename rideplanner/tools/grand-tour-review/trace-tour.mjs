// Rebuild the intermediate bends from the same files as verify-gpx.mjs.
// Project the trace to local metres, sample at equal cumulative distances
// and subtract the local direction of travel. The terrain is forward-only.
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { join } from 'node:path'
for (const [tour, start] of [
  ['giro', 0],
  ['tour', 21],
]) {
  const sites = JSON.parse(read(new URL('passages.json', import.meta.url))).slice(start, start + 21)
  const rows = sites.map(({ key, length }, day) => {
    const xml = read(join(process.argv[2], String(day + start).padStart(2, '0') + '.gpx'), 'utf8')
    const ll = Array.from(xml.matchAll(/<(?:trkpt|rtept) lat="([^"]*)" lon="([^"]*)"/g), (m) => [+m[1], +m[2]])
    const [lat, lon] = ll.at(-1),
      east = 111195 * Math.cos((lat * Math.PI) / 180)
    let s = 0
    const p = ll.map(([a, b], i) => {
      if (i) s += Math.hypot((a - ll[i - 1][0]) * 111195, (b - ll[i - 1][1]) * east)
      return { s, x: (b - lon) * east, z: (lat - a) * 111195 }
    })
    if (Math.abs(length - s) > 1) throw Error(key + ' has changed')
    const resampled = Array.from({ length: 481 }, (_, i) => {
      const u = (i * s) / 480,
        j = p.findIndex((v) => v.s >= u)
      if (j < 1) return p[j === 0 ? 0 : p.length - 1]
      const a = p[j - 1],
        b = p[j],
        t = (u - a.s) / (b.s - a.s)
      return { x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) }
    })
    const turn = resampled.map((v, i) => {
      const a = resampled[Math.max(0, i - 1)],
        b = resampled[Math.min(480, i + 1)]
      const c = resampled[Math.max(0, i - 9)],
        d = resampled[Math.min(480, i + 9)]
      const angle = Math.atan2(b.z - a.z, b.x - a.x) - Math.atan2(d.z - c.z, d.x - c.x)
      return Math.max(-1, Math.min(1, Math.atan2(Math.sin(angle), Math.cos(angle)) * 0.8))
    })
    // Every second sample keeps close switches without introducing a sharp
    // change at a crossroads. Store integer degrees rather than GPS points.
    const headings = []
    for (let i = 0; i < 481; i += 2) {
      let h = 0
      for (let k = -3; k <= 3; k++) h += turn[Math.min(480, Math.max(0, i + k))] * (4 - Math.abs(k))
      headings.push(Math.round((h * 180) / Math.PI / 16))
    }
    return '  ' + JSON.stringify(key) + ': ' + JSON.stringify({ day: day + 1, length, headings })
  })
  write(
    new URL('../../packages/terrae-worlds/src/shared-scene/' + tour + '-trace.json', import.meta.url),
    '{\n' + rows.join(',\n') + '\n}\n',
  )
}
