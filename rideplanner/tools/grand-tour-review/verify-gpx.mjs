// Run with the 42 files from passages.json cached as 00.gpx through 41.gpx.
// A failed check means the published line or a selected passage needs review.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strict as assert } from 'node:assert'

const sites = JSON.parse(readFileSync(new URL('passages.json', import.meta.url)))
const photos = JSON.parse(readFileSync(new URL('route-photos.json', import.meta.url)))
assert.equal(sites.length, 42)
assert.equal(new Set(sites.map((p) => p.gpx)).size, 42)
for (const [i, site] of sites.entries()) {
  const name = String(i).padStart(2, '0')
  const xml = readFileSync(join(process.argv[2], name + '.gpx'), 'utf8')
  const ll = Array.from(xml.matchAll(/<(?:trkpt|rtept) lat="([^"]*)" lon="([^"]*)"/g), (m) => [+m[1], +m[2]])
  assert(ll.length > 1, site.key)
  // Same local projection as the placement survey. The latitude of the
  // finish gives a consistent scale when a day contains several circuits.
  const [lat0, lon0] = ll.at(-1)
  const east = 111195 * Math.cos((lat0 * Math.PI) / 180)
  const project = (lat, lon) => [(lon - lon0) * east, (lat0 - lat) * 111195]
  const points = ll.map(([lat, lon]) => project(lat, lon))
  let length = 0
  const lines = points
    .slice(1)
    .map(([x, y], j) => {
      const [a, b] = points[j],
        dx = x - a,
        dy = y - b
      const l = Math.hypot(dx, dy),
        s = length
      length += l
      return { a, b, dx, dy, l, s }
    })
    .filter((v) => v.l)
  assert(Math.abs(site.length - length) < 1, site.key + ' track length')
  function relative(lat, lon, toGo) {
    const [x, y] = project(lat, lon)
    const station = length - toGo
    const v = lines.find((r) => r.s + r.l >= station) ?? lines.at(-1)
    const t = Math.max(0, Math.min(1, (station - v.s) / v.l))
    return [x - v.a - t * v.dx, y - v.b - t * v.dy]
  }
  const position = relative(site.lat, site.lon, site.remaining)
  assert(Math.abs(Math.hypot(...position) - site.gap) < 1.5, site.key + ' offset')
  assert(Math.hypot(...position.map((x, j) => x - site.offset[j])) < 1.6, site.key + ' map')
  for (const p of photos.filter((p) => p.stage === i)) {
    const gap = Math.hypot(...relative(p.lat, p.lon, p.toGo))
    assert(Math.abs(gap - p.offset) < 1.5, p.id + ' camera station')
  }
}
console.log(sites.length, 'GPX tracks and', photos.length, 'photo stations verified.')
