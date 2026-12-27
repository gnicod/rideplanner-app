// Run from rideplanner with node tools/world-catalogue.mjs after changing Ride courses.
// Evaluate the real Ride definitions offline. No simulator code ships to the catalogue.
import { build } from 'esbuild'
import { access, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const bundle = await build({
  stdin: {
    contents: `
      export { WORLD_TOURS, tourCourse } from './src/ride/scenic-tours'
      export { compiledWorld, OPEN_WORLDS, routePoints } from './packages/terrae-worlds'
    `,
    resolveDir: process.cwd(),
  },
  bundle: true, write: false, platform: 'node', format: 'esm',
})
const { WORLD_TOURS, tourCourse, compiledWorld, OPEN_WORLDS, routePoints } =
  await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))

const regions = {
  Europe: 'alps ardennes ardennaise flandrienne asturias atlantic catalunya dales dolomites greece iceland jura lapland norway provence pyrenees scotland sweden tuscany',
  Asia: 'bali cappadocia china japan jordan nepal vietnam',
  Americas: 'mexico patagonia peru rio rockies utah',
  Africa: 'canaries cape egypt',
  Oceania: 'outback newzealand',
}
const featured = ['norway', 'japan', 'utah', 'egypt', 'patagonia', 'outback']
const names = { alps: 'Alps', outback: 'Australian Outback', rio: 'Rio de Janeiro', cape: 'Cape Town' }
const ids = new Set()
function check(id) {
  assert(tourCourse(id) && !ids.has(id), id)
  ids.add(id)
  return id
}

const worlds = WORLD_TOURS.map(({ world, name, signatureRide, highRoad, stages }) => {
  const region = Object.keys(regions).find(key => regions[key].split(' ').includes(world))
  assert(region, world)
  const routes = [signatureRide, highRoad, ...stages].filter(Boolean).map(course => {
    const { id, name, km, ascentM } = course
    const points = routePoints(compiledWorld(world), course.world.route)
    assert(km > 0 && Number.isFinite(km) && Number.isFinite(ascentM), id)
    // Equal horizontal spacing represents distance, even on densely sampled bends.
    let i = 0
    const heights = Array.from({ length: 81 }, (_, j) => {
      const d = j / 80 * km * 1000
      while (i + 1 < points.length - 1 && points[i + 1].distance < d) i++
      const a = points[i]
      const b = points[i + 1]
      const t = (d - a.distance) / (b.distance - a.distance || 1)
      return a.elevation + t * (b.elevation - a.elevation)
    })
    const min = Math.min(...heights)
    const span = Math.max(50, Math.max(...heights) - min)
    const profile = heights.map(h => Math.round((h - min) / span * 40))
    assert(profile.every(Number.isFinite), id)
    return { id: check(id), name, km: km.toFixed(1), gain: ascentM, profile }
  })
  return {
    id: world, title: names[world] ?? OPEN_WORLDS[world].title, name, region,
    free: check('world-' + world + '-free'), routes,
  }
})
assert.equal(worlds.length, Object.keys(OPEN_WORLDS).length)
await Promise.all(worlds.map(w => access('public/ride/thumbs/world-' + w.id + '.webp')))
const rank = w => featured.includes(w.id) ? featured.indexOf(w.id) : featured.length
worlds.sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title, 'en'))
await writeFile('../hosted/site/public/worlds/catalogue.json', JSON.stringify(worlds) + '\n')
console.log(worlds.length, 'worlds,', ids.size - worlds.length, 'fixed routes')
