// World v2 headless harness: `three` with a WebGLRenderer that draws nothing but counts what three.js would draw.
// render() walks the scene as WebGLRenderer.projectObject does: visible subtrees, the camera's layers, the frustum test of
// the bounding sphere (frustumCulled false always passes), one call per material group, triangles from the index or the
// position count clipped by the draw range and the group, times the instance count. info.render.calls/triangles carry the
// result, so the ledger's calibrate() and the drawn cap read the same numbers as in the browser (shadows and post: none).
import * as THREE from 'three'

export * from 'three'

const frustum = new THREE.Frustum()
const pv = new THREE.Matrix4()

export interface DrawnItem { object: THREE.Object3D; tris: number; calls: number }

export class HeadlessRenderer {
  domElement: { width: number; height: number; style: Record<string, string>; dataset: Record<string, string>; toDataURL(): string }
  info = { autoReset: true, render: { frame: 0, calls: 0, triangles: 0, points: 0, lines: 0 }, memory: { geometries: 0, textures: 0 }, programs: [] as unknown[], reset() { this.render.calls = 0; this.render.triangles = 0; this.render.points = 0; this.render.lines = 0 } }
  shadowMap = { enabled: false, type: 0, autoUpdate: true, needsUpdate: false }
  capabilities = { maxTextureSize: 4096, isWebGL2: true, getMaxAnisotropy: () => 1 }
  outputColorSpace = 'srgb'
  toneMapping = 0
  toneMappingExposure = 1
  autoClear = true
  /** The last scene drawn (the density probe walks it) and what passed the cull, per object */
  lastScene: THREE.Scene | null = null
  lastCamera: THREE.Camera | null = null
  lastDrawn: DrawnItem[] = []
  keepDrawn = false
  private pixelRatio = 1
  constructor(p?: { canvas?: unknown }) {
    this.domElement = (p?.canvas as HeadlessRenderer['domElement']) ?? { width: 960, height: 540, style: {}, dataset: {}, toDataURL: () => 'data:,' }
  }
  setPixelRatio(r: number) { this.pixelRatio = r }
  getPixelRatio() { return this.pixelRatio }
  setSize(w: number, h: number) {
    this.domElement.width = Math.round(w * this.pixelRatio)
    this.domElement.height = Math.round(h * this.pixelRatio)
  }
  getSize(v: THREE.Vector2) { return v.set(this.domElement.width / this.pixelRatio, this.domElement.height / this.pixelRatio) }
  getDrawingBufferSize(v: THREE.Vector2) { return v.set(this.domElement.width, this.domElement.height) }
  setClearColor() {}
  getClearColor(c: THREE.Color) { return c }
  setRenderTarget() {}
  getRenderTarget() { return null }
  setViewport() {}
  setScissor() {}
  setScissorTest() {}
  clear() {}
  compile() {}
  getContext() { return null }
  dispose() {}
  forceContextLoss() {}
  setAnimationLoop() {}
  render(scene: THREE.Scene, camera: THREE.Camera) {
    if (this.info.autoReset) this.info.reset()
    this.info.render.frame++
    if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld()
    if (camera.parent === null && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld()
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(pv, camera.coordinateSystem)
    this.lastScene = scene
    this.lastCamera = camera
    if (this.keepDrawn) this.lastDrawn = []
    this.walk(scene, camera)
  }
  /** Calls and triangles three.js would draw for one mesh that passed the cull: one call per material group, the draw range clipped, times the instances */
  private cost(m: THREE.Mesh & { isInstancedMesh?: boolean; count?: number; isLine?: boolean; isPoints?: boolean }): { calls: number; tris: number; lineVerts: number; pointVerts: number } | null {
    const g = m.geometry
    const idx = g.index
    const pos = g.attributes.position
    if (!pos) return null
    const total = idx ? idx.count : pos.count
    const inst = m.isInstancedMesh ? (m.count ?? 0) : (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? ((g as THREE.InstancedBufferGeometry).instanceCount ?? Infinity) : 1
    const dr0 = g.drawRange.start
    const dr1 = Math.min(total, g.drawRange.start + g.drawRange.count)
    const mats = Array.isArray(m.material) ? m.material : null
    let calls = 0
    let verts = 0
    if (mats && g.groups.length) {
      for (const gr of g.groups) {
        const mat = mats[gr.materialIndex ?? 0]
        if (!mat || !mat.visible) continue
        const a = Math.max(dr0, gr.start)
        const b = Math.min(dr1, gr.start + gr.count)
        if (b > a) { calls++; verts += b - a }
      }
    } else if (!mats ? (m.material as THREE.Material)?.visible !== false : true) {
      if (dr1 > dr0) { calls = 1; verts = dr1 - dr0 }
    }
    const n = Number.isFinite(inst) ? inst : 1
    if (!calls || !(n > 0)) return null
    return { calls, tris: m.isMesh ? Math.floor(verts / 3) * n : 0, lineVerts: m.isLine ? verts * n : 0, pointVerts: m.isPoints ? verts * n : 0 }
  }
  /**
   * S2: what a sun shadow pass would draw. three.js renders the casters (castShadow meshes) through the shadow camera's frustum with the
   * same group / draw range / instance rules as the scene pass; this harness has no shadow map, so `casts` says which meshes would cast
   * (v2-look castsShadow with shadows on) and `box` is the shadow camera. Returns calls and triangles in all and by the caller's label
   */
  shadowPass(scene: THREE.Scene, box: THREE.Camera, casts: (m: THREE.Mesh) => boolean, label: (m: THREE.Mesh) => string): { calls: number; tris: number; by: Record<string, { calls: number; tris: number; n: number }> } {
    scene.updateMatrixWorld()
    const f = new THREE.Frustum()
    f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(box.projectionMatrix, box.matrixWorldInverse))
    const out = { calls: 0, tris: 0, by: {} as Record<string, { calls: number; tris: number; n: number }> }
    const go = (o: THREE.Object3D) => {
      if (!o.visible) return
      const m = o as THREE.Mesh
      if (m.isMesh && m.geometry && casts(m) && (!m.frustumCulled || f.intersectsObject(m))) {
        const c = this.cost(m)
        if (c) {
          out.calls += c.calls
          out.tris += c.tris
          const k = label(m)
          const e = (out.by[k] ??= { calls: 0, tris: 0, n: 0 })
          e.calls += c.calls
          e.tris += c.tris
          e.n++
        }
      }
      for (const ch of o.children) go(ch)
    }
    go(scene)
    return out
  }
  private walk(o: THREE.Object3D, camera: THREE.Camera) {
    if (!o.visible) return
    if (o.layers.test(camera.layers)) {
      const m = o as THREE.Mesh & { isInstancedMesh?: boolean; count?: number; isSprite?: boolean; isLine?: boolean; isPoints?: boolean }
      if (m.isSprite) {
        if (!m.frustumCulled || frustum.intersectsSprite(m as unknown as THREE.Sprite)) this.count(o, 1, 2)
      } else if ((m.isMesh || m.isLine || m.isPoints) && m.geometry) {
        if (!m.frustumCulled || frustum.intersectsObject(m)) {
          const c = this.cost(m)
          if (c) {
            if (m.isMesh) this.count(o, c.calls, c.tris)
            else if (m.isLine) { this.info.render.lines += c.lineVerts; this.count(o, c.calls, 0) }
            else { this.info.render.points += c.pointVerts; this.count(o, c.calls, 0) }
          }
        }
      }
    }
    for (const c of o.children) this.walk(c, camera)
  }
  private count(o: THREE.Object3D, calls: number, tris: number) {
    this.info.render.calls += calls
    this.info.render.triangles += tris
    if (this.keepDrawn) this.lastDrawn.push({ object: o, tris, calls })
  }
}

export { HeadlessRenderer as WebGLRenderer }
