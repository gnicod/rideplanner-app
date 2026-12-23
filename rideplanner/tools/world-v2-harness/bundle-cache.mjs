// @ts-check
// Content-hash cache for the harness's esbuild bundle (chore HF). The bundle is a pure function of the files it reads plus the
// build options, so: after a build, keep esbuild's metafile (the input list) beside the bundle with the hash of those inputs;
// the next call reads the same input files, hashes them again and skips esbuild when the hash is the same. A file that is gone
// or a changed option (`salt`) rebuilds. New imports can only come from an edit of a file that is already in the list.
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/** @param {string[]} files absolute paths @param {string} salt */
function hashInputs(files, salt) {
  const h = createHash('sha1')
  h.update(salt)
  for (const f of files) {
    h.update(f)
    h.update('\0')
    try { h.update(readFileSync(f)) } catch { return null }
    h.update('\0')
  }
  return h.digest('hex')
}

/**
 * @param {string} out bundle path (the .mjs the caller imports)
 * @param {string} root the directory esbuild resolves metafile inputs from
 * @param {string} salt anything else the build depends on (options, esbuild version, the entry text)
 * @param {(outfile: string) => Promise<{ inputs: Record<string, unknown> }>} run builds to `outfile` with `metafile: true` and returns the metafile
 * @returns {Promise<{ hit: boolean, ms: number }>}
 */
export async function cachedBundle(out, root, salt, run) {
  const t0 = performance.now()
  const meta = `${out}.inputs.json`
  if (existsSync(out) && existsSync(meta) && !process.env.HARNESS_REBUILD) {
    try {
      const m = JSON.parse(readFileSync(meta, 'utf8'))
      if (m.salt === salt && Array.isArray(m.files) && hashInputs(m.files, salt) === m.hash) return { hit: true, ms: performance.now() - t0 }
    } catch { /* unreadable: rebuild */ }
  }
  mkdirSync(dirname(out), { recursive: true })
  // Build beside the target and rename: two harness processes starting at once never see half a bundle
  const tmp = `${out}.${process.pid}.tmp.mjs`
  const mf = await run(tmp)
  const files = Object.keys(mf.inputs).map((p) => resolve(root, p)).filter((p) => existsSync(p)).sort()
  const hash = hashInputs(files, salt)
  renameSync(tmp, out)
  writeFileSync(`${meta}.${process.pid}`, JSON.stringify({ salt, hash, files }))
  renameSync(`${meta}.${process.pid}`, meta)
  return { hit: false, ms: performance.now() - t0 }
}
