import { vectorRoads } from './vector-roads'

// Keep the Vite endpoint limited to known providers and numeric tile addresses.
// V2 requests many of the same tiles concurrently for scenery and road geometry.
const recent = new Map<string, Promise<Buffer>>()
function cached(key: string, load: () => Promise<Buffer>) {
  const hit = recent.get(key)
  if (hit) return hit
  const result = load().catch(error => { recent.delete(key); throw error })
  recent.set(key, result)
  if (recent.size > 256) recent.delete(recent.keys().next().value!)
  return result
}
async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error('Tile unavailable ' + response.status)
  return Buffer.from(await response.arrayBuffer())
}
export function elevation(key: string) {
  return cached(key, () => download('https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' + key))
}
export function vector(key: string) {
  return cached(key, async () => {
    const meta = await cached('planet', () => download('https://tiles.openfreemap.org/planet'))
    const template = JSON.parse(meta.toString()).tiles[0]
    if (!/^https:\/\/tiles\.openfreemap\.org\/planet\/[\w-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/.test(template)) throw new Error('Unexpected map source')
    const url = template.replace('{z}/{x}/{y}.pbf', key)
    // A transient tile error would leave a hole in the water for the ride.
    for (let attempt = 0; ; attempt++) {
      const response = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch(() => null)
      if (response?.ok) return Buffer.from(await response.arrayBuffer())
      if (attempt || (response && response.status < 500)) throw new Error('Vector tile unavailable')
      await new Promise(resolve => setTimeout(resolve, 400))
    }
  })
}
export function roads(x: number, y: number) {
  return cached('roads/' + x + '/' + y, async () => Buffer.from(await vectorRoads(x, y, (a, b) => vector('14/' + a + '/' + b + '.pbf'))))
}
