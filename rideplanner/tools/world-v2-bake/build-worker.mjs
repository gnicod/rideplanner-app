#!/usr/bin/env node
// Builds dist-bake/bake-worker.mjs (J15): the bake worker as one Node bundle. bull and ioredis stay external (the image installs them).
import { bundleForNode } from '../world-v2-harness/bundle.mjs'
import { statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const out = resolve(root, 'dist-bake/bake-worker.mjs')
await bundleForNode("import './tools/world-v2-bake/worker'", 'world-v2-bake', 'bake-worker.mjs', {
  outfile: out,
  external: ['bull', 'ioredis'],
  sourcemap: false,
  minify: false,
})
console.log(`${out}: ${(statSync(out).size / 1024).toFixed(0)} kB`)
