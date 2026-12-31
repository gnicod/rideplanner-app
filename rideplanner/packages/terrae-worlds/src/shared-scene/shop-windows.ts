import * as THREE from 'three'

// One painted shop atlas and one draw per street sector. The recessed
// window glass sits behind the 3D transoms and striped awnings.
export function shopWindows(paris: boolean) {
  const signs = paris
    ? ['BOULANGERIE', 'LE PETIT ZINC', 'LIBRAIRIE', 'FLEURISTE', 'PÂTISSERIE', 'LES ABBESSES', 'GALERIE', 'ÉPICERIE']
    : ['BOULANGERIE', 'LE COMPTOIR', 'LIBRAIRIE', 'FLEURISTE', 'PÂTISSERIE', 'CAFÉ DU MIDI', 'GALERIE', 'ÉPICERIE']
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const c = canvas.getContext('2d')!
  const w = 256
  const frame = ['#214c48', '#762528', '#24394b', '#65432c']
  signs.forEach((sign, i) => {
    c.save()
    c.translate((i % 4) * w, (i >> 2) * w)
    const paint = frame[i % 4]
    const pane = c.createLinearGradient(0, 0, 0, w)
    pane.addColorStop(0, '#152936')
    pane.addColorStop(0.4, i % 2 ? '#744631' : '#567479')
    pane.addColorStop(0.86, '#132431')
    c.fillStyle = pane
    c.fillRect(0, 0, w, w)
    // Row of lamps and a lit display, with a reflection across the glass.
    for (let k = 0; k < 3; k++) {
      const x = 44 + 84 * k
      const pool = c.createRadialGradient(x, 101, 2, x, 96, 46)
      pool.addColorStop(0, '#fff0ac')
      pool.addColorStop(1, '#ffa25500')
      c.fillStyle = pool
      c.fillRect(x - 40, 56, 80, 90)
      c.fillStyle = '#ffdb8d'
      c.fillRect(x - 13, 82, 26, 6)
    }
    for (let j = 0; j < 2; j++) {
      const y = 160 + j * 41
      for (let k = 0; k < 16; k++) {
        const h = 9 + ((k * 13 + j * 7 + i * 11) % 25)
        c.fillStyle = ['#934537', '#f7b755', '#d2925f', '#b4c39f', '#6c8a83'][(k * 7 + j + i) % 5]
        c.fillRect(k * 15 + 10, y - h, 12, h)
      }
      c.fillStyle = '#45271f'
      c.fillRect(0, y, w, 7)
    }
    c.fillStyle = '#b7e5ff36'
    c.beginPath()
    c.moveTo(125, 40)
    c.lineTo(210, 40)
    c.lineTo(100, 216)
    c.lineTo(15, 216)
    c.fill()
    c.fillStyle = paint
    c.fillRect(0, 0, w, 51)
    for (const x of [0, 82, 166, 248]) c.fillRect(x, 47, 8, w - 47)
    c.fillRect(0, 210, w, 46)
    c.fillStyle = '#ffdf9a'
    c.fillRect(10, 9, 236, 2)
    c.fillRect(10, 219, 236, 2)
    c.font = 'bold 25px serif'
    c.textAlign = 'center'
    c.fillText(sign, 128, 40, 227)
    c.restore()
  })
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: 0x746250 })
  const points: number[] = [],
    uv: number[] = []
  return {
    add(
      sign: number,
      panel: number,
      p: { x: number; y: number; z: number; yaw: number },
      offset: number,
      width: number,
    ) {
      // Read the lettering from the carriageway on either side.
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ]) {
        const d = offset - sign * (a - 0.5) * width
        points.push(p.x + d * Math.cos(p.yaw), p.y + 0.05 + 2.7 * b, p.z - d * Math.sin(p.yaw))
        uv.push(((panel % 4) + 0.02 + a * 0.96) / 4, 1 - ((panel >> 2) + 0.98 - b * (offset === 0 ? 0.96 : 0.76)) / 2)
      }
    },
    flush(group: THREE.Group) {
      if (!points.length) return
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.computeVertexNormals()
      const m = new THREE.Mesh(g, mat)
      m.name = 'Shop windows'
      group.add(m)
      points.length = uv.length = 0
    },
    dispose() {
      mat.dispose()
      map.dispose()
    },
  }
}
