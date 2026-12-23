import * as THREE from 'three'
import type { AtelierWorldData } from '../types'

export function sampleTrackPoint(data: AtelierWorldData, s: number): { x: number; y: number; z: number } {
  const { track } = data
  const cl = Math.max(0, Math.min(track.total, s))
  const step = track.n > 1 ? track.total / (track.n - 1) : 4
  const exact = cl / (step || 4)
  const i0 = Math.min(track.n - 2, Math.floor(exact))
  const t = Math.max(0, Math.min(1, exact - i0))
  return {
    x: track.x[i0] + (track.x[i0 + 1] - track.x[i0]) * t,
    y: track.y[i0] + (track.y[i0 + 1] - track.y[i0]) * t,
    z: track.z[i0] + (track.z[i0 + 1] - track.z[i0]) * t,
  }
}

export class StaticMeshAcc {
  pos: number[] = []
  norm: number[] = []
  uv: number[] = []
  col: number[] = []
  idx: number[] = []

  addGeo(geo: THREE.BufferGeometry, matrix: THREE.Matrix4, tint: THREE.Color, uvScale = 1): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone()
    g.applyMatrix4(matrix)
    const pa = g.attributes.position.array
    const na = g.attributes.normal.array
    const ua = g.attributes.uv?.array
    const vCount = pa.length / 3
    const base = this.pos.length / 3
    for (let i = 0; i < vCount; i++) {
      this.pos.push(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2])
      this.norm.push(na[i * 3], na[i * 3 + 1], na[i * 3 + 2])
      if (ua) {
        this.uv.push(ua[i * 2] * uvScale, ua[i * 2 + 1] * uvScale)
      } else {
        this.uv.push(0.5, 0.5)
      }
      this.col.push(tint.r, tint.g, tint.b)
      this.idx.push(base + i)
    }
    g.dispose()
  }

  addTransformedBox(
    baseMatrix: THREE.Matrix4,
    lx: number,
    ly: number,
    lz: number,
    w: number,
    h: number,
    d: number,
    localYaw: number,
    tint: THREE.Color,
    uvScale = 1,
  ): void {
    const box = new THREE.BoxGeometry(w, h, d)
    const lm = new THREE.Matrix4().compose(
      new THREE.Vector3(lx, ly, lz),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), localYaw),
      new THREE.Vector3(1, 1, 1),
    )
    const wm = new THREE.Matrix4().multiplyMatrices(baseMatrix, lm)
    this.addGeo(box, wm, tint, uvScale)
    box.dispose()
  }

  addBox(cx: number, cy: number, cz: number, w: number, h: number, d: number, yaw: number, tint: THREE.Color, uvScale = 1): void {
    const box = new THREE.BoxGeometry(w, h, d)
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(cx, cy, cz),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(1, 1, 1),
    )
    this.addGeo(box, m, tint, uvScale)
    box.dispose()
  }

  addQuad(
    p0: THREE.Vector3,
    p1: THREE.Vector3,
    p2: THREE.Vector3,
    p3: THREE.Vector3,
    n: THREE.Vector3,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    tint: THREE.Color,
  ): void {
    const base = this.pos.length / 3
    const pts = [p0, p1, p2, p3]
    const uvs = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ]
    for (let i = 0; i < 4; i++) {
      this.pos.push(pts[i].x, pts[i].y, pts[i].z)
      this.norm.push(n.x, n.y, n.z)
      this.uv.push(uvs[i][0], uvs[i][1])
      this.col.push(tint.r, tint.g, tint.b)
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  addTri(p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, tint: THREE.Color): void {
    const e1 = new THREE.Vector3().subVectors(p1, p0)
    const e2 = new THREE.Vector3().subVectors(p2, p0)
    const n = new THREE.Vector3().crossVectors(e1, e2).normalize()
    const base = this.pos.length / 3
    for (const p of [p0, p1, p2]) {
      this.pos.push(p.x, p.y, p.z)
      this.norm.push(n.x, n.y, n.z)
      this.uv.push(p.x * 0.08, p.y * 0.12)
      this.col.push(tint.r, tint.g, tint.b)
    }
    this.idx.push(base, base + 1, base + 2)
  }

  toGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    geo.setIndex(this.idx)
    return geo
  }
}
