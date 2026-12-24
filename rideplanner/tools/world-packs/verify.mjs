// Walk the PMTiles directory, then decode every nonempty AND empty tile with the
// application reader. No HTTP, production credentials or planet-sized buffers.
import { createHash } from 'node:crypto'
import { open, readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { availableParallelism } from 'node:os'
import { resolve } from 'node:path'
import { isMainThread, Worker, workerData } from 'node:worker_threads'
import { build } from 'esbuild'
import { Compression, PMTiles, tileIdToZxy } from 'pmtiles'

const directory = workerData?.directory ?? resolve(process.argv[2] ?? 'public/world-packs')
const bundle = await build({
  stdin: { contents: `
    export { parseCatalog } from './src/lib/world-v2/regions'
    export { regionalReader } from './src/lib/world-v2/regional-fetch'
  `, resolveDir: process.cwd() },
  define: { 'import.meta.env': '{}' }, bundle: true, write: false, format: 'esm', platform: 'node',
})
const { parseCatalog, regionalReader } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const regions = workerData?.regions ?? parseCatalog(JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8')))
if (!regions.length) throw new Error('Empty catalog')

// Country catalogs contain tens of thousands of tiles. Split work by archive
// so a worker only keeps one directory and its bounded tile cache in memory.
const jobs = Number(process.env.WORLD_VERIFY_JOBS || Math.max(1, Math.min(3, availableParallelism() - 1)))
if (!Number.isSafeInteger(jobs) || jobs < 1) throw new Error('Invalid WORLD_VERIFY_JOBS')
if (isMainThread && jobs > 1 && regions.length > 1 && regions.some(r => r.bytes > 32 * 1024 ** 2)) {
  const shards = Array.from({ length: Math.min(jobs, regions.length) }, () => ({ bytes: 0, regions: [] }))
  for (const region of regions.toSorted((a, b) => b.bytes - a.bytes)) {
    const shard = shards.reduce((a, b) => a.bytes <= b.bytes ? a : b)
    shard.regions.push(region)
    shard.bytes += region.bytes
  }
  await Promise.all(shards.map(({ regions }) => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { directory, regions } })
    worker.once('error', fail)
    worker.once('exit', code => code ? fail(new Error('Verification worker exited ' + code)) : done())
  })))
} else {
  for (const region of regions) await verify(region)
}

async function verify(region) {
  const file = await open(resolve(directory, region.file), 'r')
  try {
    const hash = createHash('sha256')
    for await (const chunk of file.createReadStream({ autoClose: false })) hash.update(chunk)
    if (hash.digest('hex') !== region.sha256 || (await file.stat()).size !== region.bytes) throw new Error('Corrupt file ' + region.file)
    const source = {
      getKey: () => region.file,
      async getBytes(offset, length) {
        const size = Math.min(region.bytes - offset, length)
        const data = new ArrayBuffer(size)
        const { bytesRead } = await file.read(new Uint8Array(data), 0, size, offset)
        if (bytesRead !== size) throw new Error('Short read in ' + region.file)
        return { data }
      },
    }
    // Avoid creating a DecompressionStream and a Response per tile on country builds.
    const pm = new PMTiles(source, undefined, async (data, compression) => {
      if (compression === Compression.None) return data
      if (compression !== Compression.Gzip) throw new Error('Unsupported tile compression')
      const bytes = gunzipSync(new Uint8Array(data))
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)
    })
    const read = regionalReader(source, pm)
    const header = await pm.getHeader()
    if ((await pm.getMetadata()).encoding !== 'ride-world-v1') throw new Error('Wrong regional encoding')
    let tiles = 0, ways = 0, marks = 0
    async function walk(offset, length, depth) {
      if (depth > 3) throw new Error('Too many nested directories')
      for (const entry of await pm.cache.getDirectory(source, offset, length, header)) {
        if (!entry.runLength) {
          await walk(header.leafDirectoryOffset + entry.offset, entry.length, depth + 1)
          continue
        }
        for (let i = 0; i < entry.runLength; i++) {
          const [z, x, y] = tileIdToZxy(entry.tileId + i)
          if (z !== 10 && z !== 13) throw new Error('Unexpected zoom')
          const result = await read({ z, x, y, layer: z === 13 ? 'graph' : 'marks' })
          if (!result) throw new Error('Missing tile ' + [z, x, y].join('/'))
          if (z === 13) ways += result.graph.ways.length
          else marks += result.marks.length
          tiles++
        }
      }
    }
    await walk(header.rootDirectoryOffset, header.rootDirectoryLength, 0)
    if (!ways || tiles !== header.numAddressedTiles) throw new Error('Incomplete region ' + region.file)
    console.log(region.id, { tiles, wayOccurrences: ways, marks, bytes: region.bytes })
  } finally {
    await file.close()
  }
}
