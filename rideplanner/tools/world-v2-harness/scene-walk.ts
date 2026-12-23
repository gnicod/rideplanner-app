// BB1 scene walk: every mesh of the drawn world, grouped, with the numbers that make a black box (a tall slab that is not a
// building, a NaN, an unlit or fog-free material, vertex colours without a colour buffer). Light, no render: HARNESS_WALK=1.
import * as THREE from 'three'

const BOX_LIMIT_M = 60

function groupOf(o: THREE.Object3D): string {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    const u = p.userData
    const k = String(u.kind ?? '') || (u.terrain === true ? 'terrain' : '') || (u.water === true ? 'water' : '') || p.name || ''
    if (k) return k
  }
  return 'other'
}

function cellOf(o: THREE.Object3D): string {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData.cellKey || p.userData.key) return String(p.userData.cellKey ?? p.userData.key)
  return '?'
}

interface Row { triH: number; triAt: string; instH: number; instW: number; instAt: string; group: string; meshes: number; maxH: number; maxY: number; minY: number; nan: number; fogOff: number; unlit: number; vcNoColor: number; worst: string }

export function walkScene(scene: THREE.Object3D, label: string, camera?: THREE.Camera): string[] {
  scene.updateMatrixWorld(true)
  const rows = new Map<string, Row>()
  const out: string[] = []
  const corner = new THREE.Vector3()
  const m4 = new THREE.Matrix4()
  const box = new THREE.Box3()
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh && !(o as THREE.Points).isPoints && !(o as THREE.Line).isLine) return
    const g = m.geometry as THREE.BufferGeometry
    const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined
    if (!pos) return
    const grp = groupOf(o)
    const r = rows.get(grp) ?? { triH: 0, triAt: '', instH: 0, instW: 0, instAt: '', group: grp, meshes: 0, maxH: 0, maxY: -Infinity, minY: Infinity, nan: 0, fogOff: 0, unlit: 0, vcNoColor: 0, worst: '' }
    rows.set(grp, r)
    r.meshes++
    // NaN / Infinity in the positions (sampled: every vertex up to 200k, else every 7th) and in the instance matrices
    let bad = 0
    const step = pos.count > 200000 ? 7 : 1
    for (let i = 0; i < pos.count; i += step) if (!Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))) bad++
    const im = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh) : null
    if (im) for (let i = 0; i < im.count; i++) { const a = im.instanceMatrix.array; for (let q = 0; q < 16; q++) if (!Number.isFinite(a[i * 16 + q])) { bad++; break } }
    if (bad) { r.nan += bad; out.push(`WALK-NAN ${label} ${grp} cell ${cellOf(o)} mesh ${o.name || o.type} bad ${bad}`) }
    // Per instance: the height and the widest side (geometry box x the instance's scale, group scale included), the biggest and where
    if (im) {
      const g0 = g.boundingBox ?? (g.computeBoundingBox(), g.boundingBox!)
      const gh = g0.max.y - g0.min.y
      const gw = Math.max(g0.max.x - g0.min.x, g0.max.z - g0.min.z)
      const a = im.instanceMatrix.array
      const e = m.matrixWorld.elements
      const gsy = Math.hypot(e[4], e[5], e[6])
      const gsx = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10]))
      for (let i = 0; i < im.count; i++) {
        const q = i * 16
        const h = gh * Math.hypot(a[q + 4], a[q + 5], a[q + 6]) * gsy
        const w = gw * Math.max(Math.hypot(a[q], a[q + 1], a[q + 2]), Math.hypot(a[q + 8], a[q + 9], a[q + 10])) * gsx
        if (Number.isFinite(h) && h > r.instH) { r.instH = h; r.instW = w; r.instAt = `cell ${cellOf(m)} #${i}/${im.count} at ${a[q + 12].toFixed(0)},${a[q + 13].toFixed(0)},${a[q + 14].toFixed(0)} h ${h.toFixed(1)} w ${w.toFixed(1)}` }
      }
    }
    // Per triangle (plain meshes): the tallest single face in world space, a wall or a spike is one face (an instanced mesh: see above)
    if (!im && (m as THREE.Mesh).isMesh) {
      const idx = g.index
      const n = Math.min(idx ? idx.count : pos.count, g.drawRange.start + g.drawRange.count)
      const e = m.matrixWorld.elements
      const sy = Math.hypot(e[4], e[5], e[6])
      const ys = [0, 0, 0]
      for (let t = g.drawRange.start; t + 2 < n; t += 3) {
        for (let k = 0; k < 3; k++) ys[k] = pos.getY(idx ? idx.getX(t + k) : t + k)
        const h = (Math.max(ys[0], ys[1], ys[2]) - Math.min(ys[0], ys[1], ys[2])) * sy
        if (Number.isFinite(h) && h > r.triH) { r.triH = h; const v = idx ? idx.getX(t) : t; r.triAt = `cell ${cellOf(m)} tri ${t / 3} y ${Math.min(ys[0], ys[1], ys[2]).toFixed(0)}..${Math.max(ys[0], ys[1], ys[2]).toFixed(0)} at ${pos.getX(v).toFixed(0)},${pos.getZ(v).toFixed(0)} (+${m.matrixWorld.elements[12].toFixed(0)},${m.matrixWorld.elements[14].toFixed(0)})` }
      }
    }
    // world bounding box of the geometry (instances: the box of the geometry under each instance matrix, capped at 4000)
    g.computeBoundingBox()
    const gb = g.boundingBox
    if (gb && Number.isFinite(gb.min.y + gb.max.y)) {
      box.makeEmpty()
      const place = (mat: THREE.Matrix4) => {
        for (let q = 0; q < 8; q++) {
          corner.set(q & 1 ? gb.max.x : gb.min.x, q & 2 ? gb.max.y : gb.min.y, q & 4 ? gb.max.z : gb.min.z).applyMatrix4(mat)
          if (Number.isFinite(corner.x + corner.y + corner.z)) box.expandByPoint(corner)
        }
      }
      if (im) {
        const n = Math.min(im.count, 4000)
        for (let i = 0; i < n; i++) { im.getMatrixAt(i, m4); place(m4.premultiply(m.matrixWorld)) }
      } else place(m.matrixWorld)
      if (!box.isEmpty()) {
        const h = box.max.y - box.min.y
        r.maxY = Math.max(r.maxY, box.max.y)
        r.minY = Math.min(r.minY, box.min.y)
        if (h > r.maxH) { r.maxH = h; r.worst = `cell ${cellOf(o)} ${o.name || o.type} y ${box.min.y.toFixed(0)}..${box.max.y.toFixed(0)} xz ${box.min.x.toFixed(0)},${box.min.z.toFixed(0)}..${box.max.x.toFixed(0)},${box.max.z.toFixed(0)}` }
      }
    }
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    for (const mt of mats as (THREE.Material & { fog?: boolean; vertexColors?: boolean; isMeshBasicMaterial?: boolean; isShaderMaterial?: boolean })[]) {
      if (!mt) continue
      if (mt.fog === false) { r.fogOff++; out.push(`WALK-FOGOFF ${label} ${grp} ${o.name || o.type} ${mt.type}`) }
      if (mt.isMeshBasicMaterial) r.unlit++
      if (mt.vertexColors && !g.getAttribute('color') && !(im && im.instanceColor)) { r.vcNoColor++; out.push(`WALK-VCNOCOLOR ${label} ${grp} cell ${cellOf(o)} ${o.name || o.type}`) }
    }
  })
  const cam = camera ? `cam ${camera.position.x.toFixed(0)},${camera.position.y.toFixed(0)},${camera.position.z.toFixed(0)}` : ''
  out.push(`WALK ${label} ${cam}`)
  for (const r of [...rows.values()].sort((a, b) => b.maxH - a.maxH)) {
    out.push(`WALK  ${r.group.padEnd(14)} meshes ${String(r.meshes).padStart(4)} maxH ${r.maxH.toFixed(1).padStart(7)} y ${r.minY.toFixed(0)}..${r.maxY.toFixed(0)} nan ${r.nan} fogOff ${r.fogOff} basic ${r.unlit} vcNoColor ${r.vcNoColor} triH ${r.triH.toFixed(1)} instH ${r.instH.toFixed(1)}${r.triH > BOX_LIMIT_M ? '  TALLTRI ' + r.triAt : ''}${r.instH > BOX_LIMIT_M ? '  TALLINST ' + r.instAt : ''}`)
  }
  return out
}
