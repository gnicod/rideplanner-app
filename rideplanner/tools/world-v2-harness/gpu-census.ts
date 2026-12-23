// P3: GPU buffer census of the drawn world (HARNESS_GPU=1): bytes per group and attribute over every distinct geometry in the
// scene, the index type, and what a Uint16 index or a dropped unread attribute would save. No render, no effect on the run.
import * as THREE from 'three'

function groupOf(o: THREE.Object3D): string {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    const u = p.userData
    const k = String(u.kind ?? '') || (u.terrain === true ? 'terrain' : '') || (u.water === true ? 'water' : '') || p.name || ''
    if (k) return k
  }
  return 'other'
}

export function gpuCensus(scene: THREE.Object3D, label: string): string[] {
  const seen = new Set<string>()
  // A buffer shared by several geometries (one attribute object, one GPU buffer) counts once
  const arrays = new Set<unknown>()
  const rows = new Map<string, { geos: number; bytes: number; idx32small: number; idx32small_bytes: number; attrs: Map<string, number>; unused: Map<string, number> }>()
  let total = 0
  let totalIdx = 0
  scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh && !(o as THREE.Points).isPoints && !(o as THREE.Line).isLine) return
    const g = m.geometry as THREE.BufferGeometry
    if (!g || seen.has(g.uuid)) return
    seen.add(g.uuid)
    const grp = groupOf(o)
    const r = rows.get(grp) ?? { geos: 0, bytes: 0, idx32small: 0, idx32small_bytes: 0, attrs: new Map(), unused: new Map() }
    rows.set(grp, r)
    r.geos++
    const pos = g.getAttribute('position')
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material & { vertexColors?: boolean; map?: unknown }
    const lit = !!(mat && (mat as unknown as { isMeshLambertMaterial?: boolean; isMeshStandardMaterial?: boolean; isMeshPhongMaterial?: boolean }).isMeshLambertMaterial) || !!(mat as unknown as { isMeshStandardMaterial?: boolean }).isMeshStandardMaterial
    for (const [name, a] of Object.entries(g.attributes)) {
      const arr = (a as THREE.BufferAttribute).array
      if (arrays.has(arr)) continue
      arrays.add(arr)
      const b = arr.byteLength
      r.bytes += b
      total += b
      r.attrs.set(name, (r.attrs.get(name) ?? 0) + b)
      const isShader = !!(mat as unknown as { isShaderMaterial?: boolean }).isShaderMaterial
      if (!isShader && ((name === 'normal' && !lit) || (name === 'uv' && !mat?.map) || (name === 'color' && !mat?.vertexColors))) r.unused.set(`${name}[${mat?.type}]`, (r.unused.get(`${name}[${mat?.type}]`) ?? 0) + b)
    }
    if (g.index && !arrays.has(g.index.array)) {
      arrays.add(g.index.array)
      const b = g.index.array.byteLength
      r.bytes += b
      total += b
      totalIdx += b
      r.attrs.set('index', (r.attrs.get('index') ?? 0) + b)
      if (g.index.array instanceof Uint32Array && pos && pos.count < 65536) {
        r.idx32small++
        r.idx32small_bytes += b / 2
      }
    }
  })
  const out = [`GPU ${label}: ${seen.size} geometries, ${(total / 1048576).toFixed(2)} MB, indices ${(totalIdx / 1048576).toFixed(2)} MB`]
  for (const [k, r] of [...rows].sort((a, b) => b[1].bytes - a[1].bytes)) {
    const at = [...r.attrs].map(([n, b]) => `${n} ${(b / 1024).toFixed(0)}K`).join(' ')
    const un = [...r.unused].map(([n, b]) => `${n} ${(b / 1024).toFixed(0)}K`).join(' ')
    out.push(`GPU  ${k}: ${r.geos} geos ${(r.bytes / 1024).toFixed(0)} KB | ${at}${r.idx32small ? ` | u32-small x${r.idx32small} (-${(r.idx32small_bytes / 1024).toFixed(0)} KB)` : ''}${un ? ` | flag-unread ${un}` : ''}`)
  }
  return out
}
