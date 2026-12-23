// Measure static imports in the client build, excluding lazy chunks until selected.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'

const dir = resolve(process.argv[2] ?? 'dist', 'assets')
const files = readdirSync(dir)
const chunks = new Map()
function measure(name, base = new Set()) {
  const entry = files.find(file => file.startsWith(name + '-') && file.length === name.length + 12 && file.endsWith('.js'))
  if (!entry) {
    if (name === 'rideapp' || name === 'World3dView') throw new Error('Missing ' + name)
    return
  }
  const seen = new Set(base)
  let gzip = 0
  let raw = 0
  function visit(file) {
    if (seen.has(file)) return
    seen.add(file)
    if (!chunks.has(file)) {
      const code = readFileSync(resolve(dir, file))
      const deps = [...code.toString().matchAll(/(?:from|import)\s*['"]\.\/([^'"]+\.js)['"]/g)].map(m => m[1])
      chunks.set(file, { deps, raw: code.length, gzip: gzipSync(code).length })
    }
    const chunk = chunks.get(file)
    raw += chunk.raw
    gzip += chunk.gzip
    chunk.deps.forEach(visit)
  }
  visit(entry)
  console.log(name, { raw, gzip })
  return seen
}
// Lazy chunks can still enter the planner's PWA precache. Inspect every emitted
// chunk, including ones unreachable through the ride's static imports.
for (const file of files.filter(f => f.endsWith('.js'))) {
  const code = readFileSync(resolve(dir, file), 'utf8')
  if (code.includes('__worldV2Fly') || code.includes('1 finger turn + look')) {
    throw new Error('Production build contains the standalone flight demo in ' + file)
  }
}
const home = measure('rideapp')
const view = measure('World3dView', home)
for (const name of ['world-scene', 'ride-world-v2', 'scenic-world']) measure(name, view)
for (const file of files.filter(f => f.startsWith('terrae-') && f.endsWith('.bin'))) {
  console.log(file, statSync(resolve(dir, file)).size)
}
