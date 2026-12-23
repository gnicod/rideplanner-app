#!/usr/bin/env node
// BB1 pixel check: the largest connected regions of near-black pixels (all channels under 12) in a PNG frame.
//   node tools/world-v2-render/blackbox-check.mjs frame.png [more.png] [--min 400] [--skip-bottom 0.45] [--thr 12]
// --skip-bottom: ignore the bottom share of the frame (the loader card / HUD sit there). Exit code 1 when a region exceeds --min px.
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'

function decode(path) {
  const b = readFileSync(path)
  let o = 8
  let w = 0
  let h = 0
  let ch = 3
  const idat = []
  while (o < b.length) {
    const l = b.readUInt32BE(o)
    const t = b.toString('ascii', o + 4, o + 8)
    if (t === 'IHDR') { w = b.readUInt32BE(o + 8); h = b.readUInt32BE(o + 12); ch = b[o + 17] === 6 ? 4 : 3 }
    if (t === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + l))
    o += 12 + l
  }
  const raw = inflateSync(Buffer.concat(idat))
  const st = w * ch
  const out = Buffer.alloc(h * st)
  let q = 0
  for (let y = 0; y < h; y++) {
    const f = raw[q++]
    for (let x = 0; x < st; x++) {
      const a = x >= ch ? out[y * st + x - ch] : 0
      const u = y ? out[(y - 1) * st + x] : 0
      const c = x >= ch && y ? out[(y - 1) * st + x - ch] : 0
      let v = raw[q++]
      if (f === 1) v += a
      else if (f === 2) v += u
      else if (f === 3) v += (a + u) >> 1
      else if (f === 4) { const p = a + u - c; const pa = Math.abs(p - a); const pb = Math.abs(p - u); const pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? u : c }
      out[y * st + x] = v & 255
    }
  }
  return { w, h, ch, d: out }
}

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? Number(args[i + 1]) : d }
const min = opt('--min', 400)
const skipBottom = opt('--skip-bottom', 0)
const thr = opt('--thr', 12)
const files = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')))
let fail = false
for (const f of files) {
  const { w, h, ch, d } = decode(f)
  const hh = Math.floor(h * (1 - skipBottom))
  const dark = new Uint8Array(w * hh)
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * ch; if (d[i] < thr && d[i + 1] < thr && d[i + 2] < thr) dark[y * w + x] = 1 }
  const seen = new Uint8Array(w * hh)
  const regions = []
  const stack = []
  for (let s = 0; s < w * hh; s++) {
    if (!dark[s] || seen[s]) continue
    let n = 0
    let x0 = w, y0 = hh, x1 = 0, y1 = 0
    stack.push(s)
    seen[s] = 1
    while (stack.length) {
      const p = stack.pop()
      const x = p % w
      const y = (p - x) / w
      n++
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= hh) continue
        const k = ny * w + nx
        if (dark[k] && !seen[k]) { seen[k] = 1; stack.push(k) }
      }
    }
    regions.push({ px: n, bbox: [x0, y0, x1, y1] })
  }
  regions.sort((a, b) => b.px - a.px)
  const big = regions.filter((r) => r.px > min)
  console.log(`BLACKBOX ${f} ${w}x${h} dark ${dark.reduce((a, b) => a + b, 0)} px, regions>${min}: ${big.length}`, JSON.stringify(regions.slice(0, 3)))
  if (big.length) fail = true
}
process.exit(fail ? 1 : 0)
