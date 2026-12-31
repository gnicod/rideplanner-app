import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { shopWindows } from './shop-windows'
import { landmarkModel, type Landmark } from './landmark-models'
import { GALETTE_M, PARVIS_M, GATE_SCALE } from './french-approaches'
import type { RoadsideProp } from './tour-roadside'

type Place = (
  shape: RoadsideProp,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  depth: number,
  ink: string | number,
  yaw?: number,
  lean?: number,
  shade?: number,
) => void

// Stations are in metres from the arch / parvis, independent of the duration.
// The meshes defining a vista live in the sector of its entrance so they
// appear together, including when a ride starts halfway up the street.
export function frenchStreets(track: Track, sight: number, paris: boolean, material: THREE.Material, place: Place) {
  const cream = '#f3dfc0',
    zinc = '#455064',
    iron = '#20393d',
    pane = '#284558'
  const costumes = ['#293a64', '#c75537', '#e8bf43', '#f2d9c3', '#30858e', '#53713e']
  const walls = paris
    ? ['#ecdcbd', '#e7c596', '#fff4d8', '#ce9682', '#e1b8a2']
    : ['#eacf9b', '#e2c896', '#f8e9c2', '#f1dbac']
  const shop = ['#275349', '#922c2a', '#244566', '#734531']
  const windows = typeof document === 'undefined' ? undefined : shopWindows(paris)
  const textures: THREE.MeshBasicMaterial[] = []
  const origin = trackAt(track, sight)
  const at = (u: number, d: number) => {
    const p = trackAt(track, sight + u),
      [tx, tz] = tangentAt(track, sight + u)
    return {
      x: p.x - tz * d,
      y: p.y,
      z: p.z + tx * d,
      yaw: -Math.atan2(tz, tx),
    }
  }
  function box(u: number, d: number, h: number, w: number, tall: number, depth: number, c: string, pitch = false) {
    const p = at(u, d)
    const lean = pitch ? Math.atan2(at(u + w / 2, d).y - at(u - w / 2, d).y, w) : 0
    place('box', p.x, p.y + h, p.z, w, tall, depth, c, p.yaw, lean)
  }
  function prop(k: RoadsideProp, u: number, d: number, h = 0, size = 1, ink: string | number = '#ffffff', a = 0) {
    const p = at(u, d)
    const person = k === 'fan' || k === 'walker'
    const turn = person ? d < 0 : d > 0
    place(k, p.x, p.y + h, p.z, size, size, size, ink, p.yaw + (turn ? Math.PI : 0) + a)
  }
  function model(group: THREE.Group, k: Landmark, x: number, y: number, z: number, yaw: number, size = 1) {
    const m = new THREE.Mesh(landmarkModel(k), material)
    m.name = k
    m.position.set(x, y, z)
    m.rotation.y = yaw
    m.scale.setScalar(size)
    m.userData.caster = true
    group.add(m)
  }
  function plaque(group: THREE.Group, u: number, d: number, title: string, subtitle: string) {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 216
    const g = c.getContext('2d')!
    g.fillStyle = paris ? '#07534e' : '#f5eadd'
    g.fillRect(0, 0, 512, 216)
    g.fillStyle = paris ? '#16355c' : '#304870'
    g.fillRect(10, 10, 492, 196)
    g.strokeStyle = '#fefadf'
    g.lineWidth = 5
    g.strokeRect(17, 17, 478, 182)
    g.fillStyle = '#fffaee'
    g.textAlign = 'center'
    g.font = 'bold 40px serif'
    g.fillText(subtitle, 256, 69)
    g.font = 'bold 70px serif'
    g.fillText(title, 256, 156, 440)
    const map = new THREE.CanvasTexture(c)
    map.colorSpace = THREE.SRGBColorSpace
    const m = new THREE.MeshBasicMaterial({ map })
    textures.push(m)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.86, 0.79), m)
    const p = at(u, d)
    panel.position.set(p.x, p.y + 2.7, p.z)
    panel.rotation.y = p.yaw - Math.PI / 2
    group.add(panel)
    box(u + 0.08, d, 1.52, 0.083, 3.15, 0.083, iron)
  }
  function streetFront(u: number, sign: number, n: number) {
    const narrow = paris && u < -85
    const width = paris ? 10 : 14
    const front = narrow ? 6.55 : paris ? 9.4 : 10.1
    const corner = narrow && sign < 0 && u === -455
    const floors = corner ? 1 : narrow ? 2 + (n % 3) : 3 + (n % 2)
    const h = 3.7 + floors * 2.9
    const c = corner ? '#ffefdb' : walls[n % walls.length]
    const paint = corner ? '#85282a' : shop[n % shop.length]
    const face = (
      x: number,
      offset: number,
      y: number,
      w: number,
      t: number,
      depth: number,
      col: string,
      shade?: number,
    ) => {
      const p = at(u, sign * (front - offset))
      place('box', p.x + x * Math.cos(p.yaw), p.y + y, p.z - x * Math.sin(p.yaw), w, t, depth, col, p.yaw, 0, shade)
    }
    face(0, -4, h / 2 - 1, width + 0.7, h + 2, 8, c)
    face(0, -4, h + 1.18, width + 1, 2.38, 8.48, paris ? zinc : '#ab694a')
    face(-2, -2, h + 2.9, 1, 1.95, 1, '#a8755c')
    for (const y of [3.65, h]) face(0, 0.14, y, width + 0.92, 0.32, 0.72, cream)
    if (corner) {
      // Narrow café end wall at the fork, as seen looking along Rue Norvins.
      face(-5.44, -4, 1.83, 0.24, 3.65, 7.92, paint)
      face(-5.86, -4, 3.16, 1.25, 0.33, 8.36, '#a6302b')
      for (const k of [-1, 0, 1]) {
        face(-5.61, -4 + k * 2.35, 1.64, 0.18, 2.48, 1.97, pane)
        face(-5.48, -4 + k * 2.35, 5.18, 0.24, 1.92, 1.26, pane)
        face(-5.59, -4 + k * 2.35, 4.27, 0.26, 0.18, 1.61, cream)
        prop('bench', u - 7.6, -10 + k * 2.22, 0.14, 0.8, iron)
      }
    }
    if (paris) {
      // Zinc dormers and terra-cotta chimney pots above Rue Lepic. The end
      // walls facing the café terraces are visible long before the fronts.
      for (const x of [-3, 0, 3]) {
        face(x, 0.33, h + 1.12, 1.48, 1.72, 0.46, cream, 0.94)
        face(x, 0.58, h + 1.12, 1.02, 1.32, 0.09, pane, 0.92)
        face(x, 0.37, h + 2, 1.72, 0.18, 0.66, zinc, 0.86)
      }
      for (const x of [-2.27, -1.73]) face(x, -2, h + 4.08, 0.29, 0.62, 0.31, '#964930', 0.92)
      if (sign < 0 && (u === -275 || u === -345)) {
        const end = (u === -275 ? -1 : 1) * (width / 2 + 0.39)
        for (const depth of [-1.4, -4, -6.6]) {
          face(end, depth, 1.77, 0.16, 3.54, 2.7, paint, 0.94)
          face(end * 1.024, depth, 1.63, 0.18, 2.39, 2.12, pane, 0.95)
          for (let f = 0; f < floors; f++) {
            const y = 5.04 + 2.9 * f
            face(end, depth, y, 0.23, 1.97, 1.22, pane, 0.95)
            face(end, depth, y - 1.03, 0.55, 0.16, 1.58, cream, 0.92)
            face(end * 1.025, depth, y, 0.095, 2.05, 0.085, cream, 0.92)
          }
        }
        face(end, -4, 3.44, 1.6, 0.33, 8.52, '#a83632', 0.88)
      }
    }
    // Furnish the gables exposed at the edge of a block.
    if ((paris && (u === 35 || u === 45 || u === -55)) || (!paris && u === 91)) {
      for (let f = 0; f < floors; f++)
        for (let j = 0; j < 3; j++) {
          const x = width / 2 + 0.39
          const y = 4.98 + 2.9 * f
          for (const side of [-1, 1]) {
            face(side * x, -1.6 - j * 2.4, y, 0.14, 1.85, 1.23, pane)
            face(side * x, -1.6 - j * 2.4, y - 0.94, 0.54, 0.12, 1.58, cream)
          }
        }
    }
    face(0, 0.04, 1.5, width - 0.34, 3.8, 0.29, paint)
    for (const x of [-0.32, 0, 0.32]) {
      const col = x * width
      windows?.add(sign, n % 8, at(u, sign * (front - 0.278)), col, width * 0.267)
      face(col, 0.21, 1.39, width * 0.27, 2.77, 0.12, pane)
      face(col, 0.32, 2.28, width * 0.27, 0.084, 0.08, cream)
      for (let f = 0; f < floors; f++) {
        const y = 5.04 + 2.9 * f
        face(col, 0.04, y, 1.32, 2.01, 0.16, pane)
        face(col, 0.13, y, 0.072, 2.01, 0.09, cream)
        face(col, 0.13, y + 0.24, 1.32, 0.08, 0.08, cream)
        for (const side of [-1, 1]) face(col + side * 0.98, 0.095, y, 0.51, 2.05, 0.17, paris ? '#697578' : '#809584')
        face(col, 0.24, y - 1.04, 1.81, 0.16, 0.51, cream)
        if (f === 0 || f === floors - 1) {
          face(col, 0.56, y - 0.52, 1.86, 0.085, 0.12, iron)
          for (const j of [-0.83, -0.42, 0, 0.42, 0.83]) face(col + j, 0.56, y - 0.75, 0.057, 0.52, 0.06, iron)
        }
      }
    }
    for (let i = 0; i < 12; i++) {
      const x = ((i - 5.5) * (width - 0.5)) / 12
      const shade = n % 3 !== 0 && i % 2 === 0 ? '#fff2cc' : paint
      face(x, 0.78, 3.14, (width - 0.5) / 12 + 0.01, 0.18, 1.65, shade)
      face(x, 1.54, 2.95, (width - 0.5) / 12 + 0.01, 0.34, 0.15, shade)
    }
  }
  function square(group: THREE.Group) {
    // Broad open southern steps. The avenue turns east along the bottom,
    // leaving a pedestrian piazza between the stairs and the race.
    const parvisX = origin.x - 14
    model(group, 'gt-sacre-coeur', parvisX, origin.y + 0.35, origin.z - PARVIS_M, 0)
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 6; j++) {
        place(
          'broadleaf',
          parvisX + sign * (30 + (j % 2) * 4),
          origin.y - 1,
          origin.z - 18 - j * 7,
          1.21,
          1.66,
          1.21,
          1,
          j * 0.98,
        )
      }
    }
    // The trees frame the central stairs instead of obscuring the doors.
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        const x = parvisX + sign * (23.5 + (j % 2) * 2)
        const z = origin.z - 10 - j * 4.1
        place('broadleaf', x, origin.y + 1.42 * j, z, 1.1, 1.26, 1.1, 1, j)
      }
    }
    // Visitors on the actual treads. Preserve the central doors and rails.
    for (let j = 0; j < 78; j++) {
      const step = 5 + ((j * 13) % 37)
      const x = (j % 2 ? 1 : -1) * (2.2 + ((j * 37) % 95) / 10)
      if (Math.abs(Math.abs(x) - 4.85) < 0.5) continue
      const y = origin.y + 0.35 + (41 - step) * 0.187
      const z = origin.z - PARVIS_M + 14.28 + step * 0.445 + 1.6 * Math.floor(step / 14)
      place('walker', parvisX + x, y, z, 0.94, 0.94, 0.94, costumes[j % 6], j * 0.93)
    }
    // Close the edges of the square with rows of mansard rooftops.
    for (const dir of [-1, 1]) {
      for (let j = 0; j < 7; j++) {
        const x = parvisX + dir * (47 + (j % 2) * 2)
        const z = origin.z - 20 - j * 11
        const height = 11 + (j % 3) * 3
        place('box', x, origin.y + height / 2 - 3, z, 14, height + 6, 11.4, walls[j % walls.length])
        place('box', x, origin.y + height + 1, z, 14.4, 2.4, 11.6, zinc)
        place('box', x + 2, origin.y + height + 2, z, 1, 2.4, 1, '#a8755c')
        for (let l = 0; l < 3; l++)
          for (let k = -1; k <= 1; k++) {
            const y = origin.y + height - l * 3 - 1.9
            place('box', x - dir * 7, y, z + 3 * k, 0.23, 1.8, 1.2, pane)
            place('box', x + 3.45 * k, y, z + 5.73, 1.3, 1.8, 0.22, pane)
          }
      }
    }
    // Café terraces on Place du Tertre, just before the parvis.
    for (let i = 0; i < 6; i++) {
      const u = -329 + i * 7.5
      prop('umbrella', u, -8, 0.14, 1.36, i % 2 ? '#b03328' : '#f7dd98')
      prop('bench', u, -6.5, 0.15)
      prop('walker', u + 1.55, -6, 0.12, 1, costumes[i])
      prop('pot', u + 2.33, -7.4, 0.15, 1.24)
      if (i % 2 === 0) prop('broadleaf', u, -12, 0.14, 1, 1)
    }
    plaque(group, -338, 4.85, 'DU TERTRE', 'PLACE')
    plaque(group, 40, 5.63, 'DU SACRÉ-CŒUR', 'PARVIS')
  }
  function peyrou(group: THREE.Group) {
    model(group, 'gt-peyrou', origin.x, origin.y, origin.z, -Math.PI / 2, GATE_SCALE)
    // The street bends off to the right of the gated promenade. The
    // monument, bronze horse and hexagonal water tower remain collinear.
    model(group, 'fr-louis', origin.x + 106, origin.y + 0.52, origin.z, -Math.PI / 2)
    model(group, 'fr-chateau-eau', origin.x + 184, origin.y + 0.55, origin.z, -Math.PI / 2)
    place('box', origin.x + 147.5, origin.y - 1.56, origin.z, 141, 4.1, 33, '#dbc99e')
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 14; i++) {
        const x = origin.x + 83 + i * 10
        place('broadleaf', x, origin.y + 0.4, origin.z + sign * 13, 1.25, 1.48, 1.25, 1, i)
        place('hedge', x, origin.y + 0.37, origin.z + sign * 10, 3.38, 0.66, 1.6, 1)
      }
      for (let i = 0; i < 20; i++) {
        const z = sign * (4.68 + 0.54 * i)
        place('box', origin.x + 77, origin.y + 2.16, origin.z + z, 0.09, 3.5, 0.08, iron)
      }
      for (const h of [0.9, 3.54])
        place('box', origin.x + 77, origin.y + h, origin.z + sign * 9.7, 0.1, 0.13, 10.7, iron)
      for (const d of [4.1, 15.2]) {
        place('box', origin.x + 77, origin.y + 2.6, origin.z + sign * d, 1.36, 5.1, 1.36, cream)
        place('box', origin.x + 77, origin.y + 5.25, origin.z + sign * d, 1.84, 0.32, 1.84, cream)
      }
      // Low stone bollards and pleached trees on the approach.
      for (let j = 0; j < 17; j++) box(-48 + j * 2.37, sign * 3.94, 0.36, 0.35, 0.58, 0.35, '#bcac90')
      for (const u of [-88, -71, -14]) prop('broadleaf', u, sign * 7.74, 0.13, 0.67, 1)
      // Bridge parapets flanking the carriageway just beyond the arch.
      for (let j = 0; j < 8; j++) {
        box(7 + j * 3, sign * 6.38, 0.57, 3.05, 1.25, 0.84, '#c7aa7d', true)
        box(7 + j * 3, sign * 6.38, 1.27, 3.06, 0.22, 1.02, cream, true)
      }
    }
    // Neoclassical portico of the Palais de Justice on the right of Rue Foch.
    for (let i = 0; i < 6; i++) {
      box(-41 + i * 4.28, 12, 6, 1.26, 12, 1.26, cream)
      box(-41 + i * 4.28, 12, 11.67, 1.9, 0.87, 1.9, cream)
    }
    box(-30, 18, 6, 27, 17, 7, '#d9b786')
    box(-30, 14, 12.85, 27.7, 2.25, 7, cream)
    for (let i = 0; i < 9; i++) box(-30, 14, 14.05 + i * 0.38, 26 - i * 2.9, 0.42, 7, '#e1c390')
    // The stone retaining walls continue across the Esplanade.
    for (const dir of [-1, 1]) {
      for (let j = 0; j < 7; j++) {
        const x = origin.x + 14 + j * 8,
          z = origin.z + dir * 31
        if (dir > 0 && j > 3) continue
        place('box', x, origin.y - 2, z, 8.1, 5.25, 0.84, '#c7aa7d')
        place('box', x, origin.y + 1.26, z, 8.16, 0.22, 1.13, cream)
        place('broadleaf', x, origin.y - 1, z + dir * 3, 1.46, 1.67, 1.46, 1, j * 0.68)
      }
    }
    plaque(group, -91, 5.72, 'FOCH', 'RUE')
  }
  function render(group: THREE.Group, start: number, end: number) {
    const low = paris ? -790 : -322,
      high = paris ? 126 : 296
    if (paris && start <= sight + GALETTE_M && end > sight + GALETTE_M) {
      const mill = at(GALETTE_M, -11)
      model(group, 'fr-galette', mill.x, mill.y, mill.z, mill.yaw - 0.49)
      plaque(group, -705, 4.87, 'LEPIC', 'RUE')
      plaque(group, -464, -4.99, 'NORVINS', 'RUE')
    }
    if (start <= sight && end > sight) {
      if (paris) square(group)
      else peyrou(group)
    }
    for (let u = low; u < high; u += 4) {
      if (sight + u < start || sight + u >= end) continue
      const i = (u - low) / 4
      for (const sign of [-1, 1]) {
        const width = paris && u < -80 ? 4.65 : 7
        box(u, sign * (3.52 + width / 2), -0.23, 4.43, 0.68, width, paris ? '#a59f99' : '#ceb993', true)
        box(u, sign * 3.59, 0.04, 4.39, 0.19, 0.26, '#eee3cb', true)
        const stairs = paris && sign < 0 && u > -110 && u < 32
        const passage = !paris && Math.abs(u) < 9
        if (passage || (!paris && sign < 0 && u > 38 && u < 218)) continue
        if (i % 5 === 1 && !stairs) prop('lamp', u, sign * 4.92, 0.1, 1)
        if (!paris && u > 40 && i % 3 === 0) prop('broadleaf', u, sign * 7.5, 0, 0.97, 1)
        if (i % 3 === 0 && !stairs && (paris || u < -48)) prop('pot', u, sign * 5.2, 0.11)
        if (i % 4 === 0 || (i % 2 === 0 && !stairs)) {
          for (let j = 0; j < (stairs ? 2 : 4); j++) {
            prop(
              (i + j) % 3 ? 'walker' : 'fan',
              u + 0.98 * j,
              sign * 4.02,
              0.12,
              0.87 + ((j + i) % 4) * 0.06,
              costumes[(j + i) % 6],
              sign * 0.3,
            )
          }
        }
      }
    }
    const step = paris ? 10 : 14
    for (let u = low + step / 2; u < high; u += step) {
      if (sight + u < start || sight + u >= end) continue
      for (const sign of [-1, 1]) {
        if (paris) {
          if (sign < 0 && u === -465) continue
          if (sign < 0 && (Math.abs(u - GALETTE_M) < 14 || (u > -344 && u < -276) || (u > -51 && u < 45))) continue
          if (sign > 0 && u > -51 && u < 34) continue
        } else if ((u > -16 && u < 82) || (sign > 0 && u > -49 && u < -10) || (sign < 0 && u > 38 && u < 236)) continue
        streetFront(u, sign, Math.round((u - low) / step) + (sign > 0 ? 1 : 0))
      }
    }
    windows?.flush(group)
  }
  return {
    render,
    dispose() {
      windows?.dispose()
      for (const mat of textures) {
        mat.map?.dispose()
        mat.dispose()
      }
    },
  }
}
