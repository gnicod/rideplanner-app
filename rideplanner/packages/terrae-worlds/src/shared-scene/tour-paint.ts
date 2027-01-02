import { seeded } from '@terrae/engine/scene-kit'
import { paintLettering } from './road-lettering'
import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import { banks, type Stage } from './tour-banks'
import { crestFraction } from '../../race-profiles'
import { sequence } from './tour-sequence'
import { flyingCloth, windVertex, type Staff } from './tour-wind'
import { supporterFlag } from './tour-flags'

const white = '#fff9e8',
  red = '#ee243a',
  blue = '#164baa',
  green = '#049557'
const dots = '#e82336'
export const silk = { pink: '#ff5897', yellow: '#ffda18' }

// One atlas for each stage. The first eight panels are flying flags and
// the last eight are stencils, read looking uphill from the bike.
// Reserve up to six lettering tiles for local climb names. Keep the
// existing atlas, paint geometry and instanced flags for the entire stage.
export function climbPaint(key: Stage, total: number) {
  const signs = sequence(key, total)
    .filter(p => p.name === 'Col du Tourmalet' || crestFraction(key, p.name) !== undefined)
    .map((p, i) => ({
      s: p.station,
      side: p.name === 'Col du Tourmalet' ? -1 : p.side ?? 1,
      text: p.name.replace(/^(?:Passo (?:di |del |della )|Madonna del |(?:Côte|Montée|Col) (?:du |de la |de )|Mont )/, '')
        .replace(/ \([12]\)$/, '').replace('Forclaz de Queige', 'Forclaz')
        .replace('Culmine di San Pietro', 'Culmine').replace('Forcella di Bura', 'Bura')
        .replace('Miragolo San Salvatore', 'Miragolo').toUpperCase(),
      panel: [2, 5, 1, 6, 3, 4][i],
    }))
  function stencil(s: number, panel: number) {
    const sign = signs.find(p => s >= p.s - 52 && s <= p.s + 8)
    if (sign && (panel === 1 || Math.abs(s - sign.s + 10) < 11)) return sign.panel
    if (signs.some(p => p.panel === panel)) return panel === 5 ? 7 : 0
    return panel
  }
  return { signs, stencil }
}

function artwork(key: Stage, signs: ReturnType<typeof climbPaint>['signs']) {
  const [shout, colour] = banks[key]
  const italy = colour === 'pink'
  const main = silk[colour]
  const british = key === 'gt-carlisle' || key === 'gt-mersey' || key === 'gt-cardiff'
  const abroad = british || key === 'gt-koper'
  const stripes = [italy ? green : blue, white, red]
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1536
  const c = canvas.getContext('2d')!
  // The roadside generator has a separate random stream. Artwork must
  // never move a spectator, flag or vehicle when a stage is repainted.
  let seed = 17
  for (const ch of key) seed = (31 * seed + ch.charCodeAt(0)) | 0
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
    if (i === (abroad ? 0 : 5)) {
      supporterFlag(c, key, w)
    } else if (i === 0 || i === 5 || i === 7) {
      // Travelling fans alongside the home colours at the foreign starts.
      const inks = i === 7 ? [blue, white, red] : stripes
      for (let j = 0; j < 3; j++) {
        c.fillStyle = inks[j]
        c.fillRect(128 * j, 0, 128, w)
      }
    } else if (i === 6) {
      c.fillStyle = main
      c.fillRect(0, 0, w, w)
      for (const x of [44, 181]) line(white, 47, x, -12, x + 116, 192, x, 396)
    }
    if (i === 2 || i === 3) {
      if (i === 2) {
        line(green, 65, 0, 0, w, w)
        line(green, 65, w, 0, 0, w)
      }
      line(white, 50, 0, 192, w, 192)
      line(white, i === 2 ? 34 : 52, 192, 0, 192, w)
    }
    // The race-colour pennant gets a climbing cyclist. Compensate for
    // the 1.68:1 cloth so the wheels stay round when the flag unrolls.
    if (i === 1) {
      c.save()
      c.scale(1 / 1.68, 1)
      c.lineCap = c.lineJoin = 'round'
      const navy = '#182444'
      for (const [x, y] of [[213, 252], [441, 210]]) {
        c.beginPath()
        c.arc(x, y, 80, 0, Math.PI * 2)
        c.lineWidth = 19
        c.strokeStyle = navy
        c.stroke()
      }
      line(white, 15, 213, 252, 268, 162, 419, 133, 316, 233, 213, 252)
      line(white, 15, 316, 233, 258, 135)
      line(white, 15, 441, 210, 405, 102, 447, 94)
      line(navy, 29, 294, 127, 343, 64, 386, 113, 419, 103)
      line(navy, 29, 338, 67, 254, 128, 331, 161, 303, 252)
      c.beginPath()
      c.arc(389, 55, 27, 0, Math.PI * 2)
      c.fillStyle = navy
      c.fill()
      for (const x of [25, 532]) {
        line(white, 9, x, 159, x + 89, 143)
        line(white, 9, x + 14, 184, x + 75, 173)
      }
      c.restore()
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
    if (i < 8) {
      // Reinforced hoist, turned hem and a pair of rows of stitching. Bake
      // the fabric into the flag panels, leaving the road paint untouched.
      c.fillStyle = 'rgba(255,244,218,.26)'
      c.fillRect(6, 0, 15, w)
      line('rgba(42,19,45,.28)', 3, 21, 0, 21, w)
      // Double fabric and brass eyelets at the two attachment points.
      // Panel seven also serves the large Paris drapes with a top rail.
      if (i !== 7) for (const dir of [-1, 1]) {
        const y = dir > 0 ? 18 : w - 18
        c.beginPath()
        c.moveTo(6, y - dir * 11)
        c.lineTo(66, y - dir * 11)
        c.lineTo(6, y + dir * 72)
        c.fillStyle = 'rgba(255,244,218,.25)'
        c.fill()
        line('rgba(42,19,45,.24)', 2, 8, y + dir * 64, 59, y - dir * 7)
        for (const ring of [8, 6, 3]) {
          c.beginPath()
          c.ellipse(16, y + dir * 3, ring * .62, ring, 0, 0, Math.PI * 2)
          c.fillStyle = ring === 6 ? '#efce83' : '#654836'
          c.fill()
        }
      }
      line('rgba(49,25,48,.22)', 3, 0, 15, 369, 15, 369, 369, 0, 369)
      for (let j = 0; j < w; j += 5) line('rgba(70,23,55,.048)', 1, 0, j, w, j)
      c.setLineDash([4, 3])
      for (const d of [11, 19]) line('rgba(255,249,224,.43)', 1.5, 0, d, w - d, d, w - d, w - d, 0, w - d)
    }
    if (i >= 8) {
      const random = seeded(seed + 997 * i)
      c.translate(192, 192)
      c.rotate(Math.sin(i * 12) * 0.067)
      c.lineJoin = c.lineCap = 'round'
      const home =
        key === 'gt-laruns' || key === 'gt-portet'
          ? 'AUPA!'
          : key === 'gt-koper'
            ? 'GREMO!'
            : british
              ? 'COME ON!'
              : italy
                ? 'VAI!'
                : 'ALLEZ!'
      const text = signs.find(p => p.panel === i - 8)?.text ??
        [home, shout, italy ? 'FORZA!' : 'ALLEZ!', '', '', italy ? 'DAI!' : 'GO!', '', ''][i - 8]
      if (text) {
        const ink = i === 8 || i === 13 ? main : white
        paintLettering(c, text, ink, random)
        // The club colours trace a row of peaks over the lettering.
        // Leave a gap for the accents above the first line.
        const mountain = banks[key][2] === 'pass'
        for (let j = 0; j < 3; j++) {
          const x = (j - 1) * 107
          const height = mountain ? (j === 1 ? 46 : 25 + random() * 12) : 5 + random() * 6
          line(stripes[j], 17, x - 44, -118, x + random() * 14 - 7, -118 - height, x + 43, -120)
        }
        const accent = ink === white ? main : white
        line(accent, 14, -148, 135, -72, 128, 62, 121, 145, 128)
        line(accent, 5, -127, 150, -41, 143, 13, 144)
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
      // Chipped aggregate and streaks scuffed along the tyre paths.
      // Keep them in the existing atlas, including its filtered mip levels.
      c.globalCompositeOperation = 'destination-out'
      c.fillStyle = 'rgba(0,0,0,.58)'
      for (let j = 0; j < 1450; j++)
        c.fillRect(random() * 372 - 186, random() * 372 - 186, 1 + (j % 4), 1 + (j % 3))
      for (const rut of [-140, -55, 55, 140]) {
        for (let j = 0; j < 59; j++) {
          const x = rut + (random() - random()) * 19
          c.fillRect(x, random() * 348 - 174, 1 + random() * 2.2, 3 + random() * 13)
        }
      }
    }
    c.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  // The travelling tricolour and the host club change places at
  // foreign starts. Return the actual tiles painted on this sheet.
  return { map, home: abroad ? 0 : 5, visitors: abroad ? 5 : 0 }
}

type Floor = (x: number, z: number, y: number) => number | undefined
export function fanArt(key: Stage, track: Track, floor: Floor, climbs: ReturnType<typeof climbPaint>) {
  const fabric = artwork(key, climbs.signs)
  const { map } = fabric
  const time = { value: 0 }
  const cloth = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, vertexColors: true })
  const depth = new THREE.MeshDepthMaterial({ colorWrite: false })
  // Both passes share the same wind. Modulate reflected light per vertex
  // so the troughs darken as the fabric curves away from the sky.
  cloth.onBeforeCompile = depth.onBeforeCompile = (shader) => {
    shader.uniforms.seconds = time
    shader.vertexShader =
      'uniform float seconds; attribute vec4 fly; attribute vec4 cut; varying float vFold;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', windVertex)
    shader.fragmentShader =
      'varying float vFold;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= vFold;')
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
      cut: number[] = [],
      dye: number[] = [],
      faces: number[] = []
    function grid(
      panel: number, n: number, m: number, point: (u: number, v: number) => number[],
      inks?: readonly THREE.Color[],
    ) {
      for (let j = 0; j <= m; j++)
        for (let i = 0; i <= n; i++) {
          const u = i / n,
            v = j / m,
            k = xyz.length / 3
          const [x, y, z, phase, tx, tz, free = u, seam = u, dir = 0, slack = .4, gust = phase, shade = 1] = point(u, v)
          xyz.push(x, y, z)
          if (material === cloth) {
            fly.push(free, phase, tx, tz)
            cut.push(seam, dir, slack, gust)
            const value = 255 * shade
            if (inks) {
              const c = inks[i === 2 || i === 3 ? 1 : 0]
              dye.push(Math.round(value * c.r), Math.round(value * c.g), Math.round(value * c.b))
            } else {
              const white = Math.round(value)
              dye.push(white, white, white)
            }
          }
          // Tint the plain linen in the centre of panel 7 for local pennants.
          const across = inks ? .41 + .18 * u : .018 + .964 * u
          uv.push(((panel % 4) + across) / 4, 1 - (Math.floor(panel / 4) + 0.018 + 0.964 * v) / 4)
          if (i < n && j < m) faces.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1)
        }
    }
    function flush(group: THREE.Group) {
      if (!faces.length) return
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      if (fly.length) {
        g.setAttribute('fly', new THREE.Float32BufferAttribute(fly, 4))
        g.setAttribute('cut', new THREE.Float32BufferAttribute(cut, 4))
        g.setAttribute('color', new THREE.Uint8BufferAttribute(dye, 3, true))
        // Include wind displacement in both camera and shadow frusta.
        g.computeBoundingSphere()
        g.boundingSphere!.radius += 1.6
      }
      g.setIndex(faces.slice())
      const mesh = new THREE.Mesh(g, material)
      mesh.name = material === cloth ? 'summit-flags' : 'road-chalk'
      if (material === cloth) {
        mesh.customDepthMaterial = depth
        mesh.userData.caster = true
      }
      group.add(mesh)
      xyz.length = uv.length = faces.length = fly.length = cut.length = dye.length = 0
    }
    return { grid, flush }
  }
  const flags = strip(cloth),
    paint = strip(chalk)
  return {
    fabric,
    // The hoist runs along the top of a hanging banner. Keep the
    // tricolour vertical and pin the whole top row to the crossbar.
    drape(x: number, top: number, z: number, width: number, height: number) {
      const phase = (x * 0.19 + z * 0.13) % (2 * Math.PI)
      const scale = Math.min(3, height / 3.32)
      flags.grid(7, scale > 1 ? 24 : 9, scale > 1 ? 12 : 6, (u, v) => {
        const fold = u * 11 + phase + 0.85 * v
        return [
          x + scale * v * (0.13 * Math.sin(fold) + 0.06),
          top - height * v,
          z + width * u,
          phase + u * 2.8 + 0.44 * Math.sin(fold),
          scale, 0, v, u, 0, .4, phase,
        ]
      })
    },
    flag(staff: Staff, s: number, dir: number, size: number, panel: number) {
      flags.grid(panel, 14, 4, flyingCloth(staff, s, dir, size))
    },
    pennant(staff: Staff, s: number, dir: number, size: number, ink: string, band: string) {
      flags.grid(7, 9, 2, flyingCloth(staff, s, dir, size, true), [new THREE.Color(ink), new THREE.Color(band)])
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
      depth.dispose()
      cloth.dispose()
      chalk.dispose()
      map.dispose()
    },
  }
}
