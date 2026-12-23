import * as live from './live'
import { defineConfig, type Connect } from 'vite'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { terraeModels } from '@terrae/engine/vite'

const cache = process.env.RIDEPLANNER_TILE_CACHE || join(homedir(), '.cache', 'rideplanner-tiles')
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))

// This loopback-only demo reads only known map tile formats. The cache
// directory itself is outside Vite's public and allowed filesystem roots.
const tiles: Connect.NextHandleFunction = async (req, res, next) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const path = url.pathname.replace('/tiles/preview-trails/', '/tiles/')
  if (!path.startsWith('/tiles/')) return next()
  const file = (name: string) => readFile(join(cache, name))
  const send = (body: Buffer | string, type = 'application/json') => {
    res.setHeader('Content-Type', type)
    res.setHeader('Cache-Control', 'private, max-age=3600')
    res.end(body)
  }
  try {
    const x = url.searchParams.get('x'), y = url.searchParams.get('y')
    if (path === '/tiles/world/roads' && x && y && /^\d+$/.test(x) && /^\d+$/.test(y) && +x < 8192 && +y < 8192) {
      return send(await file(`road-profile-check/roads/13/${x}/${y}.json`).catch(() => live.roads(+x, +y)))
    }
    const dem = path.match(/^\/tiles\/(terrarium|terrain)\/(\d+\/\d+\/\d+\.png)$/)
    if (dem) {
      const dir = dem[1] === 'terrain' ? 'hires' : 'terrarium'
      const bytes = await file('road-profile-check/' + dir + '/' + dem[2]).catch(() =>
        file(dir === 'hires' ? 'hires/' + dem[2] : 's3.amazonaws.com/elevation-tiles-prod/terrarium/' + dem[2] + '.bin')).catch(error => {
          if (dir !== 'terrarium') throw error
          return live.elevation(dem[2])
        })
      return send(bytes, 'image/png')
    }
    if (path === '/tiles/planet') {
      // Older open demos may still request the TileJSON manifest.
      return send(JSON.stringify({ tiles: ['/tiles/planet/live/{z}/{x}/{y}.pbf'] }))
    }
    const vector = path.match(/^\/tiles\/planet\/live\/(\d+\/\d+\/\d+\.pbf)$/)
    if (vector) {
      const key = vector[1]
      const bytes = await file('tiles.openfreemap.org/planet.bin').then(meta => {
        const version = JSON.parse(meta.toString()).tiles[0].split('/')[4]
        if (!/^[\w-]+$/.test(version)) throw new Error('Invalid map version')
        return file('tiles.openfreemap.org/planet/' + version + '/' + key + '.bin')
      }).catch(() => null)
      // Some old test runs cached a missing vector tile as a zero-byte
      // file. Let the live source supply the shoreline in that case.
      return send(bytes?.length ? bytes : await live.vector(key), 'application/x-protobuf')
    }
    if (/^\/tiles\/(landcover|forest-type|built-up|crops|world-tint)$/.test(path)) {
      const key = createHash('sha1').update(url.search).digest('hex')
      const binary = path.endsWith('world-tint')
      return send(await file(path.slice(7) + '/' + key + (binary ? '.bin' : '.json')), binary ? 'application/octet-stream' : undefined)
    }
  } catch {
    // Missing tiles must stay missing so the demo can report coverage gaps.
  }
  res.statusCode = 404
  res.end()
}
export default defineConfig({
  root: here('.'), publicDir: here('../public'),
  server: { host: 'localhost', port: 5189, strictPort: true, fs: { allow: [here('..')] } },
  plugins: [terraeModels(), {
    name: 'world-map-tiles',
    configureServer(server) { server.middlewares.use(tiles) },
    configurePreviewServer(server) { server.middlewares.use(tiles) },
  }],
  optimizeDeps: { exclude: ['@terrae/engine'] },
  worker: { format: 'es' },
})
