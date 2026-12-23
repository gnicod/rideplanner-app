// World v2 bake worker (J15): the harness config the world code reads at import (env.ts), built from the process arguments and env.
// Imported FIRST by the worker bundle, so globalThis.__HARNESS exists when env.ts loads.
//
//   BAKE_API_URL     where tile misses are read (default http://backend:3000/v1), the URLs the phone uses
//   BAKE_CACHE_DIR   per-process tile cache (default <tmp>/world-bake-cache): api/ (wiped per job) and dem/ (kept)
//   --cache DIR / --dem DIR / --fetch / --api URL   the --once mode, as the bake tool (no flag = the caches only, read-only)
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const args = process.argv.slice(2)
const flag = (k: string): string | undefined => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : undefined
}
const once = args.includes('--once')
const base = resolve(process.env.BAKE_CACHE_DIR || join(tmpdir(), 'world-bake-cache'))
const api = flag('--api') ?? (once ? undefined : process.env.BAKE_API_URL || 'http://backend:3000/v1')

export const BAKE_CACHE = resolve(flag('--cache') ?? join(base, 'api'))
export const BAKE_DEM = resolve(flag('--dem') ?? join(base, 'dem'))
;(globalThis as unknown as Record<string, unknown>).__HARNESS = {
  cache: BAKE_CACHE,
  dem: BAKE_DEM,
  fetch: !!api || args.includes('--fetch'),
  live: api,
  search: '?w3ddev&w3dseason=summer&w3dq=off&w3dlife=0&w3dautoprobe=off&ff=worldv2',
}
mkdirSync(BAKE_CACHE, { recursive: true })
