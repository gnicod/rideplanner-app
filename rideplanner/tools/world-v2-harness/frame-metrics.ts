// J13b frame proxies both worlds share (the art director's review, 2026-10-15): what decides a frame is the second layer by the
// road and the silhouettes around the rider, not the tree count. Self-contained (no imports, duck-typed three.js objects) so the
// render harness can hand the same function to a v1 page (page.evaluate(frameMetrics.toString())) and the headless harness can
// run it on v2: one definition, one number for both worlds.
//
//   furniture100  the road the rider sees (STRETCH_BACK m behind to STRETCH_AHEAD m ahead, 100 m) cut into 2 m slots per side:
//                 slots holding a piece of furniture (a wall, a kerb, a bollard, a post, a rail, a fence, a hedge: the meshes
//                 of the FURNITURE kinds) within EDGE_M of the centre line. 100 = both sides lined all the way
//   skyline24     the 24 azimuth buckets (15 degrees) around the rider holding a building or landmark vertex within 400 m and
//                 at or above the camera's height: a silhouette against the sky in that direction
//
// The kinds: v1 world-chunk.ts ('barriers', 'edge posts', 'snow walls', 'extras') and v2 cell-extras.ts ('road furniture',
// 'snow walls', 'extras'). Buildings and landmarks are 'buildings' in both, the far town blocks 'city-far'.

export interface FrameMetrics {
  furniture100: number
  /** Occupied slots by kind (a slot counts once, for the first kind that filled it) */
  furnitureBy: Record<string, number>
  skyline24: number
  /** The slots of each side (right, left) from behind to ahead: '.' empty, else the first letter of the kind that filled it */
  map: [string, string]
}

/** A sample of the rider's road: [s, x, z] every 2 m or so */
export type TrackSample = [number, number, number]

export function frameMetrics(scene: unknown, camera: unknown, track: TrackSample[], riderS: number): FrameMetrics {
  type M = { elements: ArrayLike<number> }
  type Attr = { array: ArrayLike<number>; count: number; itemSize: number }
  type O = {
    children: O[]
    visible: boolean
    isMesh?: boolean
    isInstancedMesh?: boolean
    count?: number
    userData: Record<string, unknown>
    matrixWorld: M
    instanceMatrix?: { array: ArrayLike<number> }
    geometry?: { index: { array: ArrayLike<number>; count: number } | null; attributes: Record<string, Attr | undefined>; drawRange?: { start: number; count: number } }
  }
  const FURNITURE = ['road furniture', 'barriers', 'edge posts', 'snow walls', 'extras']
  const SKYLINE = ['buildings', 'city-far']
  const STRETCH_BACK = 20
  const STRETCH_AHEAD = 80
  const SLOT_M = 2
  const EDGE_M = 20
  const SKY_M = 400
  const MARK_STEP_M = 1
  const MARK_STEPS_MAX = 40
  const out: FrameMetrics = { furniture100: 0, furnitureBy: {}, skyline24: 0, map: ['', ''] }
  const cam = (camera as { matrixWorld: M }).matrixWorld.elements
  const cx = cam[12]
  const cy = cam[13]
  const cz = cam[14]
  const s0 = riderS - STRETCH_BACK
  const s1 = riderS + STRETCH_AHEAD
  const st = track.filter((q) => q[0] >= s0 - SLOT_M && q[0] <= s1 + SLOT_M)
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const q of st) {
    minX = Math.min(minX, q[1] - EDGE_M)
    maxX = Math.max(maxX, q[1] + EDGE_M)
    minZ = Math.min(minZ, q[2] - EDGE_M)
    maxZ = Math.max(maxZ, q[2] + EDGE_M)
  }
  const slots = new Map<number, string>()
  /** The slot of a point by the stretch: nearest segment, its station and side; -1 outside */
  const slotOf = (x: number, z: number): number => {
    if (x < minX || x > maxX || z < minZ || z > maxZ) return -1
    let best = Infinity
    let bs = 0
    let side = 0
    for (let i = 0; i + 1 < st.length; i++) {
      const a = st[i]
      const b = st[i + 1]
      const dx = b[1] - a[1]
      const dz = b[2] - a[2]
      const l2 = dx * dx + dz * dz
      if (l2 < 1e-9) continue
      const u = Math.max(0, Math.min(1, ((x - a[1]) * dx + (z - a[2]) * dz) / l2))
      const px = a[1] + dx * u
      const pz = a[2] + dz * u
      const d = Math.hypot(x - px, z - pz)
      if (d < best) {
        best = d
        bs = a[0] + (b[0] - a[0]) * u
        side = dx * (z - a[2]) - dz * (x - a[1]) >= 0 ? 1 : 0
      }
    }
    if (best > EDGE_M || bs < s0 || bs >= s1) return -1
    return Math.floor((bs - s0) / SLOT_M) * 2 + side
  }
  const mark = (x: number, z: number, kind: string) => {
    const k = slotOf(x, z)
    if (k >= 0 && !slots.has(k)) slots.set(k, kind)
  }
  const sky = new Set<number>()
  const skyPoint = (x: number, y: number, z: number) => {
    if (y < cy) return
    const dx = x - cx
    const dz = z - cz
    if (dx * dx + dz * dz > SKY_M * SKY_M) return
    let a = Math.atan2(dz, dx) / (2 * Math.PI)
    if (a < 0) a += 1
    sky.add(Math.min(23, Math.floor(a * 24)))
  }
  const walk = (o: O) => {
    if (!o.visible) return
    const kind = String(o.userData.kind ?? '')
    const furn = FURNITURE.includes(kind)
    const skyK = SKYLINE.includes(kind)
    if ((furn || skyK) && o.isMesh && o.geometry) {
      const e = o.matrixWorld.elements
      const g = o.geometry
      const pos = g.attributes.position
      if (pos) {
        const p = pos.array
        const ix = g.index ? g.index.array : null
        const n0 = g.drawRange ? g.drawRange.start : 0
        const nAll = ix ? ix.length : pos.count
        const n1 = Math.min(nAll, g.drawRange && Number.isFinite(g.drawRange.count) ? n0 + g.drawRange.count : nAll)
        const inst = o.isInstancedMesh && o.instanceMatrix ? o.instanceMatrix.array : null
        const ni = inst ? (o.count ?? 0) : 1
        for (let k = 0; k < ni; k++) {
          // instance matrix (identity when not instanced) then the world matrix
          const im = inst ? Array.from({ length: 16 }, (_, j) => inst[16 * k + j]) : null
          if (im && im[0] === 0 && im[5] === 0 && im[10] === 0) continue
          const world = (lx: number, ly: number, lz: number): [number, number, number] => {
            let x = lx
            let y = ly
            let z = lz
            if (im) {
              x = im[0] * lx + im[4] * ly + im[8] * lz + im[12]
              y = im[1] * lx + im[5] * ly + im[9] * lz + im[13]
              z = im[2] * lx + im[6] * ly + im[10] * lz + im[14]
            }
            return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]
          }
          if (furn) {
            // A furniture piece by points spread over its triangles, about a metre apart (a strip of 10 m quads lines 5 slots, not
            // the one under its centroid; a post marks one)
            for (let t = n0; t + 2 < n1; t += 3) {
              const a = ix ? ix[t] : t
              const b = ix ? ix[t + 1] : t + 1
              const c = ix ? ix[t + 2] : t + 2
              const A = world(p[3 * a], p[3 * a + 1], p[3 * a + 2])
              const B = world(p[3 * b], p[3 * b + 1], p[3 * b + 2])
              const C = world(p[3 * c], p[3 * c + 1], p[3 * c + 2])
              if (Math.max(A[0], B[0], C[0]) < minX || Math.min(A[0], B[0], C[0]) > maxX || Math.max(A[2], B[2], C[2]) < minZ || Math.min(A[2], B[2], C[2]) > maxZ) continue
              const len = Math.max(Math.hypot(A[0] - B[0], A[2] - B[2]), Math.hypot(B[0] - C[0], B[2] - C[2]), Math.hypot(C[0] - A[0], C[2] - A[2]))
              const m = Math.max(1, Math.min(MARK_STEPS_MAX, Math.ceil(len / MARK_STEP_M)))
              for (let i = 0; i <= m; i++) {
                for (let j = 0; i + j <= m; j++) {
                  // inner points only for a small triangle (its centroid), the whole lattice for a long one
                  if (m === 1 && !(i === 0 && j === 0)) continue
                  const u = m === 1 ? 1 / 3 : i / m
                  const v = m === 1 ? 1 / 3 : j / m
                  const wgt = 1 - u - v
                  mark(A[0] * u + B[0] * v + C[0] * wgt, A[2] * u + B[2] * v + C[2] * wgt, kind)
                }
              }
            }
          } else {
            for (let v = 0; v < pos.count; v++) {
              const w = world(p[3 * v], p[3 * v + 1], p[3 * v + 2])
              skyPoint(w[0], w[1], w[2])
            }
          }
        }
      }
    }
    for (const c of o.children) walk(c)
  }
  walk(scene as O)
  out.furniture100 = slots.size
  for (const k of slots.values()) out.furnitureBy[k] = (out.furnitureBy[k] ?? 0) + 1
  out.skyline24 = sky.size
  const n = Math.ceil((s1 - s0) / SLOT_M)
  for (const side of [0, 1]) {
    let m = ''
    for (let i = 0; i < n; i++) m += (slots.get(i * 2 + side) ?? '.').charAt(0)
    out.map[side] = m
  }
  return out
}
