// World v2 headless harness (J13c item 1): the real createWorldV2 under Node (env.ts stubs the browser, three-headless.ts
// counts the draw), driven frame by frame to each km of the review routes, then the numbers the J13b bar reads.
import { FakeElement, blobServed, clock, misses, rafQueue, realNow } from './env'
import { gpxPoints } from './gpx'
import { writeFileSync } from 'node:fs'
import { writePlanView } from './plan-view'
export { gpxPoints }
import * as THREE from 'three'
import { NIGHT_UNIFORMS } from '@terrae/engine/tooling/v2-scene/painted-night'
import type { LookaheadInfo, WorldV2DevProbe } from '@terrae/engine/tooling/v2-scene/create-world-v2'
import { createWorldV2 } from '../../src/components/world-v2/ride-world-v2'
import type { HudState } from '../../src/components/world3d/world-scene'
import { bboxOfPoints, loadBiomeField } from '@terrae/engine/tooling/shared/biome'
import { rideEndpoints } from '../../src/config/world-endpoints'
import { netClock } from '@terrae/engine/tooling/v2/net-clock'
import { DETAIL_LEVELS } from '@terrae/engine/tooling/shared/detail'
import { castsShadow } from '@terrae/engine/tooling/v2-scene/v2-look'
import type { DetailTier } from '@terrae/engine/tooling/shared/detail'
import { cellBounds, cellKey, type CellId } from '@terrae/engine/tooling/v2/cells'
import type { JunctionProbeResult } from '@terrae/engine/tooling/v2/junction-probe'
import type { RoadProbeResult } from '@terrae/engine/tooling/v2/road-probe'
import type { HeadlessRenderer } from './three-headless'
import { localProjection, type LocalProjection } from '@terrae/engine/tooling/shared/projection'
import { frameMetrics, type FrameMetrics, type TrackSample } from './frame-metrics'
import { elevSums, type ElevRow, type ElevSums } from './elev-metrics'
import { walkScene } from './scene-walk'
import { gpuCensus } from './gpu-census'
import { collectRiderWays, reportRiderWays, type RiderWayRow } from './rider-way-audit'

export interface RouteSpec { name: string; gpx: string; kms: number[] }

export interface KmRow {
  route: string
  km: number
  settleMs: number
  roadBad: number
  /** the last bad probe (x,z: what) */
  roadBadAt: string
  roadAbove150: number
  roadAboveAll: number
  junctions: JunctionProbeResult
  seamMax: number
  seamAt: string
  seamHook: number
  clearance: number
  trees60: number
  /** F3: tree instances (full + cards) and verge-kit objects within 150 m of the same ground point */
  trees150: number
  kit150: number
  /** F3: per R0 cell tree numbers (userData.trees) */
  treeCells?: unknown[]
  bldTris120: number
  edge120: string
  bldFootprints: number
  bldBuilt: number
  bldDropped: string
  bldPerCell: string
  trisBuilt: number
  trisDrawn: number
  callsDrawn: number
  drawnBy: Record<string, number>
  /** Draw calls of the frame by the same labels */
  callsBy: Record<string, number>
  /** S2: the tier, the drawn cap the ledger aimed at, the over-cap latch, the lines and smudges drawn (all cells), and the sun shadow pass a renderer would run (see shadowPass in three-headless) */
  tier: string
  cap: number
  overCap: number
  shadowCalls: number
  shadowTris: number
  shadowBy: Record<string, { calls: number; tris: number; n: number }>
  lineTris: number
  smudgeTris: number
  /** S2b pop probe: R0 cells whose trees or buildings within 300 m of the rider fell or changed since their first build, the rider cell's tree sites, the replans line, per-cell rows */
  popCells?: number
  popChanged?: number
  riderCellTrees?: number
  replansAttr?: string
  pop?: unknown[]
  /** S2b: terrain triangles built over the R0 cells and over all live cells */
  terrainR0?: number
  terrainAll?: number
  /** F1: the cover/kit numbers of the cells that built a cover (userData.cover) */
  cover?: unknown[]
  heapMb: number
  bufMb: number
  /** F2: per R0 cell terrain triangles, plan ms and the bank vertices */
  bank: unknown[]
  /** F4: per cell landscape lines (runs, metres by kind, tris, ms) */
  lines: unknown[]
  /** F6: per cell far smudges (strokes drawn, clusters, tris, kinds, ms) */
  smudges: unknown[]
  /** S7: per cell field patchwork (parcels, grid ms, raster fill ms, texels, bytes) */
  parcels: unknown[]
  r0p50: number
  r0p95: number
  r0n: number
  pieceMs: number
  /** S3: the sea colour / band vertices / beach strip quads of the live cells */
  water2: string
  /** S4: the live cells' regional facades: styles by id, core houses, roofs by kind, extra roof triangles */
  facade: string
  /** J13b art review proxies: the clean ground, the second layer by the road, the silhouettes (frame-metrics.ts) */
  ground: GroundArtefacts
  frame: FrameMetrics
  /** The carriageway under the rider and the big road beside it (the cycle-lane snap: width under 5 m with a primary/secondary/tertiary within 25 m) */
  rider: { wayId: number; cls: string | null; drawn: boolean; width: number; major: { wayId: number; cls: string; d: number } | null; snapBad: boolean }
  replans: string
  cellsLive: string
  blob: string
  /** J13d: the rider's road, the DEM and the GPX over [km - 0.5, km + 0.5) (elev-metrics.ts) */
  elev: ElevSums
  /** J13d: every live track sample of this settle (the route-wide audit merges them) */
  elevRows: ElevRow[]
}

const tick = () => new Promise<void>((r) => setImmediate(r))
async function pump(): Promise<void> {
  const cbs = rafQueue.splice(0)
  const t = performance.now()
  for (const cb of cbs) cb(t)
  await tick()
}

/** The render harness's density probe, ported: tree instances within 60 m, building triangles within 120 m of the camera's ground point 7 m ahead */
function density(scene: THREE.Object3D, camera: THREE.Camera) {
  const m = camera.matrixWorld.elements
  const fx = -m[8]
  const fz = -m[10]
  const fl = Math.hypot(fx, fz) || 1
  const rx = m[12] + (fx / fl) * 7
  const rz = m[14] + (fz / fl) * 7
  const out = { trees60: 0, trees150: 0, kit150: 0, bldTris120: 0, edgeInst120: 0, edgeTris120: 0 }
  const kitSeen = new Set<string>()
  const near = (x: number, z: number, r: number) => (x - rx) ** 2 + (z - rz) ** 2 <= r * r
  const triLoop = (o: THREE.Mesh, r: number): number => {
    const e = o.matrixWorld.elements
    const g = o.geometry
    const p = g.attributes.position.array
    const idx = g.index ? g.index.array : null
    const nt = Math.min(idx ? idx.length : g.attributes.position.count, g.drawRange.count) / 3
    let n = 0
    for (let t = 0; t < nt; t++) {
      const v = idx ? idx[3 * t] : 3 * t
      const x = e[0] * p[3 * v] + e[8] * p[3 * v + 2] + e[12]
      const z = e[2] * p[3 * v] + e[10] * p[3 * v + 2] + e[14]
      if (near(x, z, r)) n++
    }
    return n
  }
  const walk = (o: THREE.Object3D) => {
    if (!o.visible) return
    const kind = String(o.userData.kind ?? '')
    const e = o.matrixWorld.elements
    const im = o as THREE.InstancedMesh
    if (im.isInstancedMesh && (kind === 'trees' || kind === 'treeCards')) {
      const a = im.instanceMatrix.array
      for (let i = 0; i < im.count; i++) {
        if (a[16 * i] === 0 && a[16 * i + 5] === 0) continue
        const lx = a[16 * i + 12]
        const ly = a[16 * i + 13]
        const lz = a[16 * i + 14]
        const x = e[0] * lx + e[4] * ly + e[8] * lz + e[12]
        const z = e[2] * lx + e[6] * ly + e[10] * lz + e[14]
        if (near(x, z, 60)) out.trees60++
        if (near(x, z, 150)) out.trees150++
      }
    } else if (kind === 'verge' && (o as THREE.Mesh).isMesh) {
      const ak = (o as THREE.Mesh).geometry.getAttribute('aKit') as THREE.BufferAttribute | undefined
      if (ak) for (let i = 0; i < ak.count; i++) if (ak.getW(i) === 0 && near(ak.getX(i), ak.getZ(i), 150)) kitSeen.add(`${ak.getX(i).toFixed(2)}:${ak.getZ(i).toFixed(2)}`)
    } else if ((kind === 'barriers' || kind === 'edge posts' || kind === 'road furniture' || kind === 'snow walls') && (o as THREE.Mesh).isMesh) {
      if (im.isInstancedMesh) {
        const a = im.instanceMatrix.array
        for (let i = 0; i < im.count; i++) {
          const x = e[0] * a[16 * i + 12] + e[8] * a[16 * i + 14] + e[12]
          const z = e[2] * a[16 * i + 12] + e[10] * a[16 * i + 14] + e[14]
          if (near(x, z, 120)) out.edgeInst120++
        }
      } else out.edgeTris120 += triLoop(o as THREE.Mesh, 120)
    } else if (kind === 'buildings' && (o as THREE.Mesh).isMesh) out.bldTris120 += triLoop(o as THREE.Mesh, 120)
    for (const c of o.children) walk(c)
  }
  walk(scene)
  out.kit150 = kitSeen.size
  return out
}

/**
 * The largest height step between two live cells along the edge they share, in the DRAWN terrain meshes (J13c): each cell's
 * vertices on the edge line (cell edges are axis-aligned in the session frame), its height along the edge interpolated between
 * them, compared at every vertex of either side. R0/R0, R0/R1 and R1/R1 pairs alike.
 */
function seams(scene: THREE.Object3D, proj: LocalProjection): { max: number; at: string } {
  const cells: Array<{ key: string; cell: CellId; mesh: THREE.Mesh; ring: number }> = []
  scene.traverse((o) => {
    const u = o.userData
    const cd = u.cellData as { cell: CellId; ring: number } | undefined
    if (u.terrainMesh && cd) cells.push({ key: cellKey(cd.cell), cell: cd.cell, mesh: u.terrainMesh as THREE.Mesh, ring: cd.ring })
  })
  // Vertices on each side: [along, y] sorted by along
  const sideOf = new Map<string, Record<'n' | 's' | 'w' | 'e', Array<[number, number]>>>()
  for (const c of cells) {
    const b = cellBounds(c.cell, proj)
    const pos = c.mesh.geometry.getAttribute('position')
    const e = c.mesh.matrixWorld.elements
    const sides: Record<'n' | 's' | 'w' | 'e', Array<[number, number]>> = { n: [], s: [], w: [], e: [] }
    const tol = 0.05
    for (let i = 0; i < pos.count; i++) {
      const x0 = pos.getX(i)
      const y0 = pos.getY(i)
      const z0 = pos.getZ(i)
      const x = e[0] * x0 + e[4] * y0 + e[8] * z0 + e[12]
      const y = e[1] * x0 + e[5] * y0 + e[9] * z0 + e[13]
      const z = e[2] * x0 + e[6] * y0 + e[10] * z0 + e[14]
      if (Math.abs(z - b.minZ) < tol) sides.n.push([x, y])
      if (Math.abs(z - b.maxZ) < tol) sides.s.push([x, y])
      if (Math.abs(x - b.minX) < tol) sides.w.push([z, y])
      if (Math.abs(x - b.maxX) < tol) sides.e.push([z, y])
    }
    for (const k of ['n', 's', 'w', 'e'] as const) sides[k].sort((a, b2) => a[0] - b2[0])
    sideOf.set(c.key, sides)
  }
  const at = (line: Array<[number, number]>, s: number): number => {
    if (line.length < 2) return Number.NaN
    if (s < line[0][0] - 0.05 || s > line[line.length - 1][0] + 0.05) return Number.NaN
    let lo = 0
    let hi = line.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (line[mid][0] <= s) lo = mid
      else hi = mid
    }
    const [s0, y0] = line[lo]
    const [s1, y1] = line[hi]
    const t = s1 - s0 > 1e-6 ? Math.max(0, Math.min(1, (s - s0) / (s1 - s0))) : 0
    return y0 + (y1 - y0) * t
  }
  let max = 0
  let where = ''
  const byKey = new Map(cells.map((c) => [c.key, c]))
  for (const a of cells) {
    for (const [dx, dy, sa, sb] of [[1, 0, 'e', 'w'], [0, 1, 's', 'n']] as const) {
      const bk = `14/${a.cell.x + dx}/${a.cell.y + dy}`
      const b = byKey.get(bk)
      if (!b) continue
      const la = sideOf.get(a.key)![sa]
      const lb = sideOf.get(bk)![sb]
      if (process.env.HARNESS_SEAMS) {
        const bad = la.map(([s0, y0]) => [s0, y0, at(lb, s0)]).filter((q) => Math.abs(q[1] - q[2]) > 1)
        if (bad.length) console.log(`SEAMPAIR ${a.key}(r${a.ring})|${bk}(r${b.ring}) bad ${bad.length}/${la.length} from ${bad[0][0].toFixed(0)} to ${bad[bad.length - 1][0].toFixed(0)} e.g. ${bad.slice(0, 6).map((q) => `${q[0].toFixed(0)}:${q[1].toFixed(1)}/${q[2].toFixed(1)}`).join(' ')}`)
      }
      for (const [l1, l2] of [[la, lb], [lb, la]]) {
        for (const [s, y] of l1) {
          const y2 = at(l2, s)
          if (!Number.isFinite(y2)) continue
          const d = Math.abs(y - y2)
          if (d > max) {
            max = d
            const i2 = l2.findIndex((q) => q[0] >= s)
            where = `${a.key}(r${a.ring})|${bk}(r${b.ring}) at ${s.toFixed(1)} y ${y.toFixed(1)} vs ${y2.toFixed(1)} n ${la.length}/${lb.length} near ${JSON.stringify(l2.slice(Math.max(0, i2 - 2), i2 + 2).map((q) => [+q[0].toFixed(1), +q[1].toFixed(1)]))}`
          }
        }
      }
    }
  }
  return { max, at: where }
}

/** Settled = nothing building and the counters still for this long (the stream keeps ticking meanwhile) */
/** What the ground-artefact count found within GROUND_R of the rider (J13b art review: a clean ground plane decides a frame) */
export interface GroundArtefacts {
  /** Steep terrain slivers: narrower than 0.5 m (twice the area over the longest edge), tilted more than 60 degrees, standing 0.3 m or more */
  spikes: number
  /** Terrain needles: under 2 cm across and over a metre long, not flat (a z-fighting or flickering line) */
  needles: number
  /** Visible meshes whose material blends (transparent, opacity under 1) lying within 1.5 m of the ground: kind:count */
  translucent: string
  translucentN: number
  /** Terrain vertices over a ground road's carriageway (half width less 0.3 m) by more than 3 cm over its surface, confirmed by a vertical ray (terrain first, road under it), plus the rays down the rider's track that meet the terrain first with a road under it */
  overRoad: number
  /** Where: the first few of each, x,z */
  at: string
}

const GROUND_R = 40
const HALF: Record<string, number> = { motorway: 6, primary: 4.2, secondary: 3.6, tertiary: 3, residential: 2.6, path: 1.2 }

/** HARNESS_GROUNDV: the triangles sharing an edge with triangle t (index triples and their corners), to see why a sliver did not flip */
function neighbours(g: THREE.BufferGeometry, t: number): unknown {
  const idx = g.index
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  if (!idx) return null
  const tv = [idx.getX(3 * t), idx.getX(3 * t + 1), idx.getX(3 * t + 2)]
  const out: unknown[] = [tv]
  for (let q = 0; q < idx.count / 3; q++) {
    if (q === t) continue
    const qv = [idx.getX(3 * q), idx.getX(3 * q + 1), idx.getX(3 * q + 2)]
    if (qv.filter((v) => tv.includes(v)).length === 2) out.push([qv, qv.map((v) => [+pos.getX(v).toFixed(2), +pos.getY(v).toFixed(2), +pos.getZ(v).toFixed(2)])])
  }
  return out
}

function groundArtefacts(scene: THREE.Object3D, rx: number, rz: number, roadAt: (x: number, z: number, m: number) => { y: number; kind: string; cls: string; d: number } | null, rider?: { s: number; track: TrackSample[] }): GroundArtefacts {
  const out: GroundArtefacts = { spikes: 0, needles: 0, translucent: '', translucentN: 0, overRoad: 0, at: '' }
  const at: string[] = []
  const r2 = GROUND_R * GROUND_R
  const near = (x: number, z: number) => (x - rx) ** 2 + (z - rz) ** 2 <= r2
  const terrains: THREE.Mesh[] = []
  const meshes: THREE.Mesh[] = []
  const tr: Record<string, number> = {}
  scene.traverse((o) => {
    if (o.userData.terrainMesh) terrains.push(o.userData.terrainMesh as THREE.Mesh)
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    let vis = true
    for (let p: THREE.Object3D | null = m; p; p = p.parent) if (!p.visible) vis = false
    if (!vis) return
    if (!(m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh && !/^(far-terrain|sea|horizon)$/.test(String(m.userData.kind ?? ''))) meshes.push(m)
    const mats = (Array.isArray(m.material) ? m.material : [m.material]) as THREE.Material[]
    if (!mats.some((q) => q && q.transparent && q.opacity < 1 && q.visible)) return
    const g = m.geometry as THREE.BufferGeometry
    if (!g.boundingSphere) g.computeBoundingSphere()
    const c = g.boundingSphere!.center.clone().applyMatrix4(m.matrixWorld)
    const rad = g.boundingSphere!.radius
    if (Math.hypot(c.x - rx, c.z - rz) > GROUND_R + rad) return
    let lab = ''
    for (let p: THREE.Object3D | null = m; p && !lab; p = p.parent) lab = String(p.userData.kind ?? '') || p.name || ''
    tr[lab || m.type] = (tr[lab || m.type] ?? 0) + 1
  })
  out.translucent = Object.entries(tr).map(([k, n]) => `${k}:${n}`).join(',')
  out.translucentN = Object.values(tr).reduce((a, b) => a + b, 0)
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const ab = new THREE.Vector3()
  const ac = new THREE.Vector3()
  const n = new THREE.Vector3()
  const ray = new THREE.Raycaster()
  ray.layers.enableAll()
  for (const m of terrains) {
    m.updateWorldMatrix(true, false)
    const g = m.geometry as THREE.BufferGeometry
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    const idx = g.index
    const nt = (idx ? idx.count : pos.count) / 3
    for (let t = 0; t < nt; t++) {
      const ia = idx ? idx.getX(3 * t) : 3 * t
      const ib = idx ? idx.getX(3 * t + 1) : 3 * t + 1
      const ic = idx ? idx.getX(3 * t + 2) : 3 * t + 2
      a.fromBufferAttribute(pos, ia).applyMatrix4(m.matrixWorld)
      if (!near(a.x, a.z)) continue
      b.fromBufferAttribute(pos, ib).applyMatrix4(m.matrixWorld)
      c.fromBufferAttribute(pos, ic).applyMatrix4(m.matrixWorld)
      if (ia === ib || ib === ic || ia === ic) continue
      n.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a))
      const area2 = n.length()
      const edge = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
      if (edge < 1e-6) continue
      const width = area2 / edge
      const span = Math.max(a.y, b.y, c.y) - Math.min(a.y, b.y, c.y)
      const ny = area2 > 0 ? Math.abs(n.y) / area2 : 1
      if (width < 0.5 && ny < 0.5 && span >= 0.3) {
        out.spikes++
        if (at.length < 12) at.push(`spike ${a.x.toFixed(1)},${a.z.toFixed(1)} w${width.toFixed(2)} h${span.toFixed(2)}${process.env.HARNESS_GROUNDV ? ' ' + JSON.stringify([a, b, c].map((q) => [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)])) + ' ' + JSON.stringify(neighbours(g, t)) : ''}`)
      } else if (width < 0.02 && edge > 1 && span > 0.05) {
        out.needles++
        if (at.length < 12) at.push(`needle ${a.x.toFixed(1)},${a.z.toFixed(1)} l${edge.toFixed(1)}`)
      }
    }
    for (let v = 0; v < pos.count; v++) {
      a.fromBufferAttribute(pos, v).applyMatrix4(m.matrixWorld)
      if (!near(a.x, a.z)) continue
      const h = roadAt(a.x, a.z, 8)
      if (!h || h.kind !== 'ground' || h.d > (HALF[h.cls] ?? 0) - 0.3 || a.y <= h.y + 0.05 + 0.03) continue
      // Confirm on the drawn meshes: the terrain is the first surface down and a road surface lies under it
      ray.set(new THREE.Vector3(a.x, a.y + 50, a.z), new THREE.Vector3(0, -1, 0))
      const hits = ray.intersectObjects(meshes, false).filter((q) => q.point.y > a.y - 1.5)
      const isT = (o: THREE.Object3D) => o.userData.terrain === true || o.parent?.userData.terrain === true
      if (!hits.length || !isT(hits[0].object)) continue
      if (!hits.some((q) => !isT(q.object) && !!(q.object as THREE.Mesh).geometry.getAttribute('aRoad'))) continue
      out.overRoad++
      if (at.length < 12) at.push(`over ${a.x.toFixed(1)},${a.z.toFixed(1)} +${(a.y - h.y).toFixed(2)} ${h.cls}`)
    }
  }
  // J13b: the ground over the rider's own road between its vertices (a strip cut under the profile at a vertical kink, Tibidabo km 1:
  // the terrain vertices sat 0.2 m under the profile and 1-3 cm over the drawn strip, a grass band across the road the vertex test
  // above, which measures against the profile, could not see). Rays down the track, 20 m back to 40 m ahead, centre and both wheels'
  // lines: terrain first with a road surface within 0.5 m under it
  if (rider) {
    const isT = (o: THREE.Object3D) => o.userData.terrain === true || o.parent?.userData.terrain === true
    const ground = meshes.filter((m) => isT(m) || !!(m.geometry as THREE.BufferGeometry).getAttribute('aRoad'))
    const tk = rider.track
    for (let i = 1; i + 1 < tk.length; i++) {
      const q = tk[i]
      if (q[0] < rider.s - 20 || q[0] > rider.s + 40) continue
      const tx = tk[i + 1][1] - tk[i - 1][1]
      const tz = tk[i + 1][2] - tk[i - 1][2]
      const tl = Math.hypot(tx, tz) || 1
      const h0 = roadAt(q[1], q[2], 8)
      if (!h0 || h0.kind !== 'ground') continue
      const w = Math.max(0, (HALF[h0.cls] ?? 0) - 0.6)
      for (const o of [0, -w, w]) {
        const px = q[1] - (tz / tl) * o
        const pz = q[2] + (tx / tl) * o
        const h = roadAt(px, pz, 8)
        if (!h || h.kind !== 'ground' || h.d > (HALF[h.cls] ?? 0) - 0.3) continue
        ray.set(new THREE.Vector3(px, 4000, pz), new THREE.Vector3(0, -1, 0))
        const hits = ray.intersectObjects(ground, false)
        if (!hits.length || !isT(hits[0].object)) continue
        const top = hits[0].point.y
        const under = hits.find((x) => !isT(x.object) && x.point.y > top - 0.5)
        if (!under) continue
        out.overRoad++
        if (at.length < 12) at.push(`band ${px.toFixed(1)},${pz.toFixed(1)} +${(top - under.point.y).toFixed(2)} ${h.cls} s${Math.round(q[0] - rider.s)}`)
      }
    }
  }
  out.at = at.join(' | ')
  return out
}

const STABLE_MS = 400

export interface RunOpts { tier: DetailTier; settleMaxMs: number; verbose: boolean }

export async function runRoute(spec: RouteSpec, o: RunOpts): Promise<KmRow[]> {
  const points = gpxPoints(spec.gpx)
  const stage = new FakeElement('div')
  // HARNESS_CLIMATE=1: the app loads the route's climate window before the world starts (World3dView), so do the same
  if (process.env.HARNESS_CLIMATE) await loadBiomeField(bboxOfPoints(points), rideEndpoints().staticBase)
  const world = createWorldV2(stage as unknown as HTMLElement, points, {
    endpoints: rideEndpoints(),
    onHud: (h) => { (globalThis as unknown as { __HUD: unknown }).__HUD = h },
    detail: DETAIL_LEVELS[o.tier],
    season: (process.env.HARNESS_SEASON as 'spring' | 'summer' | 'autumn' | 'winter' | undefined) ?? 'summer',
    startM: spec.kms[0] * 1000,
    paused: true,
    // HARNESS_LIGHT=night|dusk|midday...: the app passes the Light picker's choice (World3dView); the harness reads it from the env
    ...(process.env.HARNESS_LIGHT ? { light: process.env.HARNESS_LIGHT as never } : {}),
  })
  const probe = world.dev!() as WorldV2DevProbe & { renderer: HeadlessRenderer; settled(): boolean; boost(on: boolean): void }
  const dev = (globalThis as unknown as { __worldV2Dev: { roadProbeRider(r: number): RoadProbeResult; junctionProbe(keep?: number): JunctionProbeResult } }).__worldV2Dev
  const canvas = stage.children[0]
  const attr = (k: string) => canvas.getAttribute(`data-${k}`) ?? ''
  const renderer = probe.renderer
  const scene = () => renderer.lastScene!
  const proj = localProjection(points[0].lng, points[0].lat)
  const rows: KmRow[] = []
  for (const km of spec.kms) {
    const t0 = performance.now()
    const w0 = realNow()
    if (km !== spec.kms[0]) probe.seekKm(km)
    probe.boost(true)
    await pump()
    await pump()
    let stableSince = 0
    let lastSig = ''
    for (;;) {
      await pump()
      const now = performance.now()
      const sig = `${attr('replans')}|${attr('heals')}|${attr('cells-all')}|${attr('tris-built')}`
      const ok = probe.settled() && attr('cells-building') === '0' && attr('extras-late') === '0' && attr('horizon') === '1' && attr('ground-stale') === '0' && attr('drift-pending') === '0'
      if (!ok || sig !== lastSig) {
        stableSince = now
        lastSig = sig
      } else if (now - stableSince > STABLE_MS) break
      if (now - t0 > o.settleMaxMs) {
        console.log(`WARN ${spec.name} km ${km}: not settled after ${o.settleMaxMs} ms (${probe.stream().doing}) sig ${sig} late ${attr('extras-late')} stale ${attr('ground-stale')} horizon ${attr('horizon')}`)
        break
      }
    }
    probe.boost(false)
    const settleMs = Math.round(realNow() - w0)
    if (process.env.HARNESS_DET_CALIB) console.log(`CALIB ${spec.name} km ${km}: ${clock.reads} clock reads, ${settleMs} ms, ${(clock.reads / Math.max(1, settleMs)).toFixed(1)} reads/ms`)
    renderer.keepDrawn = true
    await pump()
    renderer.keepDrawn = false
    const drawnBy: Record<string, number> = {}
    const callsBy: Record<string, number> = {}
    const coverCells: unknown[] = []
    // F2: the bank numbers of every cell (userData.banks) with the cell's terrain triangles and the worker's plan time (userData.terrain.planMs)
    const bankCells: unknown[] = []
    const treeCells: unknown[] = []
    // F4: the landscape-line numbers of every cell (userData.lines)
    const lineCells: unknown[] = []
    const smudgeCells: unknown[] = []
    // S7: the field patchwork numbers of every cell with farmland parcels (userData.parcels: parcels, gridMs, fillMs, texels, bytes)
    const parcelCells: unknown[] = []
    scene().traverse((o) => {
      if (o.userData.terrain && o.userData.terrainMesh) {
        const t = o.userData.terrain as { tris: number; verts: number; planMs: number }
        bankCells.push({ key: o.userData.cellKey ?? o.userData.key ?? o.name, tris: t.tris, verts: t.verts, planMs: +t.planMs.toFixed(1), triWall: +((o.userData.triWall as number) ?? 0).toFixed(1), banks: (o.userData.banks as object | undefined) ?? null })
      }
      if (o.userData.trees && o.userData.terrain) {
        const t = o.userData.trees as Record<string, number>
        treeCells.push({ key: o.userData.cellKey ?? o.userData.key ?? o.name, full: t.full, cards: t.cards, verge: t.verge, rows: t.rows, route: t.route, groves: t.groves ?? 0, tris: t.tris, ms: Math.round(t.ms) })
      }
      if (o.userData.smudges && o.userData.terrain) smudgeCells.push({ key: o.userData.cellKey ?? o.userData.key ?? o.name, ...(o.userData.smudges as object) })
      if (o.userData.lines && o.userData.terrain) lineCells.push({ key: o.userData.cellKey ?? o.userData.key ?? o.name, ...(o.userData.lines as object) })
      if (o.userData.parcels && o.userData.terrain) parcelCells.push({ key: o.userData.cellKey ?? o.userData.key ?? o.name, ...(o.userData.parcels as object) })
      if (o.userData.cover) coverCells.push({ key: o.userData.cellKey ?? o.userData.key ?? o.name, ...(o.userData.cover as object) })
    })
    // S2: the sun shadow pass, counted as three.js would run it: the casters of the tier (castsShadow with shadows on) inside the sun's box
    // (the rider's own parts are the same before and after and are left out). The box is the sun's shadow camera as the sky rig placed it
    const sunLight = (() => {
      let f: THREE.DirectionalLight | null = null
      scene().traverse((ob) => { if (!f && (ob as THREE.DirectionalLight).isDirectionalLight && (ob as THREE.DirectionalLight).shadow) f = ob as THREE.DirectionalLight })
      return f as THREE.DirectionalLight | null
    })()
    let shadow: { calls: number; tris: number; by: Record<string, { calls: number; tris: number; n: number }> } = { calls: 0, tris: 0, by: {} }
    if (sunLight) {
      sunLight.updateMatrixWorld(true)
      sunLight.target.updateMatrixWorld(true)
      sunLight.shadow.updateMatrices(sunLight)
      const kindOf = (ob: THREE.Object3D): string => {
        for (let q: THREE.Object3D | null = ob; q; q = q.parent) if (typeof q.userData?.kind === 'string' && q.userData.kind) return q.userData.kind
        return ''
      }
      const sh = { on: true, casters: DETAIL_LEVELS[o.tier].shadowCasters }
      shadow = renderer.shadowPass(scene(), sunLight.shadow.camera, (m) => m.userData.noShadow !== true && castsShadow(kindOf(m), m.userData, sh, false), (m) => kindOf(m) || 'other')
    }
    for (const d of renderer.lastDrawn) {
      let lab = ''
      let r0 = false
      for (let p: THREE.Object3D | null = d.object; p; p = p.parent) {
        const u = p.userData
        if (!lab) lab = String(u.kind ?? '') || (u.terrain === true ? 'terrain' : '') || (u.water === true ? 'water' : '') || (u.cullPart ? 'cull' : '') || p.name || ''
        if (u.budget) r0 = true
      }
      if (!lab && process.env.HARNESS_OTHER) {
        const chain: string[] = []
        for (let p: THREE.Object3D | null = d.object; p && chain.length < 4; p = p.parent) chain.push(`${p.type}{${Object.keys(p.userData).join('+')}}`)
        lab = 'other:' + chain.join('<')
      }
      const k = `${r0 ? 'r0' : 'x'}.${lab || 'other'}`
      drawnBy[k] = (drawnBy[k] ?? 0) + d.tris
      callsBy[k] = (callsBy[k] ?? 0) + d.calls
    }
    if (process.env.HARNESS_LIGHT) {
      // S5: what the night built: sites planned in the live cells, instances in the lamp layer, the shared night amount
      let sites = 0
      let inst = 0
      scene().traverse((ob) => {
        const l = ob.userData?.lamps as Float32Array | undefined
        if (l) sites += l.length / 6
        if (ob.userData?.kind === 'street lamps') inst = (ob as THREE.InstancedMesh).count
      })
      const lights: string[] = []
      scene().traverse((ob) => {
        const o = ob as THREE.Light & { groundColor?: THREE.Color }
        if (o.isLight) lights.push(`${o.type} i=${o.intensity.toFixed(2)} c=${o.color.getHexString()}${o.groundColor ? ' g=' + o.groundColor.getHexString() : ''}`)
      })
      const sc = scene() as THREE.Scene
      console.log(`  night lights: ${lights.join(' | ')} fog=${sc.fog ? (sc.fog as THREE.Fog).color.getHexString() : '-'}`)
      console.log(`  night: light ${process.env.HARNESS_LIGHT} amount ${NIGHT_UNIFORMS.night.value.toFixed(2)} lamp sites in live cells ${sites} instances drawn ${inst}`)
    }
    const rs = JSON.parse(attr('render-stats') || '{}') as { buildMs?: { r0: { p50: number; p95: number; n: number } }; bldFootprints?: number; bldBuilt?: number; roadBad?: number; seamMax?: number }
    const near = dev.roadProbeRider(150)
    // The ground over a road near the rider, where and what (the zero target needs the case, not just the count)
    if (near.above > 0) {
      for (const h of near.worst.slice(0, 4)) {
        let conform: unknown = null
        scene().traverse((o) => {
          const m = o.userData?.terrainMesh as { geometry: { boundingBox: { min: { x: number; z: number }; max: { x: number; z: number } } | null } } | undefined
          const bb = m?.geometry.boundingBox
          if (bb && h.x >= bb.min.x && h.x <= bb.max.x && h.z >= bb.min.z && h.z <= bb.max.z) conform = o.userData.conform ?? null
        })
        console.log('ABOVE', JSON.stringify({ ...h, conform }))
      }
    }
    // The whole-world road probe is the detail line's (seconds per sample in a city): only with --verbose
    const all = o.verbose ? probe.roadProbe() : { above: -1 }
    const jp = dev.junctionProbe(Number(process.env.HARNESS_JKEEP ?? 12))
    const dn = density(scene(), probe.camera)
    const sm = seams(scene(), proj)
    const dv = (globalThis as unknown as { __worldV2Dev: { riderTrack(b: number, a: number, st: number): { s: number; track: TrackSample[] }; riderRoad(): KmRow['rider']; roadAt(x: number, z: number, m: number): { y: number; kind: string; cls: string; d: number } | null } }).__worldV2Dev
    const rt = dv.riderTrack(20, 80, 2)
    const here = rt.track.reduce((p, q) => (Math.abs(q[0] - rt.s) < Math.abs(p[0] - rt.s) ? q : p), rt.track[0])
    scene().updateMatrixWorld(true)
    const gr = groundArtefacts(scene(), here[1], here[2], (x, z, m) => dv.roadAt(x, z, m), rt)
    const fm = frameMetrics(scene(), probe.camera, rt.track, rt.s)
    const rider = dv.riderRoad()
    // The overlay recomputes heights over [s - 150, s + 1800] (route-overlay BEHIND_M / AHEAD_M): what lies further is a stale first guess
    const elevRows = (globalThis as unknown as { __worldV2Dev: { elevTrack(): ElevRow[] } }).__worldV2Dev.elevTrack().filter((q) => q[0] >= km * 1000 - 150 && q[0] <= km * 1000 + 1800)
    const elev = elevSums(elevRows, km * 1000 - 500, km * 1000 + 500)
    if (process.env.HARNESS_RIDERWAY) collectRiderWays(spec.name, (globalThis as unknown as { __worldV2Dev: { riderWays(): RiderWayRow[] } }).__worldV2Dev.riderWays().filter((q) => q[0] >= km * 1000 - 150 && q[0] <= km * 1000 + 1800))
    if (gr.at) console.log('GROUND', spec.name, km, gr.at)
    if (process.env.HARNESS_WAYS) for (const id of process.env.HARNESS_WAYS.split(',')) console.log('WAY', JSON.stringify((globalThis as unknown as { __worldV2Dev: { wayDebug(id: number): unknown } }).__worldV2Dev.wayDebug(Number(id))))
    // HARNESS_EVAL: one expression over the dev hooks (`dev` = __worldV2Dev), `attr` and the drawn `scene`, printed per sample, for a one-off look
    if (process.env.HARNESS_GPU) for (const l of gpuCensus(scene(), `${spec.name} km ${km}`)) console.log(l)
    if (process.env.HARNESS_WALK) for (const l of walkScene(scene(), `${spec.name} km ${km}`, probe.camera)) console.log(l)
    // S7: HARNESS_PLAN=<path prefix> writes <prefix>-km<km>.png, the ground of the cells with farmland parcels seen from above (vertex colours with the parcel raster over them)
    if (process.env.HARNESS_PLAN) console.log('PLAN', km, JSON.stringify(writePlanView(scene(), `${process.env.HARNESS_PLAN}-km${km}.png`)))
    if (process.env.HARNESS_EVAL) console.log('EVAL', km, JSON.stringify(new Function('dev', 'attr', 'scene', `return (${process.env.HARNESS_EVAL})`)((globalThis as unknown as { __worldV2Dev: unknown }).__worldV2Dev, attr, scene())))
    const badAt = attr('road-bad-at')
    if (badAt) { const [x, z] = badAt.split(':')[0].split(',').map(Number); console.log('PROBEAT', badAt, JSON.stringify((globalThis as unknown as { __worldV2Dev: { probeAt(x: number, z: number): unknown } }).__worldV2Dev.probeAt(x, z))) }
    // HARNESS_IDXCHK: every drawn index inside its position attribute, and the long triangles near the rider (a stale index buffer
    // draws shards to the mesh origin)
    if (process.env.HARNESS_IDXCHK) {
      const cam = probe.camera.position
      const bad: unknown[] = []
      const long: unknown[] = []
      const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
      scene().traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh || !m.visible) return
        const g = m.geometry as THREE.BufferGeometry
        const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined
        if (!pos) return
        const idx = g.index
        const n = Math.min(idx ? idx.count : pos.count, g.drawRange.start + g.drawRange.count)
        let lab = ''
        for (let p: THREE.Object3D | null = m; p && !lab; p = p.parent) lab = String(p.userData.kind ?? '') || (p.userData.terrain === true ? 'terrain' : '') || p.name || ''
        if (idx) {
          let mx = 0
          for (let i = g.drawRange.start; i < n; i++) mx = Math.max(mx, idx.getX(i))
          if (mx >= pos.count) bad.push({ lab, max: mx, count: pos.count, n })
        }
        if ((m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) return
        m.updateWorldMatrix(true, false)
        for (let t = g.drawRange.start; t + 2 < n; t += 3) {
          for (let q = 0; q < 3; q++) v[q].fromBufferAttribute(pos, idx ? idx.getX(t + q) : t + q).applyMatrix4(m.matrixWorld)
          if (v[0].distanceTo(cam) > 80 && v[1].distanceTo(cam) > 80 && v[2].distanceTo(cam) > 80) continue
          const e = Math.max(v[0].distanceTo(v[1]), v[1].distanceTo(v[2]), v[2].distanceTo(v[0]))
          if (e > 60) long.push({ lab, e: +e.toFixed(1), v: v.map((p) => [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)]) })
        }
      })
      console.log('IDXCHK', km, JSON.stringify({ cam: [+cam.x.toFixed(1), +cam.y.toFixed(1), +cam.z.toFixed(1)], bad, longN: long.length, long: long.slice(0, 12) }))
      // Island and median triangles (aRoad.z = -1) within 30 m of the camera
      const isl: unknown[] = []
      scene().traverse((o) => {
        const m = o as THREE.Mesh
        if (!m.isMesh) return
        const g = m.geometry as THREE.BufferGeometry
        const ar = g.getAttribute('aRoad') as THREE.BufferAttribute | undefined
        const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined
        const col = g.getAttribute('color') as THREE.BufferAttribute | undefined
        if (!ar || !pos || !g.index) return
        m.updateWorldMatrix(true, false)
        const idx = g.index
        for (let t = 0; t + 2 < idx.count; t += 3) {
          const a = idx.getX(t)
          if (ar.getZ(a) !== -1 || ar.getZ(idx.getX(t + 1)) !== -1 || ar.getZ(idx.getX(t + 2)) !== -1) continue
          for (let q = 0; q < 3; q++) v[q].fromBufferAttribute(pos, idx.getX(t + q)).applyMatrix4(m.matrixWorld)
          if (Math.hypot(v[0].x - cam.x, v[0].z - cam.z) > 30) continue
          isl.push({ c: col ? [+col.getX(a).toFixed(2), +col.getY(a).toFixed(2), +col.getZ(a).toFixed(2)] : null, v: v.map((p) => [+p.x.toFixed(1), +p.y.toFixed(2), +p.z.toFixed(1)]) })
        }
      })
      console.log('ISLNEAR', km, isl.length, JSON.stringify(isl.slice(0, 60)))
      // A ray grid over the lower half of a 960x540 frame: the label, height and vertex colour of the first surface hit
      const cam2 = (probe.camera as THREE.PerspectiveCamera).clone()
      cam2.aspect = 960 / 540
      cam2.updateProjectionMatrix()
      cam2.updateMatrixWorld(true)
      const rc = new THREE.Raycaster()
      const meshes: THREE.Mesh[] = []
      scene().traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh && m.visible && !(m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh && !/^(far-terrain|sea|horizon)$/.test(String(m.userData.kind ?? ''))) meshes.push(m)
        const hole = ((m.material ?? {}) as THREE.Material).userData?.hole as { value: THREE.Vector4 } | undefined
        if (m.isMesh && m.userData.kind === 'far-terrain' && hole) {
          const h = hole.value
          console.log('FARHOLE', km, m.visible, [h.x, h.y, h.z, h.w].map((q) => +q.toFixed(0)).join(','), 'camIn', +Math.min(cam.x - h.x, h.z - cam.x, cam.z - h.y, h.w - cam.z).toFixed(1))
        }
      })
      const rows: string[] = []
      for (let py = 280; py < 540; py += 20) {
        const cells: string[] = []
        for (let px = 0; px < 960; px += 40) {
          rc.setFromCamera(new THREE.Vector2(px / 480 - 1, 1 - py / 270), cam2)
          const h = rc.intersectObjects(meshes, false)[0]
          if (!h) { cells.push('-'); continue }
          const m = h.object as THREE.Mesh
          let lab = ''
          for (let p: THREE.Object3D | null = m; p && !lab; p = p.parent) lab = String(p.userData.kind ?? '') || (p.userData.terrain === true ? 'terrain' : '') || p.name || ''
          const col = (m.geometry as THREE.BufferGeometry).getAttribute('color') as THREE.BufferAttribute | undefined
          const ar = (m.geometry as THREE.BufferGeometry).getAttribute('aRoad') as THREE.BufferAttribute | undefined
          const a = h.face?.a ?? 0
          cells.push(`${lab || '?'}${ar ? ':' + ar.getZ(a).toFixed(0) : ''}@${h.point.y.toFixed(1)}${col ? '#' + [col.getX(a), col.getY(a), col.getZ(a)].map((c) => Math.round(c * 9)).join('') : ''}`)
        }
        rows.push(`${py}: ${cells.join(' ')}`)
      }
      // HARNESS_HOLES=x,z,r: points inside a carriageway (the network's nearest road closer than its half width less 0.3 m) with
      // no road surface over the ground, on a 0.1 m grid for r <= 5 m, else 0.5 m
      if (process.env.HARNESS_HOLES) {
        const [hx, hz, hr] = process.env.HARNESS_HOLES.split(',').map(Number)
        const dev = (globalThis as unknown as { __worldV2Dev: { probeAt(x: number, z: number): { hit?: { wayId: number; cls: string; d: number; t: number } | null } } }).__worldV2Dev
        const half: Record<string, number> = { motorway: 6, primary: 4.2, secondary: 3.6, tertiary: 3, residential: 2.6, path: 1.2 }
        const vr = new THREE.Raycaster()
        const holes: string[] = []
        for (let x = hx - hr; x <= hx + hr; x += hr > 5 ? 0.5 : 0.1) {
          for (let z = hz - hr; z <= hz + hr; z += hr > 5 ? 0.5 : 0.1) {
            const p = dev.probeAt(x, z)
            const hit = p?.hit
            if (!hit || hit.d > (half[hit.cls] ?? 0) - 0.3) continue
            vr.set(new THREE.Vector3(x, 2000, z), new THREE.Vector3(0, -1, 0))
            const first = vr.intersectObjects(meshes, false).find((q) => !(q.object.userData.terrain === true || q.object.parent?.userData.terrain === true) ? !!(q.object as THREE.Mesh).geometry.getAttribute('aRoad') : true)
            if (first && (first.object.userData.terrain === true || first.object.parent?.userData.terrain === true)) holes.push(`${x.toFixed(1)},${z.toFixed(1)} w${hit.wayId} d${hit.d.toFixed(1)} t${hit.t.toFixed(1)}`)
          }
        }
        console.log('HOLES', km, holes.length, holes.slice(0, 80).join(' | '))
      }
      // Terrain over a road: a vertical ray at each terrain hit lists what lies under it
      const down = new THREE.Raycaster()
      let shown = 0
      for (let py = 300; py < 540 && shown < 12; py += 20) {
        for (let px = 0; px < 960 && shown < 12; px += 40) {
          rc.setFromCamera(new THREE.Vector2(px / 480 - 1, 1 - py / 270), cam2)
          const h = rc.intersectObjects(meshes, false)[0]
          if (!h || h.object.userData.terrain !== true && !(h.object.parent?.userData.terrain === true)) continue
          down.set(new THREE.Vector3(h.point.x, h.point.y + 20, h.point.z), new THREE.Vector3(0, -1, 0))
          const all = down.intersectObjects(meshes, false).filter((q) => q.point.y > h.point.y - 1.5)
          if (all.length < 2) continue
          shown++
          const dev = (globalThis as unknown as { __worldV2Dev: { probeAt?(x: number, z: number): unknown } }).__worldV2Dev
          const tp = (h.object as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute
          const tv = [h.face!.a, h.face!.b, h.face!.c].map((k) => [tp.getX(k), tp.getY(k), tp.getZ(k)].map((q) => +q.toFixed(1)))
          console.log('TOVER', km, px, py, JSON.stringify(tv), all.map((q) => `${q.object.name || q.object.parent?.name || '?'}@${q.point.y.toFixed(2)}`).join(' '), JSON.stringify(dev.probeAt?.(h.point.x, h.point.z)))
        }
      }
      console.log('RAYS', km, '\n' + rows.join('\n'))
    }
    if (process.env.HARNESS_SEAMS) for (const x of (globalThis as unknown as { __worldV2Dev: { seamAt(): unknown[] } }).__worldV2Dev.seamAt()) console.log('SEAMAT', JSON.stringify(x))
    const gc = (globalThis as unknown as { gc?: () => void }).gc
    gc?.()
    const mem = process.memoryUsage()
    rows.push({
      route: spec.name,
      km,
      settleMs,
      roadBad: Number(attr('road-bad') || 0),
      roadBadAt: attr('road-bad-at') || '',
      roadAbove150: near.above,
      roadAboveAll: all.above,
      junctions: jp,
      seamMax: sm.max,
      seamAt: sm.at,
      seamHook: Number(attr('seam-max') || 0),
      clearance: Number(attr('clearance') || 0),
      trees60: dn.trees60,
      trees150: dn.trees150,
      kit150: dn.kit150,
      treeCells,
      bldTris120: dn.bldTris120,
      edge120: `${dn.edgeInst120}/${dn.edgeTris120}`,
      bldFootprints: rs.bldFootprints ?? 0,
      bldBuilt: rs.bldBuilt ?? 0,
      bldDropped: attr('bld-dropped'),
      bldPerCell: ((globalThis as unknown as { __worldV2Dev: { bldCells(): string[] } }).__worldV2Dev.bldCells()).join('; '),
      trisBuilt: Number(attr('tris-built') || 0),
      trisDrawn: renderer.info.render.triangles,
      callsDrawn: renderer.info.render.calls,
      drawnBy,
      callsBy,
      tier: o.tier,
      cap: Number(/cap=(\d+)/.exec(attr('caps'))?.[1] ?? 0),
      overCap: Number(/over=(\d)/.exec(attr('replans'))?.[1] ?? 0),
      ...(() => {
        const dev = (globalThis as unknown as { __worldV2Dev: { popCells?(): { riderCellTrees: number; rows: Array<{ fell: boolean; changed: boolean; terrainTris: number }> } } }).__worldV2Dev
        const p = dev.popCells?.()
        const terrainAll = bankCells.reduce((a: number, c) => a + Number((c as { tris?: number }).tris ?? 0), 0)
        return { popCells: p ? p.rows.filter((q) => q.fell).length : -1, popChanged: p ? p.rows.filter((q) => q.changed).length : -1, riderCellTrees: p?.riderCellTrees ?? -1, replansAttr: attr('replans'), pop: p?.rows ?? [], terrainR0: p ? p.rows.reduce((a, q) => a + q.terrainTris, 0) : 0, terrainAll }
      })(),
      shadowCalls: shadow.calls,
      shadowTris: shadow.tris,
      shadowBy: shadow.by,
      lineTris: lineCells.reduce((a: number, c) => a + Number((c as { tris?: number }).tris ?? 0), 0),
      smudgeTris: smudgeCells.reduce((a: number, c) => a + Number((c as { tris?: number }).tris ?? 0), 0),
      cover: coverCells,
      bank: bankCells,
      lines: lineCells,
      smudges: smudgeCells,
      parcels: parcelCells,
      heapMb: mem.heapUsed / 1048576,
      bufMb: mem.arrayBuffers / 1048576,
      r0p50: rs.buildMs?.r0.p50 ?? 0,
      r0p95: rs.buildMs?.r0.p95 ?? 0,
      r0n: rs.buildMs?.r0.n ?? 0,
      pieceMs: Number(attr('piece-ms') || 0),
      water2: attr('water2') || '-',
      facade: attr('facade') || '-',
      ground: gr,
      frame: fm,
      rider,
      replans: `${attr('replans')} heals=${attr('heals')}`,
      cellsLive: `${attr('cells-live')}/${attr('cells-all')}`,
      blob: `${attr('world-cells')} n=${attr('world-cells-n')} req=${blobServed.req} served=${blobServed.cells.size} raw ${(blobServed.cells.size ? blobServed.bytes / blobServed.cells.size / 1024 : 0).toFixed(0)}/${(blobServed.max / 1024).toFixed(0)} kB avg/max decode p50/p95 ${attr('blob-decode-ms') || '-'} falls ${attr('blob-falls') || '-'}`,
      elev,
      elevRows,
    })
    if (o.verbose) console.log(`DONE ${spec.name} km ${km} in ${settleMs} ms`)
  }
  if (process.env.HARNESS_RIDERWAY) reportRiderWays(spec.name)
  world.dispose()
  rafQueue.length = 0
  return rows
}

// ---- SL1: the ride-through. The rider moves at a fixed speed over the route with the real riding cadence: a simulated 60 fps (one
// frame callback every 16.667 sim ms), the stream budget the world itself picks (6 ms riding, up to 24 ms with the lookahead).
// The budgets are real CPU time of this box; a phone is slower, so the numbers are a floor. w3dlookahead=off in --search gives the before.

/** E1: `powerW` rides on the power model (setPower + setPaused(false)) instead of the fixed `kph`, so the vehicle's physics run */
export interface RideOpts { tier: DetailTier; kph: number; powerW?: number; fromKm: number; toKm: number; netDelayMs: number; verbose: boolean; maxSimS: number; cold: boolean }

/** E1: where the rider is when it first passes each whole km of the ride (full precision: the vehicle identity check) */
export interface RideKm { km: number; s: number; speedKmh: number; grade: number; crr: number; heading: number; rider: number[]; rot: number[]; cam: number[] }

export interface RideRow {
  route: string
  kph: number
  fromKm: number
  toKm: number
  simS: number
  lookahead: LookaheadInfo
  /** Cells the rider entered that were not live at R0 with their roads, and where the build of each started */
  enteredCold: LookaheadInfo['entered']
  entered: number
  /** Frames the rider's own cell was not R0 live, and the longest run of them in sim seconds */
  ownNotLiveFrames: number
  ownNotLiveMaxS: number
  /** Holds as seen from the outside: count, sim seconds, longest, and the rider's distance to the next unbuilt cell edge at the start of each (m) */
  holds: Array<{ atKm: number; simS: number; reason: string }>
  /** The queue and the live count at the end, the longest queue of the ride, the live count at the end */
  queueEnd: number
  queueMax: number
  liveEnd: string
  /** Sim frames whose real CPU time went over 22 ms / the p95 of the real ms a frame callback took */
  slowFrames: number
  frameP95: number
  frameMax: number
  releasedAfterLand: boolean | null
  /** E1: per km the rider's s, speed and pose, and an FNV-1a hash over the bits of s, the rider's position and rotation and the camera, every frame */
  kms: RideKm[]
  frames: number
  poseHash: string
  /** The same hash over the rider only (s, position, rotation): the race TV camera's takes start on async terrain, so the camera part of poseHash moves run to run */
  riderHash: string
  /** E5 (JSON only): the granted stream budget (ms, before ?w3dcpu) over the frames with a cell building, p50 / p95, the share of
   * the ride's frames that were building, and the ms cells.tick spent in all, per km ridden */
  budget: { grantedP50: number; grantedP95: number; streamingShare: number; spentMs: number; spentPerKm: number }
}

export async function rideThrough(spec: RouteSpec, o: RideOpts): Promise<RideRow> {
  const points = gpxPoints(spec.gpx)
  const stage = new FakeElement('div')
  let hud: HudState | null = null
  if (process.env.HARNESS_CLIMATE) await loadBiomeField(bboxOfPoints(points), rideEndpoints().staticBase)
  const world = createWorldV2(stage as unknown as HTMLElement, points, {
    endpoints: rideEndpoints(),
    onHud: (h) => { hud = h },
    detail: DETAIL_LEVELS[o.tier],
    season: (process.env.HARNESS_SEASON as 'spring' | 'summer' | 'autumn' | 'winter' | undefined) ?? 'summer',
    startM: o.fromKm * 1000,
    paused: true,
  })
  const probe = world.dev!() as WorldV2DevProbe & { boost(on: boolean): void; settled(): boolean }
  const canvas = stage.children[0]
  const attr = (k: string) => canvas.getAttribute(`data-${k}`) ?? ''
  // Virtual net clock: a delayed tile fetch lands when the sim time has moved on by the delay
  let simT = 1000
  const sleepers: Array<{ due: number; res: () => void }> = []
  netClock.sleep = (ms) => new Promise<void>((res) => { sleepers.push({ due: simT + ms, res }) })
  const step = async (): Promise<number> => {
    simT += 1000 / 60
    for (let i = sleepers.length - 1; i >= 0; i--) {
      if (sleepers[i].due <= simT) sleepers.splice(i, 1)[0].res()
    }
    const cbs = rafQueue.splice(0)
    const w0 = realNow()
    for (const cb of cbs) cb(simT)
    const ms = realNow() - w0
    await tick()
    return ms
  }
  // Settle the first 3x3 at the boost budget, as a review ride start does. --cold: a phone's start instead: the ride begins when the
  // loader says ready (all nine cells live, or the ready timeout with fewer) and the cells that are missing keep building under the ride
  const t0 = realNow()
  let last = ''
  let stable = 0
  if (o.cold) {
    // The slow tile is there from the first request: the loader waits on it, the ready timeout lets the ride start without it
    if (o.netDelayMs > 0) probe.netDelay(o.netDelayMs)
    while (realNow() - t0 < 120000 && attr('ready') !== '1') await step()
    if (process.env.RIDE_TRACE) console.log(`  ready after ${((realNow() - t0) / 1000).toFixed(1)} s real with ${attr('cells-live')}/9 core cells live`)
  } else {
    probe.boost(true)
    while (realNow() - t0 < 120000) {
      await step()
      const sig = `${attr('cells-all')}|${attr('cells-building')}|${attr('tris-built')}`
      const ok = probe.settled() && attr('cells-building') === '0'
      if (ok && sig === last) { if (++stable > 20) break } else stable = 0
      last = sig
    }
    probe.boost(false)
  }
  for (let i = 0; i < 30; i++) await step()
  if (o.netDelayMs > 0) probe.netDelay(o.netDelayMs)
  if (o.powerW !== undefined) {
    world.setPower(o.powerW)
    world.setPaused(false)
  } else probe.play(o.kph)
  const riderKm = () => Number(attr('rider-km')) || 0
  // E1: the vehicle identity check (per km and a hash over every frame)
  const kms: RideKm[] = []
  let nextKm = Math.floor(probe.at() / 1000) + 1
  const bits = new Float64Array(9)
  const bytes = new Uint8Array(bits.buffer)
  let hash = 0x811c9dc5
  let riderHash = 0x811c9dc5
  let frames = 0
  // RIDE_DUMP=<dir>: every frame's 9 pose numbers as raw float64 (<dir>/<route>-<from>.f64), to find the first frame two runs part
  const dump: number[] | null = process.env.RIDE_DUMP ? [] : null
  const notePose = () => {
    const R = probe.rider
    const C = probe.camera
    const s = probe.at()
    bits[0] = s
    bits[1] = R.position.x
    bits[2] = R.position.y
    bits[3] = R.position.z
    bits[4] = R.rotation.y
    bits[5] = R.rotation.z
    bits[6] = C.position.x
    bits[7] = C.position.y
    bits[8] = C.position.z
    for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 0x01000193) >>> 0
    for (let i = 0; i < 48; i++) riderHash = Math.imul(riderHash ^ bytes[i], 0x01000193) >>> 0
    if (dump) dump.push(...bits)
    frames++
    if (s >= nextKm * 1000) {
      const h = hud as HudState | null
      kms.push({ km: nextKm, s, speedKmh: h?.speedKmh ?? NaN, grade: h?.grade ?? NaN, crr: h?.crr ?? NaN, heading: h?.heading ?? NaN, rider: [R.position.x, R.position.y, R.position.z], rot: [R.rotation.y, R.rotation.z], cam: [C.position.x, C.position.y, C.position.z] })
      nextKm = Math.floor(s / 1000) + 1
    }
  }
  const simStart = simT
  const holds: RideRow['holds'] = []
  let holdStart = -1
  let holdAt = 0
  let holdReasonSeen = ''
  let ownBad = 0
  let ownRun = 0
  let ownRunMax = 0
  let queueMax = 0
  let traceN = 0
  let slow = 0
  const frameMs: number[] = []
  let released: boolean | null = null
  let still = 0
  let lastKm = riderKm()
  const granted: number[] = []
  let spentAll = 0
  const km0 = riderKm()
  while (riderKm() < o.toKm && simT - simStart < o.maxSimS * 1000) {
    const ms = await step()
    notePose()
    if (riderKm() === lastKm && !probe.lookahead().holding) { if (++still > 600) break } else { still = 0; lastKm = riderKm() }
    frameMs.push(ms)
    if (ms > 22) slow++
    const la = probe.lookahead()
    const rc = probe.riderCells()
    queueMax = Math.max(queueMax, rc.queued)
    spentAll += la.spentMs
    if (attr('cells-building') !== '0') granted.push(la.budgetMs)
    if (process.env.RIDE_TRACE && ++traceN % 600 === 0) console.log(`  t ${((simT - simStart) / 1000).toFixed(0)} s km ${riderKm().toFixed(2)} own ${rc.ownRing} ahead ${rc.ahead}:${rc.aheadRing} queue ${rc.queued} live ${attr('cells-live')}/${attr('cells-all')} building ${attr('cells-building')} hold ${la.holding} budget ${la.budgetMs}`)
    if (rc.ownRing !== 0) { ownBad++; ownRun++; ownRunMax = Math.max(ownRunMax, ownRun) } else ownRun = 0
    if (la.holding && holdStart < 0) {
      holdStart = simT
      holdAt = riderKm()
      holdReasonSeen = la.holding
    } else if (!la.holding && holdStart >= 0) {
      holds.push({ atKm: +holdAt.toFixed(2), simS: +((simT - holdStart) / 1000).toFixed(1), reason: holdReasonSeen })
      if (o.netDelayMs > 0) released = true
      holdStart = -1
    }
  }
  if (holdStart >= 0) holds.push({ atKm: +holdAt.toFixed(2), simS: +((simT - holdStart) / 1000).toFixed(1), reason: `${holdReasonSeen} (open)` })
  const la = probe.lookahead()
  frameMs.sort((a, b) => a - b)
  granted.sort((a, b) => a - b)
  const rodeKm = Math.max(1e-6, riderKm() - km0)
  const row: RideRow = {
    route: spec.name,
    kph: o.kph,
    fromKm: o.fromKm,
    toKm: riderKm(),
    simS: +((simT - simStart) / 1000).toFixed(1),
    lookahead: la,
    enteredCold: la.entered.filter((e) => e.cold),
    entered: la.entered.length,
    ownNotLiveFrames: ownBad,
    ownNotLiveMaxS: +(ownRunMax / 60).toFixed(1),
    holds,
    queueEnd: probe.riderCells().queued,
    queueMax,
    liveEnd: `${attr('cells-live')}/${attr('cells-all')}`,
    slowFrames: slow,
    frameP95: +(frameMs[Math.floor(frameMs.length * 0.95)] ?? 0).toFixed(1),
    frameMax: +(frameMs[frameMs.length - 1] ?? 0).toFixed(1),
    releasedAfterLand: o.netDelayMs > 0 ? released : null,
    kms,
    frames,
    poseHash: hash.toString(16).padStart(8, '0'),
    riderHash: riderHash.toString(16).padStart(8, '0'),
    budget: {
      grantedP50: +(granted[Math.floor(granted.length * 0.5)] ?? 0).toFixed(2),
      grantedP95: +(granted[Math.floor(granted.length * 0.95)] ?? 0).toFixed(2),
      streamingShare: +(granted.length / Math.max(1, frameMs.length)).toFixed(3),
      spentMs: +spentAll.toFixed(1),
      spentPerKm: +(spentAll / rodeKm).toFixed(1),
    },
  }
  if (dump) writeFileSync(`${process.env.RIDE_DUMP}/${spec.name}-${o.fromKm}-${o.powerW !== undefined ? `${o.powerW}w` : `${o.kph}kph`}.f64`, new Uint8Array(Float64Array.from(dump).buffer))
  world.dispose()
  rafQueue.length = 0
  sleepers.length = 0
  netClock.sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  netClock.delayMs = 0
  return row
}

export { misses }
