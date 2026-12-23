import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { AtelierWorldData } from '../types'
import { footprint, type ScenicPlacement } from './placement'
import type { VillagePlan } from './village-layout'
import type { Rect } from '@terrae/engine/landscape'

/**
 * Montmartre finale dressing for the Tour de France stage 21: the Blender kit from
 * tools/montmartre-models.py (public/atelier/montmartre/*.glb) laid along the course.
 * Layout is planned synchronously (so terrain, architecture and foliage keep clear of it),
 * the meshes stream in afterwards and are drawn with the painted solid material.
 */

export const MONTMARTRE_WORLD_ID = 'tdf-21-paris-champs-elysees'
export const MONTMARTRE_ASSET_URL = '/atelier/montmartre/'

const HOUSE_WIDTHS = { butte_house_a: 7.0, butte_house_b: 6.4, butte_house_c: 8.2, butte_house_d: 6.0 } as const
type HouseKey = keyof typeof HOUSE_WIDTHS
const HOUSE_KEYS = Object.keys(HOUSE_WIDTHS) as HouseKey[]
const HOUSE_DEPTH = 10
const FAN_KEYS = ['fan_yellow', 'fan_dots', 'fan_green', 'fan_tricolore', 'fan_red', 'fan_casual'] as const
/** Fans whose arms are up: they jump, the others sway */
const JUMPERS = new Set<string>(['fan_yellow', 'fan_dots', 'fan_red'])
const FAN_WEIGHTS = [0.2, 0.14, 0.14, 0.14, 0.14, 0.24]
const CHUNK_M = 120

export interface DressingItem {
  key: string
  x: number
  y: number
  z: number
  yaw: number
  /** Per-instance tint (multiplies the baked colours) */
  tint?: number
}

export interface FanSpot extends DressingItem {
  phase: number
  chunk: number
}

export interface MontmartreLayout {
  climbStartS: number
  summitS: number
  descentEndS: number
  props: DressingItem[]
  fans: FanSpot[]
  /** Building footprints the foliage and villagers must keep out of */
  solids: Rect[]
}

export interface DressingHandle {
  group: THREE.Group
  /** Number of placed spectators (all chunks) */
  fanCount: number
  update(elapsed: number, camPos: THREE.Vector3): void
  dispose(): void
}

export interface WorldDressing {
  layout: MontmartreLayout
  /** Reserve the layout in the village plan: call before terrain, architecture and foliage */
  claim(plan: VillagePlan): void
  mount(opts: { solidMat: THREE.Material; mobile: boolean; baseUrl?: string }): DressingHandle
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Frame {
  x: number
  y: number
  z: number
  tx: number
  tz: number
  rx: number
  rz: number
}

function frameAt(data: AtelierWorldData, s: number): Frame {
  const { track } = data
  const step = track.total / (track.n - 1)
  const cl = Math.max(0, Math.min(track.total, s))
  const i0 = Math.min(track.n - 2, Math.floor(cl / step))
  const t = Math.max(0, Math.min(1, cl / step - i0))
  const dx = track.x[i0 + 1] - track.x[i0]
  const dz = track.z[i0 + 1] - track.z[i0]
  const len = Math.hypot(dx, dz) || 1
  const tx = dx / len
  const tz = dz / len
  return {
    x: track.x[i0] + dx * t,
    y: track.y[i0] + (track.y[i0 + 1] - track.y[i0]) * t,
    z: track.z[i0] + dz * t,
    tx,
    tz,
    rx: -tz,
    rz: tx,
  }
}

/** Yaw for a model whose front is local -Z so that it faces the point (tx, tz) */
function faceYaw(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - x), -(tz - z))
}

function insideRect(r: Rect, x: number, z: number, pad: number): boolean {
  const dx = x - r.cx
  const dz = z - r.cz
  const u = dx * r.ux + dz * r.uz
  const v = -dx * r.uz + dz * r.ux
  return Math.abs(u) <= r.w / 2 + pad && Math.abs(v) <= r.d / 2 + pad
}

/** The climb: from the summit (highest point of the middle of the course) back to the boulevard */
export function montmartreClimb(data: AtelierWorldData): { climbStartS: number; summitS: number; descentEndS: number } {
  const { track } = data
  const lo = Math.floor(track.n * 0.3)
  const hi = Math.floor(track.n * 0.65)
  let top = lo
  for (let i = lo; i <= hi; i++) if (track.y[i] > track.y[top]) top = i
  const footY = track.y[top] - 70
  let a = top
  while (a > 0 && track.y[a] > footY) a--
  let b = top
  while (b < track.n - 1 && track.y[b] > footY + 2) b++
  return { climbStartS: track.s[a], summitS: track.s[top], descentEndS: track.s[b] }
}

export function planMontmartreLayout(data: AtelierWorldData, space: ScenicPlacement, mobile: boolean): MontmartreLayout {
  const rng = mulberry32(0x7d21)
  const { climbStartS, summitS, descentEndS } = montmartreClimb(data)
  const total = data.track.total
  const props: DressingItem[] = []
  const fans: FanSpot[] = []
  const solids: Rect[] = []
  const reserve = (r: Rect, margin: number) => {
    if (!space.reserve(r, margin)) return false
    solids.push(r)
    return true
  }

  // 1. Sacré-Cœur on the summit plateau, façade to the road, and the KOM gantry
  const top = frameAt(data, summitS)
  const basilicaSide = -1
  {
    const lat = 64
    const bx = top.x + top.rx * basilicaSide * lat - top.tx * 12
    const bz = top.z + top.rz * basilicaSide * lat - top.tz * 12
    const yaw = faceYaw(bx, bz, top.x - top.tx * 12, top.z - top.tz * 12)
    if (reserve(footprint(bx, bz, yaw, 74, 100), 0)) {
      props.push({ key: 'sacre_coeur', x: bx, y: data.groundHeight(bx, bz) - 1.2, z: bz, yaw })
    }
    props.push({ key: 'finish_gantry', x: top.x, y: top.y, z: top.z, yaw: Math.atan2(-top.rz, top.rx) })
  }

  // 2. Moulin de la Galette above the upper bend of rue Lepic, opposite the basilica
  {
    const f = frameAt(data, climbStartS + (summitS - climbStartS) * 0.72)
    const mx = f.x - f.rx * basilicaSide * 30
    const mz = f.z - f.rz * basilicaSide * 30
    const yaw = faceYaw(mx, mz, f.x, f.z)
    if (reserve(footprint(mx, mz, yaw, 7, 7), 0.5)) {
      props.push({ key: 'moulin_galette', x: mx, y: data.groundHeight(mx, mz) - 0.4, z: mz, yaw })
    }
  }

  // 3. Butte townhouses lining rue Lepic, the summit and the descent
  // From Boulevard de Clichy (Pigalle) at the foot, so the climb starts between façades
  const houseFrom = climbStartS - 620
  const houseTo = Math.min(descentEndS, summitS + 900)
  // Rue Lepic front just behind the crowd; the Champs-Élysées frontage stands back behind the plane trees
  const houseZones = [
    { s0: houseFrom, s1: houseTo, front: 9.2 },
    { s0: total - 1700, s1: total + 120, front: 17.5 },
  ]
  for (const zone of houseZones) for (const side of [-1, 1]) {
    let s = zone.s0
    while (s < zone.s1) {
      const key = HOUSE_KEYS[Math.floor(rng() * HOUSE_KEYS.length)]
      const w = HOUSE_WIDTHS[key]
      const f = frameAt(data, s + w / 2)
      const nearBasilica = side === basilicaSide && Math.abs(s - summitS) < 70
      const lat = zone.front + HOUSE_DEPTH / 2 + rng() * 0.5
      const hx = f.x + f.rx * side * lat
      const hz = f.z + f.rz * side * lat
      const gy = data.groundHeight(hx, hz)
      const yaw = faceYaw(hx, hz, f.x, f.z)
      if (!nearBasilica && Math.abs(gy - f.y) < 4.5 && reserve(footprint(hx, hz, yaw, w, HOUSE_DEPTH), 0.05)) {
        props.push({ key, x: hx, y: Math.min(gy, f.y) - 0.6, z: hz, yaw, tint: 0.94 + rng() * 0.06 })
      }
      s += w + 0.12
    }
  }

  // 4. Crowd barriers and spectators: packed on the Butte, thick on the Champs
  const zones = [
    { s0: climbStartS - 160, s1: summitS + 140, rows: mobile ? 2 : 4, gap: mobile ? 1.0 : 0.8, fill: 0.94, barriers: true },
    { s0: summitS + 140, s1: descentEndS, rows: 1, gap: mobile ? 1.6 : 1.1, fill: 0.7, barriers: false },
    { s0: total - 900, s1: total - 6, rows: mobile ? 2 : 3, gap: mobile ? 1.1 : 0.85, fill: 0.9, barriers: true },
    { s0: 12, s1: 200, rows: mobile ? 1 : 2, gap: 1.1, fill: 0.75, barriers: true },
  ]
  const cumulative = FAN_WEIGHTS.map((_, i) => FAN_WEIGHTS.slice(0, i + 1).reduce((a, b) => a + b, 0))
  const pickFan = () => {
    const r = rng() * cumulative[cumulative.length - 1]
    return FAN_KEYS[cumulative.findIndex((c) => r <= c)]
  }
  const blocked = (x: number, z: number) => solids.some((r) => Math.abs(r.cx - x) < 60 && Math.abs(r.cz - z) < 60 && insideRect(r, x, z, 0.35))
  for (const zone of zones) {
    for (const side of [-1, 1]) {
      if (zone.barriers) {
        for (let s = zone.s0; s <= zone.s1; s += 2.55) {
          const f = frameAt(data, s)
          const bx = f.x + f.rx * side * 5.05
          const bz = f.z + f.rz * side * 5.05
          if (data.waterDepth(bx, bz) > 0) continue
          props.push({ key: 'crowd_barrier', x: bx, y: f.y, z: bz, yaw: faceYaw(bx, bz, f.x, f.z) })
        }
      }
      for (let row = 0; row < zone.rows; row++) {
        for (let s = zone.s0 + rng() * zone.gap; s <= zone.s1; s += zone.gap * (0.8 + rng() * 0.4)) {
          if (rng() > zone.fill) continue
          const f = frameAt(data, s)
          const lat = 5.75 + row * 0.7 + (rng() - 0.5) * 0.24
          const fx = f.x + f.rx * side * lat + f.tx * (rng() - 0.5) * 0.3
          const fz = f.z + f.rz * side * lat + f.tz * (rng() - 0.5) * 0.3
          if (data.waterDepth(fx, fz) > 0) continue
          const fy = data.groundHeight(fx, fz)
          if (Math.abs(fy - f.y) > 2.2 || blocked(fx, fz)) continue
          if (space.overRoad(footprint(fx, fz, 0, 0.5, 0.5), 0.9)) continue
          fans.push({
            key: pickFan(),
            x: fx,
            y: Math.max(fy, f.y - 0.1) + row * 0.04,
            z: fz,
            yaw: faceYaw(fx, fz, f.x, f.z) + (rng() - 0.5) * 0.7,
            tint: 0.86 + rng() * 0.14,
            phase: rng() * Math.PI * 2,
            chunk: Math.floor(s / CHUNK_M),
          })
        }
      }
    }
  }

  // 5. Plane trees and street lamps along the Champs-Élysées and the Concorde approach
  for (const [s0, s1] of [[total - 2600, total - 20], [0.08 * total, 0.12 * total]]) {
    for (const side of [-1, 1]) {
      for (let s = s0; s < s1; s += 13) {
        const f = frameAt(data, s)
        const tx = f.x + f.rx * side * 11.8
        const tz = f.z + f.rz * side * 11.8
        if (data.waterDepth(tx, tz) > 0 || !reserve(footprint(tx, tz, 0, 2.2, 2.2), 0.4)) continue
        props.push({ key: 'plane_tree', x: tx, y: data.groundHeight(tx, tz) - 0.1, z: tz, yaw: rng() * Math.PI * 2, tint: 0.9 + rng() * 0.1 })
        if (Math.round(s / 13) % 2 === 0) {
          const lx = f.x + f.rx * side * 9.4
          const lz = f.z + f.rz * side * 9.4
          if (reserve(footprint(lx, lz, 0, 0.5, 0.5), 0.1)) props.push({ key: 'paris_lamp', x: lx, y: data.groundHeight(lx, lz), z: lz, yaw: 0 })
        }
      }
    }
  }
  // Lamps up rue Lepic between the houses and the crowd
  for (const side of [-1, 1]) {
    for (let s = climbStartS - 600; s < summitS + 60; s += 34) {
      const f = frameAt(data, s)
      const lx = f.x + f.rx * side * 8.7
      const lz = f.z + f.rz * side * 8.7
      if (!blocked(lx, lz)) props.push({ key: 'paris_lamp', x: lx, y: data.groundHeight(lx, lz), z: lz, yaw: 0 })
    }
  }

  return { climbStartS, summitS, descentEndS, props, fans, solids }
}

/** Merge the meshes of a GLB into one geometry, baking each material colour into vertex colours */
export function bakeGltfGeometry(root: THREE.Object3D): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const src = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
    src.applyMatrix4(mesh.matrixWorld)
    const count = src.attributes.position.count
    const col = new Float32Array(count * 3)
    const groups = src.groups.length ? src.groups : [{ start: 0, count, materialIndex: 0 }]
    for (const g of groups) {
      const m = mats[g.materialIndex ?? 0] as THREE.MeshStandardMaterial | undefined
      const c = m?.color ?? new THREE.Color(1, 1, 1)
      for (let i = g.start; i < Math.min(count, g.start + g.count); i++) {
        col[i * 3] = c.r
        col[i * 3 + 1] = c.g
        col[i * 3 + 2] = c.b
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', src.attributes.position)
    if (src.attributes.normal) g.setAttribute('normal', src.attributes.normal)
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    parts.push(g)
    src.dispose()
  })
  let n = 0
  for (const p of parts) n += p.attributes.position.count
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  const col = new Float32Array(n * 3)
  let o = 0
  for (const p of parts) {
    pos.set(p.attributes.position.array as Float32Array, o * 3)
    if (p.attributes.normal) nor.set(p.attributes.normal.array as Float32Array, o * 3)
    col.set(p.attributes.color.array as Float32Array, o * 3)
    o += p.attributes.position.count
    p.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  out.setAttribute('color', new THREE.BufferAttribute(col, 3))
  if (!parts.some((p) => p.attributes.normal)) out.computeVertexNormals()
  out.computeBoundingSphere()
  return out
}

function mountLayout(layout: MontmartreLayout, opts: { solidMat: THREE.Material; mobile: boolean; baseUrl?: string }): DressingHandle {
  const group = new THREE.Group()
  group.name = 'montmartre-dressing'
  const geos = new Map<string, THREE.BufferGeometry>()
  const meshes: THREE.InstancedMesh[] = []
  let disposed = false
  const base = opts.baseUrl ?? MONTMARTRE_ASSET_URL
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const pos = new THREE.Vector3()
  const one = new THREE.Vector3(1, 1, 1)
  const tint = new THREE.Color()
  // Spectators draw within this reach of the camera (chunk centres), and move within animM
  const viewM = opts.mobile ? 200 : 300
  const animM = opts.mobile ? 60 : 110

  interface FanChunk {
    cx: number
    cz: number
    meshes: Array<{ mesh: THREE.InstancedMesh; spots: FanSpot[] }>
  }
  const chunks: FanChunk[] = []

  const place = (mesh: THREE.InstancedMesh, i: number, it: DressingItem, lift = 0, tilt = 0) => {
    q.setFromAxisAngle(up, it.yaw)
    if (tilt) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt))
    pos.set(it.x, it.y + lift, it.z)
    m4.compose(pos, q, one)
    mesh.setMatrixAt(i, m4)
  }

  const build = () => {
    // Static props, one instanced mesh per model
    const byKey = new Map<string, DressingItem[]>()
    for (const p of layout.props) {
      const list = byKey.get(p.key) ?? []
      list.push(p)
      byKey.set(p.key, list)
    }
    for (const [key, items] of byKey) {
      const geo = geos.get(key)
      if (!geo) continue
      const mesh = new THREE.InstancedMesh(geo, opts.solidMat, items.length)
      items.forEach((it, i) => {
        place(mesh, i, it)
        mesh.setColorAt(i, tint.setScalar(it.tint ?? 1))
      })
      mesh.castShadow = key !== 'crowd_barrier'
      mesh.receiveShadow = true
      mesh.computeBoundingSphere()
      meshes.push(mesh)
      group.add(mesh)
    }
    // Spectators in 120 m chunks so the renderer culls them and only nearby ones animate
    const byChunk = new Map<number, FanSpot[]>()
    for (const f of layout.fans) {
      const list = byChunk.get(f.chunk) ?? []
      list.push(f)
      byChunk.set(f.chunk, list)
    }
    for (const spots of byChunk.values()) {
      let cx = 0
      let cz = 0
      for (const f of spots) {
        cx += f.x
        cz += f.z
      }
      const chunk: FanChunk = { cx: cx / spots.length, cz: cz / spots.length, meshes: [] }
      for (const key of FAN_KEYS) {
        const geo = geos.get(key)
        const mine = spots.filter((f) => f.key === key)
        if (!geo || !mine.length) continue
        const mesh = new THREE.InstancedMesh(geo, opts.solidMat, mine.length)
        mine.forEach((f, i) => {
          place(mesh, i, f)
          mesh.setColorAt(i, tint.setScalar(f.tint ?? 1))
        })
        mesh.castShadow = false
        mesh.receiveShadow = false
        mesh.computeBoundingSphere()
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        meshes.push(mesh)
        group.add(mesh)
        chunk.meshes.push({ mesh, spots: mine })
      }
      chunks.push(chunk)
    }
  }

  const keys = new Set<string>([...layout.props.map((p) => p.key), ...FAN_KEYS])
  const loader = new GLTFLoader()
  void Promise.all(
    [...keys].map((key) =>
      loader
        .loadAsync(`${base}${key}.glb`)
        .then((gltf) => {
          geos.set(key, bakeGltfGeometry(gltf.scene))
        })
        .catch(() => undefined),
    ),
  ).then(() => {
    if (disposed) {
      for (const g of geos.values()) g.dispose()
      return
    }
    build()
  })

  return {
    group,
    fanCount: layout.fans.length,
    update(elapsed, camPos) {
      for (const chunk of chunks) {
        const d = Math.hypot(chunk.cx - camPos.x, chunk.cz - camPos.z)
        const visible = d < viewM + CHUNK_M
        for (const { mesh, spots } of chunk.meshes) {
          mesh.visible = visible
          if (!visible || d > animM + CHUNK_M) continue
          const jump = JUMPERS.has(spots[0]?.key ?? '')
          for (let i = 0; i < spots.length; i++) {
            const f = spots[i]
            const w = elapsed * (jump ? 7.5 : 3.2) + f.phase
            place(mesh, i, f, jump ? Math.max(0, Math.sin(w)) * 0.22 : 0, jump ? 0 : Math.sin(w) * 0.09)
          }
          mesh.instanceMatrix.needsUpdate = true
        }
      }
    },
    dispose() {
      disposed = true
      for (const m of meshes) m.dispose()
      for (const g of geos.values()) g.dispose()
      group.clear()
    },
  }
}

/** The dressing for worlds that have one (only the Paris finale today) */
export function planWorldDressing(data: AtelierWorldData, space: ScenicPlacement, mobile: boolean): WorldDressing | null {
  if (data.id !== MONTMARTRE_WORLD_ID) return null
  const layout = planMontmartreLayout(data, space, mobile)
  return {
    layout,
    claim(plan) {
      plan.townCorridors.push({
        id: 'montmartre-butte',
        villageId: 'montmartre',
        sStart: layout.climbStartS - 620,
        sEnd: Math.min(layout.descentEndS, layout.summitS + 900),
      })
      const inside = plan.isInsideHouse.bind(plan)
      const solids = layout.solids
      plan.isInsideHouse = (x, z, pad = 0) => {
        if (inside(x, z, pad)) return true
        for (const r of solids) {
          if (Math.abs(r.cx - x) > 70 || Math.abs(r.cz - z) > 70) continue
          if (insideRect(r, x, z, pad)) return true
        }
        return false
      }
    },
    mount: (opts) => mountLayout(layout, opts),
  }
}
