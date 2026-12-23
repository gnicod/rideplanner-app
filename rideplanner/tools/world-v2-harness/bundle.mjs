// Shared by run.mjs (the harness) and ../world-v2-bake/bake.mjs: one esbuild bundle of the world under Node (env.ts first, `three`
// through the counting renderer, Vite's import.meta.env baked in, import.meta.glob empty).
import { build, version as esbuildVersion } from 'esbuild'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cachedBundle } from './bundle-cache.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')

/** What the last bundleForNode call did: { hit, ms } (hit = the content-hash cache answered, esbuild did not run) */
export const bundleInfo = { hit: false, ms: 0 }

/** Bundles `entry` (TypeScript source, resolved from the rideplanner root) to node_modules/.cache/<dir>/<name>.mjs and returns the path.
 * opts (J15): outfile, external (packages left to the runtime), sourcemap, minify */
export async function bundleForNode(entry, dir, name, opts = {}) {
  const out = opts.outfile ?? join(root, 'node_modules/.cache', dir, name)
  mkdirSync(dirname(out), { recursive: true })
  const shim = join(here, 'three-headless.ts')
  // Cached by the content hash of every file the build read (bundle-cache.mjs): nothing changed, no esbuild run
  const salt = `${esbuildVersion}\n${entry}\n${JSON.stringify(opts)}\n${readFileSync(fileURLToPath(import.meta.url), 'utf8')}`
  Object.assign(bundleInfo, await cachedBundle(out, process.cwd(), salt, (outfile) => build({
    stdin: { contents: entry, resolveDir: root, loader: 'ts', sourcefile: 'entry.ts' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    metafile: true,
    logLevel: 'error',
    sourcemap: opts.sourcemap ?? 'inline',
    external: opts.external,
    minify: opts.minify,
    define: {
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
      'import.meta.env.MODE': '"production"',
      'import.meta.env.BASE_URL': '"/"',
      'import.meta.env.VITE_API_URL': '"http://harness.invalid/v1"',
      'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"production","BASE_URL":"/","VITE_API_URL":"http://harness.invalid/v1"}',
    },
    plugins: [{
      name: 'harness',
      setup(b) {
        b.onResolve({ filter: /^three$/ }, (a) => (a.importer === shim ? undefined : { path: shim }))
        b.onLoad({ filter: /\.(ts|tsx)$/ }, (a) => {
          const src = readFileSync(a.path, 'utf8')
          if (!src.includes('import.meta.glob')) return undefined
          return { contents: src.replace(/import\.meta\.glob(<[^>]*>)?\([^)]*\)/g, '({})'), loader: a.path.endsWith('x') ? 'tsx' : 'ts' }
        })
        b.onLoad({ filter: /\.(css|svg|png|jpg|webp)$/ }, () => ({ contents: 'export default ""', loader: 'js' }))
      },
    }],
  }).then((r) => r.metafile)))
  return out
}
