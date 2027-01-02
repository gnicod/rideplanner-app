import { tourmalet as tourmaletProfile } from '../../portet-profile'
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
import { pavingIndex, type Place } from './tour-roadside'
import { appiaCrossing, garigliano } from './garigliano'
import { crestFraction } from '../../race-profiles'
import { sequence } from './tour-sequence'
import { tourmaletColour, tourmaletGround } from './tourmalet-relief'

type Stop = ReturnType<typeof sequence>[number]
// Roadside elevations and saddle locations checked against OpenStreetMap
// contributors (https://www.openstreetmap.org/copyright). They describe
// the real passes, independent of the compressed training profile.
const cols: Record<string, number> = {
  'Culmine di San Pietro': 1261,
  'Forcella di Bura': 884,
  'Miragolo San Salvatore': 953,
  Alino: 687,
  'Passo del Mortirolo': 1852,
  'Passo del Mortirolo (2)': 1852,
  'Passo di Gavia': 2621,
  'Passo della Forcella': 910,
  'Col du Berthiand': 780,
  'Col de Cuvéry': 1178,
  'Col de Richemond': 1060,
  'Montée de Brison': 991,
  'Côte de Domancy (1)': 810,
  'Montée du Bettex': 1353,
  'Côte du Plateau d’Assy': 990,
  'Côte de Domancy (2)': 810,
  'Col de la Colombière': 1613,
  'Col de la Forclaz de Queige': 853,
  'Col du Pré': 1748,
  'Montée de Bisanne': 1723,
  'Col de Marie Blanque': 1035,
  'Col de la Croix Fry': 1467,
  'Col du Soulor': 1474,
  'Col du Tourmalet': tourmaletProfile.altitude,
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
  circuit?: ReturnType<typeof import('./paris-circuit').parisCircuit>, walks = pavingIndex()) {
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
  const summits = new Set(stops.filter(p => p === tourmalet || crestFraction(key, p.name) !== undefined))
  const passes = stops.filter(p => summits.has(p) || p.name === 'Magland')
  const mountainAt = (s: number) => passes.find((p) => Math.abs(s - p.station) < p.half + 50)
  function highGround(s: number, d: number, road: number, base: number, point?: { x: number; z: number }) {
    if (appia) return appia.ground(s, d, road, base)
    const cut = mountainCut(s, d, road, base)
    return crest && tourmalet && point
      ? tourmaletGround(crest, point, s - tourmalet.station, d, road, cut)
      : cut
  }
  function mountainCut(s: number, d: number, road: number, base: number) {
    const w = Math.abs(d)
    if (w < 6 || w >= 400) return base
    const p = mountainAt(s)
    if (!p) return base
    const u = s - p.station
    const fold = Math.sin(0.055 * u + 0.071 * d) + 0.43 * Math.cos(0.092 * d - 0.097 * u)
    let cut = 1,
      bench = 34,
      rise = 0.49,
      fall = 0.34
    switch (p.name) {
      case 'Madonna del Ghisallo':
        bench = 38
        rise = 0.38
        fall = 0.49
        cut = -1
        break
      case 'Jubilee Tower':
      case 'Forest of Bowland':
      case 'Moorfoot Hills':
        cut = p.name === 'Jubilee Tower' ? -1 : 1
        rise = 0.18
        fall = 0.12
        bench = 18
        break
      case 'Bannau Brycheiniog':
      case 'Rhondda':
        rise = 0.35
        fall = 0.39
        cut = p.name === 'Rhondda' ? 1 : -1
        break
      case 'Col de Bagargui':
      case 'Col de Burdincurutcheta':
        rise = 0.28
        fall = 0.55
        cut = p.name === 'Col de Bagargui' ? -1 : 1
        bench = 29
        break
      case 'Mont Aigoual':
        rise = 0.19
        fall = 0.44
        cut = -1
        bench = 32
        break
      case 'Passo di Gavia':
        bench = 27 + 16 * (1 - smooth(Math.abs(u), 28, 62))
        rise = 0.7
        fall = 0.29
        break
      case 'Forcella di Bura':
        cut = 1
        bench = 12
        rise = 0.86
        fall = 0.62
        break
      case 'Culmine di San Pietro':
      case 'Miragolo San Salvatore':
      case 'Alino':
        cut = p.name === 'Miragolo San Salvatore' ? 1 : -1
        rise = 0.37
        fall = 0.67
        bench = 26
        break
      case 'Passo del Mortirolo':
      case 'Passo del Mortirolo (2)':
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
        rise = 0.36 + 0.23 * smooth(Math.abs(u), 49, 108)
        fall = 0.98
        break
      case 'Col de la Colombière':
        cut = -1
        rise = 0.87
        bench = 30
        fall = 0.54
        break
      case 'Montée du Bettex':
      case 'Côte du Plateau d’Assy':
        cut = p.name === 'Montée du Bettex' ? 1 : -1
        bench = 28
        rise = 0.45
        fall = 0.79
        break
      case 'Col du Pré':
        cut = -1
        bench = 16
        rise = 0.37
        fall = 0.74
        break
      case 'Montée de Bisanne':
        bench = 21
        rise = 0.29
        fall = 0.83
        break
      case 'Col de Marie Blanque':
        cut = -1
        bench = 19
        rise = 0.67
        fall = 0.26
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
  function highColour(s: number, d: number, point: { x: number; z: number }) {
    if (appia) return appia.colour(s, d)
    if (crest && tourmalet) {
      const field = tourmaletColour(crest, point, s - tourmalet.station, d)
      if (field) return field
    }
    const w = Math.abs(d)
    const p = mountainAt(s)
    if (!p || w < 4.2 || w > 230) return
    const u = s - p.station
    if (Math.abs(u) > p.half) return
    if (p.name === 'Passo di Gavia' && w > 6) return w < 22 || d < 0 ? '#aaa392' : '#85827b'
    if ((p.name === 'Magland' && w > 55) || (p.name === 'Col de la Colombière' && d < -34)) return '#aaa8a1'
    if (p.name === 'Col de Soudet' && d < -12) return '#aba891'
    if (cols[p.name] && w < 7) return '#aba892'
    if (w < 8 || !summits.has(p) || p === tourmalet) return
    const bands = Math.sin(point.x / 47 + point.z / 25) + 0.49 * Math.cos(point.x / 19 - point.z / 67)
    if (!p.giro && p.day < 4) return bands > 0.91 ? '#967659' : bands < -0.5 ? '#739049' : '#909c51'
    if (p.name === 'Mont Aigoual' || p.name === 'Col de la Serreyrède')
      return w > 26 && bands > 0.9 ? '#a79c86' : '#858e4d'
    if (!p.giro && p.day >= 18) return w > 65 && bands > 1.17 ? '#a29c85' : bands > 0 ? '#739e43' : '#88ab53'
    return bands > 0.69 ? '#a0a953' : bands < -0.65 ? '#5d873b' : '#799a48'
  }
  function frame(s: number) {
    const p = mountainAt(s) ?? stopAt(s)
    if (!p) return
    const u = s - p.station
    if (p === bridge && appia) return appia.frame(u)
    if (p.name === 'Col du Tourmalet') {
      const k = smooth(u, -74, -25) * (1 - smooth(u, -8, 13))
      const exit = smooth(u, -18, 12) * (1 - smooth(u, 48, 98))
      const bend = smooth(u, -84, -56) * (1 - smooth(u, -55, -19))
      return { yaw: -0.32 * k + 0.34 * bend, back: 0.88 * k, up: 0.45 * k + 0.84 * exit, pitch: 0.052 * k - 0.051 * exit, side: -0.66 * k }
    }
    if (summits.has(p)) {
      // Hold the panel and landmark in view, then look down the far ramp.
      const k = smooth(u, -72, -28) * (1 - smooth(u, -9, 12))
      const exit = smooth(u, -10, 15) * (1 - smooth(u, 37, 91))
      const towards = p.side ?? 1
      return { yaw: towards * 0.16 * k, back: 0.53 * k, up: 0.45 * k + 0.65 * exit,
        pitch: 0.038 * k - 0.043 * exit, side: towards * 0.26 * k }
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
    // The summit panel and the Géant stand side by side on the
    // left shoulder. Keep its inner edge clear of the race barriers.
    const besideStatue = p === tourmalet
    const crestMarker = summits.has(p)
    const s = crestMarker ? p.station : p.station - (p.nav ? 330 : Math.min(81, p.half - 12))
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
      ctx.fillText(p.name.replace(/ \([12]\)$/, '').toLocaleUpperCase('fr-FR'), 384, 269, 690)
    }
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.MeshBasicMaterial({ map })
    resources.push(mat)
    const w = besideStatue ? 3.18 : altitude ? 3.78 : Math.min(5.3, Math.max(3.1, p.name.length * 0.26))
    const board = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * canvas.height) / 768), mat)
    const d = besideStatue ? -5.39 - w / 2 : crestMarker ? (p.side ?? 1) * (5.1 + w / 2) : 4.34 + w / 2
    const lift = besideStatue ? 0.42 : crestMarker ? 0.98 : 0
    board.position.set(a.x - d * tz, a.y + 2.17 + lift, a.z + d * tx)
    board.rotation.y = -Math.PI / 2 - Math.atan2(tz, tx)
    if (crestMarker && !besideStatue) {
      // Face the approaching rider on the curve. Keep both post feet
      // behind the rail even when the approach has a strong cross angle.
      const eye = trackAt(track, s - 26)
      const dx = eye.x - board.position.x, dz = eye.z - board.position.z
      const yaw = Math.atan2(dx, dz) - board.rotation.y
      board.rotation.y += THREE.MathUtils.clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -0.31, 0.31)
    }
    board.name = p.name
    group.add(board)
    for (const v of [-w * 0.34, w * 0.34]) {
      const dx = v * Math.cos(board.rotation.y), dz = -v * Math.sin(board.rotation.y)
      place('box', board.position.x + dx + 0.08 * tx, a.y + 0.68 + lift / 2,
        board.position.z + dz + 0.08 * tz, 0.12, 2.88 + lift, 0.12, '#8e928d')
    }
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
      const rigid = summits.has(p)
      const kit: PassageKit = {
        box(u, d, y, w, h, l, c, lean = 0, turn = 0, shape = 'box') {
          // Keep the café windows, roof and terrace on a single rigid
          // frame at the crest, even where the tangent changes sharply.
          const local = rigid && Math.abs(u) <= 12 && (p === tourmalet || Math.abs(d) > 7) ? u : 0
          const s = station + u - local
          const a = trackAt(track, s)
          const [tx, tz] = tangentAt(track, s)
          place(shape, a.x - d * tz + local * tx, a.y + y, a.z + d * tx + local * tz,
            w, h, l, c, -Math.atan2(tz, tx) + turn, lean)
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
      // The Toulouse time trial skirts the Garonne at Portet. Keep the
      // opposite bank in the river ribbon's coordinate system (only its
      // first eight metres turn with the road), clear of the race pavement.
      if (key === 'gt-capitole' && scene === 'river') {
        for (let i = 0, u = 8 - half; u <= half - 8; i++, u += 6) {
          const s = station + u
          const a = trackAt(track, s)
          const [tx, tz] = tangentAt(track, s)
          const x = a.x - side * 8 * tz
          const z = a.z + side * (61 + tx * 8 - 1.7 * Math.sin(i * .49))
          const grade = Math.atan2(trackAt(track, s + 3).y - trackAt(track, s - 3).y, 6)
          // The gravel toe and the green flood terrace overlap the water's edge.
          place('box', x, a.y - 2.28, z + side * 2, 8.5, 3.27, 8, '#bca783', 0, grade, .93)
          place('box', x, a.y - 1.97, z + side * 21, 8.5, 4.1, 41, '#819d55', 0, grade, .96)
          const k = .74 + .28 * Math.sin(i * 1.81)
          place('shrub', x, a.y - .26, z + side * 1.8, 3.2, 1.7, 2.6, '#758d3d', i, 0, .92)
          place('broadleaf', x, a.y - .42, z + side * (7 + 4 * k), k, 1.25*k, k, i % 4 ? 1 : 2, i, 0, .94)
          if (i % 7 < 4)
            place('poplar', x, a.y - .64, z + side * 19, .9, 1.21 + k * .49, .9, 2, i, 0, .87)
          if (i % 6 === 1) {
            // Small terracotta-roofed homes behind the riparian tree line.
            place('casa-red', x, a.y - .72, z + side * 32, 1.35, 1.38, 1.35, '#ffffff', Math.PI, 0, .95)
          }

          // Behind the first row of cottages, leave gaps for the gardens.
          // The shaded rear street picks up the brick palette of the run-in.
          const back = a.z - side * (34 + tx * 8 + 4 * Math.cos(i * .6))
          if (i % 3 === 1) {
            const height = 6.6 + (i % 4) * 1.24
            const wall = ['#da9777', '#cf8167', '#e4b695', '#eca982'][i % 4]
            place('box', x, a.y + height / 2 - 1, back, 14, height + 2, 10, wall, 0, 0, .94)
            place('box', x, a.y + height + .6, back, 14.5, 1.4, 10.6, '#a35139', 0, 0, .93)
            place('box', x - 4, a.y + height + 1.25, back, 1, 2.9, 1.35, wall, 0, 0, .95)
            for (const bay of [-4, 0, 4]) {
              place('box', x + bay, a.y + height - 2, back + side * 5, 1.62, 2.25, .29, '#435568', 0, 0, .86)
              place('box', x - 7, a.y + height - 2, back + .81 * bay, .25, 2.25, 1.59, '#455760', 0, 0, .83)
            }
          } else if (i % 3 === 0) {
            place('broadleaf', x, a.y - .36, back + side * 10, 1.24, 1.4, 1.24, i % 2 + 1, i, 0, .92)
          }
        }
      }
      if (p.name === 'Col du Tourmalet') {
        // Scree along the cut face. A low stone barrier protects the
        // valley edge and stops before the cyclist and café terrace.
        for (let i = 0; i < 32; i++) {
          const u = -116 + i * 2.52
          const a = Math.sin(i * 17.53)
          prop('rock', u, 10.1 + a * 1.15, 1.56 + 0.75 * a, i % 3 ? '#848374' : '#6f7067', i, 0.08)
          const grade = Math.atan2(trackAt(track, station + u + 1).y - trackAt(track, station + u - 1).y, 2)
          box(u, -5.24, 0.09, 2.76, 1.34, 0.62, ['#8c877f', '#968f84', '#888675'][i % 3], grade)
          box(u, -5.24, 0.79, 2.77, 0.16, 0.71, '#dad1bc', grade)
        }
        // D918 snow poles continue into the first descending curve.
        for (let i = 0; i < 10; i++) {
          const u = 46 + i * 14
          const d = i % 2 ? 4.81 : -4.81
          box(u, d, 0.32, 0.24, 1.08, 0.24, '#8e8b80')
          box(u, d, 1.50, 0.075, 2.71, 0.075, '#e96321')
          box(u, d, 2.38, 0.084, 0.42, 0.084, '#faf4db')
        }
        // A tight crowd behind the parapet and a clear sight line from
        // the approach to both the cyclist and its altitude panel.
        const shirts = ['#d42437', '#efbe28', '#246ca3', '#f7eed1', '#33765a', '#e28f46']
        for (const sign of [-1, 1]) {
          for (let i = 0; i < 111; i++) {
            const u = -112 + i * 0.92 + 0.11 * Math.sin(i * 5 + sign)
            if (sign < 0 && u > -30) break
            if (Math.abs(u + 63) < 0.8 || Math.abs(u + 37) < 0.8 || Math.abs(u + 15) < 0.75) continue
            const s = station + u
            const a = trackAt(track, s)
            const [tx, tz] = tangentAt(track, s)
            const outer = u > -69
            const d = sign * ((sign < 0 ? 6.24 : 5.34) + (outer ? 1.03 : 0) + 0.16 * Math.cos(i * 7))
            const scale = 0.97 + 0.09 * Math.sin(i * 2.67)
            const yaw = -Math.atan2(tz, tx) + (sign < 0 ? Math.PI : 0) + sign * (0.32 + 0.21 * Math.sin(i))
            const y = highGround(s, d, a.y, a.y - 0.12, a)
            place('fan', a.x - d * tz, y, a.z + d * tx, scale, scale, scale, shirts[(i * 5 + 2 + sign) % shirts.length], yaw, 0, 1)
          }
        }
        // The left shoulder stays clear between the rider and the
        // statue. The other side follows the terrace as far as the
        // first snow pole. Leave the two café entrances accessible.
        for (let i = 0; i < 53; i++) {
          const u = -10 + i * 0.91
          if (Math.abs(u + 6) < 1.1 || Math.abs(u - 9) < 1.3 || Math.abs(u - 21) < 0.7) continue
          const d = 4.81 + 0.25 * Math.sin(i * 3.83)
          prop(i % 3 ? 'fan' : 'walker', u, d, 0.94 + 0.09 * Math.sin(i * 1.7), shirts[(5 * i) % shirts.length],
            0.42 + Math.sin(i) * 0.25, -0.07)
          if (i % 3 && u < 18) prop('fan', u + 0.26, d + 1.2, 1, shirts[(i + 2) % shirts.length], 0.34)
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
              const s = station + u
              const a = trackAt(track, s), [tx, tz] = tangentAt(track, s)
              const pitch = Math.atan2(trackAt(track, s + 2).y - trackAt(track, s - 2).y, 4)
              walks.lay(place, sign, '#b8b2a4', {
                x: a.x - sign * 7 * tz, y: a.y - .26, z: a.z + sign * 7 * tx,
                length: 4.48, height: .67, width: 6.94, yaw: -Math.atan2(tz, tx), pitch,
              })
              box(u, sign * 3.59, 0.07, 4.42, 0.19, 0.21, chalk, pitch)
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
            const parking = n % 7 !== 0 && n % 5 === 3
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
              if (parking) prop('car', u, sign * 5.66, 0.86, paint, Math.PI / 2, 0.075)
              if (n % 3 === 0) prop('pot', u + 2, sign * 6.91, 1.03)
            }
            for (let k = 0; k < 2 + (n % 3); k++)
              prop(
                k === 0 ? 'fan' : 'walker',
                // Keep the full group. Stand the last pair beyond the bonnet
                // instead of putting their feet inside the parked car.
                u - 4 + k * 1.55 + (parking && k >= 2 ? 3.32 : 0),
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
    tourmaletStation: tourmalet?.station,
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
