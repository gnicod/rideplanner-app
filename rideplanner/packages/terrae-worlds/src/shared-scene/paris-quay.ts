import { Mesh } from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { Place } from './tour-roadside'
import { createEiffel } from './eiffel'

// The riders head northeast on quai Jacques-Chirac. The tower is inland
// on the right, across the gardens. Pont d'Iéna goes left towards Chaillot.
export function parisQuay(track: Track, station: number, place: Place) {
  const o = trackAt(track, station)
  const tower = createEiffel(126)
  tower.position.set(o.x, o.y + 0.16, o.z + 67)
  tower.rotation.y = 0.12
  const cream = '#eee3c9',
    iron = '#283739',
    stone = '#b7a58f'
  function render() {
    const block = (x: number, z: number, y: number, w: number, h: number, l: number, c: string, yaw = 0) =>
      place('box', o.x + x, o.y + y, o.z + z, w, h, l, c, yaw)
    // Esplanade and the walks on the Champ de Mars side.
    block(0, 68, -0.54, 84, 1.42, 115, '#dbc9ae')
    for (const sign of [-1, 1]) {
      for (let j = 0; j < 7; j++) {
        const d = 19 + j * 14
        place('broadleaf', o.x + sign * 44, o.y - 0.1, o.z + d, 1.16, 1.27, 1.1, 1, j)
        if (j % 2) place('bench', o.x + sign * 39, o.y + 0.22, o.z + d, 1, 1, 1, 1, sign * 1.57)
      }
      block(sign * 26, 23, 0.21, 30, 0.38, 16, '#829847')
      block(sign * 26, 15, 0.53, 30, 0.69, 0.65, '#355737')
      block(sign * 26, 16, 0.47, 28, 0.26, 0.7, '#c45d58')
      block(sign * 26, 31, 0.54, 30, 0.74, 0.7, '#365b35')
      for (let i = 0; i < 15; i++)
        place(
          'walker',
          o.x + sign * (8 + 3 * Math.sin(i)),
          o.y + 0.18,
          o.z + 14 + i * 2.7,
          0.96,
          0.96,
          0.96,
          i % 3 ? '#42627b' : '#ad5750',
          i,
        )
    }
    // Carry the opposite bank beyond the end of the foreground masonry.
    for (let j = 0; j < 14; j++) {
      const u = 162 + j * 20,
        p = trackAt(track, station + u)
      for (const dir of [-1, 1]) {
        const z = p.z + dir * (99 + 6 * Math.cos(j * 0.8)),
          h = 16 + 6 * Math.sin(j * 3.48)
        place('box', p.x, p.y + h / 2 - 3, z, 25, h + 6, 21, j % 2 ? '#d8cbb2' : '#eee1cd')
        place('box', p.x, p.y + h + 0.3, z, 25, 2.4, 19, '#555f72')
        for (let k = 0; k < 4; k++) {
          place('box', p.x - 8 + k * 5, p.y + h / 2, z - dir * 10.6, 2.1, h * 0.7, 0.6, '#465263')
          place('broadleaf', p.x - 8 + k * 5, p.y - 0.8, z - dir * 16, 1.1, 1.58 + 0.39 * Math.cos(j + k), 1.3, 1, k)
        }
      }
    }
    // Five small spans meeting the quay and paired stone piers at the entry.
    block(0, -48, -0.5, 17, 1.03, 89, stone)
    for (const sign of [-1, 1]) {
      block(sign * 8, -48, 0.42, 0.55, 0.88, 87, '#d7c6ab')
      block(sign * 8, -48, 0.92, 0.72, 0.15, 87, cream)
      for (let j = 0; j <= 5; j++) {
        const z = -9 - j * 16
        block(0, z, -1.94, 18, 3.8, 2.4, '#a8947e')
        block(sign * 8, z, 0.57, 1, 1.2, 1.2, cream)
        if (j % 2 === 0) place('lamp', o.x + sign * 8, o.y + 0.72, o.z + z, 1, 1, 1, iron)
      }
    }
    for (let i = -54; i <= 18; i++) {
      const u = i * 8,
        p = trackAt(track, station + u),
        [tx, tz] = tangentAt(track, station + u)
      const yaw = -Math.atan2(tz, tx),
        lean = Math.atan((trackAt(track, station + u + 4).y - trackAt(track, station + u - 4).y) / 8)
      const bar = (d: number, y: number, w: number, h: number, l: number, c: string) =>
        place('box', p.x - tz * d, p.y + y, p.z + tx * d, w, h, l, c, yaw, lean)
      const axis = Math.abs(u) < 13
      // Pale parapet along the Seine, raised pavement and kerb on the garden side.
      place('box', p.x - tz * -9, p.y - 2.31, p.z - 46, 9.1, 0.38, 76, '#427c85', 0, lean)
      for (const sign of [-1, 1]) {
        bar(sign * 5.59, -0.34, 8.52, 0.88, 4.52, '#cebfa8')
        bar(sign * 3.48, 0.084, 8.43, 0.2, 0.29, cream)
        if (!axis && sign < 0) {
          bar(-7.35, -1.26, 8.46, 3.89, 0.83, stone)
          bar(-7.35, 0.76, 8.45, 0.19, 0.96, cream)
        }
        if (!axis && i % 4 === 0) {
          const d = sign * 6.28
          place('lamp', p.x - tz * d, p.y + 0.13, p.z + tx * d, 1.13, 1.19, 1.13, iron, yaw)
          if (i % 8 === 0)
            for (let k = 0; k < 3; k++)
              bar(d + sign * (0.39 + k * 0.42), 3.64, 0.085, 0.95, 0.43, ['#27447e', '#fffaf0', '#cd3635'][k])
        }
        if (i % 3 !== 0) {
          for (let j = 0; j < (i % 5 === 0 ? 6 : 2); j++) {
            const d = sign * (4.46 + 0.47 * Math.cos(i * j)),
              a = j * 0.98 + 0.46 * Math.sin(j * 37 + i) + 1.55 * Math.cos(i * 13)
            place(
              (j + 2 * i) % 3 ? 'walker' : 'fan',
              p.x - tz * d + tx * a,
              p.y + 0.1,
              p.z + tx * d + tz * a,
              0.93,
              0.87 + 0.14 * Math.abs(Math.sin(j * 7 + i)),
              0.93,
              ['#ae3a30', '#254d6a', '#f7be30', '#789460', '#5082b4', '#d89445'][Math.abs(7 * i + 3 * j) % 6],
              yaw + sign * 1.57 + 0.56 * Math.sin(17 * i + j),
            )
          }
        }
      }
      if (Math.abs(u) > 44) {
        // Planted parterres and long gravel paths parallel to the quay.
        place('box', p.x, p.y - 0.5, p.z + 42, 9, 1.26, 52, '#819949', 0, lean)
        if (i % 2 === 0) {
          for (const depth of [29, 52]) {
            place('box', p.x, p.y + 0.13, p.z + depth, 12, 0.44, 8, '#5d7832', 0, lean)
            place('box', p.x, p.y + 0.33, p.z + depth, 10, 0.37, 6, '#b6554e', 0, lean)
            for (const k of [-5, 5]) place('shrub', p.x + k, p.y + 0.18, p.z + depth, 1.88, 2.38, 1.9, 1, i)
          }
          place('bench', p.x - 8 * tz, p.y + 0.14, p.z + 11 * tx, 1, 1, 1, 1, yaw)
        }
        // A low hedge keeps a clear line from the road to the four iron feet.
        bar(9, 0.07, 8.47, 0.96, 1.26, '#436330')
        for (let k = 0; k < 6; k++) {
          const d = 9.18,
            dx = k * 1.39 - 3.5
          place(
            'shrub',
            p.x - tz * d + tx * dx,
            p.y + 0.14,
            p.z + tx * d + tz * dx,
            1.12,
            0.56 + 0.2 * Math.cos(k + i),
            0.89,
            1,
            i * 5 + k,
          )
        }
        bar(10, 0.12, 8.4, 0.51, 1.23, i % 3 ? '#ae5345' : '#e69953')
        bar(14, -0.38, 8.8, 0.93, 6, '#ddc9a8')
        if (u < -320 || u > 48) {
          if (i % 2 === 0) place('broadleaf', p.x - tz * 12, p.y, p.z + tx * 12, 1, 1.08, 1.1, 1, i)
        }
        if (i % 2 === 0) place('broadleaf', p.x, p.y - 0.3, p.z + 67, 1.68, 1.85 + Math.cos(i) * 0.45, 1.69, 1, i)
        if (u < -147 && i % 4 === 0) place('broadleaf', p.x, p.y, p.z + 42, 1.36, 1.48, 1.42, 1, i)
      }
      if (i % 2 === 0) {
        const waterZ = p.z - 84
        if (i % 6 === 0) {
          place('box', p.x, p.y - 2.33, p.z - 68, 24, 1.76, 6, '#233c4d')
          place('box', p.x - 2, p.y - 1.09, p.z - 68, 17, 1.14, 5, '#fff0d6')
          place('box', p.x - 2, p.y - 0.86, p.z - 68, 16, 0.48, 5.25, '#355870')
          place('box', p.x - 2, p.y - 0.46, p.z - 68, 18, 0.24, 5.75, cream)
        }
        place('box', p.x, p.y - 1.6, waterZ, 18, 3.1, 9, stone)
        place('broadleaf', p.x, p.y, waterZ, 1.28, 1.35, 1.2, 1, i)
        // Cream apartment fronts behind the plane trees on both banks.
        for (const sign of [-1, 1]) {
          const h = 14 + Math.abs(i % 7),
            facade = p.z + sign * 103
          const city = (dx: number, depth: number, y: number, w: number, height: number, l: number, c: string) =>
            place('box', p.x + dx, p.y + y, facade + depth * sign, w, height, l, c)
          city(0, 6, h / 2 - 2, 16.3, h + 4, 12, i % 3 ? '#d9c6ad' : cream)
          city(0, 6, h + 1, 16.4, 2.6, 11, '#626775')
          city(4, 4, h + 2.6, 1.1, 2.7, 1.1, stone)
          for (let j = -2; j <= 2; j++) {
            for (let k = 4; k < h; k += 3) city(j * 3, -0.05, k, 1.37, 1.85, 0.22, '#45606b')
            city(j * 3, 0.11, h + 1, 1.46, 1.39, 1.1, cream)
          }
          for (const y of [5.7, h - 2, h]) city(0, -0.17, y, 16.4, 0.24, 0.68, cream)
        }
      }
    }
  }
  return {
    tower,
    render,
    dispose() {
      tower.traverse((mesh) => {
        if (mesh instanceof Mesh) mesh.material.dispose()
      })
    },
  }
}
