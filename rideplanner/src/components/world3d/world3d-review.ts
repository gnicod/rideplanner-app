// Review aids (?stats, ?w3dreview): window.__world3d, read by the review tool and the old
// scratchpad harnesses. With the world streamed in chunks, every list is gathered from the
// chunks live now (km along the route), when it is read.

import * as THREE from 'three'
import { tangentAt, trackAt, type Track } from '@terrae/engine/routes'
import type { Stretch, Mouth } from '@terrae/engine/landscape'
import type { ChunkContent, Trains } from '@terrae/engine/scene'
import type { Traffic } from '../../../packages/terrae-cycling/riders'
import type { RouteWorld } from './world-stream'
import { biomeAt } from '@terrae/engine/environment'

export interface ReviewInput {
  signDrops?: () => number
  track: Track
  route: RouteWorld
  live: () => ChunkContent[]
  stretches: readonly Stretch[]
  scene: THREE.Scene
  traffic: Traffic
  trains: Trains
  state: { s: number }
  rider: THREE.Object3D
  /** The fixed review camera the fly loop reads */
  review: { cam: { pos: THREE.Vector3; look: THREE.Vector3 } | null }
  groundY: (x: number, z: number) => number
  /** Race props: where the moto is (null when off) */
  moto: () => { x: number; y: number; z: number; fx: number; fz: number } | null
  /** Race props: the arch and the flamme rouge */
  finish: () => unknown
  lines: () => Array<{ x: number; y: number; z: number; fx: number; fz: number }>
  /** The view camera (for picking) */
  camera: THREE.Camera
}

export function installReview(r: ReviewInput): { dispose(): void } {
  const { track, route, live, review } = r
  const km = (s: number) => (s / 1000).toFixed(2)
  const kmAt = (x: number, z: number, maxR = 1500) => {
    const n = route.index.nearest(x, z, maxR)
    return n.i >= 0 ? km(track.s[n.i]) : '?'
  }
  const chunks = () => live().sort((a, b) => a.k - b.k)
  const all = <T,>(f: (c: ChunkContent) => T[]) => chunks().flatMap(f)
  const mouths = (): Mouth[] => all((c) => c.review?.mouths ?? []).sort((a, b) => a.s - b.s)
  const api: Record<string, unknown> = {}
  const getter = (name: string, f: () => unknown) => Object.defineProperty(api, name, { get: f, enumerable: true })
  // The road-clearance guard's findings (clearance-sweep.ts): must be empty
  getter('clearance', () => chunks().flatMap((c) => c.clearance.violations.map((v) => `${v.kind} on ${v.on} at km ${km(c.range.s0 <= v.s && v.on === 'route' ? v.s : v.s)} @${v.x.toFixed(0)},${v.y.toFixed(1)},${v.z.toFixed(0)} by ${v.by.toFixed(2)} m`)))
  getter('clearanceCount', () => chunks().reduce((a, c) => a + c.clearance.count, r.signDrops?.() ?? 0))
  getter('chunks', () => chunks().map((c) => `${c.k}: km ${km(c.range.s0)}-${km(c.range.s1)} · ${c.houses} houses · ${c.trees} trees · ${(c.gpuBytes / 1048576).toFixed(1)} MB`))
  getter('signs', () => all((c) => c.review?.signs ?? []).map((x) => `${x.kind} ${x.name} km ${km(x.s)}`))
  getter('roundabouts', () => all((c) => c.review?.rings ?? []).map((g) => `r ${g.r.toFixed(0)} m at km ${kmAt(g.x, g.z, 200)}`))
  getter('churches', () => all((c) => c.review?.churches ?? []).slice(0, 12))
  // The horizon's peak patches (world-stream.ts): altitude, distance, position
  getter('peaks', () => {
    let out: unknown = []
    r.scene.traverse((o) => { if (o.name === 'peaks') out = o.userData.peaks })
    return out
  })
  // The distant cities on the far layer (city-far-scene.ts): blocks drawn, dropped over the cap, build work
  getter('city', () => {
    let out: unknown = null
    r.scene.traverse((o) => { if (o.name === 'distant cities') out = o.userData.city })
    return out
  })
  getter('extras', () => chunks().map((c) => `chunk ${c.k}: ${JSON.stringify(c.review?.extras ?? {})}`))
  getter('barriers', () => chunks().map((c) => `chunk ${c.k}: ${c.review?.barriers ?? 0} m barrier, ${c.review?.snowWalls ?? 0} m snow wall, ${c.review?.edgePosts ?? 0} posts`))
  getter('epic', () => chunks().map((c) => `chunk ${c.k}: ${c.review?.epic?.rocks ?? 0} rocks, ${c.review?.epic?.tufts ?? 0} tufts`))
  // Climb signs (climb-signs-scene.ts): col signs, bornes, painted words, with km
  getter('climbSigns', () => {
    let out: unknown = []
    r.scene.traverse((o) => { if (o.name === 'climb signs') out = o.userData.signs })
    return out
  })
  getter('setPieces', () => all((c) => c.review?.setPieces ?? []).slice(0, 24))
  getter('churchWhy', () => all((c) => c.review?.churchWhy ?? []).slice(0, 12))
  getter('stretches', () => r.stretches.map((st) => `${st.kind} km ${km(st.s0)}-${km(st.s1)}`))
  getter('sideBridges', () => all((c) => c.decks).map((d) => { const n = route.index.nearest(d.track.x[0], d.track.z[0], 800); return `${d.cls} ${Math.round(d.track.total)} m near km ${n.i >= 0 ? km(track.s[n.i]) : '?'} at ${Math.round(n.d)} m` }).slice(0, 12))
  getter('trains', () => r.trains.stats())
  getter('zebras', () => chunks().map((c) => `chunk ${c.k}: route km ${c.zebras.route.map((x) => km(x)).join(', ') || '-'} · ${c.zebras.side} on side roads`))
  getter('crossings', () => all((c) => c.crossings).map((x) => `level crossing km ${km(x.s)}`))
  getter('rails', () => chunks().map((c) => `chunk ${c.k}: ${c.railPieces.length} rail pieces`))
  getter('summits', () => route.summits.map((x) => `km ${km(x.s)} +${Math.round(x.rise)} m`))
  getter('vergePlants', () => chunks().reduce((n, c) => n + (c.review?.life.vergePlants ?? 0), 0))
  getter('life', () => all((c) => c.review?.life.where ?? []))
  /** The herds of the live chunks: animal and where */
  api.herds = () => all((c) => c.review?.life.herdsAt ?? [])
  getter('junctions', () => all((c) => c.review?.junctions ?? []).map((j) => `${j.cls} ${j.side > 0 ? 'R' : 'L'} km ${km(j.s)}`))
  getter('mouths', () => mouths().map((m) => `${m.side > 0 ? 'R' : 'L'} km ${(m.s / 1000).toFixed(3)} half ${m.halfAlong.toFixed(1)}`))
  getter('paint', () => {
    const p = { near: 0, mid: 0, far: 0, mb: 0, ms: 0 }
    for (const c of chunks()) {
      if (!c.review) continue
      p.near += c.review.paint.near
      p.mid += c.review.paint.mid
      p.far += c.review.paint.far
      p.mb += c.review.paint.mb
      p.ms += c.review.paint.ms
    }
    return { ...p, mb: +p.mb.toFixed(2) }
  })
  getter('motorways', () => all((c) => c.sideRoads.filter((x) => x.cls === 'motorway' || x.cls === 'trunk')).map((x) => `${x.cls} ${Math.round(x.track.total)} m near km ${kmAt(x.track.x[0], x.track.z[0])}`).slice(0, 10))
  getter('hedges', () => {
    const bins = new Map<number, number>()
    for (const c of chunks()) for (const [k, v] of c.review?.hedges ?? []) bins.set(k, (bins.get(k) ?? 0) + v)
    return [...bins].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `km ${k}: ${v}`)
  })
  /** Rail pieces passing within 15 m of our road: where, how close, and the stretch there */
  api.railNear = () => {
    const out: string[] = []
    for (const c of chunks()) for (const p of c.railPieces) {
      let best = { d: Infinity, s: 0 }
      for (const [x, z] of p.pts) {
        const n = route.index.distanceToLine(x, z, 15)
        if (n.i >= 0 && n.d < best.d) best = { d: n.d, s: track.s[n.i] }
      }
      if (best.d < 15) out.push(`chunk ${c.k}: ${best.d.toFixed(1)} m at km ${km(best.s)} ${r.stretches.filter((st) => st.s0 - 10 < best.s && best.s < st.s1 + 10).map((st) => st.kind).join(',')}`)
    }
    return out
  }
  /** Gaps in the drawn railways: piece ends facing another piece's end 2-25 m away (a road the tiles cut the line at) */
  api.railGaps = () => {
    const ends: Array<{ x: number; z: number; y: number; dx: number; dz: number }> = []
    for (const c of chunks()) for (const p of c.railPieces) {
      const n = p.pts.length
      if (n < 2) continue
      for (const [e, f] of [[0, 1], [n - 1, n - 2]]) {
        const l = Math.hypot(p.pts[e][0] - p.pts[f][0], p.pts[e][1] - p.pts[f][1]) || 1
        ends.push({ x: p.pts[e][0], z: p.pts[e][1], y: p.pts[e][2], dx: (p.pts[e][0] - p.pts[f][0]) / l, dz: (p.pts[e][1] - p.pts[f][1]) / l })
      }
    }
    const out: Array<{ x: number; z: number; y: number; dx: number; dz: number; gap: number; ourRoadM: number; km: string }> = []
    ends.forEach((a, i) => ends.forEach((b, j) => {
      if (j <= i) return
      const gx = b.x - a.x
      const gz = b.z - a.z
      const g = Math.hypot(gx, gz)
      if (g < 2 || g > 25 || (gx * a.dx + gz * a.dz) / g < 0.8 || (-gx * b.dx - gz * b.dz) / g < 0.8) return
      const mx = (a.x + b.x) / 2
      const mz = (a.z + b.z) / 2
      const n = route.index.distanceToLine(mx, mz, 200)
      out.push({ x: mx, z: mz, y: (a.y + b.y) / 2, dx: gx / g, dz: gz / g, gap: g, ourRoadM: n.i >= 0 ? n.d : 999, km: kmAt(mx, mz) })
    }))
    return out
  }
  /** Railways over painted side roads: where their crossing panels are */
  api.railSideCrossings = () => all((c) => c.railSideCrossings)
  /** Side-road drops by chunk (a road above the ground it is painted on) */
  api.floating = () => chunks().map((c) => `chunk ${c.k}: ${(c.review?.floating() ?? []).join(' · ')}`)
  api.traffic = () => ({ drawn: r.traffic.drawn(), us: `${Math.round(r.state.s)} at ${r.rider.position.x.toFixed(1)} ${r.rider.position.y.toFixed(1)} ${r.rider.position.z.toFixed(1)}`, riders: r.traffic.riders.map((x) => `${x.active ? '' : 'off '}${x.dir > 0 ? 'with' : 'toward'} s ${Math.round(x.s)} ${(x.v * 3.6).toFixed(0)} km/h`), cars: r.traffic.cars.filter((c) => c.active).map((c) => `s ${Math.round(c.s)} v ${c.v.toFixed(1)} waited ${c.waited.toFixed(1)}`) })
  /** Camera on mouth i (of the live chunks, in km order): 'chase' from our road 14 m before it at rider-camera height, 'drone' 22 m over it; null = back to the ride camera */
  api.mouthView = (i: number | null, mode: 'chase' | 'drone' | 'low' = 'chase', back = 14) => {
    const m = i === null ? null : mouths()[i]
    if (!m) {
      review.cam = null
      return null
    }
    const p = trackAt(track, m.s - back)
    const [tx, tz] = tangentAt(track, m.s)
    const my = trackAt(track, m.s).y
    const pos = mode === 'drone' ? new THREE.Vector3(m.x - tx * 12 - tz * m.side * 6, my + 22, m.z - tz * 12 + tx * m.side * 6)
      : mode === 'low' ? new THREE.Vector3(p.x + tz * m.side * 1.5, p.y + 1.1, p.z - tx * m.side * 1.5)
      : new THREE.Vector3(p.x + tz * m.side * 1.0, p.y + 2.6, p.z - tx * m.side * 1.0)
    review.cam = { pos, look: new THREE.Vector3(m.x - tz * m.side * 3, my, m.z + tx * m.side * 3) }
    return `${m.side > 0 ? 'R' : 'L'} km ${(m.s / 1000).toFixed(3)}`
  }
  /** A fixed review camera (world metres); null = back to the ride camera */
  api.camAt = (pos: [number, number, number] | null, look?: [number, number, number]) => {
    review.cam = pos && look ? { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look) } : null
    return !!review.cam
  }
  /** Climate, biome, band and region at the rider (lib/world3d/biome.ts) */
  api.biome = () => { const [lng, lat] = route.proj.toLngLat(r.rider.position.x, r.rider.position.z); return biomeAt(lng, lat, track.baseAlt + r.rider.position.y) }
  /** Race props: the moto's position and heading (null when off) */
  api.moto = () => r.moto()
  api.finish = () => r.finish()
  api.lines = () => r.lines()
  /** The level crossings on our road of the live chunks: where, and the railway's direction */
  /**
   * What is drawn at a point of the view (NDC, -1..1): the nearest visible meshes the ray hits,
   * with their kind, material, colour and shader cache key (settles what a stray shape is)
   */
  api.pick = (nx: number, ny: number) => {
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(nx, ny), r.camera)
    const hits = ray.intersectObjects(r.scene.children, true).filter((h) => {
      let o: THREE.Object3D | null = h.object
      while (o) {
        if (!o.visible) return false
        o = o.parent
      }
      return true
    }).slice(0, 3)
    return hits.map((h) => {
      const o = h.object as THREE.Mesh
      const m = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material & { color?: THREE.Color }
      let kind = o.userData.kind
      for (let q: THREE.Object3D | null = o; q && !kind; q = q.parent) kind = q.userData.kind
      return { d: +h.distance.toFixed(1), y: +h.point.y.toFixed(1), kind: kind ?? null, type: o.type, mat: m?.type, colour: m?.color?.getHexString?.() ?? null, key: m?.customProgramCacheKey?.().slice(0, 60) ?? null, verts: o.geometry?.attributes?.position?.count ?? 0, name: o.name || null }
    })
  }
  /** Our route's start and finish: where, and the heading out of the route there */
  api.ends = () => [0, track.total].map((sAt) => {
    const p = trackAt(track, sAt)
    const [tx, tz] = tangentAt(track, Math.max(15, Math.min(track.total - 15, sAt)), 15)
    const out = sAt > 0 ? 1 : -1
    return { s: sAt, x: p.x, y: p.y, z: p.z, hx: tx * out, hz: tz * out }
  })
  /** Our tunnels' portals: where, the road's direction, and which way is out (-1 entry, 1 exit) */
  api.portals = () => r.stretches.filter((st) => st.kind === 'tunnel').flatMap((st) => ([[st.s0, -1], [st.s1, 1]] as const).map(([sAt, out]) => {
    const p = trackAt(track, sAt)
    const [tx, tz] = tangentAt(track, sAt)
    return { s: sAt, out, x: p.x, y: p.y, z: p.z, tx, tz }
  }))
  api.levelCrossings = () => all((c) => c.crossings).map((x) => { const [tx, tz] = tangentAt(track, x.s); return { s: x.s, x: x.x, z: x.z, rx: x.rx, rz: x.rz, tx, tz, y: trackAt(track, x.s).y } })
  /** Heights across mouth i: ground minus our edge height (y + 0.05) in cm at offsets from our centre, every 1 m along */
  api.mouthProbe = (i: number) => {
    const m = mouths()[i]
    if (!m) return null
    const rows: string[] = []
    for (let sAt = m.s - m.r; sAt <= m.s + m.r; sAt += 1) {
      const p = trackAt(track, sAt)
      const [tx, tz] = tangentAt(track, sAt)
      const cells = [2.8, 2.95, 3.05, 3.5, 4, 5, 7].map((o) => `${o}:${((r.groundY(p.x - tz * o * m.side, p.z + tx * o * m.side) - p.y - 0.05) * 100).toFixed(1)}`)
      rows.push(`${(sAt - m.s).toFixed(0)} ${cells.join(' ')}`)
    }
    return rows
  }
  /** Stretches where our route passes within 10 m of an earlier part of itself, over the live chunks' road */
  api.selfOverlap = () => {
    const out: string[] = []
    const step = track.s[1] - track.s[0]
    for (const c of chunks()) {
      let run: { a: number; b: number; d: number; o: number } | null = null
      for (let i = Math.floor(c.range.s0 / step); i < Math.min(track.n, c.range.s1 / step); i += 2) {
        const n = route.index.nearest(track.x[i], track.z[i], 10)
        let best = Infinity
        let bj = -1
        // The nearest sample at least 150 m earlier
        for (let j = Math.max(0, n.i - 4); n.i >= 0 && j <= Math.min(track.n - 1, n.i + 4); j++) {
          if (track.s[i] - track.s[j] < 150) continue
          const d = Math.hypot(track.x[i] - track.x[j], track.z[i] - track.z[j])
          if (d < best) { best = d; bj = j }
        }
        if (best < 10) {
          if (!run) run = { a: track.s[i], b: track.s[i], d: best, o: track.s[bj] }
          run.b = track.s[i]
          run.d = Math.min(run.d, best)
        } else if (run) {
          out.push(`km ${km(run.a)}-${km(run.b)} over km ${km(run.o)} min ${run.d.toFixed(1)} m`)
          run = null
        }
      }
      if (run) out.push(`km ${km(run.a)}-${km(run.b)} over km ${km(run.o)} min ${run.d.toFixed(1)} m`)
    }
    return out
  }
  /** Triangles drawn now by kind (geometry name or material key), visible objects only */
  api.tris = () => {
    const by: Record<string, number> = {}
    r.scene.traverseVisible((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || !m.geometry) return
      const g = m.geometry
      const n = (g.index ? g.index.count : g.attributes.position.count) / 3
      const inst = (o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1
      const mat = Array.isArray(m.material) ? m.material[0] : m.material
      const key = o.userData.kind || g.name || (inst > 1 || (o as THREE.InstancedMesh).isInstancedMesh ? 'inst:' : 'mesh:') + (mat.customProgramCacheKey ? mat.customProgramCacheKey() : mat.type)
      by[key] = (by[key] || 0) + Math.round(n * inst)
    })
    return Object.fromEntries(Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v / 1000) + 'k']))
  }
  /** Visible meshes now by kind (a draw call each, before frustum culling), most first */
  api.calls = () => {
    const by: Record<string, number> = {}
    r.scene.traverseVisible((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || !m.geometry) return
      const mat = Array.isArray(m.material) ? m.material[0] : m.material
      const key = o.userData.kind || m.geometry.name || ((o as THREE.InstancedMesh).isInstancedMesh ? 'inst:' : 'mesh:') + (mat.customProgramCacheKey ? mat.customProgramCacheKey() : mat.type)
      by[key] = (by[key] || 0) + 1
    })
    return Object.fromEntries(Object.entries(by).sort((a, b) => b[1] - a[1]))
  }
  /** Other parts of our route within 15 m of metre s: their s, distance and height difference */
  api.nearLegs = (sAt: number) => {
    const p = trackAt(track, sAt)
    const out: string[] = []
    for (let j = 0; j < track.n; j++) {
      if (Math.abs(track.s[j] - sAt) < 30) continue
      const d = Math.hypot(track.x[j] - p.x, track.z[j] - p.z)
      if (d < 15) out.push(`s ${Math.round(track.s[j])} d ${d.toFixed(1)} dy ${(track.y[j] - p.y).toFixed(1)}`)
    }
    return out
  }
  /** Camera on side-road deck i's end (`end` 0 start, 1 end): 'chase' from the painted approach, 'drone' over it */
  api.deckView = (i: number | null, end = 0, mode: 'chase' | 'drone' = 'chase') => {
    const d = i === null ? null : all((c) => c.decks)[i]
    if (!d) {
      review.cam = null
      return null
    }
    const t = d.track
    const a = end ? t.n - 1 : 0
    const b = end ? t.n - 2 : 1
    const len = Math.hypot(t.x[a] - t.x[b], t.z[a] - t.z[b]) || 1
    const ux = (t.x[a] - t.x[b]) / len
    const uz = (t.z[a] - t.z[b]) / len
    const pos = new THREE.Vector3(t.x[a] + ux * 16 - uz * (mode === 'drone' ? 8 : 1.5), t.y[a] + (mode === 'drone' ? 18 : 2.4), t.z[a] + uz * 16 + ux * (mode === 'drone' ? 8 : 1.5))
    review.cam = { pos, look: new THREE.Vector3(t.x[a] - ux * 6, t.y[a], t.z[a] - uz * 6) }
    return `${d.cls} ${Math.round(t.total)} m, end y ${t.y[a].toFixed(1)}, ground ${r.groundY(t.x[a] + ux * 2, t.z[a] + uz * 2).toFixed(2)}`
  }
  /** Camera over our route at metre s: `h` up, `back` metres behind, looking at the route point */
  api.routeView = (sAt: number | null, h = 30, back = 25) => {
    if (sAt === null) {
      review.cam = null
      return
    }
    const p = trackAt(track, sAt)
    const [tx, tz] = tangentAt(track, sAt)
    review.cam = { pos: new THREE.Vector3(p.x - tx * back, p.y + h, p.z - tz * back), look: new THREE.Vector3(p.x, p.y, p.z) }
  }
  /** Fixed camera at world coordinates (null = ride camera) */
  api.lookFrom = (x: number | null, y = 0, z = 0, lx = 0, ly = 0, lz = 0) => {
    review.cam = x === null ? null : { pos: new THREE.Vector3(x, y, z), look: new THREE.Vector3(lx, ly, lz) }
  }
  const win = window as unknown as { __world3d?: unknown }
  win.__world3d = api
  return {
    dispose: () => {
      if (win.__world3d === api) delete win.__world3d
    },
  }
}
