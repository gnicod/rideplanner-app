#!/usr/bin/env node
// BB1-2 pixel diff of two same-size PNG frames: how many pixels differ by more than --thr (default 3 of 255) in any channel,
// the bounding box of those, and how many fall outside an optional --ignore x0,y0,x1,y1 box (the injected quad).
//   node tools/world-v2-render/pixdiff.mjs a.png b.png [--thr 3] [--ignore x0,y0,x1,y1]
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
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const thr = Number(opt('--thr', 3))
const ig = opt('--ignore', '') ? opt('--ignore', '').split(',').map(Number) : null
const files = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')))
const A = decode(files[0])
const B = decode(files[1])
if (A.w !== B.w || A.h !== B.h) { console.log('size differs'); process.exit(2) }
let n = 0, out = 0, mx = 0
let x0 = A.w, y0 = A.h, x1 = 0, y1 = 0
for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) {
  const i = (y * A.w + x) * A.ch
  const j = (y * B.w + x) * B.ch
  const dm = Math.max(Math.abs(A.d[i] - B.d[j]), Math.abs(A.d[i + 1] - B.d[j + 1]), Math.abs(A.d[i + 2] - B.d[j + 2]))
  if (dm > mx) mx = dm
  if (dm <= thr) continue
  n++
  if (x < x0) x0 = x
  if (x > x1) x1 = x
  if (y < y0) y0 = y
  if (y > y1) y1 = y
  if (!ig || x < ig[0] || x > ig[2] || y < ig[1] || y > ig[3]) out++
}
console.log(`PIXDIFF ${A.w}x${A.h} differing(>${thr}) ${n}, outside ignore ${out}, max channel diff ${mx}, bbox ${n ? [x0, y0, x1, y1].join(',') : '-'}`)
