import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { banks, type Stage } from './tour-banks'
import { tourSites } from './tour-sites'

const white = '#fff9e8',
  red = '#ee243a',
  blue = '#164baa',
  green = '#049557'
const dots = '#e82336'
export const silk = { pink: '#ff5897', yellow: '#ffda18' }

// One atlas for each stage. The first eight panels are flying flags and
// the last eight are stencils, read looking uphill from the bike.
function artwork(key: Stage) {
  const [shout, colour] = banks[key]
  const italy = colour === 'pink'
  const main = silk[colour]
  const local = tourSites[key].flags
  const stripes = [italy ? green : blue, white, red]
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1536
  const c = canvas.getContext('2d')!
  const w = canvas.width / 4
  const line = (ink: string, width: number, ...points: number[]) => {
    c.strokeStyle = ink
    c.lineWidth = width
    c.beginPath()
    for (let j = 0; j < points.length; j += 2) c.lineTo(points[j], points[j + 1])
    c.stroke()
  }
  for (let i = 0; i < 16; i++) {
    c.save()
    c.translate((i % 4) * w, Math.floor(i / 4) * w)
    c.beginPath()
    c.rect(0, 0, w, w)
    c.clip()
    c.fillStyle = i === 1 ? main : i === 2 || i === 3 ? red : white
    if (i < 8) c.fillRect(0, 0, w, w)
    if (i === 0 || i === 5 || i === 6 || i === 7) {
      const inks = i === 0 ? stripes : i === 5 ? local : i === 6 ? [red, white, blue] : [blue, white, red]
      for (let j = 0; j < 3; j++) {
        c.fillStyle = inks[j]
        if (i === 0 || i === 7) c.fillRect(128 * j, 0, 128, w)
        else c.fillRect(0, 128 * j, w, 128)
      }
    }
    if (i === 2 || i === 3) {
      if (i === 2) {
        line(green, 65, 0, 0, w, w)
        line(green, 65, w, 0, 0, w)
      }
      line(white, 50, 0, 192, w, 192)
      line(white, i === 2 ? 34 : 52, 192, 0, 192, w)
    }
    if (i === 4) {
      c.fillStyle = dots
      for (let y = 0; y < 3; y++)
        for (let x = 0; x < 5; x++) {
          c.beginPath()
          c.ellipse(x * 92 + 10 + (y % 2) * 46, 64 + 128 * y, 24, 36, 0, 0, Math.PI * 2)
          c.fill()
        }
    }
    if (i >= 8) {
      c.translate(192, 192)
      c.rotate(Math.sin(i * 12) * 0.067)
      c.lineJoin = c.lineCap = 'round'
      const home = key === 'gt-laruns' || key === 'gt-portet' ? 'AUPA!' : italy ? 'VAI!' : 'ALLEZ!'
      const text = [home, shout, italy ? 'FORZA!' : 'ALLEZ!', '', '', italy ? 'DAI!' : 'GO!', '', ''][i - 8]
      if (text) {
        c.font = 'italic 1000 140px sans-serif'
        c.textAlign = 'center'
        c.scale(1, 1.67)
        c.fillStyle = i === 8 || i === 13 ? main : white
        c.fillText(text, 0, 39, 350)
        c.scale(1, 0.6)
        line(i === 9 ? main : white, 11, -141, 115, 137, 103)
        for (let j = 0; j < 3; j++) line(stripes[j], 21, -156 + j * 104, -122, -75 + j * 104, -125)
      } else if (i === 11 || i === 14) {
        for (let j = 0; j < 3; j++) {
          const y = -145 + j * 110
          for (const d of [-110, 110])
            line(i === 11 ? stripes[j] : j === 1 ? white : main, 21, d - 45, y + 59, d, y, d + 45, y + 59)
        }
      } else if (i === 12) {
        // A chainring and two cranks inside the race colours.
        for (let j = 0; j < 24; j++) {
          c.rotate(Math.PI / 12)
          line(main, 20, 0, -125, 0, -144)
        }
        c.strokeStyle = main
        c.lineWidth = 28
        c.beginPath()
        c.arc(0, 0, 114, 0, 2 * Math.PI)
        c.stroke()
        line(white, 22, 72, -94, 51, -94, -51, 94, -72, 94)
      } else {
        for (let j = 0; j < 3; j++) line(stripes[j], 57, -158, 65 * j - 17, -41, 65 * j - 108, 156, 65 * j - 47)
      }
    }
    // Ragged paint with flecks of tarmac showing through.
    if (i >= 8) {
      c.globalCompositeOperation = 'destination-out'
      c.fillStyle = 'rgba(0,0,0,.53)'
      for (let j = 0; j < 1750; j++)
        c.fillRect(Math.sin(11 * j) * 189, Math.cos(j * 2.7) * 190, 1 + (j % 4), 1 + (j % 3))
    }
    c.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

type Floor = (x: number, z: number, y: number) => number | undefined
export function fanArt(key: Stage, track: Track, floor: Floor) {
  const map = artwork(key)
  const time = { value: 0 }
  const cloth = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })
  cloth.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = time
    shader.vertexShader =
      'uniform float seconds; attribute vec2 fly;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      float ripple = fly.y - seconds * 5.3 + fly.x * 8.;
      transformed.x += fly.x * (.18 * sin(ripple) + .07 * cos(ripple*1.7));
      transformed.y += fly.x * .105 * sin(ripple + .3);
    `,
      )
  }
  const chalk = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    opacity: 0.87,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
  })
  chalk.forceSinglePass = true
  function strip(material: THREE.Material) {
    const xyz: number[] = [],
      uv: number[] = [],
      fly: number[] = [],
      faces: number[] = []
    function grid(panel: number, n: number, m: number, point: (u: number, v: number) => number[]) {
      for (let j = 0; j <= m; j++)
        for (let i = 0; i <= n; i++) {
          const u = i / n,
            v = j / m,
            k = xyz.length / 3
          const [x, y, z, phase] = point(u, v)
          xyz.push(x, y, z)
          if (material === cloth) fly.push(u, phase)
          uv.push(((panel % 4) + 0.018 + 0.964 * u) / 4, 1 - (Math.floor(panel / 4) + 0.018 + 0.964 * v) / 4)
          if (i < n && j < m) faces.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1)
        }
    }
    function flush(group: THREE.Group) {
      if (!faces.length) return
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      if (fly.length) g.setAttribute('fly', new THREE.Float32BufferAttribute(fly, 2))
      g.setIndex(faces.slice())
      const mesh = new THREE.Mesh(g, material)
      mesh.name = material === cloth ? 'summit-flags' : 'road-chalk'
      group.add(mesh)
      xyz.length = uv.length = faces.length = fly.length = 0
    }
    return { grid, flush }
  }
  const flags = strip(cloth),
    paint = strip(chalk)
  return {
    flag(s: number, x: number, y: number, z: number, dir: number, size: number, panel: number) {
      const [tx, tz] = tangentAt(track, s)
      flags.grid(panel, 10, 3, (u, v) => {
        const d = dir * u * 1.68 * size
        const a = size * (0.35 * u + 0.09 * Math.sin(u * 11 + s + v * 0.45))
        return [
          x + tx * a - tz * d,
          y - size * (v + 0.24 * u + 0.047 * Math.sin(10 * u + s)),
          z + tz * a + tx * d,
          s + v * 0.65,
        ]
      })
    },
    stencil(station: number, panel: number) {
      // Interpolate on the same road triangles as the tyre contact patch.
      paint.grid(panel + 8, 8, 14, (u, v) => {
        const s = station + (0.5 - v) * 6.8
        const p = trackAt(track, s),
          [tx, tz] = tangentAt(track, s)
        const d = (u - 0.5) * 5.35,
          x = p.x - tz * d,
          z = p.z + tx * d
        return [x, (floor(x, z, p.y) ?? p.y) + 0.018, z]
      })
    },
    update(dt: number) {
      time.value += dt
    },
    flush(group: THREE.Group) {
      flags.flush(group)
      paint.flush(group)
    },
    dispose() {
      cloth.dispose()
      chalk.dispose()
      map.dispose()
    },
  }
}
