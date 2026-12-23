#!/usr/bin/env node
// @ts-check
// Before/after for two shot directories (any two runs of w3d-shots, or two hand-made folders
// of PNGs): pixel diff per file name, summary.txt biggest change first, compare.png with
// before | after | heat rows. Light work (no 3D): no lock needed.
//   node tools/w3d-sheet.mjs --before .w3d-shots/<run-a> --after .w3d-shots/<run-b> [--out dir] [--threshold 24] [--flag-pct 2]

import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from './lib/shot-list.mjs'
import { formatSummary, rankDiffs } from './lib/diff.mjs'
import { compareHtml, dataUrl, diffImages, renderHtml } from './lib/sheet.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const { flags } = parseArgs(process.argv.slice(2))
if (!flags.before || !flags.after) {
  console.log('usage: node tools/w3d-sheet.mjs --before <dir> --after <dir> [--out <dir>] [--threshold 24] [--flag-pct 2] [--cell-w 420]')
  process.exit(flags.help ? 0 : 1)
}
const before = resolve(String(flags.before))
const after = resolve(String(flags.after))
const out = resolve(String(flags.out ?? after))
mkdirSync(out, { recursive: true })
const pngs = (d) => readdirSync(d).filter((f) => f.endsWith('.png') && !['sheet.png', 'compare.png'].includes(f))
const names = [...new Set([...pngs(before), ...pngs(after)])].sort()
const pairs = names.map((f) => ({ name: f.replace(/\.png$/, ''), before: join(before, f), after: join(after, f) }))

const { chromium } = await import(pathToFileURL(join(ROOT, 'e2e', 'node_modules', 'playwright', 'index.mjs')).href)
const browser = await chromium.launch()
try {
  const flagPct = Number(flags['flag-pct'] ?? 2)
  const diffs = await diffImages(browser, pairs, { threshold: Number(flags.threshold ?? 24), heat: true })
  writeFileSync(join(out, 'summary.txt'), formatSummary(diffs, { baseline: before, flagPct }))
  const byName = new Map(pairs.map((p) => [p.name, p]))
  const rows = rankDiffs(diffs).map((d) => ({ name: d.name, before: dataUrl(byName.get(d.name)?.before ?? null), after: dataUrl(byName.get(d.name)?.after ?? null), heat: d.heat, label: d.pct === null ? `n/a (${d.note})` : `${d.pct.toFixed(2)} % changed · mean Δ ${d.meanDelta?.toFixed(1)}`, flag: d.pct === null || d.pct >= flagPct }))
  const cellW = Number(flags['cell-w'] ?? 420)
  await renderHtml(browser, compareHtml({ title: `before: ${before}\nafter: ${after}`, cellW, rows }), join(out, 'compare.png'), 3 * (cellW + 10) + 32)
  console.log(formatSummary(diffs, { baseline: before, flagPct }))
  console.log(`wrote ${join(out, 'summary.txt')} and ${join(out, 'compare.png')}`)
} finally {
  await browser.close()
}
