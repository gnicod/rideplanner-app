#!/usr/bin/env node
// PF1b: mean luma, hue (deg), saturation and mean RGB of named boxes of a PNG frame (fractions of the frame), and the most saturated
// pixel of the magenta route line, and the distinct tones (16 levels a channel, S7b) of each box, so a tuning change is judged by numbers. Boxes: --box name=x0,y0,x1,y1 (0..1), repeatable.
//   node tools/world-v2-render/regions.mjs frame.png [more.png] --box sky=.35,.03,.75,.2 --box ground=.35,.8,.6,.95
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
const files = []
const boxes = []
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--box') {
    const [n, v] = args[++i].split('=')
    boxes.push([n, v.split(',').map(Number)])
  } else files.push(args[i])
}
const L = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b
function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d > 0) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, mx ? d / mx : 0]
}
for (const f of files) {
  const A = decode(f)
  console.log(f.split('/').pop())
  for (const [n, [x0, y0, x1, y1]] of boxes) {
    let sr = 0, sg = 0, sb = 0, c = 0
    const tones = new Set()
    for (let y = Math.floor(y0 * A.h); y < Math.floor(y1 * A.h); y++) for (let x = Math.floor(x0 * A.w); x < Math.floor(x1 * A.w); x++) {
      const i = (y * A.w + x) * A.ch
      sr += A.d[i]; sg += A.d[i + 1]; sb += A.d[i + 2]; c++
      tones.add(((A.d[i] >> 4) << 8) | ((A.d[i + 1] >> 4) << 4) | (A.d[i + 2] >> 4))
    }
    const r = sr / c, g = sg / c, b = sb / c
    const [h, s] = hsv(r, g, b)
    console.log(`  ${n.padEnd(8)} luma ${L(r, g, b).toFixed(1).padStart(6)}  hue ${h.toFixed(0).padStart(3)}  sat ${s.toFixed(3)}  rgb ${r.toFixed(0)},${g.toFixed(0)},${b.toFixed(0)}  tones16 ${tones.size}`)
  }
  // The route line: pixels near #FF2D87 (r high, g low, b mid): their count and the most saturated of them
  let n = 0, best = 0
  for (let k = 0; k < A.w * A.h; k++) {
    const i = k * A.ch
    const r = A.d[i], g = A.d[i + 1], b = A.d[i + 2]
    if (r > 200 && g < 140 && b > 80 && b < 200 && r - g > 90) { n++; best = Math.max(best, hsv(r, g, b)[1]) }
  }
  console.log(`  magenta  px ${n}  max sat ${best.toFixed(3)}`)
}
