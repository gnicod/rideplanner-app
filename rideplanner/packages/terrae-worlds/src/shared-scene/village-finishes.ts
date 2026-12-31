import * as THREE from 'three'
import type { LandscapeStyle } from './landscape-style'

// Each channel is one seamless, linear relief map. The grade keeps the
// broad painted wash, but samples this in the plane of the building for
// the small brush strokes. A single tile covers the entire village kit.
export function villageFinishes() {
  const size = 256
  const pixels = new Uint8ClampedArray(size * size * 4)
  let seed = 1931
  const noise = new Uint8Array(size * size)
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    noise[i] = seed >>> 24
  }
  const sample = (x: number, y: number) => noise[(y & 255) * size + (x & 255)] / 255 - .5
  const wash = (x: number, y: number, step: number) => {
    const u = x & -step, v = y & -step
    const a = (x - u) / step, b = (y - v) / step
    return (sample(u, v) * (1 - a) + sample(u + step, v) * a) * (1 - b) +
      (sample(u, v + step) * (1 - a) + sample(u + step, v + step) * a) * b
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const fleck = sample(x, y), grit = wash(x, y, 4)
      const stain = wash(x, y, 32) + .56 * wash(x, y, 8)
      // Stagger the joints by course. Each adjoining pair shares its edge.
      const level = y + 1.65 * grit + .5 * fleck + 256
      const course = Math.floor(level / 16) & 15
      const sx = x + 117 * course + grit * 3 + 32
      let block = Math.floor(sx / 32)
      const lip = (n: number) => n * 32 + sample((n & 7) * 21, course * 9) * 13
      if (sx < lip(block)) block--
      else if (sx >= lip(block + 1)) block++
      const joint = Math.min(sx - lip(block), lip(block + 1) - sx, level % 16, 16 - level % 16)
      const pigment = sample((block & 7) * 13, course * 19)
      pixels[i] = 135 + 48 * pigment + 23 * grit + 26 * fleck + 23 * stain
        + (joint < .74 ? -83 : joint < 1.65 ? 26 : 0)

      // Lapped boards, with a knot and a nail head along the lap.
      const plank = y >> 4
      const grain = (y & 15) + wash(x, y, 16) * 1.8
      const dx = ((x + 43 * plank) & 127) - 64
      const knot = dx * dx * .055 + (grain - 8) ** 2
      const ring = knot < 3 ? -61 : knot < 19 ? 18 : 0
      pixels[i + 1] = 132 + 58 * sample(17, plank) + 48 * sample(y, x >> 5) + 16 * fleck + ring
        + ((y & 15) < 2 ? -74 : (y & 15) === 2 ? 32 : 0)
        - ((x & 31) < 2 && (y & 15) === 5 ? 63 : 0)

      // Rounded pantile crowns with a dark return below the next course.
      const tile = (x + (y >> 4) * 8) & 15
      const end = (y & 15) + .033 * (tile - 8) ** 2
      pixels[i + 2] = 161 - (tile - 6) ** 2 * 1.46 + fleck * 14
        + 44 * sample(((x + (y >> 4) * 8) & 255) >> 4, y >> 4)
        + (end > 14 ? -69 : end < 2.2 ? 30 : 0)
      // Limewash with worn patches where individual blocks show through.
      const worn = Math.min(1, Math.max(0, (-stain - .13 + grit * .36) * 4))
      pixels[i + 3] = 130 + stain * 65 + 33 * grit + 24 * fleck + worn * (pixels[i] - 152)
    }
  }
  const tile = new THREE.DataTexture(new Uint8Array(pixels.buffer), size, size)
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  tile.magFilter = THREE.LinearFilter
  tile.minFilter = THREE.LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}

// Before indexing, the two pane coordinates are spare on every opaque
// surface. Tag the finish without adding another attribute or splitting
// any triangles. Keep the lamp and pane groups intact.
export function markFinishes(g: THREE.BufferGeometry, name: string, wall?: LandscapeStyle['wall']) {
  const { position, normal, color, aPane, aPart } = g.attributes
  if (!normal || !aPane || !aPart || !color) return
  const timber = name === 'chalet' || name === 'field-barn'
  const stone = wall === 'slate' || name === 'cottage' || name === 'bastide'
  for (let i = 0; i < position.count; i++) {
    if (aPart.getX(i) !== 0) continue
    const up = normal.getY(i)
    let finish = 0
    if (up > .18 && up < .99) {
      finish = wall === 'slate' || name === 'cottage' ? 5 : 3
    } else if (Math.abs(up) < .14) {
      const wood = Math.max(color.getX(i), color.getY(i), color.getZ(i)) < .29
      finish = wood || (timber && color.getY(i) < .24) ? 2 : stone ? 1 : 4
    }
    aPane.setX(i, finish / 255)
  }
}
