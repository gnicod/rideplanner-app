import * as THREE from 'three'
import type { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { makeGoldImportedMaterial, type GoldSharedUniforms } from './gold-shaders'

/**
 * Curated CC0 stylized kit (Quaternius, via poly.pizza; optimized with glTF-Transform: meshopt,
 * 512 px WebP). Every model is baked to world space, re-based to its footprint, normalized to a
 * real-world height and re-lit with the Gold shader so imported art reads as one painted world.
 */
export interface GoldCc0KitSpec {
  /** Height in metres the model is normalized to (instances scale around it) */
  height: number
  /** Leaves, grass & petals: alpha-cut, two-sided, wind sway, season tint, backlit glow */
  foliage?: boolean
  castShadow?: boolean
  /** Squash the footprint (e.g. a slim cypress from a pine) */
  xzScale?: number
}

export const GOLD_CC0_KITS: Record<string, GoldCc0KitSpec> = {
  tree_a: { height: 10, castShadow: true },
  tree_b: { height: 11, castShadow: true },
  tree_c: { height: 10, castShadow: true },
  tree_d: { height: 9.5, castShadow: true },
  tree_e: { height: 11.5, castShadow: true },
  pine_a: { height: 13, castShadow: true },
  pine_b: { height: 14, castShadow: true },
  pine_c: { height: 12, castShadow: true },
  pine_d: { height: 12, castShadow: true, xzScale: 0.42 },
  palm_a: { height: 9, castShadow: true },
  palm_b: { height: 8, castShadow: true },
  umbrella_pine: { height: 11, castShadow: true },
  bush_flowers: { height: 1.7, foliage: true },
  bush_lush: { height: 1.9, foliage: true },
  hedge: { height: 1.6, foliage: true },
  flowers_pink: { height: 0.75, foliage: true },
  flowers_yellow: { height: 0.75, foliage: true },
  lavender: { height: 0.65, foliage: true },
  agave_a: { height: 1.15, foliage: true },
  agave_b: { height: 0.95, foliage: true },
  fern: { height: 0.95, foliage: true },
  grass_clump: { height: 0.55, foliage: true },
  grass_tall: { height: 0.95, foliage: true },
  grass_wispy: { height: 0.85, foliage: true },
  rock_moss_a: { height: 2.2, castShadow: true },
  rock_moss_b: { height: 1.8, castShadow: true },
  rock_moss_c: { height: 2.6, castShadow: true },
  rock_moss_d: { height: 1.4, castShadow: true },
  rock_cliff_a: { height: 7, castShadow: true },
  rock_cliff_b: { height: 6, castShadow: true },
  rock_cliff_c: { height: 4.5, castShadow: true },
  house_a: { height: 9, castShadow: true },
  house_b: { height: 9.5, castShadow: true },
  house_c: { height: 10, castShadow: true },
  house_d: { height: 8.5, castShadow: true },
  house_e: { height: 10, castShadow: true },
  house_f: { height: 8, castShadow: true },
  tower_house: { height: 14, castShadow: true },
  church: { height: 19, castShadow: true },
  watchtower_a: { height: 26, castShadow: true },
  watchtower_b: { height: 22, castShadow: true },
  windmill: { height: 13, castShadow: true },
  well: { height: 3.2, castShadow: true },
  market_stand_a: { height: 3.3, castShadow: true },
  market_stand_b: { height: 3.3, castShadow: true },
  cart: { height: 2.3, castShadow: true },
  barrel: { height: 1.1, castShadow: true },
  bench: { height: 0.95, castShadow: true },
  arch_round: { height: 6.5, castShadow: true },
  column_round: { height: 4.2, castShadow: true },
  sailboat: { height: 9, castShadow: true },
  rowboat: { height: 1.0 },
  flag: { height: 5.5, castShadow: true },
  wall_flag: { height: 3.2 },
  small_bridge: { height: 3 },
  person_a: { height: 1.68, castShadow: true },
  person_b: { height: 1.66, castShadow: true },
  person_c: { height: 1.7, castShadow: true },
  person_d: { height: 1.65, castShadow: true },
  person_e: { height: 1.8, castShadow: true },
  person_f: { height: 1.78, castShadow: true },
  person_g: { height: 1.76, castShadow: true },
}

export interface GoldCc0Part {
  geometry: THREE.BufferGeometry
  material: THREE.ShaderMaterial
  depthMaterial: THREE.MeshDepthMaterial | null
  castShadow: boolean
}

const FOLIAGE_NAME = /leaf|leaves|grass|flower|petal|plant|bush|fern|hedge|vine/i

/** De-quantize an attribute (KHR_mesh_quantization) into plain floats so world baking stays exact */
function toFloat(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number): THREE.BufferAttribute {
  const out = new Float32Array(attr.count * size)
  for (let i = 0; i < attr.count; i++) {
    out[i * size] = attr.getX(i)
    if (size > 1) out[i * size + 1] = attr.getY(i)
    if (size > 2) out[i * size + 2] = attr.getZ(i)
    if (size > 3) out[i * size + 3] = attr.getW(i)
  }
  return new THREE.BufferAttribute(out, size)
}

function bakeGltf(gltf: GLTF, spec: GoldCc0KitSpec, shared: GoldSharedUniforms, tCloudShadow: THREE.Texture): GoldCc0Part[] {
  gltf.scene.updateMatrixWorld(true)
  const raw: Array<{ geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial | null }> = []
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.geometry) return
    const src = o.geometry as THREE.BufferGeometry
    const geo = new THREE.BufferGeometry()
    const pos = src.getAttribute('position')
    if (!pos) return
    geo.setAttribute('position', toFloat(pos, 3))
    const nrm = src.getAttribute('normal')
    if (nrm) geo.setAttribute('normal', toFloat(nrm, 3))
    const uv = src.getAttribute('uv')
    if (uv) geo.setAttribute('uv', toFloat(uv, 2))
    const col = src.getAttribute('color')
    if (col) geo.setAttribute('color', toFloat(col, 3))
    if (src.index) geo.setIndex(src.index.clone())
    geo.applyMatrix4(o.matrixWorld)
    if (!nrm) geo.computeVertexNormals()
    const m = Array.isArray(o.material) ? o.material[0] : o.material
    raw.push({ geo, mat: m instanceof THREE.MeshStandardMaterial ? m : null })
  })
  if (!raw.length) return []

  // Footprint-centred, ground-based, normalized to the kit's real height
  const box = new THREE.Box3()
  for (const r of raw) {
    r.geo.computeBoundingBox()
    if (r.geo.boundingBox) box.union(r.geo.boundingBox)
  }
  const size = box.getSize(new THREE.Vector3())
  const k = spec.height / Math.max(1e-3, size.y)
  const xz = k * (spec.xzScale ?? 1)
  const cx = (box.min.x + box.max.x) * 0.5
  const cz = (box.min.z + box.max.z) * 0.5
  const norm = new THREE.Matrix4()
    .makeScale(xz, k, xz)
    .multiply(new THREE.Matrix4().makeTranslation(-cx, -box.min.y, -cz))

  return raw.map(({ geo, mat }) => {
    geo.applyMatrix4(norm)
    geo.computeBoundingSphere()
    const name = mat?.name ?? ''
    const foliage = !!spec.foliage || FOLIAGE_NAME.test(name) || mat?.transparent === true || (mat?.alphaTest ?? 0) > 0
    const map = mat?.map ?? null
    const material = makeGoldImportedMaterial(shared, {
      map,
      color: mat?.color ?? new THREE.Color(1, 1, 1),
      vertexColors: !!geo.getAttribute('color'),
      foliage,
      height: spec.height,
      tCloudShadow,
    })
    const depthMaterial = foliage && map
      ? new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.5, side: THREE.DoubleSide })
      : null
    return { geometry: geo, material, depthMaterial, castShadow: !!spec.castShadow }
  })
}

/** Load & bake the requested CC0 kits (missing files are skipped, never fatal) */
export async function loadGoldCc0Kits(
  loader: GLTFLoader,
  shared: GoldSharedUniforms,
  tCloudShadow: THREE.Texture,
  keys: readonly string[],
  baseUrl = '/gold/cc0/',
): Promise<Map<string, GoldCc0Part[]>> {
  const out = new Map<string, GoldCc0Part[]>()
  await Promise.all(
    keys.map(async (key) => {
      const spec = GOLD_CC0_KITS[key]
      if (!spec) return
      try {
        const gltf = await loader.loadAsync(`${baseUrl}${key}.glb`)
        out.set(key, bakeGltf(gltf, spec, shared, tCloudShadow))
      } catch (error: unknown) {
        void error
      }
    }),
  )
  return out
}

/** One transform per instance (world position, yaw, uniform scale, optional tilt) */
export interface GoldInstanceXform {
  x: number
  y: number
  z: number
  yaw: number
  s: number
  sx?: number
  sy?: number
  sz?: number
  pitch?: number
  /** Tilt about the local Z axis (walls following the road grade) */
  roll?: number
}

/**
 * Instanced placement split into world cells with real bounding spheres, so the camera and both
 * shadow cascades cull whole cells (before: every instance of every kit in all three passes).
 */
export function addChunkedInstances(
  group: THREE.Group,
  parts: readonly GoldCc0Part[],
  xforms: readonly GoldInstanceXform[],
  cellM = 260,
): THREE.InstancedMesh[] {
  const meshes: THREE.InstancedMesh[] = []
  if (!parts.length || !xforms.length) return meshes
  const cells = new Map<string, GoldInstanceXform[]>()
  for (const t of xforms) {
    const key = `${Math.floor(t.x / cellM)}:${Math.floor(t.z / cellM)}`
    const list = cells.get(key)
    if (list) list.push(t)
    else cells.set(key, [t])
  }
  const dummy = new THREE.Object3D()
  for (const list of cells.values()) {
    for (const p of parts) {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, list.length)
      for (let i = 0; i < list.length; i++) {
        const t = list[i]
        dummy.position.set(t.x, t.y, t.z)
        dummy.rotation.set(t.pitch ?? 0, t.yaw, t.roll ?? 0, 'YXZ')
        dummy.scale.set(t.sx ?? t.s, t.sy ?? t.s, t.sz ?? t.s)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
      mesh.frustumCulled = true
      mesh.castShadow = p.castShadow
      mesh.receiveShadow = true
      if (p.depthMaterial) mesh.customDepthMaterial = p.depthMaterial
      group.add(mesh)
      meshes.push(mesh)
    }
  }
  return meshes
}

export function disposeGoldCc0Kits(kits: Map<string, GoldCc0Part[]>): void {
  for (const parts of kits.values()) {
    for (const p of parts) {
      p.geometry.dispose()
      p.material.dispose()
      p.depthMaterial?.dispose()
    }
  }
}
