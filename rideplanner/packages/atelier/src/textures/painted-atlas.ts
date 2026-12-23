import * as THREE from 'three'

export interface PaintedAtlas {
  grassTex: THREE.Texture
  grassNrm: THREE.Texture
  cliffTex: THREE.Texture
  cliffNrm: THREE.Texture
  montserratCliffTex: THREE.Texture
  montserratCliffNrm: THREE.Texture
  stoneWallTex: THREE.Texture
  stoneWallNrm: THREE.Texture
  asphaltTex: THREE.Texture
  asphaltNrm: THREE.Texture
  roofTileTex: THREE.Texture
  roofTileNrm: THREE.Texture
  stuccoTex: THREE.Texture
  stuccoNrm: THREE.Texture
  leafAtlasTex: THREE.Texture
  ghibliPuffTex: THREE.Texture
  montserratGroundTex: THREE.Texture
  montserratGroundNrm: THREE.Texture
  skyPanoramaTex: THREE.Texture
  barkTex: THREE.Texture
  grassTuftTex: THREE.Texture
  dispose(): void
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function solidFallbackTex(rgba: [number, number, number, number], srgb: boolean, repeat = true): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array(rgba), 1, 1, THREE.RGBAFormat)
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Failed to create 2D context for Atelier texture')
  return [c, ctx]
}

function wrapDraw(size: number, draw: (ox: number, oy: number) => void): void {
  for (let ox = -size; ox <= size; ox += size) {
    for (let oy = -size; oy <= size; oy += size) {
      draw(ox, oy)
    }
  }
}

function dilateTransparentRgb(tex: THREE.Texture, passes = 6): void {
  if (typeof document === 'undefined' || !tex.image) return
  const img = tex.image as HTMLImageElement | HTMLCanvasElement
  const w = 'naturalWidth' in img ? img.naturalWidth || img.width : img.width
  const h = 'naturalHeight' in img ? img.naturalHeight || img.height : img.height
  if (!w || !h) return
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.drawImage(img as CanvasImageSource, 0, 0, w, h)
  const imgData = ctx.getImageData(0, 0, w, h)
  const d = imgData.data
  const filled = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    // Strict opaque leaf core (>= 0.72 alpha) seeds dilation so all dark/brownish alpha fringes are purged
    if (d[i * 4 + 3] >= 185) filled[i] = 1
  }
  const nextFilled = new Uint8Array(filled)
  const nextRgb = new Uint8ClampedArray(d)
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x
        if (filled[idx]) continue
        let rSum = 0
        let gSum = 0
        let bSum = 0
        let cnt = 0
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy
          if (ny < 0 || ny >= h) continue
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx
            if (nx < 0 || nx >= w || (dx === 0 && dy === 0)) continue
            const nIdx = ny * w + nx
            if (filled[nIdx]) {
              const p = nIdx * 4
              rSum += d[p]
              gSum += d[p + 1]
              bSum += d[p + 2]
              cnt++
            }
          }
        }
        if (cnt > 0) {
          const p = idx * 4
          nextRgb[p] = Math.round(rSum / cnt)
          nextRgb[p + 1] = Math.round(gSum / cnt)
          nextRgb[p + 2] = Math.round(bSum / cnt)
          nextFilled[idx] = 1
        }
      }
    }
    d.set(nextRgb)
    filled.set(nextFilled)
  }
  ctx.putImageData(imgData, 0, 0)
  tex.image = canvas
}

function loadPaintedTexture(
  loader: THREE.TextureLoader,
  url: string,
  {
    srgb = true,
    repeat = true,
    anisotropy = 4,
    fallbackColor = '#ffffff',
    dilateAlpha = false,
  }: { srgb?: boolean; repeat?: boolean; anisotropy?: number; fallbackColor?: string; dilateAlpha?: boolean } = {},
): THREE.Texture {
  const tex: THREE.Texture = loader.load(url, (loaded) => {
    if (dilateAlpha) dilateTransparentRgb(loaded, 6)
    loaded.needsUpdate = true
  })
  // The atlas is optional on offline installations. TextureLoader replaces this
  // image on success and otherwise keeps a usable colour or flat normal.
  const [canvas, ctx] = makeCanvas(128, 128)
  ctx.fillStyle = fallbackColor
  if (dilateAlpha) {
    // Leaves and crowns use four separately cropped sprites.
    const rng = mulberry32(1907)
    for (const x of [32, 96]) for (const y of [32, 96]) {
      for (let i = 0; i < 80; i++) {
        const a = i * 2.4
        const r = Math.sqrt(rng()) * 22
        const dy = r * Math.sin(a)
        ctx.fillStyle = dy < -8 ? '#95ae62' : dy > 10 ? '#416344' : fallbackColor
        ctx.beginPath()
        ctx.arc(x + r * Math.cos(a), y + dy, 3 + rng() * 5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  } else {
    ctx.fillRect(0, 0, 128, 128)
  }
  tex.image = canvas
  tex.needsUpdate = true
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.anisotropy = anisotropy
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  return tex
}

function paintBark(anisotropy: number): THREE.CanvasTexture {
  const S = 256
  const [c, ctx] = makeCanvas(S, S)
  const rng = mulberry32(31907)
  ctx.fillStyle = '#946b50'
  ctx.fillRect(0, 0, S, S)

  const plates = ['#b08362', '#c29776', '#734f3b', '#9c7154']
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = plates[Math.floor(rng() * plates.length)]
    ctx.globalAlpha = 0.45 + rng() * 0.35
    const x = rng() * S
    const y = rng() * S
    const w = 5 + rng() * 14
    const h = 24 + rng() * 56
    wrapDraw(S, (ox, oy) => {
      ctx.beginPath()
      ctx.roundRect(x + ox, y + oy, w, h, 3)
      ctx.fill()
    })
  }
  ctx.globalAlpha = 1
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = anisotropy
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}

function paintGrassTuft(anisotropy: number): THREE.CanvasTexture {
  const S = 256
  const [c, ctx] = makeCanvas(S, S)
  const rng = mulberry32(6619)
  ctx.clearRect(0, 0, S, S)

  const blades = 26
  for (let i = 0; i < blades; i++) {
    const t = i / (blades - 1)
    const bx = S * (0.2 + t * 0.6)
    const lean = (t - 0.5) * 95 + (rng() - 0.5) * 18
    const tipY = S * (0.14 + rng() * 0.32)
    ctx.fillStyle = rng() > 0.4 ? '#6e9444' : rng() > 0.5 ? '#8cae54' : '#436939'
    ctx.beginPath()
    ctx.moveTo(bx - 5, S)
    ctx.quadraticCurveTo(bx + lean * 0.45 - 3, (S + tipY) * 0.52, bx + lean, tipY)
    ctx.quadraticCurveTo(bx + lean * 0.45 + 4, (S + tipY) * 0.54, bx + 5, S)
    ctx.closePath()
    ctx.fill()
  }

  const flowerCols = ['#f3edd6', '#e7deba', '#d8e3e6', '#ebd0d6']
  for (let i = 0; i < 3; i++) {
    const fx = S * (0.24 + rng() * 0.52)
    const fy = S * (0.26 + rng() * 0.36)
    const col = flowerCols[Math.floor(rng() * flowerCols.length)]
    ctx.fillStyle = col
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2
      ctx.beginPath()
      ctx.ellipse(fx + Math.cos(a) * 3.8, fy + Math.sin(a) * 3.8, 3.3, 2.4, a, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#d49a42'
    ctx.beginPath()
    ctx.arc(fx, fy, 2.2, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.anisotropy = anisotropy
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}

export function createPaintedAtlas(maxAnisotropy = 4): PaintedAtlas {
  if (typeof document === 'undefined') {
    const grassTex = solidFallbackTex([112, 146, 72, 255], true)
    const grassNrm = solidFallbackTex([128, 128, 255, 255], false)
    const cliffTex = solidFallbackTex([207, 158, 104, 255], true)
    const cliffNrm = solidFallbackTex([128, 128, 255, 255], false)
    const montserratCliffTex = solidFallbackTex([196, 146, 124, 255], true)
    const montserratCliffNrm = solidFallbackTex([128, 128, 255, 255], false)
    const stoneWallTex = solidFallbackTex([223, 205, 169, 255], true)
    const stoneWallNrm = solidFallbackTex([128, 128, 255, 255], false)
    const asphaltTex = solidFallbackTex([167, 160, 153, 255], true)
    const asphaltNrm = solidFallbackTex([128, 128, 255, 255], false)
    const roofTileTex = solidFallbackTex([207, 119, 67, 255], true)
    const roofTileNrm = solidFallbackTex([128, 128, 255, 255], false)
    const stuccoTex = solidFallbackTex([245, 239, 228, 255], true)
    const stuccoNrm = solidFallbackTex([128, 128, 255, 255], false)
    const leafAtlasTex = solidFallbackTex([76, 132, 62, 255], true, false)
    const ghibliPuffTex = solidFallbackTex([76, 128, 52, 255], true, false)
    const montserratGroundTex = solidFallbackTex([84, 114, 56, 255], true)
    const montserratGroundNrm = solidFallbackTex([128, 128, 255, 255], false)
    const skyPanoramaTex = solidFallbackTex([130, 192, 238, 255], true, true)
    const barkTex = solidFallbackTex([126, 82, 58, 255], true)
    const grassTuftTex = solidFallbackTex([112, 148, 68, 255], true, false)
    const all = [
      grassTex,
      grassNrm,
      cliffTex,
      cliffNrm,
      montserratCliffTex,
      montserratCliffNrm,
      stoneWallTex,
      stoneWallNrm,
      asphaltTex,
      asphaltNrm,
      roofTileTex,
      roofTileNrm,
      stuccoTex,
      stuccoNrm,
      leafAtlasTex,
      ghibliPuffTex,
      montserratGroundTex,
      montserratGroundNrm,
      skyPanoramaTex,
      barkTex,
      grassTuftTex,
    ]
    return {
      grassTex,
      grassNrm,
      cliffTex,
      cliffNrm,
      montserratCliffTex,
      montserratCliffNrm,
      stoneWallTex,
      stoneWallNrm,
      asphaltTex,
      asphaltNrm,
      roofTileTex,
      roofTileNrm,
      stuccoTex,
      stuccoNrm,
      leafAtlasTex,
      ghibliPuffTex,
      montserratGroundTex,
      montserratGroundNrm,
      skyPanoramaTex,
      barkTex,
      grassTuftTex,
      dispose: () => all.forEach((t) => t.dispose()),
    }
  }

  const aniso = Math.max(1, Math.min(8, maxAnisotropy))
  const loader = new THREE.TextureLoader()

  const grassTex = loadPaintedTexture(loader, '/atelier/textures/meadow_gouache.webp', { srgb: true, anisotropy: aniso, fallbackColor: '#6d9147' })
  const grassNrm = loadPaintedTexture(loader, '/atelier/textures/meadow_gouache_nrm.webp', { srgb: false, anisotropy: aniso, fallbackColor: '#8080ff' })

  const cliffTex = loadPaintedTexture(loader, '/atelier/textures/cliff_limestone.webp', { srgb: true, anisotropy: aniso, fallbackColor: '#cd9d68' })
  const cliffNrm = loadPaintedTexture(loader, '/atelier/textures/cliff_limestone_nrm.webp', { srgb: false, anisotropy: aniso, fallbackColor: '#8080ff' })
  const montserratCliffTex = loadPaintedTexture(loader, '/atelier/textures/montserrat_cliff.webp', { srgb: true, anisotropy: aniso, fallbackColor: '#c4927c' })
  const montserratCliffNrm = loadPaintedTexture(loader, '/atelier/textures/montserrat_cliff_nrm.webp', { srgb: false, anisotropy: aniso, fallbackColor: '#8080ff' })

  const stoneWallTex = loadPaintedTexture(loader, '/atelier/textures/stone_masonry.webp', { srgb: true, anisotropy: aniso, fallbackColor: '#ddc9a5' })
  const stoneWallNrm = loadPaintedTexture(loader, '/atelier/textures/stone_masonry_nrm.webp', { srgb: false, anisotropy: aniso, fallbackColor: '#8080ff' })

  const asphaltTex = loadPaintedTexture(loader, '/atelier/textures/asphalt_coastal.webp', { srgb: true, anisotropy: aniso, fallbackColor: '#a69e97' })
  const asphaltNrm = loadPaintedTexture(loader, '/atelier/textures/asphalt_coastal_nrm.webp', { srgb: false, anisotropy: aniso, fallbackColor: '#8080ff' })

  const roofTileTex = loadPaintedTexture(loader, '/atelier/textures/roof_terracotta.webp', { srgb: true, anisotropy: aniso, fallbackColor: '#d07a45' })
  const roofTileNrm = loadPaintedTexture(loader, '/atelier/textures/roof_terracotta_nrm.webp', { srgb: false, anisotropy: aniso, fallbackColor: '#8080ff' })

  const stuccoTex = loadPaintedTexture(loader, '/atelier/textures/stucco_plaster.webp', { srgb: true, anisotropy: aniso, fallbackColor: '#f3ece0' })
  const stuccoNrm = loadPaintedTexture(loader, '/atelier/textures/stucco_plaster_nrm.webp', { srgb: false, anisotropy: aniso, fallbackColor: '#8080ff' })

  const leafAtlasTex = loadPaintedTexture(loader, '/atelier/textures/leaf_clusters.png', { srgb: true, repeat: false, anisotropy: aniso, dilateAlpha: true, fallbackColor: '#4c843e' })
  const ghibliPuffTex = loadPaintedTexture(loader, '/atelier/textures/ghibli_foliage_puff.png', { srgb: true, repeat: false, anisotropy: aniso, dilateAlpha: true, fallbackColor: '#4c8034' })
  const montserratGroundTex = loadPaintedTexture(loader, '/atelier/textures/montserrat_ground.webp', { srgb: true, anisotropy: aniso, fallbackColor: '#547238' })
  const montserratGroundNrm = loadPaintedTexture(loader, '/atelier/textures/montserrat_ground_nrm.webp', { srgb: false, anisotropy: aniso, fallbackColor: '#8080ff' })
  const skyPanoramaTex = loadPaintedTexture(loader, '/atelier/textures/sky_ghibli.webp', { srgb: true, repeat: true, anisotropy: aniso, fallbackColor: '#88c4ee' })
  skyPanoramaTex.wrapT = THREE.ClampToEdgeWrapping
  skyPanoramaTex.generateMipmaps = false
  skyPanoramaTex.minFilter = THREE.LinearFilter

  const barkTex = paintBark(aniso)
  const grassTuftTex = paintGrassTuft(aniso)

  const all = [
    grassTex,
    grassNrm,
    cliffTex,
    cliffNrm,
    montserratCliffTex,
    montserratCliffNrm,
    stoneWallTex,
    stoneWallNrm,
    asphaltTex,
    asphaltNrm,
    roofTileTex,
    roofTileNrm,
    stuccoTex,
    stuccoNrm,
    leafAtlasTex,
    ghibliPuffTex,
    montserratGroundTex,
    montserratGroundNrm,
    skyPanoramaTex,
    barkTex,
    grassTuftTex,
  ]

  return {
    grassTex,
    grassNrm,
    cliffTex,
    cliffNrm,
    montserratCliffTex,
    montserratCliffNrm,
    stoneWallTex,
    stoneWallNrm,
    asphaltTex,
    asphaltNrm,
    roofTileTex,
    roofTileNrm,
    stuccoTex,
    stuccoNrm,
    leafAtlasTex,
    ghibliPuffTex,
    montserratGroundTex,
    montserratGroundNrm,
    skyPanoramaTex,
    barkTex,
    grassTuftTex,
    dispose: () => all.forEach((t) => t.dispose()),
  }
}
