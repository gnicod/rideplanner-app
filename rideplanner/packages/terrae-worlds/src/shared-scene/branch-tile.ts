import * as THREE from 'three'

// One repeating patch of overlapping sprays. Paint a cool recess first,
// then a row of tapered strokes on either side of the shoot. The light
// pattern stays on the branches through wind, seasonal tints and fades.
const size = 256
type Crown = 'needles' | 'broadleaf'
const patterns: Partial<Record<Crown, Uint8Array>> = {}

function paint(broad: boolean) {
  const pixels = new Uint8Array(size * size).fill(96)
  let seed = 12631
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  function stroke(x: number, y: number, angle: number, length: number, width: number, ink: number, leaf = false) {
    const c = Math.cos(angle), s = Math.sin(angle)
    const rx = Math.ceil(Math.hypot(length * c, width * s))
    const ry = Math.ceil(Math.hypot(length * s, width * c))
    const u = Math.floor(x), v = Math.floor(y)
    for (let j = v - ry; j <= v + ry; j++) {
      for (let i = u - rx; i <= u + rx; i++) {
        const a = ((i - x) * c + (j - y) * s) / length
        const b = ((j - y) * c - (i - x) * s) / width
        // The two faces catch the light differently. A fine vein and
        // a brighter tip survive up close, then blend into the mip chain.
        const edge = leaf ? b / (1 - (broad ? .22 : .36) * a) : b
        const weight = 1 - a * a - edge * edge
        if (weight <= 0) continue
        const k = (j & (size - 1)) * size + (i & (size - 1))
        const pigment = leaf
          ? ink + 24 * a + (edge > 0 ? 17 : -22) + 32 * Math.max(0, 1 - Math.abs(b) * 6)
          : ink
        pixels[k] += (Math.max(0, Math.min(255, pigment)) - pixels[k]) * Math.min(1, weight * (leaf ? 3 : 1.8))
      }
    }
  }

  for (let i = 0; i < (broad ? 183 : 245); i++) {
    const x = random() * size, y = random() * size
    const a = .35 + 2.45 * random()
    const c = Math.cos(a), s = Math.sin(a)
    const light = (broad ? 78 : 99) + 75 * random()
    const reach = 9 + 10 * random()
    stroke(x, y, a, reach * 1.35, reach * .68, light * .55)
    stroke(x, y, a, reach, .85, light * .85)
    for (let j = -4; j <= 4; j++) {
      const along = reach * j * .21
      const spread = (j % 2 ? 1 : -1) * (2 + 2.6 * random())
      const length = reach * (.32 + .22 * random())
      const width = (broad ? 2.8 : .9) + 1.5 * random()
      const angle = a + spread * (broad ? .27 : .19)
      const px = x + along * c - spread * s, py = y + along * s + spread * c
      const ink = light + j * 8 + random() * 41
      stroke(px, py, angle, length, width, ink, true)
      if (!broad) {
        // A shorter, finer needle breaks the outline on each side.
        stroke(px + 2 * c, py + 2 * s, angle - spread * .045, length * .82, .72, ink * .94, true)
      }
    }
  }
  return pixels
}

export function branchTile(crown: Crown = 'needles') {
  // Retain the pigment only. Each scene owns its texture and can release
  // the GPU allocation without changing another view's material.
  const pattern = patterns[crown] ??= paint(crown === 'broadleaf')
  const tile = new THREE.DataTexture(pattern.slice(), size, size, THREE.RedFormat)
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  tile.magFilter = THREE.LinearFilter
  tile.minFilter = THREE.LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}
