// S7 dev: a top-down plot of the ground of the cells that hold farmland parcels (HARNESS_PLAN=<png path>), so the patchwork can be
// seen and measured without a browser. Not a render of the lit world: it is the vertex colour as painted (linear working space
// shown as sRGB) with, per pixel, the cell's parcel raster laid over it the way the terrain fragment does (S7b: bilinear sample, mix
// by its alpha); roads and houses are separate meshes and appear as holes.
import { deflateSync } from 'node:zlib'
import { writeFileSync } from 'node:fs'
import * as THREE from 'three'

function crc32(buf: Uint8Array): number {
  let c = ~0
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i]
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'ascii')
  out.set(data, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

export function writePng(path: string, w: number, h: number, rgb: Uint8Array): void {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0
    raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  writeFileSync(path, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', new Uint8Array(0))]))
}

interface RasterLike { bytes: Uint8Array; nx: number; nz: number; origin: { x: number; y: number }; inv: { x: number; y: number } }
const toLin = (b: number): number => { const c = b / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }

/** The shader's lookup: bilinear, clamp to edge, rgb decoded from sRGB, alpha linear: [r, g, b, a] */
function sampleRaster(r: RasterLike, x: number, z: number): [number, number, number, number] {
  const fx = Math.min(r.nx - 1, Math.max(0, (x - r.origin.x) * r.inv.x * r.nx - 0.5))
  const fz = Math.min(r.nz - 1, Math.max(0, (z - r.origin.y) * r.inv.y * r.nz - 0.5))
  const i = Math.min(r.nx - 2, Math.floor(fx)), j = Math.min(r.nz - 2, Math.floor(fz))
  const tx = fx - i, tz = fz - j
  const out: [number, number, number, number] = [0, 0, 0, 0]
  for (let c = 0; c < 4; c++) {
    const f = c < 3 ? toLin : (v: number) => v / 255
    const k = (j * r.nx + i) * 4 + c
    const top = f(r.bytes[k]) * (1 - tx) + f(r.bytes[k + 4]) * tx
    const bot = f(r.bytes[k + r.nx * 4]) * (1 - tx) + f(r.bytes[k + r.nx * 4 + 4]) * tx
    out[c] = top * (1 - tz) + bot * tz
  }
  return out
}

const toSrgb = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)))

/** Rasterise the terrain meshes of the groups that carry `userData.parcels` into `path`; returns the plot's world window */
export function writePlanView(scene: THREE.Object3D, path: string, metresPerPx = 0): { minX: number; minZ: number; w: number; h: number; cells: number; win: string } | null {
  // The cell with the most parcels (switch on), or the cell whose centre is `HARNESS_PLAN_AT=x,z` (switch off has no parcels to count)
  const at = process.env.HARNESS_PLAN_AT ? process.env.HARNESS_PLAN_AT.split(',').map(Number) : undefined
  const meshes: THREE.Mesh[] = []
  let best = -1
  scene.traverse((o) => {
    const m = o.userData.terrainMesh as THREE.Mesh | undefined
    if (!m) return
    m.geometry.computeBoundingBox()
    const bb = m.geometry.boundingBox!
    if (bb.max.x - bb.min.x > 2000) return
    m.updateWorldMatrix(true, false)
    const c = bb.getCenter(new THREE.Vector3()).applyMatrix4(m.matrixWorld)
    if (at) {
      if (Math.abs(c.x - at[0]) < 5 && Math.abs(c.z - at[1]) < 5) meshes.push(m)
      return
    }
    const n = (o.userData.parcels as { parcels: number } | undefined)?.parcels ?? 0
    if (n > best) {
      best = n
      meshes.length = 0
      meshes.push(m)
    }
  })
  if (!meshes.length) return null
  const v = new THREE.Vector3()
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity
  for (const m of meshes) {
    m.updateWorldMatrix(true, false)
    const pos = m.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)
      if (v.x < minX) minX = v.x
      if (v.x > maxX) maxX = v.x
      if (v.z < minZ) minZ = v.z
      if (v.z > maxZ) maxZ = v.z
    }
  }
  // At most 1800 px on the long side
  if (!metresPerPx) metresPerPx = Math.max(1.5, Math.max(maxX - minX, maxZ - minZ) / 1800)
  const w = Math.ceil((maxX - minX) / metresPerPx)
  const h = Math.ceil((maxZ - minZ) / metresPerPx)
  const img = new Uint8Array(w * h * 3).fill(18)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  for (const m of meshes) {
    const g = m.geometry
    const pos = g.getAttribute('position')
    const col = g.getAttribute('color')
    const ras = process.env.HARNESS_PLAN_NORASTER ? undefined : (m.userData.parcelRaster as RasterLike | undefined)
    if (!col) continue
    const idx = g.getIndex()
    const n = idx ? idx.count : pos.count
    for (let t = 0; t < n; t += 3) {
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2
      a.fromBufferAttribute(pos, i0).applyMatrix4(m.matrixWorld)
      b.fromBufferAttribute(pos, i1).applyMatrix4(m.matrixWorld)
      c.fromBufferAttribute(pos, i2).applyMatrix4(m.matrixWorld)
      const ax = (a.x - minX) / metresPerPx, ay = (a.z - minZ) / metresPerPx
      const bx = (b.x - minX) / metresPerPx, by = (b.z - minZ) / metresPerPx
      const cx = (c.x - minX) / metresPerPx, cy = (c.z - minZ) / metresPerPx
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)))
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)))
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
      if (Math.abs(den) < 1e-9) continue
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5, py = y + 0.5
          const l0 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den
          const l1 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den
          const l2 = 1 - l0 - l1
          if (l0 < 0 || l1 < 0 || l2 < 0) continue
          const o = (y * w + x) * 3
          let r = col.getX(i0) * l0 + col.getX(i1) * l1 + col.getX(i2) * l2
          let gg = col.getY(i0) * l0 + col.getY(i1) * l1 + col.getY(i2) * l2
          let bb = col.getZ(i0) * l0 + col.getZ(i1) * l1 + col.getZ(i2) * l2
          if (ras) {
            const q = sampleRaster(ras, minX + px * metresPerPx, minZ + py * metresPerPx)
            r += (q[0] - r) * q[3]
            gg += (q[1] - gg) * q[3]
            bb += (q[2] - bb) * q[3]
          }
          img[o] = toSrgb(r)
          img[o + 1] = toSrgb(gg)
          img[o + 2] = toSrgb(bb)
        }
      }
    }
  }
  writePng(path, w, h, img)
  const mc = meshes[0].geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(meshes[0].matrixWorld)
  return { minX, minZ, w, h, cells: meshes.length, win: `${mc.x.toFixed(1)},${mc.z.toFixed(1)}` }
}
