import * as THREE from 'three'

// One repeating patch of overlapping sprays. Paint a cool recess first,
// then a row of tapered strokes on either side of the shoot. The light
// pattern stays on the branches through wind, seasonal tints and fades.
const size = 256
let pattern: Uint8Array | undefined

function paint() {
  const pixels = new Uint8Array(size * size).fill(96)
  let seed = 12631
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }

  function stroke(x: number, y: number, angle: number, length: number, width: number, ink: number) {
    const c = Math.cos(angle), s = Math.sin(angle)
    const rx = Math.ceil(Math.hypot(length * c, width * s))
    const ry = Math.ceil(Math.hypot(length * s, width * c))
    const u = Math.floor(x), v = Math.floor(y)
    for (let j = v - ry; j <= v + ry; j++) {
      for (let i = u - rx; i <= u + rx; i++) {
        const a = ((i - x) * c + (j - y) * s) / length
        const b = ((j - y) * c - (i - x) * s) / width
        const weight = 1 - a * a - b * b
        if (weight <= 0) continue
        const k = (j & (size - 1)) * size + (i & (size - 1))
        pixels[k] += (ink - pixels[k]) * Math.min(1, weight * 1.8)
      }
    }
  }

  for (let i = 0; i < 245; i++) {
    const x = random() * size, y = random() * size
    const a = .35 + 2.45 * random()
    const c = Math.cos(a), s = Math.sin(a)
    const light = 103 + 75 * random()
    const reach = 9 + 10 * random()
    stroke(x, y, a, reach * 1.35, reach * .68, light * .55)
    for (let j = -4; j <= 4; j++) {
      const along = reach * j * .21
      const spread = (j % 2 ? 1 : -1) * (2 + 2.6 * random())
      stroke(x + along * c - spread * s, y + along * s + spread * c,
        a + spread * .19, reach * (.32 + .22 * random()), 1.1 + 1.5 * random(),
        light + j * 8 + random() * 41)
    }
  }
  return pixels
}

export function branchTile() {
  // Retain the pigment only. Each scene owns its texture and can release
  // the GPU allocation without changing another view's material.
  pattern ??= paint()
  const tile = new THREE.DataTexture(pattern.slice(), size, size, THREE.RedFormat)
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping
  tile.magFilter = THREE.LinearFilter
  tile.minFilter = THREE.LinearMipmapLinearFilter
  tile.generateMipmaps = true
  tile.needsUpdate = true
  return tile
}
