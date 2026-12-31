import type { RoadsideProp } from './tour-roadside'

export interface PassageKit {
  // Offsets are measured from the passage centre, then right of travel.
  box(
    u: number,
    d: number,
    y: number,
    width: number,
    height: number,
    depth: number,
    colour: string,
    lean?: number,
    turn?: number,
    shape?: 'box' | 'alloy',
  ): void
  prop(
    shape: RoadsideProp,
    u: number,
    d: number,
    size?: number,
    colour?: string | number,
    rotation?: number,
    rise?: number,
  ): void
}
export interface Passage {
  at: number
  name: string
  scene:
    | 'town'
    | 'city'
    | 'village'
    | 'river'
    | 'bridge'
    | 'coast'
    | 'forest'
    | 'pass'
    | 'vineyard'
    | 'fields'
    | 'park'
    | 'cliff'
  side?: -1 | 1
  wall?: string
  roof?: string
  build?: (kit: PassageKit) => void
}

import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/simulation'
import type { Place } from './tour-roadside'
import { appiaCrossing, garigliano } from './garigliano'
import { sequence } from './tour-sequence'

type Stop = ReturnType<typeof sequence>[number]
// Roadside elevations and saddle locations checked against OpenStreetMap
// contributors (https://www.openstreetmap.org/copyright). They describe
// the real passes, independent of the compressed training profile.
const cols: Record<string, number> = {
  'Passo del Mortirolo': 1852,
  'Passo di Gavia': 2621,
  'Passo della Forcella': 910,
  'Col du Berthiand': 780,
  'Col de Cuvéry': 1178,
  'Col de Richemond': 1060,
  'Col de la Colombière': 1613,
  'Col de la Croix Fry': 1467,
  'Col du Soulor': 1474,
  'Col du Tourmalet': 2115,
  'Hourquette d’Ancizan': 1564,
  'Col de Burdincurutcheta': 1135,
  'Col de Bagargui': 1327,
  'Col de Soudet': 1533,
}
const wet = (p: Stop, d: number) =>
  p.scene === 'bridge' || ((p.scene === 'coast' || p.scene === 'river') && Math.sign(d) === (p.side ?? 1))
const street = (p: Stop) => ['town', 'city', 'village'].includes(p.scene)
const smooth = THREE.MathUtils.smoothstep
const chalk = '#ece0c1',
  slate = '#505362'
export function tourCorridor(key: string, track: Track, offset: number, length: number, place: Place<'alloy'>,
  circuit?: ReturnType<typeof import('./paris-circuit').parisCircuit>) {
  const stops = sequence(key, length, circuit)
    .filter(p => !circuit || p.station < circuit.merge)
    .map((p) => ({ ...p, station: p.station + offset }))
  if (!stops.length) return
  const bridge = stops.find((p) => p.build === garigliano)
  const appia = bridge && appiaCrossing(track, bridge.station, place)
  const resources: THREE.MeshBasicMaterial[] = []
  // Every height, colour and footprint on a row asks about the same
  // station. Keep the first authored match, including overlapping stops.
  let lastStation = NaN
  let lastStop: Stop | undefined
  function stopAt(s: number) {
    if (s === lastStation) return lastStop
    lastStation = s
    return lastStop = stops.find(
      (p) =>
        !p.nav &&
        (p === bridge
          ? Math.abs(s - p.station) < 201
          : p.crossing
            ? Math.abs(s - p.station) < 200
            : p.name === 'Tour Eiffel'
              ? s >= p.station - 436 && s <= p.station + 148
              : Math.abs(s - p.station) < p.half + 15),
    )
  }
  const inside = (s: number) => !!stopAt(s)
  const bounds = stops
    .filter((p) => !p.nav)
    .map((p) => ({
      lo: trackAt(track, p.station - (p === bridge || p.crossing ? 240 : p.half + 24)).x,
      hi: trackAt(track, p.station + (p === bridge || p.crossing ? 240 : p.half + 24)).x,
      z: trackAt(track, p.station).z,
      span: p === bridge || p.crossing ? 480 : 140,
    }))
  const tourmalet = stops.find((p) => p.name === 'Col du Tourmalet')
  const crest = tourmalet && trackAt(track, tourmalet.station)
  const protectedArea = (x: number, z: number) =>
    !!(crest && Math.abs(x - crest.x) < 332 && z < crest.z + 40 && z > crest.z - 610) ||
    bounds.some((p) => x >= p.lo && x <= p.hi && Math.abs(z - p.z) < p.span)
  // The cut side, width of the saddle and steepness change from pass
  // to pass. Leave room for the plateau at each summit building.
  const passes = stops.filter((p) => p.name === 'Le Salève' || p.name === 'Magland' || cols[p.name])
  const mountainAt = (s: number) => passes.find((p) => Math.abs(s - p.station) < p.half + 50)
  function highGround(s: number, d: number, road: number, base: number) {
    if (appia) return appia.ground(s, d, road, base)
    const w = Math.abs(d)
    if (tourmalet && d < -6 && w < 990) {
      // The Barèges side stays open behind the silver cyclist even as
      // the far rows come round the right bend on the La Mongie side.
      const u = s - tourmalet.station
      const k = (1 - smooth(Math.abs(u), 184, 337)) * (1 - smooth(w, 441, 990))
      if (k > 0) {
        const edge = 10 + 16 * (1 - smooth(Math.abs(u), 24, 61))
        const hollow = Math.min(196, Math.max(0, w - edge)) * (0.78 + 0.14 * Math.sin(0.024 * u + 0.018 * d))
        return base + k * (road - 0.16 - hollow - base)
      }
    }
    if (w < 6 || w >= 400) return base
    const p = mountainAt(s)
    if (!p) return base
    const u = s - p.station
    const fold = Math.sin(0.097 * u + 0.085 * d) + 0.43 * Math.cos(0.15 * d - 0.29 * u)
    let cut = 1,
      bench = 34,
      rise = 0.49,
      fall = 0.34
    switch (p.name) {
      case 'Passo di Gavia':
        bench = 27 + 16 * (1 - smooth(Math.abs(u), 28, 62))
        rise = 0.7
        fall = 0.29
        break
      case 'Passo del Mortirolo':
        bench = 21
        rise = 0.62
        fall = 0.41
        break
      case 'Passo della Forcella':
        cut = -1
        bench = 24
        rise = 0.66
        break
      case 'Col du Tourmalet':
        bench = 7 + 22 * (1 - smooth(Math.abs(u), 17, 52))
        rise = 1.02
        fall = 0.98
        break
      case 'Col de la Colombière':
        cut = -1
        rise = 0.87
        bench = 30
        fall = 0.54
        break
      case 'Col de Soudet':
        cut = -1
        rise = 0.62
        bench = 24
        break
      case 'Col du Soulor':
        bench = 30
        rise = 0.43
        fall = 0.65
        break
      case 'Le Salève':
        cut = 1
        bench = 54
        rise = 0.37
        fall = 0.87
        break
      case 'Magland':
        bench = 51
        rise = 1.29
        fall = -0.92
        break
      case 'Col de Richemond':
        cut = -1
        bench = 28
        fall = -0.22
        break
      case 'Col de la Croix Fry':
        cut = -1
        bench = 30
        fall = 0.47
        break
      case 'Hourquette d’Ancizan':
        cut = -1
        bench = 32
        rise = 0.23
        fall = 0.19
        break
      default:
        rise = 0.31
        fall = 0.29
        bench = 39
    }
    const bank = Math.max(0, w - bench)
    const slope = d * cut > 0 ? rise : -fall
    const y = road - 0.15 + Math.min(140, bank) * (slope + 0.11 * fold)
    const k = (1 - smooth(Math.abs(u), p.half - 26, p.half + 50)) * (1 - smooth(w, 135, 400))
    return base + k * (y - base)
  }
  function highColour(s: number, d: number) {
    if (appia) return appia.colour(s, d)
    const p = mountainAt(s)
    const w = Math.abs(d)
    if (!p || w < 4.2 || w > 230) return
    const u = s - p.station
    if (Math.abs(u) > p.half) return
    if (p.name === 'Passo di Gavia' && w > 6) return w < 22 || d < 0 ? '#aaa392' : '#85827b'
    if (p.name === 'Col du Tourmalet') {
      if (w < 8 || (Math.abs(u) < 24 && w < 25)) return '#aa9e8e'
      if (d < 0) return w > 56 ? '#6d8259' : '#898567'
      return Math.sin(s * 0.42 + d * 0.31) > 0.54 ? '#999581' : '#7f7974'
    }
    if ((p.name === 'Magland' && w > 55) || (p.name === 'Col de la Colombière' && d < -34)) return '#aaa8a1'
    if (p.name === 'Col de Soudet' && d < -12) return '#aba891'
    if (cols[p.name] && w < 7) return '#aba892'
  }
  function frame(s: number) {
    const p = mountainAt(s) ?? stopAt(s)
    if (!p) return
    const u = s - p.station
    if (p === bridge && appia) return appia.frame(u)
    if (p.name === 'Col du Tourmalet') {
      const k = smooth(u, -65, -24) * (1 - smooth(u, 1, 25))
      return { yaw: -0.22 * k, back: 0.57 * k, up: 0.48 * k, pitch: 0.058 * k, side: -0.56 * k }
    }
    if (p.build && p.side && !p.crossing) {
      // Pan into the square after the entry sign is behind the rider.
      // Settle back on the road before the next bend.
      const k = smooth(u, -Math.min(83, p.half), -31) * (1 - smooth(u, -9, 20))
      return {
        yaw: (p.side ?? 1) * 0.21 * k,
        back: 0.29 * k,
        up: 0.25 * k,
        pitch: (street(p) || p.scene === 'cliff' ? 0.087 : 0.047) * k,
        side: (p.side ?? 1) * 0.28 * k,
      }
    }
  }
  function slope(s: number, d: number, base: number) {
    const p = stopAt(s)
    if (!p || Math.abs(d) < 4.5) return base
    const width = Math.abs(d)
    if (p.name === 'Tour Eiffel') return d < 0 ? -3.2 * smooth(width, 5, 10) * (1 - smooth(width, 78, 86)) : 0
    const blend =
      (1 - smooth(Math.abs(s - p.station), p.half - 12, p.half + 15)) *
      (1 - smooth(width, wet(p, d) ? 72 : 42, wet(p, d) ? 118 : 73))
    const y = wet(p, d) ? -3.1 * smooth(width, 5, 8) : 0
    return base + (y - base) * blend
  }
  function marker(group: THREE.Group, p: Stop) {
    const altitude = cols[p.name]
    const summit = p.scene === 'pass',
      uk = !p.giro && p.day < 4
    const s = p.station - (altitude ? -2 : p.nav ? 330 : Math.min(81, p.half - 12))
    const a = trackAt(track, s),
      [tx, tz] = tangentAt(track, s)
    const canvas = document.createElement('canvas')
    canvas.width = 768
    canvas.height = altitude ? 321 : 174
    const ctx = canvas.getContext('2d')!
    const dark = uk || summit
    ctx.fillStyle = uk ? '#155047' : summit ? '#1f3939' : '#fffdf2'
    ctx.fillRect(0, 0, 768, 174)
    ctx.strokeStyle = dark ? '#f8f2d5' : street(p) && !p.giro ? '#be362c' : '#242d31'
    ctx.lineWidth = dark ? 6 : 11
    ctx.strokeRect(12, 12, 744, 150)
    ctx.fillStyle = dark ? '#fffef2' : '#18201d'
    ctx.textAlign = 'center'
    ctx.font = 'bold 81px sans-serif'
    ctx.fillText(uk ? p.name : p.name.toLocaleUpperCase('fr-FR'), 384, 116, 698)
    if (altitude) {
      ctx.fillStyle = '#fffcf0'
      ctx.fillRect(0, 0, 768, 321)
      ctx.strokeStyle = '#1f2c31'
      ctx.lineWidth = 12
      ctx.strokeRect(13, 13, 742, 295)
      ctx.fillStyle = '#20517a'
      ctx.fillRect(33, 32, 701, 146)
      ctx.fillStyle = '#fffef5'
      ctx.beginPath()
      for (const [x, y] of [
        [152, 178],
        [300, 63],
        [352, 107],
        [425, 40],
        [611, 178],
      ])
        ctx.lineTo(x, y)
      ctx.fill()
      ctx.fillStyle = '#20517a'
      ctx.font = 'bold 59px sans-serif'
      ctx.fillText(altitude + ' m', 385, 165)
      ctx.fillStyle = '#152730'
      ctx.font = 'bold 84px sans-serif'
      ctx.fillText(p.name.toLocaleUpperCase('fr-FR'), 384, 269, 690)
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshBasicMaterial({ map })
    resources.push(mat)
    const w = altitude ? 3.78 : Math.min(5.3, Math.max(3.1, p.name.length * 0.26))
    const board = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * canvas.height) / 768), mat)
    const d = 4.34 + w / 2
    board.position.set(a.x - d * tz, a.y + 2.17, a.z + d * tx)
    board.rotation.y = -Math.PI / 2 - Math.atan2(tz, tx)
    board.name = p.name
    group.add(board)
    for (const v of [d - w * 0.34, d + w * 0.34])
      place('box', a.x - v * tz + 0.08 * tx, a.y + 0.68, a.z + v * tx + 0.08 * tz, 0.12, 2.88, 0.12, '#8e928d')
  }
  function render(group: THREE.Group, start: number, end: number) {
    for (const p of stops) {
      if (p.station < start || p.station >= end) continue
      if (p.name === 'Tour Eiffel' || p.crossing) continue
      if (p === bridge && appia) {
        appia.render()
        continue
      }
      marker(group, p)
      if (p.nav) continue
      const { station, half, scene, day, giro } = p
      const british = !giro && day <= 3
      const north = !giro && day <= 7
      const alpine = giro ? [14, 16, 18, 19, 20].includes(day) : (day >= 9 && day <= 11) || (day >= 17 && day <= 19)
      const adriatic = giro && (day <= 4 || day === 17)
      const italianWalls = adriatic
        ? ['#efdfb9', '#ecb68a', '#f7eed4', '#d2ccb1', '#dc9974']
        : alpine
          ? ['#ddcfbb', '#f2ebd5', '#c1af90', '#e9d8b8', '#efc883']
          : ['#d79760', '#eabe78', '#bd785c', '#e6ce9e', '#dfaf80']
      const side = p.side ?? 1
      const kit: PassageKit = {
        box(u, d, y, w, h, l, c, lean = 0, turn = 0, shape = 'box') {
          const s = station + u,
            a = trackAt(track, s),
            [tx, tz] = tangentAt(track, s)
          place(shape, a.x - d * tz, a.y + y, a.z + d * tx, w, h, l, c, -Math.atan2(tz, tx) + turn, lean)
        },
        prop(k, u, d, size = 1, ink = 1, turn = 0, rise = 0) {
          const s = station + u,
            a = trackAt(track, s),
            [tx, tz] = tangentAt(track, s)
          place(
            k,
            a.x - d * tz,
            a.y + rise,
            a.z + d * tx,
            size,
            size,
            size,
            ink,
            -Math.atan2(tz, tx) + (d < 0 ? Math.PI : 0) + turn,
          )
        },
      }
      const { box, prop } = kit
      p.build?.(kit)
      if (p.name === 'Col du Tourmalet') {
        // Scree along the cut face. A low stone barrier protects the
        // valley edge and stops before the cyclist and café terrace.
        for (let i = 0; i < 32; i++) {
          const u = -116 + i * 2.52
          const a = Math.sin(i * 17.53)
          prop('rock', u, 11 + a * 1.54, 2.1 + 0.94 * a, i % 3 ? '#a29a8c' : '#716f6b', i, 0.18)
          const grade = Math.atan2(trackAt(track, station + u + 1).y - trackAt(track, station + u - 1).y, 2)
          box(u, -5.24, 0.09, 2.76, 1.34, 0.62, '#959288', grade)
          box(u, -5.24, 0.79, 2.77, 0.16, 0.71, '#dad1bc', grade)
        }
        for (const sign of [-1, 1]) {
          for (let i = 0; i < 17; i++) {
            const u = -68 + i * 2.35
            prop(
              'fan',
              u,
              sign * (sign < 0 ? 6.37 : 5.53) + 0.22 * Math.sin(i),
              0.91 + 0.1 * Math.cos(i),
              ['#f5cb3a', '#37658a', '#bc3331', '#ffeac6', '#45846a'][(i * 3 + sign + 1) % 5],
              i * 0.31,
            )
          }
          for (const u of [-63, -37]) {
            box(u, sign * 6.71, 2.33, 0.098, 5.25, 0.1, slate)
            for (let i = 0; i < 3; i++)
              box(u + 0.375 + 0.67 * i, sign * 6.71, 4.14, 0.69, 1.35, 0.095, ['#314a95', '#f9f4e3', '#d52532'][i])
          }
        }
      }
      for (const sign of [-1, 1]) {
        const water = wet(p, sign)
        if (water || street(p)) {
          for (let u = -half + 8; u < half - 6; u += 4) {
            if (water) {
              const s = station + u,
                a = trackAt(track, s),
                [tx, tz] = tangentAt(track, s)
              const grade = Math.atan2(trackAt(track, s + 2).y - trackAt(track, s - 2).y, 4)
              // Each ribbon follows the road grade. Its far portion is
              // parallel to the terrain grid so bends cannot sweep over us.
              place(
                'box',
                a.x - sign * 8 * tz,
                a.y - 1.11,
                a.z + sign * (31.5 + tx * 8),
                6.7,
                0.26,
                62,
                scene === 'coast' ? '#477e98' : '#478d95',
                0,
                grade,
              )
              box(u, sign * 5.3, 0.07, 4.32, 1.31, 0.61, british ? '#8a8982' : '#b9a789')
              box(u, sign * 5.3, 0.8, 4.42, 0.19, 0.72, chalk)
              if (scene === 'bridge' && Math.abs(u % 16) < 2) box(u, sign * 5.3, 0.87, 0.91, 0.44, 0.82, slate)
            } else {
              box(u, sign * 7, -0.26, 4.48, 0.67, 6.94, '#b8b2a4')
              box(u, sign * 3.59, 0.07, 4.42, 0.19, 0.21, chalk)
            }
          }
        }
        if (water) continue
        const count = Math.floor((half - 6) / 12)
        for (let j = -count; j <= count; j++) {
          const u = j * 12,
            n = j + 34 + day + (sign > 0 ? 1 : 0)
          if (sign === side && p.build && Math.abs(u) < 69 && street(p)) {
            // Reserve the forecourt for the building itself. Extend the
            // surrounding pavement to its plinth and wrap the frontage
            // around the far side of the square.
            for (const v of [-4, 0, 4]) {
              const grade = Math.atan2(trackAt(track, station + u + v + 2).y - trackAt(track, station + u + v - 2).y, 4)
              box(u + v, sign * 18, -0.35, 4.45, 0.78, 20, n % 3 ? '#cabeaa' : '#cbbfac', grade)
            }
            // Beyond the paving, enclose the open corners of the
            // square. Keep the centre clear for the authored monument.
            const villageSquare = ['Roybon', 'Aurignac', 'Arette'].includes(p.name)
            const townSquare = ['Ploërmel', 'Nay', 'Largentière', 'Najac'].includes(p.name)
            if (((giro && scene !== 'village') || townSquare || villageSquare) && Math.abs(u) === 36) {
              for (const v of [-5, 5]) {
                prop(
                  !giro
                    ? north
                      ? 'house'
                      : alpine
                        ? 'chalet'
                        : 'bastide'
                    : alpine
                      ? 'locanda'
                      : n % 2
                        ? 'casa-red'
                        : 'casa-tall',
                  u + v,
                  sign * (villageSquare ? 28 : 33),
                  villageSquare ? 1.17 : 1.32,
                  1,
                  -sign * 0.19,
                  -0.49,
                )
              }
              prop('bench', u, sign * 10.3, 1, 1, 0, 0.11)
              prop('walker', u + 2, sign * 10.7, 0.97, '#8e3e32', 0.26, 0.11)
              prop('lamp', u - 2, sign * 11.9, 1, 1, 0, 0.12)
            }
            if (Math.abs(u) >= 48) {
              prop(alpine ? 'chalet' : british ? 'cottage' : 'casa-tall', u, sign * 26, 1.34, 1, 0, -0.55)
              if (n % 2) prop('lamp', u + 3, sign * 6.82, 1, 1, 0, 0.1)
            }
            if (Math.abs(u) >= 24) {
              prop(n % 3 === 0 ? 'bench' : 'pot', u + 1, sign * 6.35, 0.93, 1, 0, 0.1)
              const shirts = giro
                ? ['#ff98ba', '#438279', '#396aa2', '#bd2969']
                : ['#f6cb37', '#438279', '#cc574a', '#eae5d1']
              for (let k = 0; k < 2 + (n % 3); k++)
                prop(
                  k === 1 ? 'fan' : 'walker',
                  u - 4 + 1.11 * k,
                  sign * (4.42 + 0.4 * Math.sin(k * 17)),
                  0.9 + 0.08 * Math.sin(n + k),
                  shirts[(k + n) % 4],
                  sign * 0.21 * k,
                  0.1,
                )
            }
            continue
          }
          if ((sign === side || p.name === 'Col du Tourmalet') && p.build && Math.abs(u) < 69) {
            if (Math.abs(u) > 31 && !['pass', 'cliff'].includes(scene)) {
              prop('blooms', u + 2, sign * 5.55, 1.1, 1, n)
              prop('shrub', u + 3, sign * 6.82, 0.85, 1, j)
              if (n % 2) prop('fan', u, sign * 4.85, 0.94, giro ? '#e77ca6' : '#f3c541', sign * 0.42)
            }
            continue
          }
          if (scene === 'city' || scene === 'village' || scene === 'town') {
            const village = scene === 'village'
            if (village && (n % 4 !== 1 || alpine)) {
              const type = british
                ? 'cottage'
                : north
                  ? 'house'
                  : alpine
                    ? 'chalet'
                    : giro
                      ? 'locanda'
                      : day === 14
                        ? 'bastide'
                        : 'casa-red'
              prop(type, u, sign * (14 + (n % 3)), 1.01, 1, 0.04 * Math.sin(n), -0.1)
              if (n % 2) prop(alpine ? 'spruce' : 'broadleaf', u - 4, sign * 8.46, 0.74, 1, n)
              box(u, sign * 9, 0.29, 11.98, 0.65, 0.38, p.wall ?? chalk)
              prop(n % 3 ? 'walker' : 'fan', u + 3, sign * 5.5, 0.95, n % 2 ? '#a14638' : '#4b7563', n, 0.1)
              if (n % 4 === 0) prop('car', u, sign * 6.28, 0.92, '#415465', Math.PI / 2, 0.12)
              continue
            }
            const brick = british,
              floors = (scene === 'city' ? 4 : scene === 'town' ? 2 : 1) + (n % 2)
            const w = village ? 10.9 : 12.46,
              h = 3.24 + 2.78 * floors,
              d = (scene === 'city' ? 15 : british ? 12.26 : north ? 13.27 : 11.76) + 0.56 * (n % 3)
            const wall = p.wall ?? (giro ? italianWalls[n % 5] : brick ? '#b47761' : north ? '#d8ceb1' : '#dfbb8d')
            const roof =
              p.roof ?? (north || (!giro && day === 21) || (giro && alpine && n % 3 === 1) ? slate : '#a85d43')
            const front = d - 4,
              paint = ['#4a6156', '#8c4234', '#47545d', '#6d5440'][n % 4]
            if (n % 7 === 0) {
              box(u, sign * 14, -0.12, 11.86, 0.33, 19, '#777572')
              for (let k = -4; k <= 4; k++) box(u + k * 1.07, sign * 6.28, 0.102, 0.48, 0.07, 2.58, chalk)
            } else {
              box(u, sign * d, h / 2 - 1, w, h + 2, 8, n % 4 === 0 ? '#ead9b9' : wall)
              box(u, sign * d, h + 0.42, w + 0.34, 1, 8.48, roof)
              box(u, sign * d, h + 1.29, w + 0.16, 1.04, 5.31, roof)
              box(u + 3.72, sign * d, h + 2, 0.88, 2.15, 1, wall)
              box(u, sign * front, h, w, 0.42, 0.66, chalk)
              for (const dx of [-3.53, 0, 3.53]) {
                for (let i = 0; i < floors; i++) {
                  const y = 4.55 + i * 2.78
                  box(u + dx, sign * front, y, 1.42, 1.92, 0.34, '#30424b')
                  box(u + dx, sign * (front - 0.21), y - 0.97, 1.73, 0.19, 0.41, chalk)
                  if (brick) box(u + dx, sign * (front - 0.2), y + 0.12, 1.48, 0.096, 0.2, chalk)
                  else
                    for (const q of [-1, 1]) box(u + dx + q * 0.91, sign * (front - 0.09), y, 0.37, 1.91, 0.24, paint)
                }
                box(u + dx, sign * front, 1.64, n % 3 ? 3.11 : 1.55, 2.82, 0.33, '#263944')
              }
              if (giro && n % 3 === 0) {
                // Three recessed portico bays, with projecting keystones over the shop doors.
                for (const dx of [-5.3, -1.77, 1.77, 5.3]) {
                  box(u + dx, sign * (front - 0.69), 1.57, 0.51, 3.1, 1.78, chalk)
                  box(u + dx, sign * (front - 0.69), 2.24, 0.81, 0.22, 1.88, chalk)
                }
                for (const dx of [-3.53, 0, 3.53]) {
                  for (const dir of [-1, 1])
                    box(u + dx + 1.15 * dir, sign * (front - 0.7), 2.72, 1.44, 0.35, 1.73, chalk, -0.83 * dir)
                  box(u + dx, sign * (front - 0.68), 3.34, 1.53, 0.61, 1.76, chalk)
                }
              } else if (n % 3) {
                box(u, sign * (front - 0.71), 3, 10.48, 0.32, 1.82, paint)
                for (let k = -4; k <= 4; k++) box(u + k * 1.13, sign * (front - 1.58), 2.79, 0.57, 0.32, 0.13, chalk)
              }
              if (brick) {
                for (const dx of [-3.6, 0, 3.6]) {
                  box(u + dx, sign * (front + 0.94), h + 1.36, 1.92, 1.79, 1.75, chalk)
                  box(u + dx, sign * (front + 0.03), h + 1.41, 1.06, 1.28, 0.13, '#344757')
                  box(u + dx, sign * (front + 0.89), h + 2.22, 2.24, 0.21, 2.1, roof)
                }
              } else {
                box(u, sign * (front - 0.63), 3.7, 10.72, 0.24, 1.27, chalk)
                box(u, sign * (front - 1.21), 4.53, 10.69, 0.13, 0.14, '#323a3e')
                for (let k = -8; k <= 8; k++)
                  box(u + k * 0.65, sign * (front - 1.18), 4.09, 0.075, 0.79, 0.08, '#313b42')
              }
              if (n % 2) prop('lamp', u - 4, sign * 4.97, 1, '#ffffff')
              if (n % 5 === 3) prop('car', u, sign * 5.66, 0.86, paint, Math.PI / 2)
              if (n % 3 === 0) prop('pot', u + 2, sign * 6.91, 1.03)
            }
            for (let k = 0; k < 2 + (n % 3); k++)
              prop(
                k === 0 ? 'fan' : 'walker',
                u - 4 + k * 1.55,
                sign * (4.4 + 0.22 * k),
                0.92,
                [chalk, '#bc4a36', '#48918b', '#dfb74c'][k],
                k * 0.31,
                0.1,
              )
            if (n % 7 !== 0)
              prop(british ? 'cottage' : north ? 'house' : 'casa-tall', u, sign * 26, 1.23, 1, 0.05, -0.3)
          } else if (scene === 'forest' || scene === 'park') {
            const fir = giro ? alpine : day >= 8 && day <= 11
            for (let k = 0; k < 3; k++)
              prop(
                fir ? 'spruce' : 'broadleaf',
                u + k * 3.8,
                sign * (10 + 6 * k + Math.sin(j)),
                0.95 + 0.19 * k,
                1,
                j,
                -0.4,
              )
            prop(scene === 'park' ? 'bench' : 'shrub', u - 1, sign * 6.4)
          } else if (scene === 'vineyard') {
            for (let k = 0; k < 7; k++) {
              const d = sign * (7 + 3.8 * k)
              box(u, d, 0.94, 12.41, 0.84, 0.99, k % 2 ? '#819046' : '#728236')
              for (const v of [-5, 1]) box(u + v, d, 0.67, 0.16, 1.69, 0.13, '#6a4930')
            }
          } else if (scene === 'cliff' || scene === 'pass') {
            if (p.name === 'Col du Tourmalet') continue
            if (sign !== side) {
              prop('rock', u, sign * (16 + 3 * Math.sin(j)), 2.48, '#a8a397', j, -0.78)
              if (!cols[p.name] || cols[p.name] < 1400)
                prop(alpine || (!giro && day > 7) ? 'spruce' : 'gorse', u + 3.4, sign * 23, 0.82, 1, j)
            }
            box(u, sign * 5, 0.39, 0.2, 1.22, 0.19, chalk)
            box(u, sign * 5, 0.84, 0.23, 0.22, 0.21, '#b13f27')
            if (n % 4 === 1) prop('fan', u + 1, sign * 5.13, 1, n % 3 ? '#da4536' : '#f4c236')
          } else {
            const tree = north
              ? 'broadleaf'
              : alpine
                ? 'spruce'
                : giro
                  ? adriatic
                    ? 'poplar'
                    : n % 3
                      ? 'olive'
                      : 'cypress'
                  : 'holm-oak'
            if (n % 2) prop(tree, u + 2, sign * (11 + (n % 4)), 1.04, 1, n, -0.29)
            if (n % 4 === 0) prop(scene === 'fields' ? 'sheep' : 'cottage', u, sign * 23, 1.1)
            prop('shrub', u, sign * 8, 1.51, 1, n)
          }
        }
      }
    }
  }
  return {
    inside,
    protectedArea,
    water: appia?.water,
    highGround,
    highColour,
    frame,
    render,
    slope,
    dispose() {
      for (const mat of resources) {
        mat.map?.dispose()
        mat.dispose()
      }
    },
  }
}
