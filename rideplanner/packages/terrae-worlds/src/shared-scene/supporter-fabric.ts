import * as THREE from 'three'

// One 64 cm square in garment space. Stitches and folds modify the
// existing dye and club prints. They never paint over a flag or a face.
// Pack the crew neck and cycling jersey side by side, with the same
// neutral border for filtering. Use a single linear channel for both.
export function supporterFabric() {
  const size = 128
  const pixels = new Uint8ClampedArray(2 * size * size)
  function ridge(d: number, width: number) {
    const t = Math.max(0, 1 - d * d / (width * width))
    return t * t
  }
  function fold(d: number, width: number) {
    return .19 * ridge(d - width, width * 1.6) - .31 * ridge(d, width)
  }
  let seed = 1349
  for (let j = 0; j < size; j++) {
    const y = .83 + (j + .5) / 200
    for (let i = 0; i < size; i++) {
      const x = (i + .5) / 200 - .32
      const side = Math.abs(x)
      const n = (j * 2 * size) + i
      if (side > .27 || y < .865 || y > 1.44) {
        pixels[n] = pixels[n + size] = 180
        continue
      }
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const stitch = (j & 3) < 2 ? .11 : -.07
      const grain = .04 * ((seed >>> 24) / 255 - .5)
      const rib = ((i + (j >> 1)) & 1 ? .022 : -.022)
      const underarm = ridge(side - .195, .137)
      const shoulder = side - .117 - .64 * (1.415 - y)
      const collar = y - 1.37 - 2.45 * x * x
      const waist = y - .92 - .16 * x
      // Tension at each armhole, two gathered folds just above the hem
      // and the shadow from the ribbed collar on the upper chest.
      let value = 1 + grain + rib
      value += underarm * (fold(y - 1.14 - .49 * side, .013) + fold(y - 1.15 - .23 * side, .009))
      value += ridge(x - .083, .26) * fold(waist - .017 - .48 * x * x, .018)
      value += ridge(x + .092, .19) * fold(waist - .087 + .36 * x, .013)
      value -= .29 * ridge(collar - .014, .039) * ridge(x, .18)
      value += ridge(y - 1.33, .152) * (fold(shoulder, .008) + stitch * ridge(shoulder + .009, .004))
      value += fold(y - .883, .007)
      pixels[n] = 180 * value
      // Reinforced zip tape with a small pull, on the front only.
      const placket = ridge(x, .015)
      const zip = y < 1.372 ? -.48 * placket + (.44 + stitch) * ridge(x - .0025, .004) : 0
      const tab = ridge(x + .005, .012) * ridge(y - 1.338, .036)
      pixels[n + size] = 180 * (value + zip + .54 * tab)
    }
  }
  const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), 2 * size, size, THREE.RedFormat)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
