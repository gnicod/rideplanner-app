import * as THREE from 'three'
import { WorldGraph } from '../shared/open-world/world-graph'
import { STAMP_PATHS, type LandmarkStamp } from '../shared/open-world/landmark-stamps'
import { rideModel } from './world-model'
import { tangentAt, trackAt } from '@terrae/engine/simulation'
import type { CompiledWorld } from '../shared/open-world/world-map'

/** One shared water mesh. The flow follows the two free falls, ripples in
 * the shallow pool and slows down on the ledge between them. */
export function cascadeWater() {
  const clock = { value: 0 }
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#5e7677' })
  material.onBeforeCompile = shader => {
    shader.uniforms.uFlow = clock
    shader.vertexShader = 'varying vec3 vCascade;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vCascade = position;')
    shader.fragmentShader = 'uniform float uFlow; varying vec3 vCascade;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float y = vCascade.y;
      float fall = y > 18.0 ? 39.8-y : 18.5-y;
      float ribbon = vCascade.x * 6.1 + sin(vCascade.z * 1.8);
      float run = 4.7 * sqrt(max(0.0, fall)) - uFlow * 5.2;
      float streak = sin(run + ribbon) * sin(run * 1.7 + 4.2 * ribbon);
      float pool = sin(length(vCascade.xz - vec2(0.,26.)) * 4.0 - uFlow * 2.4);
      float foam = mix(pool, streak, smoothstep(1.0, 2.8, y));
      diffuseColor.rgb *= 1.23 + 0.28 * foam;
      diffuseColor.rgb += vec3(0.17,0.22,0.25) * smoothstep(0.7,1.,foam);
    `)
  }
  return { material, clock }
}

/** Find the biggest continuous ascent of a named road in either
 * direction. A drop of 25 m separates climbs. Leave the junctions
 * clear and calculate every number from the ridden profile. */
export function climbBoards(w: CompiledWorld): [number, number, string, string, string][] {
  const measured = [...w.roads].filter(([, road]) => road.def.elevationsM)
  if (measured.length) {
    return measured.flatMap(([road, { def, track }]) => boardsForClimb(w, road, def.name, 0, track.total, 1))
  }
  let best: { road: string; name: string; from: number; to: number; rise: number; dir: number } | undefined
  for (const [road, { track: t, def }] of w.roads) {
    for (const dir of [1, -1]) {
      let low = dir === 1 ? 0 : t.n - 1
      let high = low
      for (let i = low; i >= 0 && i < t.n; i += dir) {
        if (t.y[i] < t.y[low] || t.y[i] < t.y[high] - 25) low = high = i
        if (t.y[i] > t.y[high]) high = i
        const rise = t.y[i] - t.y[low]
        if (rise > (best?.rise ?? 24) && Math.abs(t.s[i] - t.s[low]) > 650)
          best = { road, name: def.name, from: t.s[low], to: t.s[i], rise, dir }
      }
    }
  }
  if (!best) return []
  const { road, name, from, to, dir } = best
  return boardsForClimb(w, road, name, from, to, dir)
}

function boardsForClimb(w: CompiledWorld, road: string, name: string, from: number, to: number, dir: number) {
  const t = w.roads.get(road)!.track
  const clear = (s: number) => {
    if (s < 32 || s > t.total - 32) return false
    const p = trackAt(t, s)
    const [tx, tz] = tangentAt(t, s)
    const d = drivingSide(w.def.id) * dir * 6.45
    const x = p.x - tz * d, z = p.z + tx * d
    return w.roadNear(x, z).d >= 5.85 && Math.abs(w.heightAt(x, z) - p.y) < .85
  }
  const out: [number, number, string, string, string][] = []
  const total = Math.abs(to - from)
  for (const m of total > 2100 ? [60, total - 1000, total] : [60, total]) {
    const top = m === total
    for (let shift = 0; shift <= 96; shift += 8) {
      const s = from + (m + (top ? -shift : shift)) * dir
      if (!clear(s)) continue
      const distance = Math.abs(to - s)
      const grade = (trackAt(t, to).y - trackAt(t, s).y) * 100 / Math.max(1, distance)
      const line = top ? Math.round(trackAt(t, to).y) + ' m' :
        (distance / 1000).toFixed(1) + ' km · ' + grade.toFixed(1) + '%'
      out.push([s, dir, name, line, road])
      break
    }
  }
  return out
}

const STAMP_OFFSET = 7.15
const STAMP_SCALE = 1.28

function drivingSide(id: string) {
  return ['japan', 'outback', 'bali', 'newzealand', 'scotland', 'nepal', 'cape', 'marches'].includes(id) ? -1 : 1
}

// Locate the same sampled point used by map navigation. Do not send a
// rider through a fork to find a landmark on a different road.
export function landmarkBoards(w: CompiledWorld) {
  const boards = []
  const stops = w.def.stops.filter(stop => stop.stamp && !stop.secret)
  if (!stops.length) return []
  const graph = new WorldGraph(w)
  for (const { name, x, z, stamp } of stops) {
    if (!stamp) continue
    const target = graph.nearest(x, z)
    if (target.d > 3) continue
    const t = w.roads.get(target.road)!.track
    const marks = graph.marks.get(target.road)!
    for (const dir of [-1, 1]) {
      const side = drivingSide(w.def.id) * dir * STAMP_OFFSET
      for (const distance of [200, 180, 220, 160, 240]) {
        const s = target.s - dir * distance
        if (s < 50 || s > t.total - 50) continue
        if (marks.some(m => (m.s - s) * dir > -50 && (m.s - s) * dir < distance)) continue
        const p = trackAt(t, s)
        const [dx, dz] = tangentAt(t, s)
        const x = p.x - dz * side, z = p.z + dx * side
        const clear = [-2.2, 0, 2.2].every(q => {
          const u = x - dz * q, v = z + dx * q
          const near = w.roadNear(u, v)
          return near.id === target.road && near.d > 4.8 && Math.abs(w.heightAt(u, v) - p.y) < .75
        })
        if (!clear) continue
        boards.push({ name, stamp, road: target.road, s, dir, x, z, distance })
        break
      }
    }
  }
  return boards
}

// The same outline appears on the road and in the passport.
function drawStamp(ctx: CanvasRenderingContext2D, stamp: LandmarkStamp) {
  ctx.save()
  ctx.strokeStyle = '#ffdb87'
  ctx.beginPath()
  ctx.arc(91, 96, 63, 0, Math.PI * 2)
  ctx.stroke()
  ctx.translate(35, 40)
  ctx.scale(3.5, 3.5)
  ctx.lineWidth = 2
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.stroke(new Path2D(STAMP_PATHS[stamp]))
  ctx.restore()
}

/** Enamel signs at the two approaches, the lookout and the top of
 * the climb. Face the rider's direction of arrival on this road. */
export function climbSigns(w: CompiledWorld, root: THREE.Group) {
  const dales = w.def.id === 'dales'
  const alpine = w.def.id === 'alps'
  const posts = rideModel('dale-sign')
  const postMat = new THREE.MeshBasicMaterial({ vertexColors: true })
  const supports: THREE.Mesh[] = []
  const signs: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = []
  const landmarks = landmarkBoards(w)
  const board = (s: number, dir: number, name: string, line: string, road = 'pass', stamp?: LandmarkStamp) => {
    const t = w.roads.get(road)!.track
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 192
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.fillStyle = stamp ? '#603624' : '#16403a'
    ctx.fillRect(0, 0, 512, 192)
    ctx.lineWidth = 6
    ctx.strokeStyle = ctx.fillStyle = '#fff4d5'
    ctx.strokeRect(10, 10, 492, 172)
    if (stamp) drawStamp(ctx, stamp)
    const middle = stamp ? 330 : 256
    ctx.textAlign = 'center'
    ctx.font = 'bold 53px sans-serif'
    ctx.fillText(name, middle, 85, stamp ? 310 : 456)
    ctx.fillStyle = '#e9c278'
    ctx.font = 'bold 42px sans-serif'
    ctx.fillText(line, middle, 150, stamp ? 300 : 440)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.2), new THREE.MeshBasicMaterial({ map }))
    const p = trackAt(t, s)
    const [tx, tz] = tangentAt(t, s)
    const summit = name === 'Ribblehead Brow' || alpine && s > t.total - 50
    const side = (dales ? -5.95 : drivingSide(w.def.id) * (stamp ? STAMP_OFFSET : 6.45)) * (summit ? 1 : dir)
    const scale = stamp ? STAMP_SCALE : 1
    panel.scale.setScalar(scale)
    panel.position.set(p.x - tz * side, p.y + 2.05 * scale, p.z + tx * side)
    panel.rotation.y = Math.atan2(-tx * dir, -tz * dir)
    // The original Sapins boards have timber frames in chalainTile.
    if (w.def.id !== 'jura' || road !== 'pass') {
      const support = new THREE.Mesh(posts, postMat)
      support.scale.copy(panel.scale)
      support.position.copy(panel.position)
      support.position.y = p.y
      support.rotation.copy(panel.rotation)
      if (!summit || dir > 0) {
        root.add(support)
        supports.push(support)
      }
      panel.translateZ(stamp ? .16 : .1)
    }
    root.add(panel)
    signs.push(panel)
  }
  if (typeof document !== 'undefined') {
    if (alpine) {
      const t = w.roads.get('pass')!.track
      const summit = t.total - 35
      const altitude = Math.round(trackAt(t, summit).y)
      board(90, 1, 'Col des Aiguilles', ((summit - 90) / 1000).toFixed(1) + ' km · ' + altitude + ' m')
      board(summit, 1, 'Col des Aiguilles', altitude + ' m')
      board(summit, -1, 'Val Fleuri', 'Descente · ' + (summit / 1000).toFixed(1) + ' km')
    } else if (dales) for (const sign of dalesBoards(w)) board(...sign)
    else if (w.def.id === 'jura') {
      for (const sign of sapinsBoards(w)) board(...sign)
      board(4830, 1, '← Fort Saint-André', 'Fort Belin →', 'vignoble')
      board(5630, -1, '← Fort Belin', 'Fort Saint-André →', 'vignoble')
      for (const sign of climbBoards(w)) if (sign[4] === 'poupet') board(...sign)
    }
    else for (const sign of climbBoards(w)) board(...sign)
    const ridge = w.roads.get('highroad')
    if (ridge) {
      const km = (ridge.track.total / 1000).toFixed(1) + ' km'
      board(74, 1, ridge.def.name, km, 'highroad')
      board(ridge.track.total - 74, -1, ridge.def.name, km, 'highroad')
    }
    for (const b of landmarks) board(b.s, b.dir, b.name, `↑  ${b.distance} m`, b.road, b.stamp)
  }
  return {
    landmarks,
    update(x: number, z: number) {
      for (const m of supports) m.visible = Math.hypot(m.position.x - x, m.position.z - z) < 150
      for (const m of signs) m.visible = Math.hypot(m.position.x - x, m.position.z - z) < 150
    },
    dispose() {
      postMat.dispose()
      for (const m of signs) {
        m.material.map?.dispose()
        m.material.dispose()
      }
    },
  }
}

export function dalesBoards(w: CompiledWorld): [number, number, string, string, string][] {
  const t = w.roads.get('pass')!.track
  const crest = 5420
  const start = 4144
  const high = trackAt(t, crest).y
  const gain = Math.round(high - trackAt(t, start).y)
  return [
    [start, 1, 'Ribblehead', ((crest - start) / 1000).toFixed(2) + ' km  ·  ↑ ' + gain + ' m', 'pass'],
    [crest, 1, 'Ribblehead Brow', Math.round(high) + ' m', 'pass'],
    [crest, -1, 'Ribblehead Brow', Math.round(high) + ' m', 'pass'],
    [4304, 1, 'Mill Beck', 'Narrow bridge', 'valley'],
    [4400, -1, 'Mill Beck', 'Narrow bridge', 'valley'],
  ]
}

export function sapinsBoards(w: CompiledWorld): [number, number, string, string][] {
  const t = w.roads.get('pass')!.track
  return [
    [90, 1, 'Montée des Sapins', ((t.total - 90) / 1000).toFixed(1) + ' km'],
    [500, 1, 'Cascade des Sapins', '↑ 180 m'],
    [680, 1, 'Cascade des Sapins', '← Belvédère'],
    [860, -1, 'Cascade des Sapins', '↑ 180 m'],
    [3876, 1, 'Balcon de la Joux', '60 m →'],
    [3996, -1, 'Balcon de la Joux', '← 60 m'],
    [t.total - 42, 1, 'Chaux-du-Dombief', Math.round(t.y[t.n - 1]) + ' m'],
  ]
}
