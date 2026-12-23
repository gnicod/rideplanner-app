// @ts-check
// The real-world plan's green-pixel test (4, shot protocol): the share of ground pixels with a
// hue of 70-160° and a saturation over 0.25. The sky is left out as the rows above the horizon
// guess (the top rows while they stay sky-coloured: blue-ish and bright, or the warm haze), and
// course magenta (our route lines) never counts. Reads 8-bit RGB/RGBA PNGs (what Chromium writes)
// with zlib only.
//   node tools/lib/green-share.mjs shot.png [more.png...]   -> one line per file: green %, ground px

import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'

/** Decode an 8-bit, non-interlaced RGB or RGBA PNG into RGBA bytes */
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG')
  let p = 8
  let width = 0
  let height = 0
  let type = 0
  const idat = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p)
    const kind = buf.toString('ascii', p + 4, p + 8)
    const data = buf.subarray(p + 8, p + 8 + len)
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      if (data[8] !== 8 || data[12] !== 0) throw new Error('only 8-bit non-interlaced PNGs')
      type = data[9]
    } else if (kind === 'IDAT') idat.push(data)
    else if (kind === 'IEND') break
    p += 12 + len
  }
  const ch = type === 6 ? 4 : type === 2 ? 3 : 0
  if (!ch) throw new Error(`PNG colour type ${type} not handled`)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * ch
  const out = new Uint8Array(width * height * 4)
  const prev = new Uint8Array(stride)
  const cur = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0
      const b = prev[i]
      const c = i >= ch ? prev[i - ch] : 0
      let v = row[i]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) {
        const pp = a + b - c
        const pa = Math.abs(pp - a)
        const pb = Math.abs(pp - b)
        const pc = Math.abs(pp - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      cur[i] = v & 255
    }
    for (let x = 0; x < width; x++) {
      out[(y * width + x) * 4] = cur[x * ch]
      out[(y * width + x) * 4 + 1] = cur[x * ch + 1]
      out[(y * width + x) * 4 + 2] = cur[x * ch + 2]
      out[(y * width + x) * 4 + 3] = ch === 4 ? cur[x * ch + 3] : 255
    }
    prev.set(cur)
  }
  return { width, height, data: out }
}

/** Hue (degrees) and HSV saturation of an sRGB pixel */
export function hueSat(r, g, b) {
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const d = mx - mn
  const s = mx ? d / mx : 0
  if (!d) return [0, s]
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  if (h < 0) h += 360
  return [h, s]
}

/** Sky-like: bright and blue-dominant, or a pale low-saturation haze */
function skyish(r, g, b) {
  const [h, s] = hueSat(r, g, b)
  const v = Math.max(r, g, b) / 255
  return (v > 0.55 && h >= 185 && h <= 250) || (v > 0.75 && s < 0.22)
}

/** Share of green ground pixels in an RGBA image: { green, ground } */
export function greenShare({ width, height, data }) {
  let ground = 0
  let green = 0
  for (let x = 0; x < width; x++) {
    // Down each column, the sky ends at the first pixel that is not sky-like
    let y = 0
    while (y < height) {
      const i = (y * width + x) * 4
      if (!skyish(data[i], data[i + 1], data[i + 2])) break
      y++
    }
    for (; y < height; y++) {
      const i = (y * width + x) * 4
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const [h, s] = hueSat(r, g, b)
      // Course magenta (our lines): never counted
      if (h >= 300 && h <= 345 && s > 0.5) continue
      ground++
      if (h >= 70 && h <= 160 && s > 0.25) green++
    }
  }
  return { green: ground ? green / ground : 0, ground }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  for (const f of process.argv.slice(2)) {
    const r = greenShare(decodePng(readFileSync(f)))
    console.log(`${(r.green * 100).toFixed(1)}%\t${r.ground}\t${f}`)
  }
}
