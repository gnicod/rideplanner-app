#!/usr/bin/env node
// S7: numbers of two plan plots (tools/world-v2-harness/plan-view.ts: filter 0, RGB 8 bit): the share of pixels the patchwork changed,
// the distinct tones (16 levels per channel) of each, and the hue / saturation / luma ranges of the changed pixels.
//   node tools/world-v2-render/plan-stats.mjs off.png on.png
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'

function decode(path) {
  const b = readFileSync(path)
  let o = 8, w = 0, h = 0
  const idat = []
  while (o < b.length) {
    const len = b.readUInt32BE(o)
    const type = b.toString('ascii', o + 4, o + 8)
    if (type === 'IHDR') { w = b.readUInt32BE(o + 8); h = b.readUInt32BE(o + 12) }
    if (type === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + len))
    o += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const d = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y++) d.set(raw.subarray(y * (w * 3 + 1) + 1, (y + 1) * (w * 3 + 1)), y * w * 3)
  return { w, h, d }
}
const hsv = (r, g, b) => {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, mx ? d / mx : 0, 0.299 * r + 0.587 * g + 0.114 * b]
}
const [pa, pb] = process.argv.slice(2)
const A = decode(pa), B = decode(pb)
let tot = 0, ch = 0, sum = 0
const tonesA = new Set(), tonesB = new Set()
const hs = [], ss = [], ls = []
// Distinct tones inside the farmland region (the pixels the patchwork changed): off paints one tone per field of the lattice, on one per parcel
const farmA = new Set(), farmB = new Set()
for (let i = 0; i < A.w * A.h; i++) {
  const o = i * 3
  const ra = A.d[o], ga = A.d[o + 1], ba = A.d[o + 2], rb = B.d[o], gb = B.d[o + 1], bb = B.d[o + 2]
  if (ra === 18 && ga === 18 && ba === 18) continue
  tot++
  tonesA.add(((ra >> 4) << 8) | ((ga >> 4) << 4) | (ba >> 4))
  tonesB.add(((rb >> 4) << 8) | ((gb >> 4) << 4) | (bb >> 4))
  const d = Math.max(Math.abs(ra - rb), Math.abs(ga - gb), Math.abs(ba - bb))
  sum += d
  if (d > 3) { ch++; farmA.add(((ra >> 4) << 8) | ((ga >> 4) << 4) | (ba >> 4)); farmB.add(((rb >> 4) << 8) | ((gb >> 4) << 4) | (bb >> 4)); const [h, s, l] = hsv(rb, gb, bb); hs.push(h); ss.push(s); ls.push(l) }
}
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0 }
console.log(`${pb.split('/').pop()}: px ${tot}, changed ${ch} (${((100 * ch) / tot).toFixed(1)} %), mean abs ${(sum / tot).toFixed(2)}, distinct tones off ${tonesA.size} on ${tonesB.size}`)
console.log(`  farmland region (changed pixels): distinct tones off ${farmA.size} on ${farmB.size}`)
console.log(`  changed pixels hue p5/p50/p95 ${q(hs, 0.05).toFixed(0)}/${q(hs, 0.5).toFixed(0)}/${q(hs, 0.95).toFixed(0)}, sat ${q(ss, 0.05).toFixed(2)}/${q(ss, 0.5).toFixed(2)}/${q(ss, 0.95).toFixed(2)}, luma ${q(ls, 0.05).toFixed(0)}/${q(ls, 0.5).toFixed(0)}/${q(ls, 0.95).toFixed(0)}`)
